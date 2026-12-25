import { memo, useEffect, useRef, useState } from 'react';
import type { WxgfAsset } from './registry';
import { clampWxgfSize, WXGF_STICKER_DEFAULT, WXGF_STICKER_MAX, WXGF_STICKER_MIN } from './registry';

/**
 * WXGF 表情渲染器。
 *
 * - 静态资源直接显示官方解码 PNG；
 * - 动态资源在面板/聊天预览中用 canvas 按元数据间隔播放已离线解码的透明 PNG 帧；
 * - 导出或非交互预览用 still 模式，只显示指定帧的静态图，确保 PNG 截图稳定。
 *
 * 浏览器端不解码 HEVC：解码由 Rust/FFmpeg 管线离线完成并缓存到磁盘，
 * 浏览器只加载小尺寸 PNG 帧并在内存中缓存同一资源的图片对象，重复打开面板不重新解码。
 */

const imageCache = new Map<string, Promise<HTMLImageElement>>();

export function loadWxgfImage(url: string): Promise<HTMLImageElement> {
  const existing = imageCache.get(url);
  if (existing) return existing;
  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`无法加载 WXGF 帧图：${url}`));
    img.src = url;
  });
  promise.catch(() => imageCache.delete(url));
  imageCache.set(url, promise);
  return promise;
}

export function getWxgfCacheStats(): { cachedImages: number } {
  return { cachedImages: imageCache.size };
}

/** 仅预加载某资源的全部解码帧，不触发任何解码或网络依赖。 */
export async function preloadWxgfAsset(asset: Pick<WxgfAsset, 'frameUrls'>): Promise<void> {
  await Promise.all(asset.frameUrls.map((url) => loadWxgfImage(url)));
}

interface WxgfEmojiProps {
  asset: WxgfAsset;
  /** CSS 像素显示边长；默认 120px 表情消息尺寸。 */
  size?: number;
  /** 允许的最小显示尺寸：独立表情 64px，文字行内表情可小到 16px。 */
  minSize?: number;
  /** 导出/静态预览：动态资源显示 exportFrame 指定帧而不播放。 */
  still?: boolean;
  exportFrame?: number;
  /** 交互预览的循环起始帧（不改变帧间隔序列）。 */
  startFrame?: number;
  className?: string;
  title?: string;
}

export const WxgfEmoji = memo(function WxgfEmoji({
  asset,
  size = 120,
  minSize = WXGF_STICKER_MIN,
  still = false,
  exportFrame = 0,
  startFrame = 0,
  className = '',
  title,
}: WxgfEmojiProps) {
  const animated = asset.kind === 'animated' && !still;
  const safeSize = clampWxgfSize(size, minSize, WXGF_STICKER_MAX, WXGF_STICKER_DEFAULT);
  const frameIndex = Math.max(0, Math.min(asset.frames.length - 1, Math.round(exportFrame)));
  const start = asset.frames.length
    ? ((Math.round(startFrame) % asset.frames.length) + asset.frames.length) % asset.frames.length
    : 0;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [asset.id]);

  useEffect(() => {
    if (!animated || failed) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setFailed(true);
      return;
    }
    let alive = true;
    let raf = 0;
    const dpr = Math.min(2, Math.max(1.5, typeof window === 'undefined' ? 2 : window.devicePixelRatio || 1));
    const backing = Math.round(safeSize * dpr);
    canvas.width = backing;
    canvas.height = backing;
    const delays = asset.frameDelaysMs;
    const total = Math.max(1, delays.reduce((sum, value) => sum + Math.max(1, value), 0));
    let started = 0;
    let previous = -1;
    let drawIndex = 0;

    const paint = (img: HTMLImageElement) => {
      ctx.clearRect(0, 0, backing, backing);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, backing, backing);
      canvas.dataset.ready = 'true';
    };

    Promise.all(asset.frameUrls.map((url) => loadWxgfImage(url)))
      .then((images) => {
        if (!alive) return;
        paint(images[start] ?? images[0]);
        const tick = (now: number) => {
          if (!alive) return;
          if (!started) started = now;
          const elapsed = (now - started) % total;
          let cursor = 0;
          let next = delays.length - 1;
          for (let i = 0; i < delays.length; i += 1) {
            cursor += Math.max(1, delays[i]);
            if (elapsed < cursor) {
              next = i;
              break;
            }
          }
          if (next !== previous) {
            drawIndex = (next + start) % images.length;
            previous = next;
            paint(images[drawIndex] ?? images[0]);
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [animated, failed, asset.id, asset.frameUrls, asset.frameDelaysMs, safeSize, start]);

  const label = title ?? `表情：${asset.name}`;

  if (animated) {
    if (failed) {
      return (
        <span
          className={`wxgf-fallback ${className}`}
          style={{ width: safeSize, height: safeSize }}
          role="img"
          aria-label={`${label}（动画资源加载失败）`}
          title="动画帧加载失败，请重新选择"
        >
          表情
        </span>
      );
    }
    return (
      <canvas
        ref={canvasRef}
        className={`wxgf-emoji wxgf-emoji-animated ${className}`}
        style={{ width: safeSize, height: safeSize }}
        width={Math.round(safeSize * 2)}
        height={Math.round(safeSize * 2)}
        role="img"
        aria-label={`${label}，动态表情 ${asset.frames.length} 帧，${Math.round(asset.durationMs)} 毫秒循环`}
        title={title}
        data-wxgf-id={asset.id}
        data-wxgf-frame-count={asset.frames.length}
      />
    );
  }

  const src = asset.kind === 'animated' ? asset.frameUrls[frameIndex] ?? asset.staticUrl : asset.staticUrl;
  return (
    <img
      className={`wxgf-emoji ${className}`}
      src={src}
      width={safeSize}
      height={safeSize}
      alt={label}
      title={title}
      loading={still ? 'eager' : 'lazy'}
      decoding="async"
      draggable={false}
      data-wxgf-id={asset.id}
      onError={() => setFailed(true)}
      style={{
        width: safeSize,
        height: safeSize,
        objectFit: 'contain',
        display: 'inline-block',
        verticalAlign: 'middle',
        ...(failed ? { visibility: 'hidden' } : null),
      }}
    />
  );
});
