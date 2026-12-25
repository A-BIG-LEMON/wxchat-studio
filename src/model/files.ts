import { LIMITS } from './types';
import type { Project, StickerFormat } from './types';

export type ImageUploadKind = 'image' | 'gif' | 'sticker' | 'avatar' | 'background' | 'map';

interface UploadRule {
  label: string;
  allowed: readonly SupportedMime[];
  accept: string;
  maxBytes: number;
  formats: readonly StickerFormat[];
}

type SupportedMime = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';

const MIME_EXTENSION: Record<string, SupportedMime> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

export const IMAGE_RULES: Record<ImageUploadKind, UploadRule> = {
  image: {
    label: '聊天图片',
    allowed: ['image/png', 'image/jpeg', 'image/webp'],
    accept: 'image/png,image/jpeg,image/webp',
    maxBytes: 10 * 1024 * 1024,
    formats: ['png', 'jpeg', 'webp'],
  },
  gif: {
    label: 'GIF 动图',
    allowed: ['image/gif'],
    accept: 'image/gif',
    maxBytes: 5 * 1024 * 1024,
    formats: ['gif'],
  },
  sticker: {
    label: '表情贴图',
    allowed: ['image/png', 'image/gif', 'image/webp'],
    accept: 'image/png,image/gif,image/webp',
    maxBytes: 4 * 1024 * 1024,
    formats: ['png', 'gif', 'webp'],
  },
  avatar: {
    label: '头像',
    allowed: ['image/png', 'image/jpeg', 'image/webp'],
    accept: 'image/png,image/jpeg,image/webp',
    maxBytes: 3 * 1024 * 1024,
    formats: ['png', 'jpeg', 'webp'],
  },
  background: {
    label: '聊天背景',
    allowed: ['image/png', 'image/jpeg', 'image/webp'],
    accept: 'image/png,image/jpeg,image/webp',
    maxBytes: 8 * 1024 * 1024,
    formats: ['png', 'jpeg', 'webp'],
  },
  map: {
    label: '地图截图',
    allowed: ['image/png', 'image/jpeg', 'image/webp'],
    accept: 'image/png,image/jpeg,image/webp',
    maxBytes: 10 * 1024 * 1024,
    formats: ['png', 'jpeg', 'webp'],
  },
};

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

/** UTF-8 size of the project as it will be written to disk / sent over IPC. */
export function projectSerializedBytes(project: Project): number {
  return new TextEncoder().encode(JSON.stringify(project)).byteLength;
}

export function projectBudgetError(nextBytes: number): string {
  return `项目容量不足：保存后约 ${formatBytes(nextBytes)}，超过 ${formatBytes(LIMITS.maxProjectBytes)} 上限。请先删除部分大图、背景或表情素材再试。`;
}

export function inferImageMime(file: Pick<File, 'type' | 'name'>): SupportedMime | null {
  const declared = (file.type || '').toLowerCase();
  if (declared === 'image/jpg') return 'image/jpeg';
  if (declared === 'image/png' || declared === 'image/jpeg' || declared === 'image/webp' || declared === 'image/gif') {
    return declared;
  }
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return MIME_EXTENSION[ext] ?? null;
}

export function bytesToBase64(bytes: Uint8Array): string {
  const chunk = 0x8000;
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    const slice = bytes.subarray(offset, Math.min(offset + chunk, bytes.length));
    let part = '';
    for (let i = 0; i < slice.length; i += 1) part += String.fromCharCode(slice[i]);
    binary += part;
  }
  return btoa(binary);
}

/**
 * Reads a user-selected local image into an embedded raster data URL.
 * Rejects wrong formats, oversize files and empty files with actionable text.
 */
export async function readImageFile(file: File, kind: ImageUploadKind): Promise<string> {
  const rule = IMAGE_RULES[kind];
  const mime = inferImageMime(file);
  if (!mime || !rule.allowed.includes(mime)) {
    throw new Error(`${rule.label}仅支持 ${rule.formats.map((f) => f.toUpperCase()).join(' / ')} 格式`);
  }
  if (file.size <= 0) throw new Error(`${rule.label}文件为空，请重新选择`);
  if (file.size > rule.maxBytes) {
    throw new Error(`${rule.label}文件 ${formatBytes(file.size)}，超过 ${formatBytes(rule.maxBytes)} 上限`);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length === 0) throw new Error(`${rule.label}文件为空，请重新选择`);
  return `data:${mime};base64,${bytesToBase64(bytes)}`;
}

export function stickerFormatFromMime(mime: SupportedMime): StickerFormat {
  switch (mime) {
    case 'image/gif':
      return 'gif';
    case 'image/webp':
      return 'webp';
    default:
      return 'png';
  }
}

export function stickerMimeFromDataUrl(dataUrl: string): SupportedMime | null {
  const match = /^data:(image\/(?:png|jpeg|webp|gif));base64,/.exec(dataUrl);
  if (!match) return null;
  return match[1] as SupportedMime;
}

export function nameFromFile(fileName: string, fallback = '未命名素材'): string {
  const withoutExtension = fileName.replace(/\.[^.]+$/, '').trim();
  return (withoutExtension || fallback).slice(0, 40);
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('图片解码失败，请更换文件'));
    image.src = src;
  });
}

export async function imageAspect(dataUrl: string): Promise<number> {
  const image = await loadImageElement(dataUrl);
  if (!image.naturalWidth || !image.naturalHeight) throw new Error('图片尺寸无效');
  return image.naturalWidth / image.naturalHeight;
}

export async function validateStickerImage(dataUrl: string, name: string): Promise<{
  dataUrl: string;
  format: StickerFormat;
  width: number;
  height: number;
  name: string;
}> {
  const mime = stickerMimeFromDataUrl(dataUrl);
  if (!mime || mime === 'image/jpeg') throw new Error(`“${name}”不是 PNG / GIF / WebP 图片`);
  const image = await loadImageElement(dataUrl);
  if (!image.naturalWidth || !image.naturalHeight) throw new Error(`“${name}”图片尺寸无效`);
  return {
    dataUrl,
    format: stickerFormatFromMime(mime),
    width: image.naturalWidth,
    height: image.naturalHeight,
    name: nameFromFile(name, '表情'),
  };
}
