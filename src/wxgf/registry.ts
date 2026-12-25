/**
 * Unified WXGF emoji registry for the studio.
 * The JSON catalog is produced by scripts/sync_wxgf_assets.py from the local
 * wechat-emoji-library. Both the picker and the chat consume this one index.
 */
import rawCatalog from './catalog.json';

export type WxgfSource = 'apk-wxgf' | 'ios-expression' | 'wxgf-sample';
export type WxgfKind = 'static' | 'animated';

export interface WxgfCategory {
  id: string;
  label: string;
  longLabel: string;
  icon: string;
  tone: string;
  count: number;
}

export interface WxgfAsset {
  id: string;
  source: WxgfSource;
  sourceLabel: string;
  kind: WxgfKind;
  format: string;
  name: string;
  nameEn: string;
  token: string;
  categoryId: string;
  categoryLabel: string;
  keywords: string[];
  width: number;
  height: number;
  staticFile: string;
  staticUrl: string;
  frames: string[];
  frameUrls: string[];
  frameDelaysMs: number[];
  durationMs: number;
  timingAssumed?: boolean;
  timingNote?: string;
  isChatEmoji: boolean;
  isAnimated: boolean;
  duplicateOf: string | null;
  group: string;
  sourceFile: string;
  rawBytes: number;
  note: string;
}

interface RawCatalog {
  schemaVersion: number;
  generatedAt: string;
  sourceLibrary: { name?: string; version?: string; [key: string]: unknown } | string;
  counts: { total: number; apkWxgf: number; iosExpression: number; wxgfSample: number; static: number; animated: number };
  sources: { id: WxgfSource; label: string; description: string }[];
  categories: WxgfCategory[];
  assets: Omit<WxgfAsset, 'staticUrl' | 'frameUrls'>[];
}

