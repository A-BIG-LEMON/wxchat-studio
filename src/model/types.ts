export const PROJECT_SCHEMA_VERSION = 1 as const;
export const DEFAULT_CATEGORY_ID = 'cat_default';
export const MIN_EXPORT_WIDTH = 320;
export const MAX_EXPORT_WIDTH = 2160;
export const DEFAULT_EXPORT_WIDTH = 780;
export const MIN_FONT_SCALE = 0.85;
export const MAX_FONT_SCALE = 1.35;
export const DEFAULT_FONT_SCALE = 1;
export const FONT_SCALE_PRESETS = [
  { id: 'small', label: '小号', scale: 0.9 },
  { id: 'standard', label: '标准', scale: 1 },
  { id: 'large', label: '大号', scale: 1.1 },
  { id: 'xlarge', label: '特大', scale: 1.2 },
  { id: 'huge', label: '超大', scale: 1.3 },
] as const;
export const EXPORT_PRESETS = [
  { id: 'standard', name: '标准 PNG', width: 390, scale: '1×', hint: '390 px 宽，适合快速预览与普通分享' },
  { id: 'hd', name: '高清 PNG', width: 780, scale: '2×', hint: '780 px 宽，文字与头像清晰锐利' },
  { id: 'long', name: '长聊天超清', width: 1170, scale: '3×', hint: '1170 px 宽，长记录也清晰，推荐保留' },
] as const;

export const PRESET_WIDTHS = EXPORT_PRESETS.map((p) => p.width);

export const LIMITS = {
  maxProjectBytes: 200 * 1024 * 1024,
  maxMessages: 1000,
  maxUsers: 50,
  maxStickers: 500,
  maxStickerCategories: 30,
  maxFavoriteEmojis: 200,
  maxWxgfRecent: 24,
  minWxgfStickerSize: 64,
  maxWxgfStickerSize: 240,
  minWxgfInlineSize: 16,
  maxWxgfInlineSize: 48,
  maxStatusPresets: 12,
  maxMessageText: 2000,
  maxMessageTime: 30,
  maxImageDataUrlChars: 24_000_000,
  maxStickerDataUrlChars: 8_000_000,
  maxAvatarDataUrlChars: 5_000_000,
  maxBackgroundDataUrlChars: 16_000_000,
  maxMapDataUrlChars: 20_000_000,
} as const;

export type NetworkType = '5g' | '4g' | 'wifi';
export type StatusSource = 'manual' | 'random';
export type StatusField = 'time' | 'battery' | 'signal' | 'network';
export type StatusLocks = Record<StatusField, boolean>;
export type StatusRandomRuleKey = 'time' | 'battery' | 'charging' | 'signal' | 'network' | 'muted';
export type StatusRandomRules = Record<StatusRandomRuleKey, boolean>;
export type StatusDraft = Omit<StatusBarConfig, 'source'>;

/** Independent visibility switches for the simulated iOS status bar. */
export interface StatusDisplayConfig {
  showBattery: boolean;
  showBatteryIcon: boolean;
  showBatteryPercent: boolean;
  showSignal: boolean;
  showNetwork: boolean;
  showTime: boolean;
}

export interface StatusPreset {
  id: string;
  name: string;
  status: StatusDraft;
}

export interface StatusBarConfig {
  hour: number;
  minute: number;
  battery: number;
  charging: boolean;
  signal: number;
  network: NetworkType;
  wifiBars: number;
  muted: boolean;
  source: StatusSource;
}

export type InputMode = 'voice' | 'text';
/** iOS system appearance used by the simulated phone screen and PNG export. */
export type PhoneTheme = 'light' | 'dark' | 'system';

export interface ChatConfig {
  title: string;
  unreadCount: number;
  showUnread: boolean;
  inputMode: InputMode;
  inputText: string;
}

export type MarkerPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

