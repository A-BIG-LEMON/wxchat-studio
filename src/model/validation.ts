import {
  DEFAULT_EXPORT_WIDTH,
  DEFAULT_CATEGORY_ID,
  DEFAULT_FONT_SCALE,
  isEmojiCharacter,
  LIMITS,
  MAX_EXPORT_WIDTH,
  MAX_FONT_SCALE,
  MIN_EXPORT_WIDTH,
  MIN_FONT_SCALE,
  PROJECT_SCHEMA_VERSION,
} from './types';
import type {
  AppearanceConfig,
  AssetLibrary,
  AvatarGender,
  AvatarPool,
  BackgroundPool,
  ChatConfig,
  CropRect,
  ExportRange,
  LibraryImageItem,
  LocationData,
  Message,
  MessageQuote,
  MarkerPosition,
  NetworkType,
  NicknamePool,
  Project,
  RandomAppliedSnapshot,
  RandomHistoryEntry,
  RandomLockKey,
  RandomLocks,
  RandomState,
  RandomTemplate,
  StatusBarConfig,
  StatusDisplayConfig,
  StatusDraft,
  StatusLocks,
  StatusPreset,
  StatusRandomRules,
  Sticker,
  StickerCategory,
  StickerFormat,
  User,
} from './types';
import { BUILTIN_EMOJI_BY_ID } from '../emoji/registry';
import { WXGF_EMOJI_BY_ID } from '../wxgf/registry';
import { cloneBuiltinLibrary } from '../assets/builtinLibrary';

export class ProjectValidationError extends Error {
  readonly path: string;
  constructor(path: string, message: string) {
    super(`${path}：${message}`);
    this.name = 'ProjectValidationError';
    this.path = path;
  }
}

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const MIME_BY_FORMAT: Record<StickerFormat, string> = {
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  jpeg: 'image/jpeg',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function record(value: unknown, path: string): Record<string, unknown> {
  if (!isRecord(value)) throw new ProjectValidationError(path, '应为对象');
  return value;
}

interface StringRules {
  min?: number;
  max: number;
  trimmed?: boolean;
}

function text(value: unknown, path: string, rules: StringRules): string {
  if (typeof value !== 'string') throw new ProjectValidationError(path, '应为文本');
  const min = rules.min ?? 0;
  if (value.length < min) throw new ProjectValidationError(path, `至少需要 ${min} 个字符`);
  if (value.length > rules.max) throw new ProjectValidationError(path, `不能超过 ${rules.max} 个字符`);
  if (CONTROL_CHARS.test(value)) throw new ProjectValidationError(path, '包含不允许的控制字符');
  if (rules.trimmed && value.trim().length === 0) throw new ProjectValidationError(path, '不能为空');
  return value;
}

function boolean(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') throw new ProjectValidationError(path, '应为 true 或 false');
  return value;
}

function integer(value: unknown, path: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new ProjectValidationError(path, `应为 ${min}–${max} 的整数`);
  }
  return value;
}

function finiteNumber(value: unknown, path: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new ProjectValidationError(path, `应为 ${min}–${max} 之间的数字`);
  }
  return value;
}

function choose<T extends string>(value: unknown, path: string, options: readonly T[]): T {
  if (typeof value !== 'string' || !options.includes(value as T)) {
    throw new ProjectValidationError(path, `只能是 ${options.join(' / ')} 之一`);
  }
  return value as T;
}