const raw = rawCatalog as unknown as RawCatalog;
const BASE = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`;
export const WXGF_DEFAULT_FRAME_MS = 20;

function assetUrl(file: string): string {
  const clean = file.replace(/^\.?\//, '');
  return `${BASE}wxgf/${clean}`;
}

export const WXGF_CATALOG = raw;
export const WXGF_CATEGORIES: WxgfCategory[] = raw.categories;
export const WXGF_CATEGORY_BY_ID = new Map(WXGF_CATEGORIES.map((c) => [c.id, c]));
export const WXGF_SOURCES = raw.sources;

export const WXGF_EMOJI_ASSETS: WxgfAsset[] = raw.assets.map((item) => ({
  ...item,
  staticUrl: assetUrl(item.staticFile),
  frameUrls: item.frames.map(assetUrl),
}));
export const WXGF_EMOJI_BY_ID = new Map(WXGF_EMOJI_ASSETS.map((a) => [a.id, a]));
export const WXGF_APK_ASSETS = WXGF_EMOJI_ASSETS.filter((a) => a.source === 'apk-wxgf');
export const WXGF_IOS_ASSETS = WXGF_EMOJI_ASSETS.filter((a) => a.source === 'ios-expression');
export const WXGF_ANIMATED_ASSETS = WXGF_EMOJI_ASSETS.filter((a) => a.kind === 'animated');
/** 148 unique chat-emoji pixels for panels where two identical copies are noise. */
export const WXGF_DEDUPED_CHAT_ASSETS = WXGF_EMOJI_ASSETS.filter(
  (a) => (a.isChatEmoji && !a.duplicateOf) || a.source === 'wxgf-sample',
);

export const WXGF_STATS = {
  total: WXGF_EMOJI_ASSETS.length,
  apk: WXGF_APK_ASSETS.length,
  ios: WXGF_IOS_ASSETS.length,
  animated: WXGF_ANIMATED_ASSETS.length,
  uniqueChat: WXGF_DEDUPED_CHAT_ASSETS.filter((a) => a.isChatEmoji).length,
};

export type WxgfFilter = 'all' | 'chat' | 'animated' | 'recent' | 'favorites';

export interface WxgfSearchContext {
  filter?: WxgfFilter;
  categoryId?: string;
  source?: WxgfSource | 'all';
  recentIds?: string[];
  favoriteIds?: string[];
}

export function searchWxgfEmoji(query: string, ctx: WxgfSearchContext = {}): WxgfAsset[] {
  const q = query.trim().toLowerCase();
  const { filter = 'all', categoryId = 'all', source = 'all', recentIds = [], favoriteIds = [] } = ctx;
  let list: WxgfAsset[];
  if (filter === 'recent') {
    list = recentIds.map((id) => WXGF_EMOJI_BY_ID.get(id)).filter((a): a is WxgfAsset => !!a);
  } else if (filter === 'favorites') {
    list = favoriteIds.map((id) => WXGF_EMOJI_BY_ID.get(id)).filter((a): a is WxgfAsset => !!a);
  } else {
    // One canonical entry per artwork while browsing. Once the user types a
    // query, search the full index so a hidden duplicate can still be found
    // by its own ID or file name.
    list = q ? [...WXGF_EMOJI_ASSETS] : [...WXGF_DEDUPED_CHAT_ASSETS];
  }
  if (filter === 'animated') return q ? list.filter((a) => a.isAnimated) : WXGF_ANIMATED_ASSETS.slice();
  if (filter === 'chat') list = list.filter((a) => a.isChatEmoji);
  if (categoryId !== 'all') list = list.filter((a) => a.categoryId === categoryId);
  if (source !== 'all') list = list.filter((a) => a.source === source);
  if (!q) return list;
  const terms = q.split(/\s+/).filter(Boolean);
  return list.filter((a) => {
    const hay = [a.id, a.name, a.nameEn, a.token, a.categoryId, a.categoryLabel, a.group, a.source, a.sourceLabel, a.format, a.duplicateOf ?? '', ...a.keywords]
      .join(' ')
      .toLowerCase();
    return terms.every((term) => hay.includes(term));
  });
}

export function resolveWxgfAsset(id: string | undefined | null): WxgfAsset | undefined {
  if (!id) return undefined;
  return WXGF_EMOJI_BY_ID.get(id);
}

export function formatMs(ms: number): string {
  if (!ms) return '—';
  return ms >= 1000 ? `${(ms / 1000).toFixed(ms % 1000 === 0 ? 0 : 1)} s` : `${ms} ms`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

/* ── Inline mixed text ↔ WXGF tokens ─────────────────────────────── */

export const WXGF_INLINE_MIN = 16;
export const WXGF_INLINE_MAX = 48;
export const WXGF_STICKER_MIN = 64;
export const WXGF_STICKER_MAX = 240;
export const WXGF_STICKER_DEFAULT = 120;
export const WXGF_INLINE_DEFAULT = 28;

export function clampWxgfSize(value: number, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

export function makeWxgfInlineToken(id: string, size = WXGF_INLINE_DEFAULT): string {
  return `{{wxgf:${id}:${clampWxgfSize(size, WXGF_INLINE_MIN, WXGF_INLINE_MAX, WXGF_INLINE_DEFAULT)}}}`;
}

export type WxgfTextSegment =
  | { type: 'text'; text: string }
  | { type: 'wxgf'; asset: WxgfAsset; size: number; raw: string };

const INLINE_RE = /\{\{wxgf:([a-z0-9-]+)(?::(\d+))?\}\}/gi;

/** Splits composer text into plain runs and validated WXGF inline images. */
export function parseInlineWxgf(text: string, fallbackSize = WXGF_INLINE_DEFAULT): WxgfTextSegment[] {
  const out: WxgfTextSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE_RE)) {
    const index = match.index ?? 0;
    if (index > last) out.push({ type: 'text', text: text.slice(last, index) });
    const asset = WXGF_EMOJI_BY_ID.get(match[1].toLowerCase());
    if (asset) {
      const size = clampWxgfSize(Number(match[2] ?? fallbackSize), WXGF_INLINE_MIN, WXGF_INLINE_MAX, WXGF_INLINE_DEFAULT);
      out.push({ type: 'wxgf', asset, size, raw: match[0] });
    } else {
      out.push({ type: 'text', text: match[0] });
    }
    last = index + match[0].length;
  }
  if (last < text.length) out.push({ type: 'text', text: text.slice(last) });
  return out;
}

export function stripWxgfTokens(text: string): string {
  return text.replace(INLINE_RE, '[微信表情]');
}

export function countWxgfTokens(text: string): number {
  return [...text.matchAll(INLINE_RE)].filter((m) => WXGF_EMOJI_BY_ID.has(m[1].toLowerCase())).length;
}