export interface AppearanceConfig {
  background: string | null;
  /** iOS-style appearance for status/nav/chat/composer; system follows Windows. */
  theme: PhoneTheme;
  /** Typography scale for the phone UI only (1 = standard, 0.85–1.35). */
  fontScale: number;
  /** CSS object-position percentages (0–100) and scale for the chat wallpaper. */
  backgroundZoom: number;
  backgroundX: number;
  backgroundY: number;
  backgroundOpacity: number;
  showSimulationMark: boolean;
  markerText: string;
  /** Where the optional "simulated content" mark sits inside the chat area. */
  markerPosition: MarkerPosition;
}

export interface User {
  id: string;
  name: string;
  avatar: string | null;
  isMe: boolean;
  /** Optional profile metadata generated from avatar pools. */
  identity?: string;
  gender?: AvatarGender;
}

export type AvatarGender = 'male' | 'female' | 'neutral';
export type LibraryImageFormat = 'png' | 'jpeg' | 'webp';

/** One embedded image in an avatar or background pool. Kept inside the project. */
export interface LibraryImageItem {
  id: string;
  name: string;
  dataUrl: string;
  format: LibraryImageFormat;
  width: number;
  height: number;
  bytes: number;
  /** Built-in sample artwork can be restored without a network connection. */
  builtin?: boolean;
}

export interface AvatarPool {
  id: string;
  name: string;
  category: string;
  gender: AvatarGender;
  identity: string;
  enabled: boolean;
  /** Relative weight when this pool participates in a multi-pool draw. */
  weight: number;
  items: LibraryImageItem[];
}

export interface NicknameItem {
  id: string;
  value: string;
}

export interface NicknamePool {
  id: string;
  name: string;
  category: string;
  enabled: boolean;
  weight: number;
  items: NicknameItem[];
}

export interface BackgroundPool {
  id: string;
  name: string;
  category: string;
  enabled: boolean;
  weight: number;
  items: LibraryImageItem[];
}

export interface AssetLibrary {
  version: 1;
  avatarPools: AvatarPool[];
  nicknamePools: NicknamePool[];
  backgroundPools: BackgroundPool[];
}

export type RandomLockKey = 'avatar' | 'nickname' | 'identity' | 'background' | 'status';
export type RandomLocks = Record<RandomLockKey, boolean>;

/** Reference-only snapshot: image payloads stay in the library, never duplicated here. */
export interface RandomAppliedSnapshot {
  targetUserId: string;
  userName: string;
  avatarPoolId: string | null;
  avatarItemId: string | null;
  nickname: string;
  identity: string;
  gender: AvatarGender;
  chatTitle: string;
  backgroundPoolId: string | null;
  backgroundItemId: string | null;
  status: StatusDraft;
}

export interface RandomHistoryEntry {
  id: string;
  createdAt: string;
  seed: number;
  favorite: boolean;
  label: string;
  snapshot: RandomAppliedSnapshot;
}

export interface RandomTemplate {
  id: string;
  name: string;
  description: string;
  memberCount: number;
  identity: string;
  genderBias: 'any' | 'male' | 'female';
  avatarPoolIds: string[];
  nicknamePoolIds: string[];
  backgroundPoolIds: string[];
  titlePattern: string;
  builtin?: boolean;
}

export interface RandomState {
  locks: RandomLocks;
  /** Which dimensions participate in a combined random run. */
  enabledItems: RandomLockKey[];
  /** Keep using the same seed instead of rolling a fresh one after each run. */
  fixedSeed: boolean;
  seed: number;
  targetUserId: string | null;
  selectedAvatarPoolIds: string[];
  /** Optional per-member override; empty or missing falls back to the shared avatar pool selection. */
  memberAvatarPoolIds: Record<string, string[]>;
  selectedNicknamePoolIds: string[];
  selectedBackgroundPoolIds: string[];
  avatarGenderFilter: 'any' | 'male' | 'female';
  avatarIdentityFilter: string;
  excludeRecentAvatars: boolean;
  excludeUsedNicknames: boolean;
  recentAvatarIds: string[];
  recentNicknameValues: string[];
  history: RandomHistoryEntry[];
  templates: RandomTemplate[];
}

