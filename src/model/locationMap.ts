import type { CropRect, LocationData } from './types';

/** Width / height of the map preview inside the chat location card. */
export const MAP_ASPECT = 246 / 124;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Largest centered crop whose pixel aspect equals MAP_ASPECT.
 * `naturalAspect` is source width / source height. The crop is expressed in
 * normalized source coordinates, so no pixels are copied or resampled.
 */
export function computeBaseCrop(naturalAspect: number): CropRect {
  const aspect = Number.isFinite(naturalAspect) && naturalAspect > 0 ? naturalAspect : 1;
  let width: number;
  let height: number;
  if (aspect > MAP_ASPECT) {
    width = MAP_ASPECT / aspect;
    height = 1;
  } else {
    width = 1;
    height = aspect / MAP_ASPECT;
  }
  return { x: (1 - width) / 2, y: (1 - height) / 2, width, height };
}

/** Zoom about the current crop center, clamped to the image and to 1×–4×. */
export function zoomCrop(base: CropRect, current: CropRect, zoom: number): { crop: CropRect; zoom: number } {
  const z = clamp(Number.isFinite(zoom) ? zoom : 1, 1, 4);
  const width = base.width / z;
  const height = base.height / z;
  const desiredCenterX = current.x + current.width / 2;
  const desiredCenterY = current.y + current.height / 2;
  const cx = clamp(desiredCenterX, width / 2, 1 - width / 2);
  const cy = clamp(desiredCenterY, height / 2, 1 - height / 2);
  return {
    crop: {
      x: clamp(cx - width / 2, 0, 1 - width),
      y: clamp(cy - height / 2, 0, 1 - height),
      width,
      height,
    },
    zoom: z,
  };
}

/** Recover the zoom slider value from a persisted crop rectangle. */
export function zoomFromCrop(base: CropRect, crop: CropRect): number {
  if (!Number.isFinite(crop.width) || crop.width <= 0) return 1;
  return clamp(base.width / crop.width, 1, 4);
}

/** Move the crop window by a delta in viewport fractions (positive = drag right/down). */
export function panCrop(start: CropRect, dxViewport: number, dyViewport: number): CropRect {
  const x = clamp(start.x - dxViewport * start.width, 0, 1 - start.width);
  const y = clamp(start.y - dyViewport * start.height, 0, 1 - start.height);
  return { ...start, x, y };
}

export function initialUploadedLocation(location: LocationData, naturalAspect: number): LocationData {
  return {
    ...location,
    mapImage: location.mapImage,
    crop: computeBaseCrop(naturalAspect),
    zoom: 1,
    markerX: clamp(location.markerX, 0, 1),
    markerY: clamp(location.markerY, 0, 1),
  };
}

export function formatMoney(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  return safe.toFixed(2);
}

/** Strict money parser for a text field; returns null for invalid / out-of-range input. */
export function parseMoneyInput(raw: string): number | null {
  const value = raw.trim();
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(value)) return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0.01 || n > 200000) return null;
  return Math.round(n * 100) / 100;
}
