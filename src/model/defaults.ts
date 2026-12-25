import { DEFAULT_CATEGORY_ID, DEFAULT_EXPORT_WIDTH, DEFAULT_FONT_SCALE, PROJECT_SCHEMA_VERSION } from './types';
import type {
  AssetLibrary,
  ExportRange,
  LocationData,
  Message,
  MessageKind,
  Project,
  RandomLocks,
  RandomState,
  MarkerPosition,
  StatusBarConfig,
  StatusDisplayConfig,
  StatusLocks,
  StatusRandomRules,
  Sticker,
  StickerCategory,
  User,
} from './types';
import { DEMO_PHOTO_DATA_URL, DEMO_STICKER_DATA_URL } from '../assets/demoAssets';
import { cloneBuiltinLibrary } from '../assets/builtinLibrary';

export function uid(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  return `${prefix}_${random}`;
}

export function pad2(value: number): string {
  return String(Math.max(0, Math.trunc(value))).padStart(2, '0');
}

export function clockLabel(status: Pick<StatusBarConfig, 'hour' | 'minute'>): string {
  return `${pad2(status.hour)}:${pad2(status.minute)}`;
}

export function createDefaultLocation(label = '江畔晚风观景台'): LocationData {
  return {
    name: label,
    address: '滨江路 18 号 · 城市公园东门',
    mapImage: null,
    // The bundled schematic map is drawn for a 2× close-up by default. The
    // persisted crop is a plain normalized rectangle, so uploaded maps and
    // existing projects keep working with the same renderer.
    crop: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
    zoom: 2,
    markerX: 0.5,
    markerY: 0.5,
    markerLabel: label,
  };
}

export function createDefaultStatus(): StatusBarConfig {
  return {
    hour: 16,
    minute: 24,
    battery: 64,
    charging: false,
    signal: 3,
    network: '5g',
    wifiBars: 2,
    muted: true,
    source: 'manual',
  };
}

export const DEFAULT_MARKER_TEXT = '模拟内容 · 仅供创作';
export const DEFAULT_MARKER_POSITION: MarkerPosition = 'bottom-center';

/** All fields are unlocked by default, so the first random tap is unsurprising. */
export function createDefaultStatusLocks(): StatusLocks {
  return { time: false, battery: false, signal: false, network: false };
}

/** Every randomisable group starts enabled; users can disable them independently. */
export function createDefaultStatusRules(): StatusRandomRules {
  return { time: true, battery: true, charging: true, signal: true, network: true, muted: true };
}

/** Visibility switches default to the full iOS status bar. Random never edits them. */
export function createDefaultStatusDisplay(): StatusDisplayConfig {
  return {
    showBattery: true,
    showBatteryIcon: true,
    showBatteryPercent: true,
    showSignal: true,
    showNetwork: true,
    showTime: true,
  };
}

export function createDefaultRandomLocks(): RandomLocks {
  return { avatar: false, nickname: false, identity: false, background: false, status: false };
}