export interface ExportRange {
  mode: 'all' | 'custom';
  startMessageId: string | null;
  endMessageId: string | null;
}

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LocationData {
  name: string;
  address: string;
  mapImage: string | null;
  crop: CropRect;
  zoom: number;
  markerX: number;
  markerY: number;
  markerLabel: string;
}

interface MessageBase {
  id: string;
  /** Displayed above the message when it differs from the previous time label. */
  time: string;
}

/**
 * A self-contained snapshot of the message being quoted. It deliberately has
 * no live reference back to the source message: editing, deleting or moving
 * the original never changes an already-quoted bubble.
 */
export interface MessageQuote {
  messageId: string;
  senderName: string;
  kind: 'text' | 'emoji' | 'sticker' | 'image' | 'voice' | 'redPacket' | 'transfer' | 'location';
  /** Text shown beside the sender name. For stickers this is the fallback label. */
  text: string;
  /** Snapshot of an imported PNG / GIF / WebP sticker (data URL). */
  thumbnail?: string;
  /** Bundled original sticker id resolved against the local registry. */
  builtinId?: string;
}

interface SentMessageBase extends MessageBase {
  senderId: string;
  /** Present when this sent message is a reply with a quoted snapshot. */
  quote?: MessageQuote;
}

export interface TextMessage extends SentMessageBase {
  kind: 'text';
  text: string;
  /** Centered WeChat system tip, e.g. a red-packet collection receipt. */
  notice?: SystemNotice;
}

export interface SystemNotice {
  kind: 'redPacketReceived';
  /** The participant who opened the packet. */
  actorName: string;
  /** The participant who sent it. */
  senderName: string;
  /** Used to keep a receipt in sync with its originating bubble. */
  sourceMessageId: string;
}

export interface ImageMessage extends SentMessageBase {
  kind: 'image';
  image: string;
}

export interface StickerMessage extends SentMessageBase {
  kind: 'sticker';
  source: 'emoji' | 'custom' | 'wxgf';
  content: string;
  name?: string;
  /** Optional id of a bundled vector sticker, uploaded sticker, or WXGF asset. */
  stickerId?: string;
  /** Rendered edge length (CSS px) for a WXGF asset; default 120. */
  wxgfSize?: number;
  /** PNG export frame for animated WXGF (0-based); playback loops all frames. */
  wxgfFrame?: number;
}

export interface VoiceMessage extends SentMessageBase {
  kind: 'voice';
  duration: number;
}

export interface RedPacketMessage extends SentMessageBase {
  kind: 'redPacket';
  greeting: string;
  /** Absent in older project files; absent means an unopened packet. */
  status?: FinanceStatus;
}

export interface TransferMessage extends SentMessageBase {
  kind: 'transfer';
  amount: number;
  note: string;
  /** Absent in older project files; absent means awaiting payment. */
  status?: FinanceStatus;
}

export type FinanceStatus = 'pending' | 'completed';

export interface LocationMessage extends SentMessageBase {
  kind: 'location';
  location: LocationData;
}

export interface TimeMessage extends MessageBase {
  kind: 'time';
  text: string;
}

export type Message =
  | TextMessage
  | ImageMessage
  | StickerMessage
  | VoiceMessage
  | RedPacketMessage
  | TransferMessage
  | LocationMessage
  | TimeMessage;

export type SentMessage = Exclude<Message, TimeMessage>;
export type MessageKind = Message['kind'];
/** Composer entries: every real message kind plus the GIF upload shortcut. */
export type ComposerKind = MessageKind | 'gif';

export interface StickerCategory {
  id: string;
  name: string;
}

/** Embedded raster formats. Stickers themselves are restricted to png / gif / webp. */
export type StickerFormat = 'png' | 'gif' | 'webp' | 'jpeg';

export interface Sticker {
  id: string;
  name: string;
  dataUrl: string;
  format: StickerFormat;
  categoryId: string;
  favorite: boolean;
  createdAt: string;
}

