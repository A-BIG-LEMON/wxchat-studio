import { toBlob } from 'html-to-image';
import { LOGICAL_PHONE_WIDTH, planPngExport, readPngDimensions } from './exportGeometry';
import type { PngDimensions } from './exportGeometry';

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 16);
  });
}

async function waitForImages(root: HTMLElement): Promise<void> {
  const images = Array.from(root.querySelectorAll('img'));
  await Promise.all(
    images.map(async (img) => {
      if (!img.complete || img.naturalWidth === 0) {
        await new Promise<void>((resolve, reject) => {
          const timer = window.setTimeout(() => {
            cleanup();
            reject(new Error('导出失败：有图片加载超时，请重试'));
          }, 15000);
          const onLoad = () => {
            cleanup();
            resolve();
          };
          const onError = () => {
            cleanup();
            reject(new Error('导出失败：有图片未能加载，请检查后重试'));
          };
          const cleanup = () => {
            window.clearTimeout(timer);
            img.removeEventListener('load', onLoad);
            img.removeEventListener('error', onError);
          };
          img.addEventListener('load', onLoad);
          img.addEventListener('error', onError);
        });
      }
      if (img.naturalWidth === 0) throw new Error('导出失败：有图片未能加载，请检查后重试');
    }),
  );
}

/** Wait for fonts, embedded images and two paint frames before rasterizing. */
export async function waitForExportReady(node: HTMLElement): Promise<void> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // System fonts may not expose FontFaceSet in every WebView; rendering still proceeds.
    }
  }
  await waitForImages(node);
  await nextFrame();
  await nextFrame();
}

async function readBlobBytes(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer());
}

/** Convert a PNG Blob to raw base64 for the Tauri command. */
export async function blobToBase64(blob: Blob): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('读取导出图片数据失败'));
      reader.onload = () => {
        const result = String(reader.result ?? '');
        const comma = result.indexOf(',');
        resolve(comma >= 0 ? result.slice(comma + 1) : result);
      };
      reader.readAsDataURL(blob);
    });
  }
  const bytes = await readBlobBytes(blob);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export interface RenderedPng {
  blob: Blob;
  width: number;
  height: number;
  logicalHeight: number;
}

/**
 * Rasterizes the offscreen full-chat PhoneScreen (390px wide, auto height)
 * into an exact-width PNG. The foreground preview shares the same component
 * and styles, so both stay visually identical.
 */
export async function renderChatToPng(node: HTMLElement, exportWidth: number): Promise<RenderedPng> {
  const measured = Math.ceil(node.getBoundingClientRect().height);
  const plan = planPngExport(measured, exportWidth);
  await waitForExportReady(node);

  const blob = await toBlob(node, {
    width: LOGICAL_PHONE_WIDTH,
    height: plan.logicalHeight,
    canvasWidth: LOGICAL_PHONE_WIDTH,
    canvasHeight: plan.logicalHeight,
    pixelRatio: plan.pixelRatio,
    backgroundColor: '#ededed',
    skipFonts: true,
    skipAutoScale: true,
    cacheBust: false,
    style: { width: `${LOGICAL_PHONE_WIDTH}px`, height: `${plan.logicalHeight}px`, margin: '0', transform: 'none' },
  });
  if (!blob) throw new Error('导出失败：浏览器未能生成 PNG，请重试');
  const bytes = await readBlobBytes(blob);
  const dims: PngDimensions = readPngDimensions(bytes);
  if (dims.width !== plan.width) {
    throw new Error(`导出宽度异常：预期 ${plan.width}px，实际 ${dims.width}px`);
  }
  if (dims.height !== plan.height) {
    throw new Error(`导出高度异常：预期 ${plan.height}px，实际 ${dims.height}px`);
  }
  return { blob, width: dims.width, height: dims.height, logicalHeight: plan.logicalHeight };
}
