import { MAX_EXPORT_WIDTH, MIN_EXPORT_WIDTH } from './types';

export const LOGICAL_PHONE_WIDTH = 390;
export const LOGICAL_PHONE_HEIGHT = 844;
export const MAX_PIXEL_DIMENSION = 24000;
export const MAX_PIXEL_AREA = 90_000_000;

export interface ExportPlan {
  width: number;
  height: number;
  logicalHeight: number;
  pixelRatio: number;
}

export interface PngDimensions {
  width: number;
  height: number;
}

/** Validates requested PNG dimensions before any GPU/memory-heavy rendering. */
export function planPngExport(logicalHeight: number, exportWidth: number): ExportPlan {
  if (!Number.isFinite(logicalHeight) || logicalHeight < LOGICAL_PHONE_HEIGHT) {
    throw new Error('聊天预览高度无效，无法导出');
  }
  if (!Number.isInteger(exportWidth) || exportWidth < MIN_EXPORT_WIDTH || exportWidth > MAX_EXPORT_WIDTH) {
    throw new Error(`导出宽度应为 ${MIN_EXPORT_WIDTH}–${MAX_EXPORT_WIDTH} 的整数`);
  }
  const roundedLogical = Math.ceil(logicalHeight);
  const width = exportWidth;
  const height = Math.round((roundedLogical * width) / LOGICAL_PHONE_WIDTH);
  if (width > MAX_PIXEL_DIMENSION || height > MAX_PIXEL_DIMENSION || width * height > MAX_PIXEL_AREA) {
    throw new Error(
      `导出尺寸 ${width} × ${height} px 超出安全上限（单边 ≤ ${MAX_PIXEL_DIMENSION}px，总面积 ≤ ${MAX_PIXEL_AREA / 1_000_000}MP）。请降低导出宽度或减少消息数量后重试。`,
    );
  }
  return { width, height, logicalHeight: roundedLogical, pixelRatio: width / LOGICAL_PHONE_WIDTH };
}

/** Reads a PNG signature and IHDR dimensions; throws on truncated/non-PNG data. */
export function readPngDimensions(bytes: Uint8Array): PngDimensions {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 24) throw new Error('PNG 数据不完整');
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[i] !== signature[i]) throw new Error('导出结果不是有效的 PNG 图片');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunkType = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
  if (chunkType !== 'IHDR') throw new Error('PNG 缺少 IHDR 头');
  return { width: view.getUint32(16, false), height: view.getUint32(20, false) };
}

export function pngFileName(projectName: string): string {
  const safe = projectName.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim() || '微信聊天';
  return `${safe}.png`;
}

export function projectFileName(projectName: string): string {
  const safe = projectName.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim().slice(0, 60) || '未命名聊天';
  return `${safe}.wxchat`;
}