export interface ProjectMeta {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  schemaVersion: typeof PROJECT_SCHEMA_VERSION;
  meta: ProjectMeta;
  chat: ChatConfig;
  appearance: AppearanceConfig;
  statusBar: StatusBarConfig;
  users: User[];
  messages: Message[];
  stickerCategories: StickerCategory[];
  stickers: Sticker[];
  favoriteEmojis: string[];
  /** Ids from the bundled open-licensed sticker packs that the user starred. */
  favoriteBuiltinEmojis: string[];
  /** Favourite ids from the unified WXGF/iOS registry. */
  favoriteWxgfEmojis: string[];
  /** Most recently sent WXGF ids, newest first (max 24). */
  wxgfRecentIds: string[];
  /** Default sticker edge (64–240 px) for newly sent WXGF messages. */
  wxgfStickerSize: number;
  /** Default inline edge (16–48 px) when inserting WXGF into text. */
  wxgfInlineSize: number;
  /** Frame shown on PNG export for animated WXGF (default 0). */
  wxgfExportFrame: number;
  exportWidth: number;
  /** Locks only affect status-bar randomisation; manual editing still works. */
  statusLocks: StatusLocks;
  /** Independent switches controlling which fields a random action may touch. */
  statusRandomRules: StatusRandomRules;
  /** Visibility switches, never modified by random actions. */
  statusDisplay: StatusDisplayConfig;
  /** Saved status combinations, applied by a single click. */
  statusPresets: StatusPreset[];
  /** Local-only asset pools for avatars, nicknames and chat wallpapers. */
  assetLibrary: AssetLibrary;
  /** Seed, locks, selections and history of the random event centre. */
  randomState: RandomState;
  /** Which contiguous messages are included in the full-chat PNG renderer. */
  exportRange: ExportRange;
}

export interface Board {
  project: Project;
  /** Monotonic edit counter; every mutating action increments it. */
  revision: number;
  /** Edit counter that was last persisted to disk. */
  savedRevision: number;
}

export function findMe(project: Project): User {
  return project.users.find((u) => u.isMe) ?? project.users[0];
}

export function findUser(project: Project, id: string): User | undefined {
  return project.users.find((u) => u.id === id);
}

export function isSentMessage(message: Message): message is SentMessage {
  return message.kind !== 'time';
}

let rgiEmojiPattern: RegExp | null | undefined;

function getRgiEmojiPattern(): RegExp | null {
  if (rgiEmojiPattern !== undefined) return rgiEmojiPattern;
  try {
    // RGI = Recommended for General Interchange. The `v` flag understands
    // ZWJ families, skin-tone modifiers, flags, keycaps and VS16 sequences.
    rgiEmojiPattern = new RegExp('^\\p{RGI_Emoji}$', 'v');
  } catch {
    rgiEmojiPattern = null;
  }
  return rgiEmojiPattern;
}

/**
 * True only for one standards-compliant emoji sequence (or one emoji with
 * variation selectors / skin tone / ZWJ joins). Plain letters, digits, CJK
 * characters and runs of multiple emoji are rejected.
 */
export function isEmojiCharacter(value: string): boolean {
  if (typeof value !== 'string' || value.length === 0 || value.length > 64 || value.trim() !== value) return false;
  if (/\s/.test(value)) return false;
  const pattern = getRgiEmojiPattern();
  if (pattern) return pattern.test(value);
  // Older WebViews without the Unicode `v` flag: stay strict. Require one
  // grapheme cluster whose code points all belong to the closed emoji set;
  // never accept arbitrary pictographs mixed with letters or extra emoji.
  if (typeof Intl.Segmenter !== 'function') return false;
  const graphemes = Array.from(new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(value));
  if (graphemes.length !== 1) return false;
  return /^(?=.*(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3))[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\p{Emoji_Component}\uFE0F\u200D\u20E3]+$/u.test(value);
}