function isBase64Payload(payload: string): boolean {
  if (payload.length === 0 || payload.length % 4 !== 0) return false;
  let padding = 0;
  for (let i = 0; i < payload.length; i += 1) {
    const code = payload.charCodeAt(i);
    const isAlphaNum =
      (code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
    if (isAlphaNum || code === 43 || code === 47) {
      if (padding > 0) return false;
      continue;
    }
    if (code === 61) {
      padding += 1;
      if (padding > 2 || i < payload.length - 2) return false;
      continue;
    }
    return false;
  }
  return true;
}

/** Validates an embedded raster image data URL; never accepts SVG, HTML or remote URLs. */
function imageDataUrl(value: unknown, path: string, maxChars: number, formats: StickerFormat[]): string {
  if (typeof value !== 'string') throw new ProjectValidationError(path, '应为图片数据');
  if (value.length > maxChars) throw new ProjectValidationError(path, '图片体积超过项目限制');
  let matched: StickerFormat | undefined;
  let payload = '';
  for (const format of formats) {
    const prefix = `data:${MIME_BY_FORMAT[format]};base64,`;
    if (value.startsWith(prefix)) {
      matched = format;
      payload = value.slice(prefix.length);
      break;
    }
  }
  if (!matched) throw new ProjectValidationError(path, '仅支持内嵌的 PNG / JPEG / WebP / GIF 位图');
  if (payload.length === 0 || !isBase64Payload(payload)) {
    throw new ProjectValidationError(path, '图片 base64 数据无效');
  }
  return value;
}

function normalizeMeta(value: unknown): Project['meta'] {
  const meta = record(value, 'meta');
  const createdAt = text(meta.createdAt, 'meta.createdAt', { min: 10, max: 64 });
  const updatedAt = text(meta.updatedAt, 'meta.updatedAt', { min: 10, max: 64 });
  if (!Number.isFinite(Date.parse(createdAt))) throw new ProjectValidationError('meta.createdAt', '不是有效日期');
  if (!Number.isFinite(Date.parse(updatedAt))) throw new ProjectValidationError('meta.updatedAt', '不是有效日期');
  const id = text(meta.id, 'meta.id', { min: 1, max: 100 });
  const name = text(meta.name, 'meta.name', { min: 1, max: 80, trimmed: true });
  return { id, name, createdAt, updatedAt };
}

function normalizeChat(value: unknown): ChatConfig {
  const chat = record(value, 'chat');
  return {
    title: text(chat.title, 'chat.title', { min: 1, max: 60 }),
    unreadCount: integer(chat.unreadCount, 'chat.unreadCount', 0, 9999),
    showUnread: boolean(chat.showUnread, 'chat.showUnread'),
    inputMode: choose(chat.inputMode, 'chat.inputMode', ['voice', 'text'] as const),
    inputText: text(chat.inputText, 'chat.inputText', { max: 100 }),
  };
}

function normalizeAppearance(value: unknown): AppearanceConfig {
  const appearance = record(value, 'appearance');
  const background =
    appearance.background === null
      ? null
        : imageDataUrl(appearance.background, 'appearance.background', LIMITS.maxBackgroundDataUrlChars, [
          'png',
          'jpeg',
          'gif',
          'webp',
        ]);
  return {
    background,
    // Projects exported before the dark-mode / typography update fall back to the original appearance.
    theme:
      appearance.theme === undefined
        ? 'light'
        : choose(appearance.theme, 'appearance.theme', ['light', 'dark', 'system'] as const),
    fontScale:
      appearance.fontScale === undefined
        ? DEFAULT_FONT_SCALE
        : finiteNumber(appearance.fontScale, 'appearance.fontScale', MIN_FONT_SCALE, MAX_FONT_SCALE),
    backgroundZoom:
      appearance.backgroundZoom === undefined ? 1 : finiteNumber(appearance.backgroundZoom, 'appearance.backgroundZoom', 1, 3),
    backgroundX:
      appearance.backgroundX === undefined ? 50 : finiteNumber(appearance.backgroundX, 'appearance.backgroundX', 0, 100),
    backgroundY:
      appearance.backgroundY === undefined ? 50 : finiteNumber(appearance.backgroundY, 'appearance.backgroundY', 0, 100),
    backgroundOpacity:
      appearance.backgroundOpacity === undefined
        ? 1
        : finiteNumber(appearance.backgroundOpacity, 'appearance.backgroundOpacity', 0.05, 1),
    showSimulationMark: boolean(appearance.showSimulationMark, 'appearance.showSimulationMark'),
    markerText: text(appearance.markerText, 'appearance.markerText', { min: 1, max: 50, trimmed: true }),
    // Older 1.0 project files predate the position option; keep them centred.
    markerPosition:
      appearance.markerPosition === undefined
        ? 'bottom-center'
        : choose(appearance.markerPosition, 'appearance.markerPosition', [
            'top-left',
            'top-center',
            'top-right',
            'bottom-left',
            'bottom-center',
            'bottom-right',
          ] as readonly MarkerPosition[]),
  };
}

function normalizeStatusDraft(s: Record<string, unknown>, path: string): StatusDraft {
  return {
    hour: integer(s.hour, `${path}.hour`, 0, 23),
    minute: integer(s.minute, `${path}.minute`, 0, 59),
    battery: integer(s.battery, `${path}.battery`, 1, 100),
    charging: boolean(s.charging, `${path}.charging`),
    signal: integer(s.signal, `${path}.signal`, 0, 4),
    network: choose(s.network, `${path}.network`, ['5g', '4g', 'wifi'] as readonly NetworkType[]),
    wifiBars: integer(s.wifiBars, `${path}.wifiBars`, 0, 3),
    muted: boolean(s.muted, `${path}.muted`),
  };
}

function normalizeStatus(value: unknown): StatusBarConfig {
  const s = record(value, 'statusBar');
  return {
    ...normalizeStatusDraft(s, 'statusBar'),
    source: choose(s.source, 'statusBar.source', ['manual', 'random'] as const),
  };
}

function normalizeStatusLocks(value: unknown): StatusLocks {
  if (value === undefined) return { time: false, battery: false, signal: false, network: false };
  const locks = record(value, 'statusLocks');
  return {
    time: boolean(locks.time, 'statusLocks.time'),
    battery: boolean(locks.battery, 'statusLocks.battery'),
    signal: boolean(locks.signal, 'statusLocks.signal'),
    network: boolean(locks.network, 'statusLocks.network'),
  };
}

function normalizeStatusRandomRules(value: unknown): StatusRandomRules {
  if (value === undefined) {
    return { time: true, battery: true, charging: true, signal: true, network: true, muted: true };
  }
  const rules = record(value, 'statusRandomRules');
  return {
    time: boolean(rules.time, 'statusRandomRules.time'),
    battery: boolean(rules.battery, 'statusRandomRules.battery'),
    charging: boolean(rules.charging, 'statusRandomRules.charging'),
    signal: boolean(rules.signal, 'statusRandomRules.signal'),
    network: boolean(rules.network, 'statusRandomRules.network'),
    muted: boolean(rules.muted, 'statusRandomRules.muted'),
  };
}

function normalizeStatusPresets(value: unknown): StatusPreset[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new ProjectValidationError('statusPresets', '应为数组');
  if (value.length > LIMITS.maxStatusPresets) {
    throw new ProjectValidationError('statusPresets', `常用状态组合不能超过 ${LIMITS.maxStatusPresets} 组`);
  }
  const ids = new Set<string>();
  return value.map((entry, index) => {
    const path = `statusPresets[${index}]`;
    const preset = record(entry, path);
    const id = text(preset.id, `${path}.id`, { min: 1, max: 80 });
    if (ids.has(id)) throw new ProjectValidationError(`${path}.id`, '状态组合 ID 重复');
    ids.add(id);
    const status = record(preset.status, `${path}.status`);
    return {
      id,
      name: text(preset.name, `${path}.name`, { min: 1, max: 24, trimmed: true }),
      status: normalizeStatusDraft(status, `${path}.status`),
    };
  });
}

function normalizeUsers(value: unknown): User[] {
  if (!Array.isArray(value)) throw new ProjectValidationError('users', '应为数组');
  if (value.length < 1 || value.length > LIMITS.maxUsers) {
    throw new ProjectValidationError('users', `成员数量应在 1–${LIMITS.maxUsers} 之间`);
  }
  const ids = new Set<string>();
  const users = value.map((entry, index): User => {
    const path = `users[${index}]`;
    const u = record(entry, path);
    const id = text(u.id, `${path}.id`, { min: 1, max: 80 });
    if (ids.has(id)) throw new ProjectValidationError(`${path}.id`, '成员 ID 重复');
    ids.add(id);
    const avatar =
      u.avatar === null
        ? null
        : imageDataUrl(u.avatar, `${path}.avatar`, LIMITS.maxAvatarDataUrlChars, ['png', 'jpeg', 'webp']);
    const normalized: User = {
      id,
      name: text(u.name, `${path}.name`, { min: 1, max: 40, trimmed: true }),
      avatar,
      isMe: boolean(u.isMe, `${path}.isMe`),
    };
    if (u.identity !== undefined) normalized.identity = text(u.identity, `${path}.identity`, { max: 30, trimmed: true });
    if (u.gender !== undefined) {
      normalized.gender = choose(u.gender, `${path}.gender`, ['male', 'female', 'neutral'] as readonly AvatarGender[]);
    }
    return normalized;
  });
  const meCount = users.filter((u) => u.isMe).length;
  if (meCount !== 1) throw new ProjectValidationError('users', '必须且只能有一位成员标记为自己');
  return users;
}

function normalizeCrop(value: unknown, path: string): CropRect {
  const c = record(value, path);
  const x = finiteNumber(c.x, `${path}.x`, 0, 1);
  const y = finiteNumber(c.y, `${path}.y`, 0, 1);
  const width = finiteNumber(c.width, `${path}.width`, 0.0001, 1);
  const height = finiteNumber(c.height, `${path}.height`, 0.0001, 1);
  if (x + width > 1.000001 || y + height > 1.000001) {
    throw new ProjectValidationError(path, '裁剪区域超出图片边界');
  }
  return { x, y, width, height };
}

function normalizeLocation(value: unknown, path: string): LocationData {
  const loc = record(value, path);
  const mapImage =
    loc.mapImage === null
      ? null
      : imageDataUrl(loc.mapImage, `${path}.mapImage`, LIMITS.maxMapDataUrlChars, ['png', 'jpeg', 'webp']);
  return {
    name: text(loc.name, `${path}.name`, { min: 1, max: 60, trimmed: true }),
    address: text(loc.address, `${path}.address`, { max: 160 }),
    mapImage,
    crop: normalizeCrop(loc.crop, `${path}.crop`),
    zoom: finiteNumber(loc.zoom, `${path}.zoom`, 1, 4),
    markerX: finiteNumber(loc.markerX, `${path}.markerX`, 0, 1),
    markerY: finiteNumber(loc.markerY, `${path}.markerY`, 0, 1),
    markerLabel: text(loc.markerLabel, `${path}.markerLabel`, { max: 40 }),
  };
}

function normalizeMessages(value: unknown, users: User[]): Message[] {
  if (!Array.isArray(value)) throw new ProjectValidationError('messages', '应为数组');
  if (value.length > LIMITS.maxMessages) {
    throw new ProjectValidationError('messages', `消息不能超过 ${LIMITS.maxMessages} 条`);
  }
  const userIds = new Set(users.map((u) => u.id));
  const ids = new Set<string>();
  const messages = value.map((entry, index) => {
    const path = `messages[${index}]`;
    const m = record(entry, path);
    const id = text(m.id, `${path}.id`, { min: 1, max: 80 });
    if (ids.has(id)) throw new ProjectValidationError(`${path}.id`, '消息 ID 重复');
    ids.add(id);
    const kind = choose(m.kind, `${path}.kind`, [
      'text',
      'image',
      'sticker',
      'voice',
      'redPacket',
      'transfer',
      'location',
      'time',
    ] as const);
    const time = text(m.time, `${path}.time`, { max: LIMITS.maxMessageTime });
    if (kind === 'time') {
      return { id, kind, time, text: text(m.text, `${path}.text`, { min: 1, max: 40, trimmed: true }) };
    }
    const senderId = text(m.senderId, `${path}.senderId`, { min: 1, max: 80 });
    if (!userIds.has(senderId)) throw new ProjectValidationError(`${path}.senderId`, '发送人不存在');
    switch (kind) {
      case 'text':
        {
          const base = { id, kind, senderId, time, text: text(m.text, `${path}.text`, { min: 1, max: LIMITS.maxMessageText }) };
          if (m.notice === undefined) return base;
          const notice = record(m.notice, `${path}.notice`);
          return {
            ...base,
            notice: {
              kind: choose(notice.kind, `${path}.notice.kind`, ['redPacketReceived'] as const),
              actorName: text(notice.actorName, `${path}.notice.actorName`, { min: 1, max: 40 }),
              senderName: text(notice.senderName, `${path}.notice.senderName`, { min: 1, max: 40 }),
              sourceMessageId: text(notice.sourceMessageId, `${path}.notice.sourceMessageId`, { min: 1, max: 160 }),
            },
          };
        }
      case 'image':
        return {
          id,
          kind,
          senderId,
          time,
          image: imageDataUrl(m.image, `${path}.image`, LIMITS.maxImageDataUrlChars, ['png', 'jpeg', 'webp', 'gif']),
        };
      case 'sticker': {
        const source = choose(m.source, `${path}.source`, ['emoji', 'custom', 'wxgf'] as const);
        if (source === 'wxgf') {
          const stickerId = text(m.stickerId, `${path}.stickerId`, { min: 1, max: 160 });
          const asset = WXGF_EMOJI_BY_ID.get(stickerId);
          if (!asset) throw new ProjectValidationError(`${path}.stickerId`, 'WXGF 表情不存在');
          if (m.content !== '' && m.content !== undefined) {
            throw new ProjectValidationError(`${path}.content`, 'WXGF 表情由统一索引解析，不能内嵌自定义数据');
          }
          const name = m.name === undefined ? asset.name : text(m.name, `${path}.name`, { max: 40 });
          const wxgfSize =
            m.wxgfSize === undefined
              ? 120
              : integer(m.wxgfSize, `${path}.wxgfSize`, LIMITS.minWxgfStickerSize, LIMITS.maxWxgfStickerSize);
          const maxFrame = Math.max(0, asset.frames.length - 1);
          const wxgfFrame =
            m.wxgfFrame === undefined ? 0 : integer(m.wxgfFrame, `${path}.wxgfFrame`, 0, maxFrame);
          return { id, kind, senderId, time, source: 'wxgf', content: '', name, stickerId, wxgfSize, wxgfFrame };
        }
        if (m.stickerId !== undefined) {
          const stickerId = text(m.stickerId, `${path}.stickerId`, { min: 1, max: 160 });
          const asset = BUILTIN_EMOJI_BY_ID.get(stickerId);
          if (!asset) throw new ProjectValidationError(`${path}.stickerId`, '内置表情不存在');
          const builtinName =
            m.name === undefined ? asset.name : text(m.name, `${path}.name`, { max: 40 });
          // The renderer resolves stickerId against the bundled registry, so
          // saved files stay portable across builds and never embed SVG code.
          return { id, kind, senderId, time, source: 'custom', content: '', name: builtinName, stickerId };
        }
        let content: string;
        if (source === 'emoji') {
          const emoji = text(m.content, `${path}.content`, { min: 1, max: 64 });
          if (!isEmojiCharacter(emoji)) {
            throw new ProjectValidationError(`${path}.content`, '应为单个有效的 Emoji 表情');
          }
          content = emoji;
        } else {
          content = imageDataUrl(m.content, `${path}.content`, LIMITS.maxStickerDataUrlChars, ['png', 'gif', 'webp']);
        }
        const name = m.name === undefined ? undefined : text(m.name, `${path}.name`, { max: 40 });
        return name === undefined ? { id, kind, senderId, time, source, content } : { id, kind, senderId, time, source, content, name };
      }
      case 'voice':
        return { id, kind, senderId, time, duration: integer(m.duration, `${path}.duration`, 1, 60) };
      case 'redPacket':
        return {
          id, kind, senderId, time,
          greeting: text(m.greeting, `${path}.greeting`, { min: 1, max: 80, trimmed: true }),
          ...(m.status === undefined ? {} : { status: choose(m.status, `${path}.status`, ['pending', 'completed'] as const) }),
        };
      case 'transfer':
        return {
          id,
          kind,
          senderId,
          time,
          amount: Math.round(finiteNumber(m.amount, `${path}.amount`, 0.01, 200000) * 100) / 100,
          note: text(m.note, `${path}.note`, { max: 80 }),
          ...(m.status === undefined ? {} : { status: choose(m.status, `${path}.status`, ['pending', 'completed'] as const) }),
        };
      case 'location':
        return { id, kind, senderId, time, location: normalizeLocation(m.location, `${path}.location`) };
      default:
        throw new ProjectValidationError(`${path}.kind`, '未知消息类型');
    }
  }) as Message[];

  // Quotes are snapshots, so they are validated *after* the primary messages
  // and never need the quoted id to still exist in the project. A second pass
  // over the raw input keeps the whitelist above strict for every other field.
  messages.forEach((message, index) => {
    if (message.kind === 'time') return;
    const raw = record(value[index], `messages[${index}]`);
    if (raw.quote === undefined || raw.quote === null) return;
    message.quote = normalizeQuote(raw.quote, `messages[${index}].quote`);
  });
  return messages;
}

const QUOTE_KINDS = ['text', 'emoji', 'sticker', 'image', 'voice', 'redPacket', 'transfer', 'location'] as const;

function normalizeQuote(value: unknown, path: string): MessageQuote {
  const q = record(value, path);
  const kind = choose(q.kind, `${path}.kind`, QUOTE_KINDS);
  const messageId = text(q.messageId, `${path}.messageId`, { min: 1, max: 80 });
  const senderName = text(q.senderName, `${path}.senderName`, { max: 40 });

  let quoteText: string;
  if (kind === 'text') {
    quoteText = text(q.text, `${path}.text`, { max: LIMITS.maxMessageText });
  } else if (kind === 'emoji') {
    quoteText = text(q.text, `${path}.text`, { min: 1, max: 64 });
    if (!isEmojiCharacter(quoteText)) {
      throw new ProjectValidationError(`${path}.text`, '引用的表情应为单个有效的 Emoji');
    }
  } else if (kind === 'sticker') {
    quoteText = text(q.text, `${path}.text`, { max: 80 });
  } else {
    quoteText = text(q.text, `${path}.text`, { min: 1, max: 240 });
  }

  const quote: MessageQuote = { messageId, senderName, kind, text: quoteText };
  if (kind === 'sticker') {
    if (q.builtinId !== undefined && q.builtinId !== null) {
      const builtinId = text(q.builtinId, `${path}.builtinId`, { min: 1, max: 160 });
      if (!BUILTIN_EMOJI_BY_ID.has(builtinId) && !WXGF_EMOJI_BY_ID.has(builtinId)) {
        throw new ProjectValidationError(`${path}.builtinId`, '引用的内置表情不存在');
      }
      quote.builtinId = builtinId;
    }
    if (q.thumbnail !== undefined && q.thumbnail !== null) {
      quote.thumbnail = imageDataUrl(
        q.thumbnail,
        `${path}.thumbnail`,
        LIMITS.maxStickerDataUrlChars,
        ['png', 'gif', 'webp'],
      );
    }
  }
  return quote;
}

function normalizeCategories(value: unknown): StickerCategory[] {
  if (!Array.isArray(value)) throw new ProjectValidationError('stickerCategories', '应为数组');
  if (value.length < 1 || value.length > LIMITS.maxStickerCategories) {
    throw new ProjectValidationError('stickerCategories', `表情分类应有 1–${LIMITS.maxStickerCategories} 个`);
  }
  const ids = new Set<string>();
  return value.map((entry, index) => {
    const path = `stickerCategories[${index}]`;
    const c = record(entry, path);
    const id = text(c.id, `${path}.id`, { min: 1, max: 80 });
    if (ids.has(id)) throw new ProjectValidationError(`${path}.id`, '分类 ID 重复');
    ids.add(id);
    return { id, name: text(c.name, `${path}.name`, { min: 1, max: 20, trimmed: true }) };
  });
}

function normalizeStickers(value: unknown, categories: StickerCategory[]): Sticker[] {
  if (!Array.isArray(value)) throw new ProjectValidationError('stickers', '应为数组');
  if (value.length > LIMITS.maxStickers) {
    throw new ProjectValidationError('stickers', `表情素材不能超过 ${LIMITS.maxStickers} 张`);
  }
  const categoryIds = new Set(categories.map((c) => c.id));
  const ids = new Set<string>();
  return value.map((entry, index) => {
    const path = `stickers[${index}]`;
    const s = record(entry, path);
    const id = text(s.id, `${path}.id`, { min: 1, max: 80 });
    if (ids.has(id)) throw new ProjectValidationError(`${path}.id`, '表情 ID 重复');
    ids.add(id);
    const format = choose(s.format, `${path}.format`, ['png', 'gif', 'webp'] as readonly StickerFormat[]);
    const categoryId = text(s.categoryId, `${path}.categoryId`, { min: 1, max: 80 });
    if (!categoryIds.has(categoryId)) throw new ProjectValidationError(`${path}.categoryId`, '表情分类不存在');
    return {
      id,
      name: text(s.name, `${path}.name`, { min: 1, max: 40, trimmed: true }),
      dataUrl: imageDataUrl(s.dataUrl, `${path}.dataUrl`, LIMITS.maxStickerDataUrlChars, [format]),
      format,
      categoryId,
      favorite: boolean(s.favorite, `${path}.favorite`),
      createdAt: text(s.createdAt, `${path}.createdAt`, { min: 10, max: 40 }),
    };
  });
}

function normalizeFavorites(value: unknown): string[] {
  if (!Array.isArray(value)) throw new ProjectValidationError('favoriteEmojis', '应为数组');
  if (value.length > LIMITS.maxFavoriteEmojis) {
    throw new ProjectValidationError('favoriteEmojis', `收藏的 Emoji 不能超过 ${LIMITS.maxFavoriteEmojis} 个`);
  }
  const seen = new Set<string>();
  return value.map((entry, index) => {
    const emoji = text(entry, `favoriteEmojis[${index}]`, { min: 1, max: 64 });
    if (!isEmojiCharacter(emoji)) {
      throw new ProjectValidationError(`favoriteEmojis[${index}]`, '应为单个有效的 Emoji 表情');
    }
    if (seen.has(emoji)) throw new ProjectValidationError(`favoriteEmojis[${index}]`, '收藏项重复');
    seen.add(emoji);
    return emoji;
  });
}

function normalizeBuiltinFavorites(value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new ProjectValidationError('favoriteBuiltinEmojis', '应为数组');
  if (value.length > LIMITS.maxFavoriteEmojis) {
    throw new ProjectValidationError(
      'favoriteBuiltinEmojis',
      `收藏的内置表情不能超过 ${LIMITS.maxFavoriteEmojis} 个`,
    );
  }
  const seen = new Set<string>();
  return value.map((entry, index) => {
    const id = text(entry, `favoriteBuiltinEmojis[${index}]`, { min: 1, max: 160 });
    if (!BUILTIN_EMOJI_BY_ID.has(id)) {
      throw new ProjectValidationError(`favoriteBuiltinEmojis[${index}]`, '内置表情不存在');
    }
    if (seen.has(id)) throw new ProjectValidationError(`favoriteBuiltinEmojis[${index}]`, '收藏项重复');
    seen.add(id);
    return id;
  });
}

function normalizeWxgfIds(value: unknown, path: string, max: number, fallback: string[]): string[] {
  if (value === undefined) return [...fallback];
  if (!Array.isArray(value)) throw new ProjectValidationError(path, '应为数组');
  if (value.length > max) throw new ProjectValidationError(path, `最多保存 ${max} 项`);
  const seen = new Set<string>();
  return value.map((entry, index) => {
    const id = text(entry, `${path}[${index}]`, { min: 1, max: 160 });
    if (!WXGF_EMOJI_BY_ID.has(id)) throw new ProjectValidationError(`${path}[${index}]`, 'WXGF 表情不存在');
    if (seen.has(id)) throw new ProjectValidationError(`${path}[${index}]`, '条目重复');
    seen.add(id);
    return id;
  });
}

function normalizeWxgfSize(value: unknown, path: string, min: number, max: number, fallback: number): number {
  return value === undefined ? fallback : integer(value, path, min, max);
}

/**
 * Deep-validates an untrusted parsed `.wxchat` JSON value and returns a clean
 * Project copy. No partial state is returned on failure.
 */
function normalizeStatusDisplay(value: unknown): StatusDisplayConfig {
  if (value === undefined) {
    return { showBattery: true, showBatteryIcon: true, showBatteryPercent: true, showSignal: true, showNetwork: true, showTime: true };
  }
  const s = record(value, 'statusDisplay');
  return {
    showBattery: boolean(s.showBattery, 'statusDisplay.showBattery'),
    showBatteryIcon: boolean(s.showBatteryIcon, 'statusDisplay.showBatteryIcon'),
    showBatteryPercent: boolean(s.showBatteryPercent, 'statusDisplay.showBatteryPercent'),
    showSignal: boolean(s.showSignal, 'statusDisplay.showSignal'),
    showNetwork: boolean(s.showNetwork, 'statusDisplay.showNetwork'),
    showTime: boolean(s.showTime, 'statusDisplay.showTime'),
  };
}

function normalizeIdArray(value: unknown, path: string, max: number, allowed?: Set<string>): string[] {
  if (!Array.isArray(value)) throw new ProjectValidationError(path, '应为数组');
  if (value.length > max * 4) throw new ProjectValidationError(path, '数量超出上限');
  const seen = new Set<string>();
  const result: string[] = [];
  for (let i = 0; i < value.length; i += 1) {
    const id = text(value[i], `${path}[${i}]`, { min: 1, max: 100 });
    if (seen.has(id)) continue;
    if (allowed && !allowed.has(id)) continue;
    seen.add(id);
    result.push(id);
    if (result.length >= max) break;
  }
  return result;
}

function normalizeMemberAvatarPools(value: unknown, allowedPoolIds: Set<string>): Record<string, string[]> {
  if (value === undefined) return {};
  const source = record(value, 'randomState.memberAvatarPoolIds');
  const result: Record<string, string[]> = {};
  for (const [userId, ids] of Object.entries(source)) {
    text(userId, 'randomState.memberAvatarPoolIds 键', { min: 1, max: 100 });
    const selected = normalizeIdArray(ids, `randomState.memberAvatarPoolIds.${userId}`, 30, allowedPoolIds);
    if (selected.length > 0) result[userId] = selected;
  }
  return result;
}

function normalizeLibraryImage(value: unknown, path: string): LibraryImageItem {
  const item = record(value, path);
  const format = choose(item.format, `${path}.format`, ['png', 'jpeg', 'webp'] as const);
  const dataUrl = imageDataUrl(item.dataUrl, `${path}.dataUrl`, LIMITS.maxImageDataUrlChars, [format]);
  return {
    id: text(item.id, `${path}.id`, { min: 1, max: 100 }),
    name: text(item.name, `${path}.name`, { min: 1, max: 80, trimmed: true }),
    dataUrl,
    format,
    width: integer(item.width, `${path}.width`, 1, 20_000),
    height: integer(item.height, `${path}.height`, 1, 20_000),
    bytes: integer(item.bytes, `${path}.bytes`, 1, 30_000_000),
    ...(item.builtin === undefined ? {} : { builtin: boolean(item.builtin, `${path}.builtin`) }),
  };
}

const MAX_AVATAR_POOLS = 30;
const MAX_NICKNAME_POOLS = 30;
const MAX_BACKGROUND_POOLS = 20;
const MAX_IMAGES_PER_POOL = 500;
const MAX_NICKNAMES_PER_POOL = 1000;
const MAX_RANDOM_HISTORY = 30;
const MAX_RANDOM_TEMPLATES = 24;
const MAX_REDUCED_RECENT = 30;

function normalizeAssetLibrary(value: unknown): AssetLibrary {
  const library = record(value, 'assetLibrary');
  if (library.version !== 1) throw new ProjectValidationError('assetLibrary.version', '仅支持素材库版本 1');
  if (!Array.isArray(library.avatarPools)) throw new ProjectValidationError('assetLibrary.avatarPools', '应为数组');
  if (!Array.isArray(library.nicknamePools)) throw new ProjectValidationError('assetLibrary.nicknamePools', '应为数组');
  if (!Array.isArray(library.backgroundPools)) throw new ProjectValidationError('assetLibrary.backgroundPools', '应为数组');
  if (library.avatarPools.length > MAX_AVATAR_POOLS) throw new ProjectValidationError('assetLibrary.avatarPools', `头像池不能超过 ${MAX_AVATAR_POOLS} 个`);
  if (library.nicknamePools.length > MAX_NICKNAME_POOLS) throw new ProjectValidationError('assetLibrary.nicknamePools', `昵称池不能超过 ${MAX_NICKNAME_POOLS} 个`);
  if (library.backgroundPools.length > MAX_BACKGROUND_POOLS) throw new ProjectValidationError('assetLibrary.backgroundPools', `背景池不能超过 ${MAX_BACKGROUND_POOLS} 个`);

  const avatarPoolIds = new Set<string>();
  const avatarItemIds = new Set<string>();
  const avatarPools: AvatarPool[] = library.avatarPools.map((entry, index) => {
    const path = `assetLibrary.avatarPools[${index}]`;
    const pool = record(entry, path);
    const id = text(pool.id, `${path}.id`, { min: 1, max: 100 });
    if (avatarPoolIds.has(id)) throw new ProjectValidationError(`${path}.id`, '头像池 ID 重复');
    avatarPoolIds.add(id);
    if (!Array.isArray(pool.items)) throw new ProjectValidationError(`${path}.items`, '应为数组');
    if (pool.items.length > MAX_IMAGES_PER_POOL) throw new ProjectValidationError(`${path}.items`, `每个头像池最多 ${MAX_IMAGES_PER_POOL} 张图片`);
    const items = pool.items.map((raw, itemIndex) => {
      const itemPath = `${path}.items[${itemIndex}]`;
      const item = normalizeLibraryImage(raw, itemPath);
      if (avatarItemIds.has(item.id)) throw new ProjectValidationError(`${itemPath}.id`, '头像 ID 重复');
      avatarItemIds.add(item.id);
      return item;
    });
    return {
      id,
      name: text(pool.name, `${path}.name`, { min: 1, max: 40, trimmed: true }),
      category: text(pool.category, `${path}.category`, { min: 1, max: 30, trimmed: true }),
      gender: choose(pool.gender, `${path}.gender`, ['male', 'female', 'neutral'] as readonly AvatarGender[]),
      identity: text(pool.identity, `${path}.identity`, { min: 1, max: 30, trimmed: true }),
      enabled: boolean(pool.enabled, `${path}.enabled`),
      weight: finiteNumber(pool.weight, `${path}.weight`, 0, 100),
      items,
    };
  });

  const nicknamePoolIds = new Set<string>();
  const nicknameItemIds = new Set<string>();
  const nicknameValues = new Set<string>();
  const nicknameItemIdsByValue = new Map<string, string>();
  const nicknamePools: NicknamePool[] = library.nicknamePools.map((entry, index) => {
    const path = `assetLibrary.nicknamePools[${index}]`;
    const pool = record(entry, path);
    const id = text(pool.id, `${path}.id`, { min: 1, max: 100 });
    if (nicknamePoolIds.has(id)) throw new ProjectValidationError(`${path}.id`, '昵称池 ID 重复');
    nicknamePoolIds.add(id);
    if (!Array.isArray(pool.items)) throw new ProjectValidationError(`${path}.items`, '应为数组');
    if (pool.items.length > MAX_NICKNAMES_PER_POOL) throw new ProjectValidationError(`${path}.items`, `每个昵称池最多 ${MAX_NICKNAMES_PER_POOL} 条昵称`);
    const items = pool.items.map((raw, itemIndex) => {
      const itemPath = `${path}.items[${itemIndex}]`;
      const item = record(raw, itemPath);
      const itemId = text(item.id, `${itemPath}.id`, { min: 1, max: 100 });
      if (nicknameItemIds.has(itemId)) throw new ProjectValidationError(`${itemPath}.id`, '昵称条目 ID 重复');
      nicknameItemIds.add(itemId);
      const value = text(item.value, `${itemPath}.value`, { min: 1, max: 24, trimmed: true });
      if (nicknameValues.has(value)) throw new ProjectValidationError(`${itemPath}.value`, `昵称「${value}」重复`);
      nicknameValues.add(value);
      nicknameItemIdsByValue.set(value, itemId);
      return { id: itemId, value };
    });
    return {
      id,
      name: text(pool.name, `${path}.name`, { min: 1, max: 40, trimmed: true }),
      category: text(pool.category, `${path}.category`, { min: 1, max: 30, trimmed: true }),
      enabled: boolean(pool.enabled, `${path}.enabled`),
      weight: finiteNumber(pool.weight, `${path}.weight`, 0, 100),
      items,
    };
  });

  const backgroundPoolIds = new Set<string>();
  const backgroundItemIds = new Set<string>();
  const backgroundPools: BackgroundPool[] = library.backgroundPools.map((entry, index) => {
    const path = `assetLibrary.backgroundPools[${index}]`;
    const pool = record(entry, path);
    const id = text(pool.id, `${path}.id`, { min: 1, max: 100 });
    if (backgroundPoolIds.has(id)) throw new ProjectValidationError(`${path}.id`, '背景池 ID 重复');
    backgroundPoolIds.add(id);
    if (!Array.isArray(pool.items)) throw new ProjectValidationError(`${path}.items`, '应为数组');
    if (pool.items.length > MAX_IMAGES_PER_POOL) throw new ProjectValidationError(`${path}.items`, `每个背景池最多 ${MAX_IMAGES_PER_POOL} 张图片`);
    const items = pool.items.map((raw, itemIndex) => {
      const itemPath = `${path}.items[${itemIndex}]`;
      const item = normalizeLibraryImage(raw, itemPath);
      if (backgroundItemIds.has(item.id)) throw new ProjectValidationError(`${itemPath}.id`, '背景图片 ID 重复');
      backgroundItemIds.add(item.id);
      return item;
    });
    return {
      id,
      name: text(pool.name, `${path}.name`, { min: 1, max: 40, trimmed: true }),
      category: text(pool.category, `${path}.category`, { min: 1, max: 30, trimmed: true }),
      enabled: boolean(pool.enabled, `${path}.enabled`),
      weight: finiteNumber(pool.weight, `${path}.weight`, 0, 100),
      items,
    };
  });
  void avatarItemIds;
  void nicknameItemIdsByValue;
  return { version: 1, avatarPools, nicknamePools, backgroundPools };
}

function normalizeRandomLocks(value: unknown): RandomLocks {
  if (value === undefined) return { avatar: false, nickname: false, identity: false, background: false, status: false };
  const locks = record(value, 'randomState.locks');
  return {
    avatar: boolean(locks.avatar, 'randomState.locks.avatar'),
    nickname: boolean(locks.nickname, 'randomState.locks.nickname'),
    identity: boolean(locks.identity, 'randomState.locks.identity'),
    background: boolean(locks.background, 'randomState.locks.background'),
    status: boolean(locks.status, 'randomState.locks.status'),
  };
}

function normalizeNullableId(value: unknown, path: string): string | null {
  if (value === null) return null;
  return text(value, path, { min: 1, max: 100 });
}

function normalizeRandomSnapshot(value: unknown, path: string): RandomAppliedSnapshot {
  const s = record(value, path);
  return {
    targetUserId: text(s.targetUserId, `${path}.targetUserId`, { min: 1, max: 100 }),
    userName: text(s.userName, `${path}.userName`, { min: 1, max: 40, trimmed: true }),
    avatarPoolId: normalizeNullableId(s.avatarPoolId, `${path}.avatarPoolId`),
    avatarItemId: normalizeNullableId(s.avatarItemId, `${path}.avatarItemId`),
    nickname: text(s.nickname, `${path}.nickname`, { min: 1, max: 24, trimmed: true }),
    identity: text(s.identity, `${path}.identity`, { min: 1, max: 30, trimmed: true }),
    gender: choose(s.gender, `${path}.gender`, ['male', 'female', 'neutral'] as readonly AvatarGender[]),
    chatTitle: text(s.chatTitle, `${path}.chatTitle`, { min: 1, max: 60, trimmed: true }),
    backgroundPoolId: normalizeNullableId(s.backgroundPoolId, `${path}.backgroundPoolId`),
    backgroundItemId: normalizeNullableId(s.backgroundItemId, `${path}.backgroundItemId`),
    status: normalizeStatusDraft(record(s.status, `${path}.status`), `${path}.status`),
  };
}

function normalizeRandomHistory(value: unknown): RandomHistoryEntry[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new ProjectValidationError('randomState.history', '应为数组');
  if (value.length > MAX_RANDOM_HISTORY) throw new ProjectValidationError('randomState.history', `随机历史最多保留 ${MAX_RANDOM_HISTORY} 条`);
  const ids = new Set<string>();
  return value.map((entry, index) => {
    const path = `randomState.history[${index}]`;
    const item = record(entry, path);
    const id = text(item.id, `${path}.id`, { min: 1, max: 100 });
    if (ids.has(id)) throw new ProjectValidationError(`${path}.id`, '随机历史 ID 重复');
    ids.add(id);
    return {
      id,
      createdAt: text(item.createdAt, `${path}.createdAt`, { min: 1, max: 40 }),
      seed: integer(item.seed, `${path}.seed`, 0, 4_294_967_295),
      favorite: boolean(item.favorite, `${path}.favorite`),
      label: text(item.label, `${path}.label`, { min: 1, max: 60, trimmed: true }),
      snapshot: normalizeRandomSnapshot(item.snapshot, `${path}.snapshot`),
    };
  });
}

function normalizeRandomTemplates(value: unknown): RandomTemplate[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new ProjectValidationError('randomState.templates', '应为数组');
  if (value.length > MAX_RANDOM_TEMPLATES) throw new ProjectValidationError('randomState.templates', `自定义模板不能超过 ${MAX_RANDOM_TEMPLATES} 个`);
  const ids = new Set<string>();
  return value.map((entry, index) => {
    const path = `randomState.templates[${index}]`;
    const item = record(entry, path);
    const id = text(item.id, `${path}.id`, { min: 1, max: 100 });
    if (ids.has(id)) throw new ProjectValidationError(`${path}.id`, '模板 ID 重复');
    ids.add(id);
    return {
      id,
      name: text(item.name, `${path}.name`, { min: 1, max: 24, trimmed: true }),
      description: text(item.description ?? '', `${path}.description`, { max: 100, trimmed: true }),
      memberCount: integer(item.memberCount, `${path}.memberCount`, 2, 12),
      identity: text(item.identity ?? '朋友', `${path}.identity`, { min: 1, max: 30, trimmed: true }),
      genderBias: choose(item.genderBias ?? 'any', `${path}.genderBias`, ['any', 'male', 'female'] as const),
      avatarPoolIds: normalizeIdArray(item.avatarPoolIds, `${path}.avatarPoolIds`, 30),
      nicknamePoolIds: normalizeIdArray(item.nicknamePoolIds, `${path}.nicknamePoolIds`, 30),
      backgroundPoolIds: normalizeIdArray(item.backgroundPoolIds, `${path}.backgroundPoolIds`, 20),
      titlePattern: text(item.titlePattern ?? '{name}', `${path}.titlePattern`, { min: 1, max: 40, trimmed: true }),
      ...(item.builtin === undefined ? {} : { builtin: boolean(item.builtin, `${path}.builtin`) }),
    };
  });
}

function normalizeRandomState(value: unknown, library: AssetLibrary): RandomState {
  if (value === undefined) {
    return {
      locks: normalizeRandomLocks(undefined),
      enabledItems: ['avatar', 'nickname', 'identity', 'background', 'status'],
      fixedSeed: false,
      seed: 20261225,
      targetUserId: null,
      selectedAvatarPoolIds: library.avatarPools.filter((p) => p.enabled).map((p) => p.id),
      memberAvatarPoolIds: {},
      selectedNicknamePoolIds: library.nicknamePools.filter((p) => p.enabled).map((p) => p.id),
      selectedBackgroundPoolIds: library.backgroundPools.filter((p) => p.enabled).map((p) => p.id),
      avatarGenderFilter: 'any',
      avatarIdentityFilter: 'any',
      excludeRecentAvatars: true,
      excludeUsedNicknames: true,
      recentAvatarIds: [],
      recentNicknameValues: [],
      history: [],
      templates: [],
    };
  }
  const s = record(value, 'randomState');
  const avatarPoolIds = new Set(library.avatarPools.map((p) => p.id));
  const nicknamePoolIds = new Set(library.nicknamePools.map((p) => p.id));
  const backgroundPoolIds = new Set(library.backgroundPools.map((p) => p.id));
  const avatarIds = new Set(library.avatarPools.flatMap((p) => p.items.map((item) => item.id)));
  const nicknameValues = new Set(library.nicknamePools.flatMap((p) => p.items.map((item) => item.value)));
  const target = s.targetUserId === undefined || s.targetUserId === null ? null : text(s.targetUserId, 'randomState.targetUserId', { min: 1, max: 100 });
  const recentAvatarIds = arrayIfUndefined(s.recentAvatarIds, 'randomState.recentAvatarIds')
    ? normalizeIdArray(s.recentAvatarIds, 'randomState.recentAvatarIds', MAX_REDUCED_RECENT, avatarIds)
    : [];
  const recentNicknameValues = arrayIfUndefined(s.recentNicknameValues, 'randomState.recentNicknameValues')
    ? normalizeIdArray(s.recentNicknameValues, 'randomState.recentNicknameValues', MAX_REDUCED_RECENT, nicknameValues)
    : [];
  return {
    locks: normalizeRandomLocks(s.locks),
    enabledItems:
      s.enabledItems === undefined
        ? ['avatar', 'nickname', 'identity', 'background', 'status']
        : normalizeIdArray(s.enabledItems, 'randomState.enabledItems', 5).filter((item): item is RandomLockKey =>
            ['avatar', 'nickname', 'identity', 'background', 'status'].includes(item),
          ),
    fixedSeed: s.fixedSeed === undefined ? false : boolean(s.fixedSeed, 'randomState.fixedSeed'),
    seed: s.seed === undefined ? 20261225 : integer(s.seed, 'randomState.seed', 0, 4_294_967_295),
    targetUserId: target,
    selectedAvatarPoolIds: normalizeIdArray(s.selectedAvatarPoolIds, 'randomState.selectedAvatarPoolIds', 30, avatarPoolIds),
    memberAvatarPoolIds: normalizeMemberAvatarPools(s.memberAvatarPoolIds, avatarPoolIds),
    selectedNicknamePoolIds: normalizeIdArray(s.selectedNicknamePoolIds, 'randomState.selectedNicknamePoolIds', 30, nicknamePoolIds),
    selectedBackgroundPoolIds: normalizeIdArray(s.selectedBackgroundPoolIds, 'randomState.selectedBackgroundPoolIds', 20, backgroundPoolIds),
    avatarGenderFilter: choose(s.avatarGenderFilter, 'randomState.avatarGenderFilter', ['any', 'male', 'female'] as const),
    avatarIdentityFilter: s.avatarIdentityFilter === undefined || s.avatarIdentityFilter === 'any'
      ? 'any'
      : text(s.avatarIdentityFilter, 'randomState.avatarIdentityFilter', { min: 1, max: 30, trimmed: true }),
    excludeRecentAvatars: boolean(s.excludeRecentAvatars, 'randomState.excludeRecentAvatars'),
    excludeUsedNicknames: boolean(s.excludeUsedNicknames, 'randomState.excludeUsedNicknames'),
    recentAvatarIds,
    recentNicknameValues,
    history: normalizeRandomHistory(s.history),
    templates: normalizeRandomTemplates(s.templates),
  };
}

function arrayIfUndefined(value: unknown, path: string): boolean {
  if (value === undefined) return false;
  if (!Array.isArray(value)) throw new ProjectValidationError(path, '应为数组');
  return true;
}

function normalizeExportRange(value: unknown): ExportRange {
  if (value === undefined) return { mode: 'all', startMessageId: null, endMessageId: null };
  const range = record(value, 'exportRange');
  return {
    mode: choose(range.mode, 'exportRange.mode', ['all', 'custom'] as const),
    startMessageId: range.startMessageId === null ? null : text(range.startMessageId, 'exportRange.startMessageId', { min: 1, max: 100 }),
    endMessageId: range.endMessageId === null ? null : text(range.endMessageId, 'exportRange.endMessageId', { min: 1, max: 100 }),
  };
}

export function normalizeProject(input: unknown): Project {
  const root = record(input, '项目');
  if (root.schemaVersion !== PROJECT_SCHEMA_VERSION) {
    throw new ProjectValidationError(
      'schemaVersion',
      `不支持的版本 ${String(root.schemaVersion)}，当前仅支持版本 ${PROJECT_SCHEMA_VERSION}`,
    );
  }
  const meta = normalizeMeta(root.meta);
  const chat = normalizeChat(root.chat);
  const appearance = normalizeAppearance(root.appearance);
  const statusBar = normalizeStatus(root.statusBar);
  const users = normalizeUsers(root.users);
  const messages = normalizeMessages(root.messages, users);
  const stickerCategories = normalizeCategories(root.stickerCategories);
  const stickers = normalizeStickers(root.stickers, stickerCategories);
  const favoriteEmojis = normalizeFavorites(root.favoriteEmojis);
  const favoriteBuiltinEmojis = normalizeBuiltinFavorites(root.favoriteBuiltinEmojis);
  const favoriteWxgfEmojis = normalizeWxgfIds(
    root.favoriteWxgfEmojis,
    'favoriteWxgfEmojis',
    LIMITS.maxFavoriteEmojis,
    [],
  );
  const wxgfRecentIds = normalizeWxgfIds(root.wxgfRecentIds, 'wxgfRecentIds', LIMITS.maxWxgfRecent, []);
  const wxgfStickerSize = normalizeWxgfSize(
    root.wxgfStickerSize,
    'wxgfStickerSize',
    LIMITS.minWxgfStickerSize,
    LIMITS.maxWxgfStickerSize,
    120,
  );
  const wxgfInlineSize = normalizeWxgfSize(
    root.wxgfInlineSize,
    'wxgfInlineSize',
    LIMITS.minWxgfInlineSize,
    LIMITS.maxWxgfInlineSize,
    28,
  );
  const wxgfExportFrame =
    root.wxgfExportFrame === undefined ? 0 : integer(root.wxgfExportFrame, 'wxgfExportFrame', 0, 10_000);
  const statusLocks = normalizeStatusLocks(root.statusLocks);
  const statusRandomRules = normalizeStatusRandomRules(root.statusRandomRules);
  const statusPresets = normalizeStatusPresets(root.statusPresets);
  const statusDisplay = normalizeStatusDisplay(root.statusDisplay);
  const assetLibrary = root.assetLibrary === undefined ? cloneBuiltinLibrary() : normalizeAssetLibrary(root.assetLibrary);
  const randomState = normalizeRandomState(root.randomState, assetLibrary);
  const exportRange = normalizeExportRange(root.exportRange);
  const exportWidth =
    root.exportWidth === undefined
      ? DEFAULT_EXPORT_WIDTH
      : integer(root.exportWidth, 'exportWidth', MIN_EXPORT_WIDTH, MAX_EXPORT_WIDTH);
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    meta,
    chat,
    appearance,
    statusBar,
    statusDisplay,
    users,
    messages,
    stickerCategories,
    stickers,
    favoriteEmojis,
    favoriteBuiltinEmojis,
    favoriteWxgfEmojis,
    wxgfRecentIds,
    wxgfStickerSize,
    wxgfInlineSize,
    wxgfExportFrame,
    exportWidth,
    statusLocks,
    statusRandomRules,
    statusPresets,
    assetLibrary,
    randomState,
    exportRange,
  };
}

/** Parse text, run deep validation and return a clear error message. */
export function parseProjectJson(textValue: string): Project {
  let parsed: unknown;
  try {
    parsed = JSON.parse(textValue);
  } catch (error) {
    throw new Error(`项目文件不是有效的 JSON：${error instanceof Error ? error.message : String(error)}`);
  }
  return normalizeProject(parsed);
}

export { DEFAULT_CATEGORY_ID };