export function createDefaultRandomState(library: AssetLibrary, targetUserId: string | null = null): RandomState {
  return {
    locks: createDefaultRandomLocks(),
    enabledItems: ['avatar', 'nickname', 'identity', 'background', 'status'],
    fixedSeed: false,
    seed: 20261225,
    targetUserId,
    selectedAvatarPoolIds: library.avatarPools.filter((pool) => pool.enabled).map((pool) => pool.id),
    memberAvatarPoolIds: {},
    selectedNicknamePoolIds: library.nicknamePools.filter((pool) => pool.enabled).map((pool) => pool.id),
    selectedBackgroundPoolIds: library.backgroundPools.filter((pool) => pool.enabled).map((pool) => pool.id),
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

export function createDefaultExportRange(): ExportRange {
  return { mode: 'all', startMessageId: null, endMessageId: null };
}

export function createDefaultAppearance(): Project['appearance'] {
  return {
    background: null,
    theme: 'light',
    fontScale: DEFAULT_FONT_SCALE,
    backgroundZoom: 1,
    backgroundX: 50,
    backgroundY: 50,
    backgroundOpacity: 1,
    showSimulationMark: false,
    markerText: DEFAULT_MARKER_TEXT,
    markerPosition: DEFAULT_MARKER_POSITION,
  };
}

function defaultStickerCategory(): StickerCategory {
  return { id: DEFAULT_CATEGORY_ID, name: '我的表情' };
}

/** A clean, editable project: two participants, no messages. */
export function createBlankProject(now = new Date()): Project {
  const stamp = now.toISOString();
  const assetLibrary = cloneBuiltinLibrary();
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    meta: { id: uid('p'), name: '未命名聊天', createdAt: stamp, updatedAt: stamp },
    chat: {
      title: '聊天对象',
      unreadCount: 0,
      showUnread: false,
      inputMode: 'voice',
      inputText: '可按住 转文字',
    },
    appearance: createDefaultAppearance(),
    statusBar: createDefaultStatus(),
    users: [
      { id: 'u_me', name: '小柠檬', avatar: null, isMe: true },
      { id: uid('u'), name: '聊天对象', avatar: null, isMe: false },
    ],
    messages: [],
    stickerCategories: [defaultStickerCategory()],
    stickers: [],
    favoriteEmojis: ['😂', '🥰', '👍', '🎉'],
    favoriteBuiltinEmojis: [],
    favoriteWxgfEmojis: [],
    wxgfRecentIds: [],
    wxgfStickerSize: 120,
    wxgfInlineSize: 28,
    wxgfExportFrame: 0,
    exportWidth: DEFAULT_EXPORT_WIDTH,
    statusLocks: createDefaultStatusLocks(),
    statusRandomRules: createDefaultStatusRules(),
    statusDisplay: createDefaultStatusDisplay(),
    statusPresets: [],
    assetLibrary,
    randomState: createDefaultRandomState(assetLibrary),
    exportRange: createDefaultExportRange(),
  };
}

/** A fully editable showcase project, built from original demo artwork. */
export function createDemoProject(now = new Date()): Project {
  const stamp = now.toISOString();
  const assetLibrary = cloneBuiltinLibrary();
  const me: User = { id: 'u_me', name: '小柠檬', avatar: null, isMe: true, identity: '自己', gender: 'neutral' };
  const cheng: User = { id: 'u_cheng', name: '阿澄', avatar: null, isMe: false, identity: '朋友', gender: 'neutral' };
  const man: User = { id: 'u_man', name: '林小满', avatar: null, isMe: false, identity: '朋友', gender: 'neutral' };
  const bear: Sticker = {
    id: 'stk_received',
    name: '收到！',
    dataUrl: DEMO_STICKER_DATA_URL,
    format: 'png',
    categoryId: 'cat_hand',
    favorite: true,
    createdAt: stamp,
  };
  const messageBase = { time: '16:24' };
  const messages: Message[] = [
    { id: 'm_demo_01', kind: 'text', senderId: man.id, time: '昨天 21:36', text: '周末要不要去江边看日落？' },
    { id: 'm_demo_02', kind: 'text', senderId: cheng.id, time: '昨天 21:36', text: '我投一票！听说这周的晚霞特别好看。' },
    { id: 'm_demo_03', kind: 'text', senderId: me.id, time: '16:18', text: '好耶，那就周六下午集合～' },
    { id: 'm_demo_04', kind: 'image', senderId: man.id, time: '16:18', image: DEMO_PHOTO_DATA_URL },
    { id: 'm_demo_05', kind: 'text', senderId: me.id, time: '16:24', text: '看完日落去吃客家菜，位置我都订好啦' },
    {
      id: 'm_demo_06',
      kind: 'location',
      senderId: me.id,
      ...messageBase,
      location: createDefaultLocation(),
    },
    {
      id: 'm_demo_07',
      kind: 'sticker',
      senderId: cheng.id,
      ...messageBase,
      source: 'custom',
      content: DEMO_STICKER_DATA_URL,
      name: '收到！',
    },
    {
      id: 'm_demo_08',
      kind: 'redPacket',
      senderId: cheng.id,
      ...messageBase,
      greeting: '周末开心，奶茶我请！',
    },
    { id: 'm_demo_09', kind: 'transfer', senderId: me.id, ...messageBase, amount: 128.5, note: '周末聚餐 AA' },
    { id: 'm_demo_10', kind: 'voice', senderId: man.id, ...messageBase, duration: 6 },
    { id: 'm_demo_11', kind: 'text', senderId: me.id, ...messageBase, text: '不见不散 🙌' },
  ];
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    meta: { id: 'p_demo', name: '示例 · 周末小聚', createdAt: stamp, updatedAt: stamp },
    chat: {
      title: '周末小聚 🍲',
      unreadCount: 3,
      showUnread: true,
      inputMode: 'voice',
      inputText: '可按住 转文字',
    },
    appearance: createDefaultAppearance(),
    statusBar: { ...createDefaultStatus(), hour: 16, minute: 24, battery: 68, network: '5g', signal: 3 },
    users: [me, cheng, man],
    messages,
    stickerCategories: [defaultStickerCategory(), { id: 'cat_hand', name: '手绘回复' }],
    stickers: [bear],
    favoriteEmojis: ['😂', '🥰', '👍', '🎉', '😋', '🙌'],
    favoriteBuiltinEmojis: ['lemon-original/faces/smile'],
    favoriteWxgfEmojis: ['qq-002', 'qq-077', 'ios-001'],
    wxgfRecentIds: ['qq-002', 'ios-001', 'qq-000'],
    wxgfStickerSize: 120,
    wxgfInlineSize: 28,
    wxgfExportFrame: 0,
    exportWidth: DEFAULT_EXPORT_WIDTH,
    statusLocks: createDefaultStatusLocks(),
    statusRandomRules: createDefaultStatusRules(),
    statusDisplay: createDefaultStatusDisplay(),
    statusPresets: [],
    assetLibrary,
    randomState: { ...createDefaultRandomState(assetLibrary, 'u_man'), seed: 7152026 },
    exportRange: createDefaultExportRange(),
  };
}

