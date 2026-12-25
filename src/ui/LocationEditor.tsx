import { useEffect, useRef, useState, type ChangeEvent, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import type { CropRect, LocationData } from '../model/types';
import { IMAGE_RULES, formatBytes, imageAspect, readImageFile } from '../model/files';
import {
  MAP_ASPECT,
  clamp,
  computeBaseCrop,
  panCrop,
  zoomCrop,
  zoomFromCrop,
} from '../model/locationMap';
import { Modal } from './Modal';
import { ImageIcon, MapPinGlyph, RotateCcw, Target } from './icons';
import type { Notify } from './notifier';

interface MapCropState {
  image: string;
  base: CropRect;
  crop: CropRect;
  zoom: number;
  markerX: number;
  markerY: number;
}

interface DragState {
  mode: 'pan' | 'marker';
  pointerId: number;
  startX: number;
  startY: number;
  startCrop: CropRect;
}

export interface LocationEditorProps {
  location: LocationData;
  onChange: (patch: Partial<LocationData>) => void;
  notify: Notify;
}

function cropContentStyle(crop: CropRect): CSSProperties {
  return {
    width: `${100 / crop.width}%`,
    height: `${100 / crop.height}%`,
    left: `${(-crop.x * 100) / crop.width}%`,
    top: `${(-crop.y * 100) / crop.height}%`,
  };
}

/**
 * Location card editor: text fields, local map upload, zoom, drag-to-pan
 * cropping and a draggable marker. The crop math is the same code path used
 * by the phone preview so what you frame here is what gets rendered/exported.
 */
export function LocationEditor({ location, onChange, notify }: LocationEditorProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [aspect, setAspect] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [cropState, setCropState] = useState<MapCropState | null>(null);
  const [imageError, setImageError] = useState("");

  useEffect(() => {
    if (!location.mapImage) {
      setAspect(null);
      setImageError("");
    }
  }, [location.mapImage]);

  const uploadMap = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    setUploading(true);
    setImageError("");
    try {
      const image = await readImageFile(file, 'map');
      const naturalAspect = await imageAspect(image);
      const base = computeBaseCrop(naturalAspect);
      setCropState({
        image,
        base,
        crop: base,
        zoom: 1,
        markerX: location.markerX,
        markerY: location.markerY,
      });
    } catch (error) {
      notify('error', `地图截图读取失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setUploading(false);
    }
  };

  const openCropper = async () => {
    if (!location.mapImage) return;
    try {
      const naturalAspect = aspect ?? (await imageAspect(location.mapImage));
      const base = computeBaseCrop(naturalAspect);
      const zoom = zoomFromCrop(base, location.crop);
      const fitted = zoomCrop(base, location.crop, zoom);
      setCropState({
        image: location.mapImage,
        base,
        crop: fitted.crop,
        zoom: fitted.zoom,
        markerX: clamp(location.markerX, 0, 1),
        markerY: clamp(location.markerY, 0, 1),
      });
    } catch (error) {
      notify('error', `地图图片无法加载，请重新上传：${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const applyZoomInMain = (value: number) => {
    if (!location.mapImage || aspect === null) return;
    const base = computeBaseCrop(aspect);
    const result = zoomCrop(base, location.crop, value);
    onChange({ crop: result.crop, zoom: result.zoom });
  };

  const currentZoom = location.mapImage && aspect !== null
    ? zoomFromCrop(computeBaseCrop(aspect), location.crop)
    : location.zoom;

  return (
    <div className="location-editor" data-testid="location-editor">
      <div className="editor-section">
        <div className="section-title"><span>地点信息</span><span className="section-step">01</span></div>
        <label className="field-label" htmlFor="loc-name">地点名称</label>
        <input
          id="loc-name"
          className="text-input"
          value={location.name}
          maxLength={60}
          placeholder="例如：江畔晚风观景台"
          onChange={(event) => onChange({ name: event.target.value })}
          onBlur={() => {
            if (!location.name.trim()) onChange({ name: '未命名地点' });
          }}
          data-testid="loc-name"
        />
        <label className="field-label" htmlFor="loc-address">详细地址</label>
        <input
          id="loc-address"
          className="text-input"
          value={location.address}
          maxLength={160}
          placeholder="例如：滨江路 88 号 · 江畔公园东门"
          onChange={(event) => onChange({ address: event.target.value })}
          data-testid="loc-address"
        />
        <p className="field-hint">地址可留空；留空时卡片只显示地点名称，和微信位置卡片一致。</p>
      </div>

      <div className="editor-section">
        <div className="section-title"><span>地图与裁剪</span><span className="section-step">02</span></div>
        <div className={`map-status-card${location.mapImage ? ' has-map' : ''}`}>
          <div className="map-status-icon">
            {location.mapImage ? <MapPinGlyph size={22} /> : <ImageIcon size={20} />}
          </div>
          <div className="map-status-copy">
            <strong>{location.mapImage ? '已使用本地地图截图' : '示意地图模式'}</strong>
            <span>
              {location.mapImage
                ? `缩放 ${currentZoom.toFixed(1)}× · 图钉位置 ${Math.round(location.markerX * 100)}% / ${Math.round(location.markerY * 100)}%`
                : '未上传地图时显示内置矢量示意图，可随时更换为本地截图。'}
            </span>
          </div>
        </div>
        {imageError && <p className="inline-error" role="alert">{imageError}</p>}
        {location.mapImage && (
          <img
            className="aspect-probe"
            src={location.mapImage}
            alt=""
            aria-hidden="true"
            onLoad={(event) => {
              const element = event.currentTarget;
              setAspect(element.naturalWidth / element.naturalHeight);
              setImageError('');
            }}
            onError={() => {
              setAspect(null);
              setImageError('地图图片解码失败，请移除后重新上传 PNG / JPG / WebP 图片。');
            }}
          />
        )}
        <div className="button-row">
          <button
            type="button"
            className="btn btn-soft btn-sm"
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            data-testid="upload-map"
          >
            <ImageIcon size={14} /> {uploading ? '读取中…' : location.mapImage ? '更换截图' : '上传地图截图'}
          </button>
          {location.mapImage && (
            <>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={openCropper}
                disabled={uploading || Boolean(imageError)}
                data-testid="open-map-cropper"
              >
                <Target size={14} /> 裁剪与标记
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  onChange({ mapImage: null, crop: { x: 0, y: 0, width: 1, height: 1 }, zoom: 1 });
                  notify('info', '已移除地图截图，恢复为示意地图');
                }}
              >
                移除地图
              </button>
            </>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept={IMAGE_RULES.map.accept}
          className="file-input-hidden"
          onChange={uploadMap}
          data-testid="map-file-input"
          aria-label="选择地图截图"
        />
        <p className="field-hint">PNG / JPG / WebP，最大 {formatBytes(IMAGE_RULES.map.maxBytes)}。图片只在本机读取，不上传到任何地图或云端服务。</p>
      </div>

      <div className="editor-section">
        <div className="section-title"><span>图钉标注</span><span className="section-step">03</span></div>
        <label className="field-label" htmlFor="loc-marker-label">地图上的位置名称</label>
        <input
          id="loc-marker-label"
          className="text-input"
          value={location.markerLabel}
          maxLength={40}
          placeholder="留空则跟随地点名称"
          onChange={(event) => onChange({ markerLabel: event.target.value })}
          data-testid="loc-marker-label"
        />
        <div className="range-field">
          <div className="range-label-row">
            <label htmlFor="loc-marker-x">图钉水平位置</label>
            <span>{Math.round(location.markerX * 100)}%</span>
          </div>
          <input
            id="loc-marker-x"
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(location.markerX * 100)}
            onChange={(event) => onChange({ markerX: Number(event.target.value) / 100 })}
            data-testid="loc-marker-x"
          />
        </div>
        <div className="range-field">
          <div className="range-label-row">
            <label htmlFor="loc-marker-y">图钉垂直位置</label>
            <span>{Math.round(location.markerY * 100)}%</span>
          </div>
          <input
            id="loc-marker-y"
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(location.markerY * 100)}
            onChange={(event) => onChange({ markerY: Number(event.target.value) / 100 })}
            data-testid="loc-marker-y"
          />
        </div>
        {location.mapImage && (
          <div className="range-field">
            <div className="range-label-row">
              <label htmlFor="loc-zoom">地图缩放</label>
              <span>{currentZoom.toFixed(1)}×</span>
            </div>
            <input
              id="loc-zoom"
              type="range"
              min={1}
              max={4}
              step={0.05}
              value={currentZoom}
              disabled={aspect === null}
              onChange={(event) => applyZoomInMain(Number(event.target.value))}
              data-testid="loc-zoom"
            />
            <p className="field-hint">缩放范围为 1×–4×，以当前取景中心为基准；也可进入「裁剪与标记」直接拖动地图。</p>
          </div>
        )}
        <p className="field-hint">中央预览会实时反映图钉与名称的位置；卡片的文字、裁剪和标记都保存在项目文件内。</p>
      </div>

      {cropState && (
        <MapCropModal
          initial={cropState}
          markerLabel={location.markerLabel.trim() || location.name.trim() || '位置'}
          onCancel={() => setCropState(null)}
          onApply={(result) => {
            onChange({
              mapImage: result.image,
              crop: result.crop,
              zoom: result.zoom,
              markerX: result.markerX,
              markerY: result.markerY,
            });
            setCropState(null);
            notify('ok', '地图取景与标记位置已更新');
          }}
        />
      )}
    </div>
  );
}

function MapCropModal({
  initial,
  markerLabel,
  onCancel,
  onApply,
}: {
  initial: MapCropState;
  markerLabel: string;
  onCancel: () => void;
  onApply: (next: MapCropState) => void;
}) {
  const [state, setState] = useState<MapCropState>(initial);
  const viewportRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);

  const updateZoom = (value: number) => {
    setState((prev) => {
      const next = zoomCrop(prev.base, prev.crop, value);
      return { ...prev, crop: next.crop, zoom: next.zoom };
    });
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const viewport = viewportRef.current;
    if (!viewport) return;
    const target = event.target as Element;
    const onMarker = Boolean(target.closest('[data-marker-handle]'));
    dragRef.current = {
      mode: onMarker ? 'marker' : 'pan',
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startCrop: state.crop,
    };
    try {
      viewport.setPointerCapture(event.pointerId);
    } catch {
      /* pointer capture is a progressive enhancement */
    }
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const viewport = viewportRef.current;
    if (!drag || !viewport || drag.pointerId !== event.pointerId) return;
    const rect = viewport.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    if (drag.mode === 'marker') {
      const markerX = clamp((event.clientX - rect.left) / rect.width, 0, 1);
      const markerY = clamp((event.clientY - rect.top) / rect.height, 0, 1);
      setState((prev) => ({ ...prev, markerX, markerY }));
    } else {
      const dx = (event.clientX - drag.startX) / rect.width;
      const dy = (event.clientY - drag.startY) / rect.height;
      const crop = panCrop(drag.startCrop, dx, dy);
      setState((prev) => ({ ...prev, crop }));
    }
  };

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag && drag.pointerId === event.pointerId) {
      dragRef.current = null;
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        /* ignore */
      }
    }
  };

  const labelAlign = state.markerX < 0.24 ? 'is-left' : state.markerX > 0.76 ? 'is-right' : '';
  const labelBelow = state.markerY < 0.3;

  return (
    <Modal
      title="裁剪地图与标记位置"
      subtitle="拖动地图调整取景范围，拖动绿色图钉设置标记位置。点「应用地图」后写入这条位置消息。"
      width="md"
      onClose={onCancel}
      testId="map-crop-modal"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onCancel}>取消</button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onApply(state)}
            data-testid="apply-map-crop"
          >
            应用地图
          </button>
        </>
      }
    >
      <div className="map-crop-editor">
        <div
          ref={viewportRef}
          className="map-crop-viewport"
          data-testid="map-crop-viewport"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onDoubleClick={(event) => {
            const viewport = viewportRef.current;
            if (!viewport) return;
            const rect = viewport.getBoundingClientRect();
            setState((prev) => ({
              ...prev,
              markerX: clamp((event.clientX - rect.left) / rect.width, 0, 1),
              markerY: clamp((event.clientY - rect.top) / rect.height, 0, 1),
            }));
          }}
        >
          <div className="map-crop-content" style={cropContentStyle(state.crop)}>
            <img src={state.image} alt="地图裁剪预览" draggable={false} />
          </div>
          <div
            className="map-editor-marker"
            style={{ left: `${state.markerX * 100}%`, top: `${state.markerY * 100}%` }}
          >
            <span className={`map-editor-marker-label ${labelAlign}${labelBelow ? ' is-below' : ''}`}>
              {markerLabel}
            </span>
            <span
              className="map-editor-pin"
              data-marker-handle
              role="slider"
              aria-label="地图标记位置"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(state.markerX * 100)}
              tabIndex={0}
              onKeyDown={(event) => {
                const step = event.shiftKey ? 0.1 : 0.02;
                let dx = 0;
                let dy = 0;
                if (event.key === 'ArrowLeft') dx = -step;
                else if (event.key === 'ArrowRight') dx = step;
                else if (event.key === 'ArrowUp') dy = -step;
                else if (event.key === 'ArrowDown') dy = step;
                else return;
                event.preventDefault();
                setState((prev) => ({
                  ...prev,
                  markerX: clamp(prev.markerX + dx, 0, 1),
                  markerY: clamp(prev.markerY + dy, 0, 1),
                }));
              }}
            >
              <MapPinGlyph size={36} />
            </span>
          </div>
          <span className="map-viewport-hint">按住拖动取景 · 双击放置图钉</span>
        </div>

        <div className="map-crop-controls">
          <div className="range-field">
            <div className="range-label-row">
              <label htmlFor="crop-zoom">缩放</label>
              <span>{state.zoom.toFixed(2)}×</span>
            </div>
            <input
              id="crop-zoom"
              type="range"
              min={1}
              max={4}
              step={0.02}
              value={state.zoom}
              onChange={(event) => updateZoom(Number(event.target.value))}
              data-testid="crop-zoom"
            />
          </div>
          <div className="map-crop-actions">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setState((prev) => ({ ...prev, crop: prev.base, zoom: 1 }))}
            >
              <RotateCcw size={14} /> 重置取景
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setState((prev) => ({ ...prev, markerX: 0.5, markerY: 0.5 }))}
            >
              <Target size={14} /> 图钉居中
            </button>
          </div>
          <div className="map-crop-readout">
            <span>取景 X {(state.crop.x * 100).toFixed(1)}% · Y {(state.crop.y * 100).toFixed(1)}%</span>
            <span>图钉 X {Math.round(state.markerX * 100)}% · Y {Math.round(state.markerY * 100)}%</span>
          </div>
        </div>
      </div>
    </Modal>
  );
}