export interface NewMessageOptions {
  text?: string;
  image?: string;
  duration?: number;
  greeting?: string;
  amount?: number;
  note?: string;
  location?: LocationData;
}

/** Factory for every message kind. IDs are generated by the caller for easy testing. */
export function createMessage(
  kind: MessageKind,
  id: string,
  senderId: string,
  time: string,
  options: NewMessageOptions = {},
): Message {
  switch (kind) {
    case 'text':
      return { id, kind, senderId, time, text: options.text ?? '新消息' };
    case 'image':
      return { id, kind, senderId, time, image: options.image ?? DEMO_PHOTO_DATA_URL };
    case 'sticker':
      return {
        id,
        kind,
        senderId,
        time,
        source: 'emoji',
        content: options.text ?? '😊',
        name: options.text ?? '微笑',
      };
    case 'voice':
      return { id, kind, senderId, time, duration: options.duration ?? 6 };
    case 'redPacket':
      return { id, kind, senderId, time, greeting: options.greeting ?? '恭喜发财，大吉大利' };
    case 'transfer':
      return { id, kind, senderId, time, amount: options.amount ?? 88, note: options.note ?? '微信转账' };
    case 'location':
      return { id, kind, senderId, time, location: options.location ?? createDefaultLocation() };
    case 'time':
      return { id, kind, time: '', text: options.text ?? time };
  }
}

export function createStickerCategory(name: string): StickerCategory {
  return { id: uid('cat'), name };
}

export function createSticker(
  name: string,
  dataUrl: string,
  format: Sticker['format'],
  categoryId: string,
): Sticker {
  return { id: uid('stk'), name, dataUrl, format, categoryId, favorite: false, createdAt: new Date().toISOString() };
}

export function nextUserDefaultName(users: User[]): string {
  let index = users.length;
  let candidate = `新成员 ${index}`;
  while (users.some((u) => u.name === candidate)) {
    index += 1;
    candidate = `新成员 ${index}`;
  }
  return candidate;
}
