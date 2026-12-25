import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  LIMITS,
  type Message,
  type MessageQuote,
  type Project,
  type RedPacketMessage,
  type Sticker,
  type TransferMessage,
  type User,
} from '../model/types';
import type { AppDispatch } from '../model/reducer';
import { clockLabel, createDefaultLocation, uid } from '../model/defaults';
import type { EmojiAsset } from '../emoji/registry';
import { makeWxgfInlineToken, type WxgfAsset } from '../wxgf/registry';
import type { NoticeKind } from './notifier';
import { Avatar, PhoneScreen, type MessageMenuAction } from './PhoneScreen';
import { NativeEmojiPanel } from './NativeEmojiPanel';
import {
  Check,
  Clock,
  Close,
  Download,
  Folder,
  ImageIcon,
  Info,
  Palette,
  Plus,
  Save,
  Settings,
  Shuffle,
  SmileyIcon,
  Sparkles,
  Trash,
  Users,
  Warning,
  Gift,
  Transfer,
  MapPin,
  BackChevron,
} from './icons';

type NotifyFn = (kind: NoticeKind, text: string) => void;
type Busy = 'save' | 'open' | null;
type Panel = 'status' | 'random' | null;
type SendAction = 'redPacket' | 'transfer' | 'location';
const PLACE_PRESETS = [
  { name: '江畔晚风观景台', address: '滨江路 18 号 · 城市公园东门' },
  { name: '城市公园东门', address: '滨江路 16 号' },
  { name: '滨江路地铁站', address: '滨江路 28 号 · 2 号线 A 口' },
  { name: '万象城 · 南门', address: '登峰大道 66 号' },
  { name: '赣州站', address: '赣江源大道 88 号' },
];

export interface V11StudioProps {
  project: Project;
  exportProject: Project;
  dispatch: AppDispatch;
  notify: NotifyFn;
  dirty: boolean;
  filePath: string | null;
  hasUnsavedNew: boolean;
  busy: Busy;
  senderId: string;
  onSelectSender: (id: string) => void;
  emojiOpen: boolean;
  emojiButtonRef: React.RefObject<HTMLDivElement | null>;
  emojiInsertTarget: { index: number } | null;
  emojiMode: 'insert' | 'send';
  onEmojiModeChange: (mode: 'insert' | 'send') => void;
  onToggleEmoji: () => void;
  onCloseEmoji: () => void;
  onToggleVoiceMode: () => void;
  onSendSticker: (sticker: Sticker) => boolean;
  onSendEmoji: (emoji: string) => boolean;
  onSendBuiltin: (asset: EmojiAsset) => boolean;
  onSendWxgf: (asset: WxgfAsset) => boolean;
  onInsertWxgf: (asset: WxgfAsset) => boolean;
  onInsertEmoji: (emoji: string) => boolean;
  onSave: () => void;
  onSaveAs: () => void;
  onOpenProject: () => void;
  onNewProject: (kind: 'blank' | 'demo') => void;
  onExport: () => void;
  onOpenMaterials: () => void;
  onOpenLegacyRandom: () => void;
  onOpenAdvanced: (tab: 'chat' | 'message' | 'status' | 'stickers') => void;
  onRandomizeStatus: () => void;
  onSelectMessage: (id: string | null) => void;
  onMessageAction: (message: Message, action: MessageMenuAction) => void;
  quoteDraft: MessageQuote | null;
  onCancelQuote: () => void;
  quoteReplyText: string;
  onQuoteReplyTextChange: (value: string) => void;
  onQuoteReplySend: () => void;
  onComposerChange: (value: string) => void;
  onComposerSend: () => void;
  onInlineTextCommit: (id: string, text: string) => boolean;
  clearedBackup: Message[] | null;
  onClearChat: () => void;
  onUndoClear: () => void;
}

function randomIndex(length: number): number {
  if (length <= 1) return 0;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bucket = new Uint32Array(1);
    crypto.getRandomValues(bucket);
    return (bucket[0] as number) % length;
  }
  return Math.floor(Math.random() * length);
}

function shuffled<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomIndex(i + 1);
    [copy[i], copy[j]] = [copy[j] as T, copy[i] as T];
  }
  return copy;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('读取文件失败'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('无法解码这张图片'));
    image.src = src;
  });
}

const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

/** Crops any supported picture to a 320px square avatar (center crop, WebP). */
async function prepareAvatar(file: File): Promise<string> {
  const source = await readFileAsDataUrl(file);
  const image = await loadImage(source);
  const side = Math.min(image.naturalWidth, image.naturalHeight);
  if (!side) throw new Error('图片尺寸无效');
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('当前环境不支持画布处理');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, 320, 320);
  const out = canvas.toDataURL('image/webp', 0.9);
  if (out.length > LIMITS.maxAvatarDataUrlChars) throw new Error('处理后的头像仍然过大，请换一张更小的图片');
  return out;
}

/** Keeps the original image when it fits; otherwise downscales to 1600px JPEG. */
async function prepareChatImage(file: File): Promise<string> {
  const source = await readFileAsDataUrl(file);
  if (source.length <= LIMITS.maxImageDataUrlChars) return source;
  const image = await loadImage(source);
  const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('当前环境不支持画布处理');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const out = canvas.toDataURL('image/jpeg', 0.88);
  if (out.length > LIMITS.maxImageDataUrlChars) throw new Error('图片体积超出单条消息上限，请换一张更小的图片');
  return out;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function RoleEditor({
  project,
  dispatch,
  notify,
  activeId,
  onSelect,
  onCloseRolePulse,
  pulse,
  messageCount,
  onClearChat,
}: {
  project: Project;
  dispatch: AppDispatch;
  notify: NotifyFn;
  activeId: string;
  onSelect: (id: string) => void;
  onCloseRolePulse: () => void;
  pulse: boolean;
  messageCount: number;
  onClearChat: () => void;
}) {
  const stripRef = useRef<HTMLDivElement | null>(null);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const sidebarRef = useRef<HTMLElement | null>(null);
  const cancelNameRef = useRef(false);
  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');

  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return undefined;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) return;
      if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
        event.preventDefault();
        strip.scrollLeft += event.deltaY;
      }
    };
    strip.addEventListener('wheel', onWheel, { passive: false });
    return () => strip.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    if (!pulse) return undefined;
    sidebarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    const timer = window.setTimeout(onCloseRolePulse, 1100);
    return () => window.clearTimeout(timer);
  }, [pulse, onCloseRolePulse]);

  const avatarCandidates = (() => {
    const library = project.assetLibrary;
    const active = library.avatarPools.filter((pool) => pool.enabled && pool.items.length > 0);
    const pools = active.length > 0 ? active : library.avatarPools.filter((pool) => pool.items.length > 0);
    return pools.flatMap((pool) => pool.items);
  })();
  const nicknameCandidates = (() => {
    const library = project.assetLibrary;
    const active = library.nicknamePools.filter((pool) => pool.enabled && pool.items.length > 0);
    const pools = active.length > 0 ? active : library.nicknamePools.filter((pool) => pool.items.length > 0);
    return pools.flatMap((pool) => pool.items.map((item) => item.value.trim()).filter(Boolean));
  })();

  const randomizeOne = (user: User) => {
    if (avatarCandidates.length === 0 && nicknameCandidates.length === 0) {
      notify('error', '素材库里还没有可用的头像或昵称，请打开素材库添加');
      return;
    }
    const patch: Partial<Pick<User, 'name' | 'avatar'>> = {};
    if (avatarCandidates.length > 0) {
      const candidates = avatarCandidates.length > 1
        ? avatarCandidates.filter((item) => item.dataUrl !== user.avatar)
        : avatarCandidates;
      patch.avatar = candidates[randomIndex(candidates.length)]!.dataUrl;
    }
    if (nicknameCandidates.length > 0) {
      const candidates = nicknameCandidates.length > 1
        ? nicknameCandidates.filter((value) => value !== user.name)
        : nicknameCandidates;
      patch.name = candidates[randomIndex(candidates.length)]!;
    }
    if (Object.keys(patch).length === 0) return;
    if (!dispatch({ type: 'user/update', id: user.id, patch })) {
      notify('error', '随机失败：项目体积超出限制');
      return;
    }
    notify('ok', `已随机「${user.name}」${patch.name ? ` → ${patch.name}` : ''}${patch.avatar ? ' · 已更换头像' : ''}`);
  };

  const randomizeAll = () => {
    if (avatarCandidates.length === 0 && nicknameCandidates.length === 0) {
      notify('error', '素材库里还没有可用的头像或昵称，请打开素材库添加');
      return;
    }
    const avatars = shuffled(avatarCandidates);
    const nicknames = shuffled(nicknameCandidates);
    let changed = 0;
    project.users.forEach((user, index) => {
      const patch: Partial<Pick<User, 'name' | 'avatar'>> = {};
      if (avatars.length > 0) patch.avatar = avatars[index % avatars.length]!.dataUrl;
      if (nicknames.length > 0) patch.name = nicknames[index % nicknames.length]!;
      if (dispatch({ type: 'user/update', id: user.id, patch })) changed += 1;
    });
    notify(changed > 0 ? 'ok' : 'error', changed > 0 ? `已随机 ${changed} 个角色的头像和昵称` : '随机失败：项目体积超出限制');
  };

  const pickAvatar = (userId: string) => {
    inputRefs.current[userId]?.click();
  };

  const onAvatarFile = async (user: User, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      notify('error', '头像仅支持 PNG / JPG / WebP / GIF 图片');
      return;
    }
    try {
      const dataUrl = await prepareAvatar(file);
      if (!dispatch({ type: 'user/update', id: user.id, patch: { avatar: dataUrl } })) {
        notify('error', '头像更新失败：项目体积超出限制');
        return;
      }
      notify('ok', `已更换「${user.name}」的头像`);
    } catch (error) {
      notify('error', `头像处理失败：${errorText(error)}`);
    }
  };

  const beginNameEdit = (user: User) => {
    cancelNameRef.current = false;
    setNameDraft(user.name);
    setEditingNameId(user.id);
  };

  const commitName = (userId: string) => {
    if (cancelNameRef.current) {
      cancelNameRef.current = false;
      return;
    }
    const user = project.users.find((item) => item.id === userId);
    const next = Array.from(nameDraft.trim()).slice(0, 24).join('');
    setEditingNameId(null);
    if (!user) return;
    if (!next) {
      setNameDraft(user.name);
      notify('info', '名称不能为空，已保留原名');
      return;
    }
    if (next === user.name) return;
    if (!dispatch({ type: 'user/update', id: userId, patch: { name: next } })) {
      notify('error', '名称修改失败');
      return;
    }
    notify('ok', `已改名为「${next}」`);
  };

  const addMember = () => {
    if (project.users.length >= LIMITS.maxUsers) {
      notify('error', `最多只能添加 ${LIMITS.maxUsers} 个角色`);
      return;
    }
    const existing = new Set(project.users.map((user) => user.name));
    let serial = project.users.filter((user) => !user.isMe).length + 1;
    let name = `新朋友${serial}`;
    while (existing.has(name)) {
      serial += 1;
      name = `新朋友${serial}`;
    }
    const user: User = { id: uid('u'), name, avatar: null, isMe: false };
    if (!dispatch({ type: 'user/add', user })) {
      notify('error', '添加角色失败：项目体积超出限制或已达人数上限');
      return;
    }
    setEditingNameId(user.id);
    setNameDraft(name);
    if (project.users.length + 1 >= 3) notify('ok', `已添加「${name}」，群聊标题自动更新为 ${project.users.length + 1} 人`);
    else notify('ok', `已添加「${name}」，3 人起自动成为群聊并显示人数`);
    window.setTimeout(() => {
      const input = document.querySelector<HTMLInputElement>(`[data-testid="role-name-input-${user.id}"]`);
      input?.focus();
      input?.select();
    }, 80);
  };

  const removeMember = (user: User) => {
    if (user.isMe) return;
    if (project.users.length <= 2) {
      notify('info', '至少保留两位角色才能保留聊天关系');
      return;
    }
    if (!window.confirm(`移除「${user.name}」？TA 名下已写的消息也会一并移除，其他角色和素材不受影响。`)) return;
    if (!dispatch({ type: 'user/delete', id: user.id })) {
      notify('error', '无法移除该角色');
      return;
    }
    if (editingNameId === user.id) setEditingNameId(null);
    notify('info', `已移除「${user.name}」；当前 ${project.users.length - 1} 人${project.users.length - 1 >= 3 ? '（群聊）' : ''}`);
  };

  const isGroup = project.users.length >= 3;
  const baseTitle = project.chat.title.replace(/\s*[（(]\s*\d+\s*[）)]\s*$/u, '').trimEnd();

  return (
    <aside
      ref={sidebarRef}
      className={`v11-sidebar${pulse ? ' is-pulsing' : ''}`}
      aria-label="角色编辑台"
      data-testid="v11-role-editor"
    >
      <header className="v11-side-head">
        <div>
          <p className="v11-eyebrow">角色导演台</p>
          <h2>现在由谁发言？</h2>
        </div>
        <span className={`v11-group-pill${isGroup ? ' is-group' : ''}`} data-testid="chat-type-pill">
          {isGroup ? `群聊 · ${project.users.length} 人` : '单聊 · 2 人'}
        </span>
      </header>

      <div className="v11-speaker-strip" ref={stripRef} data-testid="speaker-strip" aria-label="点击头像切换发言人">
        {project.users.map((user) => {
          const active = user.id === activeId;
          return (
            <button
              key={user.id}
              type="button"
              className={`v11-speaker${active ? ' is-active' : ''}`}
              data-testid={`speaker-chip-${user.id}`}
              aria-pressed={active}
              title={`点击以 ${user.name} 发言`}
              onClick={() => onSelect(user.id)}
            >
              <span className="v11-speaker-avatar">
                <Avatar user={user} interactive />
                {active && <span className="v11-speaker-check"><Check size={11} strokeWidth={3} /></span>}
              </span>
              <span className="v11-speaker-name">{user.name}</span>
              <span className="v11-speaker-role">{user.isMe ? '我' : active ? '发言人' : '成员'}</span>
            </button>
          );
        })}
      </div>
      <p className="v11-wheel-hint">滚轮 / 双指横扫查看更多 · 聊天里点头像也能切换</p>

      <div className="v11-section-bar">
        <h3>角色编辑</h3>
        <span>点头像换图 · 点名字改名</span>
      </div>
      <div className="v11-role-list" data-testid="role-list">
        {project.users.map((user) => {
          const active = user.id === activeId;
          const editing = editingNameId === user.id;
          return (
            <div key={user.id} className={`v11-role-row${active ? ' is-active' : ''}`} data-testid={`role-row-${user.id}`}>
              <button
                type="button"
                className="v11-role-avatar-btn"
                data-testid={`role-avatar-${user.id}`}
                title="点击更换头像"
                aria-label={`更换${user.name}的头像`}
                onClick={() => pickAvatar(user.id)}
              >
                <Avatar user={user} interactive />
                <span className="v11-camera-dot" aria-hidden="true"><ImageIcon size={11} /></span>
              </button>
              <input
                ref={(node) => { inputRefs.current[user.id] = node; }}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="v11-file-hidden"
                data-testid={`avatar-input-${user.id}`}
                onChange={(event) => void onAvatarFile(user, event)}
              />
              <div className="v11-role-main">
                {editing ? (
                  <input
                    type="text"
                    className="v11-name-input"
                    data-testid={`role-name-input-${user.id}`}
                    aria-label="修改角色名称"
                    value={nameDraft}
                    maxLength={24}
                    autoFocus
                    onFocus={(event) => event.currentTarget.select()}
                    onChange={(event) => setNameDraft(event.target.value)}
                    onBlur={() => commitName(user.id)}
                    onKeyDown={(event) => {
                      if (event.nativeEvent.isComposing) return;
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        event.currentTarget.blur();
                      } else if (event.key === 'Escape') {
                        event.preventDefault();
                        cancelNameRef.current = true;
                        event.currentTarget.blur();
                      }
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    className="v11-role-name"
                    data-testid={`role-name-${user.id}`}
                    title="点击直接编辑名称"
                    onClick={() => beginNameEdit(user)}
                  >
                    <span>{user.name}</span>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
                  </button>
                )}
                <div className="v11-role-meta">
                  <span>{user.isMe ? '主角 · 我' : '对话成员'}</span>
                  {active && <span className="v11-speaking-dot">正在发言</span>}
                </div>
              </div>
              <button
                type="button"
                className="v11-dice-btn"
                data-testid={`role-dice-${user.id}`}
                title="随机这个角色的头像和昵称"
                aria-label={`随机${user.name}的头像和昵称`}
                onClick={() => randomizeOne(user)}
              >
                <span aria-hidden="true">🎲</span>
                <span>随机</span>
              </button>
              {!user.isMe && (
                <button
                  type="button"
                  className="v11-role-remove"
                  data-testid={`role-remove-${user.id}`}
                  title={project.users.length <= 2 ? '至少保留两位角色' : '移除这个角色'}
                  aria-label={`移除${user.name}`}
                  disabled={project.users.length <= 2}
                  onClick={() => removeMember(user)}
                >
                  <Close size={13} />
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="v11-role-actions">
        <button type="button" className="v11-add-member" onClick={addMember} data-testid="role-add">
          <Plus size={15} strokeWidth={2.4} />
          添加角色
          <span>第 3 人起自动成为群聊</span>
        </button>
        <button type="button" className="v11-dice-all" onClick={randomizeAll} data-testid="role-dice-all" title="随机全部角色的头像与昵称">
          <Shuffle size={14} />
          全部随机
        </button>
      </div>

      <div className="v11-group-preview" data-testid="group-title-preview">
        <span className="v11-preview-label">标题预览</span>
        <strong>{baseTitle || '聊天'} {isGroup ? `（${project.users.length}）` : ''}</strong>
        <span className={`v11-preview-tag${isGroup ? ' on' : ''}`}>{isGroup ? '群聊已生效' : '3 人成群'}</span>
      </div>

      <footer className="v11-side-footer">
        <p className="v11-side-foot">
          <span className="v11-tip-dot" />
          点气泡改字 · Enter 保存 · Esc 取消
        </p>
        <button
          type="button"
          className="v11-quick-clear"
          onClick={onClearChat}
          disabled={messageCount === 0}
          data-testid="clear-chat"
          title="只清空聊天消息，角色、头像、标题、主题和素材全部保留"
        >
          <Trash size={13} />
          清空聊天
        </button>
      </footer>
    </aside>
  );
}

function Toggle({
  checked,
  onChange,
  label,
  testId,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  testId?: string;
}) {
  return (
    <label className="v11-toggle">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} data-testid={testId} />
      <span className="v11-toggle-track" aria-hidden="true"><span /></span>
      <span>{label}</span>
    </label>
  );
}

function StatusPanel({
  project,
  dispatch,
  onClose,
  onRandomizeStatus,
}: {
  project: Project;
  dispatch: AppDispatch;
  onClose: () => void;
  onRandomizeStatus: () => void;
}) {
  const status = project.statusBar;
  const display = project.statusDisplay;
  const setStatus = (patch: Partial<Pick<Project['statusBar'], 'hour' | 'minute' | 'battery' | 'charging' | 'signal' | 'network' | 'wifiBars' | 'muted'>>) => {
    dispatch({ type: 'status/set', patch });
  };
  const setDisplay = (patch: Partial<Project['statusDisplay']>) => {
    dispatch({ type: 'statusDisplay/set', patch });
  };
  const setAppearance = (patch: Partial<Project['appearance']>) => {
    dispatch({ type: 'appearance/set', patch });
  };
  const timeValue = `${String(status.hour).padStart(2, '0')}:${String(status.minute).padStart(2, '0')}`;
  const isWifi = status.network === 'wifi';
  const fontPercent = Math.round(project.appearance.fontScale * 100);

  return (
    <section className="v11-float-card v11-status-panel" role="dialog" aria-label="状态栏设置" data-testid="status-panel">
      <header className="v11-float-head">
        <div>
          <p className="v11-eyebrow">iOS 状态栏</p>
          <h2>时间、信号与电量</h2>
        </div>
        <button type="button" className="v11-icon-close" onClick={onClose} aria-label="关闭状态栏设置"><Close size={17} /></button>
      </header>

      <div className="v11-form-row">
        <span className="v11-form-label">时间</span>
        <input
          type="time"
          className="v11-time-input"
          value={timeValue}
          data-testid="status-time-input"
          onChange={(event) => {
            const match = /^(\d{1,2}):(\d{2})/.exec(event.target.value);
            if (!match) return;
            setStatus({ hour: Math.min(23, Number(match[1])), minute: Math.min(59, Number(match[2])) });
          }}
        />
        <Toggle checked={status.muted} onChange={(muted) => setStatus({ muted })} label="静音" testId="status-muted" />
      </div>

      <div className="v11-form-block">
        <div className="v11-form-line">
          <span className="v11-form-label">电量</span>
          <input
            type="range"
            min={0}
            max={100}
            value={status.battery}
            className="v11-range"
            data-testid="status-battery-range"
            onChange={(event) => setStatus({ battery: Number(event.target.value) })}
          />
          <output className="v11-output">{status.battery}%</output>
        </div>
        <div className="v11-chipline">
          <Toggle checked={status.charging} onChange={(charging) => setStatus({ charging })} label="正在充电" testId="status-charging" />
          <Toggle checked={display.showBatteryPercent} onChange={(showBatteryPercent) => setDisplay({ showBatteryPercent })} label="电量数字" testId="status-show-percent" />
        </div>
      </div>

      <div className="v11-form-block">
        <span className="v11-form-label">网络</span>
        <div className="v11-segment" role="group" aria-label="网络类型">
          {(['5g', '4g', 'wifi'] as const).map((network) => (
            <button
              key={network}
              type="button"
              className={status.network === network ? 'is-active' : ''}
              data-testid={`status-network-${network}`}
              onClick={() => setStatus({ network })}
            >
              {network === '5g' ? '5G' : network === '4g' ? '4G' : 'Wi‑Fi'}
            </button>
          ))}
        </div>
        <div className="v11-signal-line">
          <span className="v11-form-label">{isWifi ? 'Wi‑Fi 格数' : '信号格数'}</span>
          <div className="v11-step-buttons">
            <button type="button" onClick={() => setStatus(isWifi ? { wifiBars: Math.max(1, status.wifiBars - 1) } : { signal: Math.max(1, status.signal - 1) })} aria-label="减少一格">−</button>
            <output data-testid="status-signal-value">{isWifi ? status.wifiBars : status.signal} / {isWifi ? 3 : 4}</output>
            <button type="button" onClick={() => setStatus(isWifi ? { wifiBars: Math.min(3, status.wifiBars + 1) } : { signal: Math.min(4, status.signal + 1) })} aria-label="增加一格">＋</button>
          </div>
        </div>
      </div>

      <div className="v11-form-block">
        <span className="v11-form-label">显示项目</span>
        <div className="v11-check-grid">
          <Toggle checked={display.showTime} onChange={(showTime) => setDisplay({ showTime })} label="时间" testId="status-show-time" />
          <Toggle checked={display.showSignal} onChange={(showSignal) => setDisplay({ showSignal })} label="信号 / Wi‑Fi" testId="status-show-signal" />
          <Toggle checked={display.showNetwork} onChange={(showNetwork) => setDisplay({ showNetwork })} label="网络制式" testId="status-show-network" />
          <Toggle checked={display.showBattery} onChange={(showBattery) => setDisplay({ showBattery })} label="电池图标" testId="status-show-battery" />
        </div>
      </div>

      <div className="v11-form-block">
        <span className="v11-form-label">界面</span>
        <div className="v11-segment" role="group" aria-label="聊天界面主题">
          {(['light', 'dark', 'system'] as const).map((theme) => (
            <button
              key={theme}
              type="button"
              className={project.appearance.theme === theme ? 'is-active' : ''}
              data-testid={`theme-${theme}`}
              onClick={() => setAppearance({ theme })}
            >
              {theme === 'light' ? '浅色' : theme === 'dark' ? '深色' : '自动'}
            </button>
          ))}
        </div>
        <div className="v11-font-line">
          <span className="v11-form-label">文字大小</span>
          <div className="v11-step-buttons">
            <button type="button" onClick={() => setAppearance({ fontScale: Math.max(0.85, Math.round((project.appearance.fontScale - 0.05) * 100) / 100) })} aria-label="缩小字体">A−</button>
            <output>{fontPercent}%</output>
            <button type="button" onClick={() => setAppearance({ fontScale: Math.min(1.25, Math.round((project.appearance.fontScale + 0.05) * 100) / 100) })} aria-label="放大字体">A＋</button>
          </div>
        </div>
      </div>

      <div className="v11-float-foot">
        <button type="button" className="v11-btn-soft" onClick={onRandomizeStatus} data-testid="status-randomize">
          <Shuffle size={15} /> 随机一组
        </button>
        <button type="button" className="v11-btn-primary" onClick={onClose}>完成</button>
      </div>
    </section>
  );
}

function RandomPanel({
  project,
  dispatch,
  notify,
  onClose,
  onRandomizeStatus,
  onOpenMaterials,
  onOpenLegacyRandom,
}: {
  project: Project;
  dispatch: AppDispatch;
  notify: NotifyFn;
  onClose: () => void;
  onRandomizeStatus: () => void;
  onOpenMaterials: () => void;
  onOpenLegacyRandom: () => void;
}) {
  const avatarCount = project.assetLibrary.avatarPools.filter((p) => p.enabled).reduce((n, p) => n + p.items.length, 0);
  const nicknameCount = project.assetLibrary.nicknamePools.filter((p) => p.enabled).reduce((n, p) => n + p.items.length, 0);
  const backgroundItems = project.assetLibrary.backgroundPools.filter((p) => p.enabled).flatMap((p) => p.items);

  const randomizeMembers = (): number => {
    const pools = project.assetLibrary.avatarPools.filter((p) => p.enabled && p.items.length > 0);
    const nickPools = project.assetLibrary.nicknamePools.filter((p) => p.enabled && p.items.length > 0);
    const avatars = shuffled(pools.flatMap((p) => p.items));
    const nicknames = shuffled(nickPools.flatMap((p) => p.items.map((item) => item.value.trim()).filter(Boolean)));
    let changed = 0;
    project.users.forEach((user, index) => {
      const patch: Partial<Pick<User, 'name' | 'avatar'>> = {};
      if (avatars.length > 0) patch.avatar = avatars[index % avatars.length]!.dataUrl;
      if (nicknames.length > 0) patch.name = nicknames[index % nicknames.length]!;
      if (Object.keys(patch).length > 0 && dispatch({ type: 'user/update', id: user.id, patch })) changed += 1;
    });
    return changed;
  };

  const randomizeBackground = (): boolean => {
    if (backgroundItems.length === 0) return false;
    const current = project.appearance.background;
    const candidates = backgroundItems.length > 1 ? backgroundItems.filter((item) => item.dataUrl !== current) : backgroundItems;
    const chosen = candidates[randomIndex(candidates.length)]!;
    return dispatch({ type: 'appearance/set', patch: { background: chosen.dataUrl, backgroundOpacity: project.appearance.backgroundOpacity || 1 } });
  };

  const rollAll = () => {
    const changed = randomizeMembers();
    const bg = randomizeBackground();
    if (changed === 0 && !bg) {
      notify('error', '素材库暂无启用的素材，请先到素材库添加或启用');
      return;
    }
    if (bg) onRandomizeStatus();
    else notify('ok', `已随机 ${changed} 个角色${bg ? '，并更换了聊天背景与状态栏' : ''}`);
  };

  return (
    <section className="v11-float-card v11-random-panel" role="dialog" aria-label="随机素材" data-testid="random-panel">
      <header className="v11-float-head">
        <div>
          <p className="v11-eyebrow">素材抽签</p>
          <h2>一键换一套新气象</h2>
        </div>
        <button type="button" className="v11-icon-close" onClick={onClose} aria-label="关闭随机素材面板"><Close size={17} /></button>
      </header>

      <button type="button" className="v11-lucky-button" onClick={rollAll} data-testid="random-all">
        <span className="v11-lucky-icon"><Shuffle size={23} /></span>
        <span>
          <strong>全部随机</strong>
          <small>角色头像昵称 + 聊天背景 + 状态栏，一次换好</small>
        </span>
      </button>

      <div className="v11-lucky-grid">
        <button type="button" className="v11-lucky-card" data-testid="random-members" onClick={() => {
          const changed = randomizeMembers();
          if (changed > 0) notify('ok', `已随机 ${changed} 个角色的头像和昵称`);
          else notify('error', '素材库暂无启用的人物素材，请先到素材库启用');
        }}>
          <span className="v11-lucky-glyph is-green"><Users size={21} /></span>
          <strong>换角色</strong>
          <small>头像 + 昵称</small>
        </button>
        <button type="button" className="v11-lucky-card" data-testid="random-background" onClick={() => {
          if (randomizeBackground()) notify('ok', '已随机聊天背景');
          else notify('error', '素材库暂无启用的背景素材，请先到素材库启用');
        }}>
          <span className="v11-lucky-glyph is-purple"><Palette size={21} /></span>
          <strong>换背景</strong>
          <small>{backgroundItems.length} 张可用</small>
        </button>
        <button type="button" className="v11-lucky-card" data-testid="random-status" onClick={onRandomizeStatus}>
          <span className="v11-lucky-glyph is-blue"><Clock size={21} /></span>
          <strong>换状态栏</strong>
          <small>时间 / 信号 / 电量</small>
        </button>
        <button type="button" className="v11-lucky-card" data-testid="random-clean-background" onClick={() => {
          if (!dispatch({ type: 'appearance/set', patch: { background: null } })) return;
          notify('ok', '已恢复纯色聊天背景');
        }}>
          <span className="v11-lucky-glyph is-gray"><ImageIcon size={21} /></span>
          <strong>纯色背景</strong>
          <small>恢复清爽默认</small>
        </button>
      </div>

      <div className="v11-library-summary" data-testid="library-summary">
        <span><b>{avatarCount}</b> 个头像</span>
        <i />
        <span><b>{nicknameCount}</b> 个昵称</span>
        <i />
        <span><b>{backgroundItems.length}</b> 张背景</span>
      </div>
      <div className="v11-float-foot v11-random-foot">
        <button type="button" className="v11-btn-soft" onClick={onOpenMaterials}>打开素材库 <span aria-hidden="true">→</span></button>
        <button type="button" className="v11-link-btn" onClick={onOpenLegacyRandom} data-testid="open-legacy-random">高级随机规则</button>
      </div>
    </section>
  );
}

export function V11Studio(props: V11StudioProps) {
  const {
    project,
    exportProject,
    dispatch,
    notify,
    dirty,
    filePath,
    hasUnsavedNew,
    busy,
    senderId,
    emojiOpen,
    emojiButtonRef,
    emojiInsertTarget,
    emojiMode,
    emojiButtonRef: _anchor,
    onSendSticker,
    onSendWxgf,
    onSave,
    onSaveAs,
  } = props;

  const [plusOpen, setPlusOpen] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [sendAction, setSendAction] = useState<SendAction | null>(null);
  const [transferAmount, setTransferAmount] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [redGreeting, setRedGreeting] = useState('恭喜发财，大吉大利');
  const [place, setPlace] = useState(() => createDefaultLocation());
  const [placeQuery, setPlaceQuery] = useState('');
  const [formError, setFormError] = useState('');
  const [rolePulse, setRolePulse] = useState(false);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const currentSender = project.users.find((user) => user.id === senderId) ?? project.users.find((user) => user.isMe) ?? project.users[0]!;

  useEffect(() => {
    setPlusOpen(false);
  }, [project.messages.length]);

  useEffect(() => {
    if (emojiOpen) setPlusOpen(false);
  }, [emojiOpen]);

  useEffect(() => {
    if (!sendAction) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSendAction(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sendAction]);

  useEffect(() => {
    if (!aboutOpen) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAboutOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [aboutOpen]);

  const openSendAction = (kind: SendAction) => {
    setPlusOpen(false);
    if (emojiOpen) props.onCloseEmoji();
    setFormError('');
    if (kind === 'redPacket') setRedGreeting('恭喜发财，大吉大利');
    if (kind === 'transfer') { setTransferAmount(''); setTransferNote(''); }
    if (kind === 'location') { setPlace(createDefaultLocation()); setPlaceQuery(''); }
    setSendAction(kind);
  };

  const sendSpecialMessage = (kind: SendAction) => {
    if (project.messages.length >= LIMITS.maxMessages) {
      setFormError(`消息已达 ${LIMITS.maxMessages} 条上限，请先清理聊天记录。`);
      return;
    }
    const sender = project.users.find((user) => user.id === senderId) ?? currentSender;
    const time = clockLabel(project.statusBar);
    let message: Message;
    let doneText = '';
    if (kind === 'transfer') {
      const amount = Number(transferAmount);
      if (!transferAmount.trim() || !Number.isFinite(amount) || amount <= 0) {
        setFormError('请输入转账金额');
        return;
      }
      if (amount > 200000) {
        setFormError('单笔转账金额不能超过 ¥200,000.00');
        return;
      }
      const rounded = Math.round(amount * 100) / 100;
      message = { id: uid('m'), kind: 'transfer', senderId: sender.id, time, amount: rounded, note: transferNote.trim() || '微信转账' };
      doneText = `已由「${sender.name}」转账 ¥${rounded.toFixed(2)}`;
    } else if (kind === 'redPacket') {
      message = { id: uid('m'), kind: 'redPacket', senderId: sender.id, time, greeting: redGreeting.trim() || '恭喜发财，大吉大利' };
      doneText = `已由「${sender.name}」发出红包`;
    } else {
      const name = place.name.trim();
      if (!name) {
        setFormError('请填写地点名称');
        return;
      }
      const location = { ...place, name, address: place.address.trim(), markerLabel: place.markerLabel.trim() ? name : name };
      message = { id: uid('m'), kind: 'location', senderId: sender.id, time, location };
      doneText = `已由「${sender.name}」发送位置「${name}」`;
    }
    if (!dispatch({ type: 'message/add', message })) {
      setFormError('发送失败：项目已达体积上限。');
      return;
    }
    setSendAction(null);
    props.onSelectMessage(message.id);
    notify('ok', doneText);
  };

  /** In the simulator the author controls both sides: click a money card to
   * preview its unhandled or handled artwork, and back again to keep editing. */
  const toggleFinanceStatus = (message: RedPacketMessage | TransferMessage) => {
    const wasHandled = message.status === 'completed';
    const next = wasHandled ? 'pending' : 'completed';
    if (!dispatch({ type: 'message/update', id: message.id, patch: { status: next } })) return;
    if (message.kind === 'redPacket') {
      const linked = project.messages.find((m) => m.kind === 'text' && m.notice?.sourceMessageId === message.id);
      const me = project.users.find((u) => u.isMe);
      if (!wasHandled && me && message.senderId !== me.id) {
        const sender = project.users.find((u) => u.id === message.senderId) ?? currentSender;
        if (!linked) {
          dispatch({
            type: 'message/add',
            message: {
              id: `notice-${message.id}`,
              kind: 'text',
              text: `你领取了${sender.name}的红包`,
              senderId: currentSender.id,
              time: clockLabel(project.statusBar),
              notice: {
                kind: 'redPacketReceived',
                actorName: currentSender.name,
                senderName: sender.name,
                sourceMessageId: message.id,
              },
            },
          });
        }
      } else if (wasHandled && linked) {
        dispatch({ type: 'message/delete', id: linked.id });
      }
    }
    notify('ok', wasHandled
      ? `${message.kind === 'redPacket' ? '红包' : '转账'}已恢复为待领取状态`
      : message.kind === 'redPacket' ? '已切换为对方视角的领取效果' : '已切换为已收款效果');
  };

  /** A built-in WeChat face belongs inside a normal text bubble at glyph size,
   * not in a separate meme library. The saved text uses the validated WXGF token. */
  const sendWechatFace = (asset: WxgfAsset) => {
    if (asset.source !== 'ios-expression') return;
    if (project.messages.length >= LIMITS.maxMessages) {
      notify('error', `消息已达 ${LIMITS.maxMessages} 条上限，请先清理聊天记录。`);
      return;
    }
    const token = makeWxgfInlineToken(asset.id, 24);
    if (token.length > LIMITS.maxMessageText) return;
    const message: Message = {
      id: uid('m'), kind: 'text', senderId: currentSender.id,
      time: clockLabel(project.statusBar), text: token,
      ...(props.quoteDraft ? { quote: props.quoteDraft } : {}),
    };
    if (!dispatch({ type: 'message/add', message })) {
      notify('error', '发送失败：项目已达体积上限。');
      return;
    }
    dispatch({ type: 'wxgf/recordRecent', id: asset.id });
    if (props.quoteDraft) props.onCancelQuote();
    props.onSelectMessage(message.id);
  };
  const pickSystemEmoji = (char: string) => {
    if ((project.chat.inputText + char).length > LIMITS.maxMessageText) {
      notify('error', `输入内容最多 ${LIMITS.maxMessageText} 个字符。`);
      return;
    }
    props.onComposerChange(project.chat.inputText + char);
  };
  const backspaceDraft = () => {
    const draft = project.chat.inputText;
    const withoutToken = draft.replace(/\{\{wxgf:[a-z0-9-]+(?::\d+)?\}\}$/i, '');
    props.onComposerChange(withoutToken !== draft ? withoutToken : Array.from(draft).slice(0, -1).join(''));
  };

  useEffect(() => {
    if (!panel) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPanel(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [panel]);

  useEffect(() => {
    if (!plusOpen) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPlusOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [plusOpen]);

  const selectSender = (id: string) => {
    props.onSelectSender(id);
  };

  const togglePlus = () => {
    if (plusOpen) {
      setPlusOpen(false);
      return;
    }
    if (emojiOpen) props.onCloseEmoji();
    setPanel(null);
    setPlusOpen(true);
  };

  const openPanel = (next: Exclude<Panel, null>) => {
    setPlusOpen(false);
    if (emojiOpen) props.onCloseEmoji();
    setPanel((prev) => (prev === next ? null : next));
  };

  const onImagePicked = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      notify('error', '图片仅支持 PNG / JPG / WebP / GIF 格式');
      return;
    }
    if (project.messages.length >= LIMITS.maxMessages) {
      notify('error', `消息数量已达上限 ${LIMITS.maxMessages} 条，请先清空或删除部分消息`);
      return;
    }
    try {
      const image = await prepareChatImage(file);
      const sender = project.users.find((user) => user.id === senderId) ?? currentSender;
      const message: Message = {
        id: uid('m'),
        kind: 'image',
        senderId: sender.id,
        time: clockLabel(project.statusBar),
        image,
      };
      if (!dispatch({ type: 'message/add', message })) {
        notify('error', '图片发送失败：项目已达体积上限');
        return;
      }
      props.onSelectMessage(message.id);
      notify('ok', `已由「${sender.name}」发送图片（${formatBytes(file.size)}）`);
    } catch (error) {
      notify('error', `图片处理失败：${errorText(error)}`);
    }
  };

  const displayTitle = project.users.length >= 3
    ? `${project.chat.title.replace(/\s*[（(]\s*\d+\s*[）)]\s*$/u, '').trimEnd() || '群聊'}（${project.users.length}）`
    : project.chat.title.replace(/\s*[（(]\s*\d+\s*[）)]\s*$/u, '').trimEnd() || project.chat.title;

  const fileStatus = filePath
    ? (dirty ? '有未保存更改' : '已保存到本地')
    : (hasUnsavedNew ? '尚未保存到磁盘' : '新项目');
  const chipState = dirty || hasUnsavedNew ? 'unsaved' : filePath ? 'saved' : 'fresh';
  const canUndoClear = Boolean(props.clearedBackup?.length && project.messages.length === 0);
  const msgCount = project.messages.length;

  return (
    <div className="v11-app">
      <header className="v11-topbar">
        <button
          type="button"
          className="v11-brand"
          onClick={() => setAboutOpen(true)}
          title="关于微聊工坊"
          aria-label="关于微聊工坊"
          aria-haspopup="dialog"
          data-testid="brand-about-button"
        >
          <span className="v11-brand-mark" aria-hidden="true">
            <svg viewBox="0 0 44 44" width="36" height="36">
              <defs>
                <linearGradient id="v11BrandGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#25dd8d" />
                  <stop offset="1" stopColor="#05ad5d" />
                </linearGradient>
              </defs>
              <rect width="44" height="44" rx="13" fill="url(#v11BrandGrad)" />
              <path d="M10.5 17.5c0-4.2 4-7.5 9.5-7.5s9.5 3.3 9.5 7.5-4 7.5-9.5 7.5c-1.1 0-2.2-.15-3.2-.42L12 27.5l1.3-4.3c-1.8-1.37-2.8-3.33-2.8-5.7Z" fill="#fff" />
              <circle cx="16.4" cy="17.4" r="1.55" fill="#0aad5e" />
              <circle cx="23.5" cy="17.4" r="1.55" fill="#0aad5e" />
            </svg>
          </span>
          <div className="v11-brand-copy">
            <div className="v11-brand-title">微聊工坊</div>
          </div>
        </button>

        <div className={`v11-project-chip is-${chipState}`} title={filePath ?? '项目尚未保存到磁盘'} data-testid="project-chip">
          <span className="v11-chip-dot" />
          <div>
            <strong>{project.meta.name}</strong>
            <span>{fileStatus}</span>
          </div>
        </div>

        <nav className="v11-top-actions" aria-label="项目与导出">
          <button type="button" className="v11-btn v11-btn-primary" onClick={onSave} disabled={busy !== null} title="保存项目 (Ctrl+S)" data-testid="save-project">
            <Save size={15} /> 保存
          </button>
          <button type="button" className="v11-btn" onClick={onSaveAs} disabled={busy !== null} title="另存为新项目文件 (Ctrl+Shift+S)" data-testid="save-project-as">另存为</button>
          <button type="button" className="v11-btn" onClick={props.onOpenProject} disabled={busy !== null} title="打开本地项目文件" data-testid="open-project"><Folder size={15} /> 打开</button>
          <button type="button" className="v11-btn" onClick={() => props.onNewProject('blank')} disabled={busy !== null} title="新建空白项目" data-testid="new-project"><Plus size={15} /> 新建</button>
          <button type="button" className="v11-btn" onClick={() => props.onNewProject('demo')} disabled={busy !== null} title="载入内置示例" data-testid="load-demo"><Sparkles size={15} /> 示例</button>
          <span className="v11-top-divider" aria-hidden="true" />
          <button type="button" className="v11-btn" onClick={props.onOpenMaterials} disabled={busy !== null} title="素材库：头像、昵称、背景、表情" data-testid="open-materials"><Users size={15} /> 素材库</button>
          <button type="button" className="v11-btn" onClick={() => props.onOpenAdvanced('chat')} disabled={busy !== null} title="打开高级属性面板：标题、状态、表情管理等" data-testid="open-advanced"><Settings size={15} /> 高级</button>
          <button type="button" className="v11-btn v11-btn-export" onClick={props.onExport} disabled={busy !== null} title="导出聊天长图 PNG" data-testid="open-export"><Download size={15} /> 导出 PNG</button>
        </nav>
      </header>

      <main className="v11-stage">
        <div className="v11-stage-glow" aria-hidden="true" />
        <section className="v11-phone-column" aria-label="手机实时预览">
          <div className="phone-showcase v11-phone-showcase">
            <div className="phone-frame v11-phone-frame">
              <div className="phone-notch" aria-hidden="true" />
              <div className="phone-screen-mask">
                <PhoneScreen
                  project={project}
                  interactive
                  activeSenderId={currentSender.id}
                  onAvatarClick={(user) => selectSender(user.id)}
                  emojiButtonRef={emojiButtonRef}
                  emojiOpen={emojiOpen}
                  onMessageAction={props.onMessageAction}
                  onFinanceAction={toggleFinanceStatus}
                  onMessageClick={(message) => props.onSelectMessage(message.id)}
                  quoteDraft={props.quoteDraft}
                  onCancelQuote={props.onCancelQuote}
                  quoteReplyText={props.quoteReplyText}
                  onQuoteReplyTextChange={props.onQuoteReplyTextChange}
                  onQuoteReplySend={props.onQuoteReplySend}
                  onStatusClick={() => openPanel('status')}
                  onTitleClick={() => props.onOpenAdvanced('chat')}
                  onMoreClick={() => props.onOpenAdvanced('chat')}
                  onVoiceClick={props.onToggleVoiceMode}
                  onInputClick={props.onToggleVoiceMode}
                  onEmojiClick={() => {
                    setPlusOpen(false);
                    props.onToggleEmoji();
                  }}
                  onPlusClick={togglePlus}
                  onComposerChange={props.onComposerChange}
                  onComposerSend={props.onComposerSend}
                  onInlineTextCommit={props.onInlineTextCommit}
                />
                {emojiOpen && (
                  <NativeEmojiPanel
                    recentIds={project.wxgfRecentIds}
                    onPickWechat={sendWechatFace}
                    onPickUnicode={pickSystemEmoji}
                    onDeleteDraft={backspaceDraft}
                    onClose={props.onCloseEmoji}
                  />
                )}
                {plusOpen && (
                  <div className="pc-plus-layer" data-testid="plus-layer">
                    <button
                      type="button"
                      className="pc-plus-backdrop"
                      aria-label="关闭更多功能"
                      onClick={() => setPlusOpen(false)}
                    />
                    <div className="pc-plus-sheet" role="dialog" aria-label="更多功能" data-testid="plus-sheet">
                      <div className="pc-plus-head">
                        <strong>更多功能</strong>
                        <span>以 {currentSender.name} 的身份</span>
                      </div>
                      <div className="pc-plus-grid">
                        <button type="button" className="pc-plus-item" data-testid="plus-image" onClick={() => { setPlusOpen(false); imageInputRef.current?.click(); }}>
                          <span className="pc-plus-ico is-blue"><ImageIcon size={23} /></span>
                          <span>图片</span>
                        </button>
                        <button type="button" className="pc-plus-item" data-testid="plus-emoji" onClick={() => { setPlusOpen(false); if (!emojiOpen) props.onToggleEmoji(); }}>
                          <span className="pc-plus-ico is-amber"><SmileyIcon size={24} /></span>
                          <span>表情</span>
                        </button>
                        <button type="button" className="pc-plus-item" data-testid="plus-redpacket" onClick={() => openSendAction('redPacket')}>
                          <span className="pc-plus-ico is-red"><Gift size={23} /></span>
                          <span>红包</span>
                        </button>
                        <button type="button" className="pc-plus-item" data-testid="plus-transfer" onClick={() => openSendAction('transfer')}>
                          <span className="pc-plus-ico is-orange"><Transfer size={23} /></span>
                          <span>转账</span>
                        </button>
                        <button type="button" className="pc-plus-item" data-testid="plus-location" onClick={() => openSendAction('location')}>
                          <span className="pc-plus-ico is-mint"><MapPin size={23} /></span>
                          <span>位置</span>
                        </button>
                        <button type="button" className="pc-plus-item" data-testid="plus-role" onClick={() => { setPlusOpen(false); setRolePulse(true); }}>
                          <span className="pc-plus-ico is-green"><Users size={22} /></span>
                          <span>角色</span>
                        </button>
                        <button type="button" className="pc-plus-item" data-testid="plus-random" onClick={() => openPanel('random')}>
                          <span className="pc-plus-ico is-purple"><Shuffle size={22} /></span>
                          <span>随机</span>
                        </button>
                        <button type="button" className="pc-plus-item" data-testid="plus-status" onClick={() => openPanel('status')}>
                          <span className="pc-plus-ico is-indigo"><Clock size={22} /></span>
                          <span>状态栏</span>
                        </button>
                        <button type="button" className="pc-plus-item" data-testid="plus-more" onClick={() => { setPlusOpen(false); props.onOpenAdvanced('chat'); }}>
                          <span className="pc-plus-ico is-gray"><Settings size={22} /></span>
                          <span>更多</span>
                        </button>
                      </div>
                      <button type="button" className="pc-plus-cancel" onClick={() => setPlusOpen(false)}>取消</button>
                    </div>
                  </div>
                )}
                {sendAction && (
                  <div className={`pc-action-layer is-${sendAction}`} data-testid={`action-${sendAction}`} role="dialog" aria-modal="true" aria-label={sendAction === 'redPacket' ? '发红包' : sendAction === 'transfer' ? '转账' : '发送位置'}>
                    <div className={`pc-action-page is-${sendAction}`}>
                      <header className="pc-action-nav">
                        <button type="button" className="pc-action-back" aria-label="返回聊天" data-testid="action-back" onClick={() => setSendAction(null)}><BackChevron size={23} /></button>
                        <strong>{sendAction === 'redPacket' ? '发红包' : sendAction === 'transfer' ? '转账' : '发送位置'}</strong>
                        <span className="pc-action-nav-space" />
                      </header>
                      <form className="pc-action-form" onSubmit={(event) => { event.preventDefault(); sendSpecialMessage(sendAction); }}>
                        {sendAction === 'transfer' && (
                          <>
                            <div className="pc-action-recipient">
                              <span className="pc-action-avatar"><Avatar user={currentSender} /></span>
                              <div><small>转账给</small><strong>{displayTitle}</strong></div>
                            </div>
                            <div className="pc-transfer-amount">
                              <span>¥</span>
                              <input autoFocus aria-label="转账金额" data-testid="action-amount" inputMode="decimal" placeholder="0.00" value={transferAmount} onChange={(event) => { const next = event.target.value.replace(/[^\d.]/g, ''); if (/^\d{0,6}(\.\d{0,2})?$/.test(next)) setTransferAmount(next); }} />
                            </div>
                            <div className="pc-action-field">
                              <input aria-label="转账说明" data-testid="action-note" maxLength={20} placeholder="添加转账说明" value={transferNote} onChange={(event) => setTransferNote(event.target.value)} />
                            </div>
                            <p className="pc-action-hint">转账说明最多 20 个字，单笔不超过 ¥200,000.00</p>
                            <div className="pc-action-fill" />
                            {formError && <p className="pc-action-error" role="alert">{formError}</p>}
                            <button type="submit" className="pc-action-submit is-green" data-testid="action-submit">转账</button>
                          </>
                        )}
                        {sendAction === 'redPacket' && (
                          <>
                            <div className="pc-redpacket-hero">
                              <div className="pc-action-recipient is-light">
                                <span className="pc-action-avatar"><Avatar user={currentSender} /></span>
                                <div><small>发给</small><strong>{displayTitle}</strong></div>
                              </div>
                              <div className="pc-redpacket-seal"><span>¥</span></div>
                              <h2>{redGreeting || '恭喜发财，大吉大利'}</h2>
                            </div>
                            <div className="pc-redpacket-card">
                              <label htmlFor="pc-red-greeting">红包祝福语</label>
                              <textarea id="pc-red-greeting" data-testid="action-greeting" maxLength={60} rows={2} value={redGreeting} onChange={(event) => setRedGreeting(event.target.value)} />
                              <div className="pc-redpacket-tip">红包金额将在对方领取后显示在会话中</div>
                            </div>
                            {formError && <p className="pc-action-error" role="alert">{formError}</p>}
                            <div className="pc-action-fill" />
                            <button type="submit" className="pc-action-submit is-red" data-testid="action-submit">塞钱进红包</button>
                          </>
                        )}
                        {sendAction === 'location' && (
                          <>
                            <div className="pc-location-search">
                              <MapPin size={18} />
                              <input aria-label="搜索地点" data-testid="action-place-search" placeholder="搜索地点" value={placeQuery} onChange={(event) => setPlaceQuery(event.target.value)} />
                            </div>
                            <div className="pc-location-map" aria-hidden="true"><span className="pc-location-pin"><MapPin size={28} /></span><span className="pc-location-map-label">{place.name}</span></div>
                            <div className="pc-location-presets">
                              {(placeQuery.trim() ? PLACE_PRESETS.filter((item) => `${item.name}${item.address}`.includes(placeQuery.trim())) : PLACE_PRESETS).map((item) => (
                                <button type="button" key={item.name} className={place.name === item.name ? 'is-active' : ''} onClick={() => setPlace({ ...createDefaultLocation(item.name), address: item.address, markerLabel: item.name })}>
                                  <strong>{item.name}</strong><small>{item.address}</small>
                                </button>
                              ))}
                            </div>
                            <div className="pc-location-edit">
                              <label>名称<input data-testid="action-place-name" maxLength={30} value={place.name} onChange={(event) => setPlace({ ...place, name: event.target.value })} /></label>
                              <label>详细地址<input data-testid="action-place-address" maxLength={60} value={place.address} onChange={(event) => setPlace({ ...place, address: event.target.value })} /></label>
                            </div>
                            {formError && <p className="pc-action-error" role="alert">{formError}</p>}
                            <button type="submit" className="pc-action-submit is-green pc-action-submit-fixed" data-testid="action-submit">发送位置</button>
                          </>
                        )}
                      </form>
                    </div>
                  </div>
                )}
              </div>
            </div>
            <div className="v11-phone-caption">
              <span className={`v11-live-dot${busy ? ' is-busy' : ''}`} />
              <span>{busy === 'save' ? '正在保存…' : busy === 'open' ? '正在打开…' : `实时同步 · ${msgCount} 条消息`}</span>
              <i />
              <span>{displayTitle}</span>
              <i />
              <span>390 × 844</span>
            </div>
          </div>
          {!canUndoClear && (
            <div className="v11-stage-tip">
              <span><b>点气泡</b> 直接改字</span>
              <i />
              <span><b>点头像</b> 切换发言人</span>
              <i />
              <span><b>点 ＋</b> 打开图片、表情与更多</span>
            </div>
          )}
        </section>

        <RoleEditor
          project={project}
          dispatch={dispatch}
          notify={notify}
          activeId={currentSender.id}
          onSelect={selectSender}
          pulse={rolePulse}
          onCloseRolePulse={() => setRolePulse(false)}
          messageCount={msgCount}
          onClearChat={props.onClearChat}
        />

        {panel && <button type="button" className="v11-panel-backdrop" aria-label="关闭面板" tabIndex={-1} onClick={() => setPanel(null)} />}
        {panel === 'status' && (
          <StatusPanel project={project} dispatch={dispatch} onClose={() => setPanel(null)} onRandomizeStatus={props.onRandomizeStatus} />
        )}
        {panel === 'random' && (
          <RandomPanel
            project={project}
            dispatch={dispatch}
            notify={notify}
            onClose={() => setPanel(null)}
            onRandomizeStatus={props.onRandomizeStatus}
            onOpenMaterials={props.onOpenMaterials}
            onOpenLegacyRandom={props.onOpenLegacyRandom}
          />
        )}
        {canUndoClear && (
          <div className="v11-undo-bar" role="status" data-testid="undo-clear-bar">
            <span>已清空 {props.clearedBackup?.length ?? 0} 条消息，头像、角色和主题都保留着</span>
            <button type="button" onClick={props.onUndoClear} data-testid="undo-clear">撤销</button>
          </div>
        )}
      </main>

      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="v11-file-hidden"
        data-testid="plus-image-input"
        onChange={(event) => void onImagePicked(event)}
      />

      {/* Pixel-accurate PNG export tree: same PhoneScreen renderer, static mode. */}
      <div className="export-stage" aria-hidden="true">
        <PhoneScreen project={exportProject} exportStill />
      </div>

      {busy === 'open' && (
        <div className="busy-banner" role="status"><span className="spinner" /> 正在打开项目文件…</div>
      )}
      {aboutOpen && (
        <div className="v11-about-layer" data-testid="about-layer">
          <button type="button" className="v11-about-backdrop" aria-label="关闭关于窗口" tabIndex={-1} onClick={() => setAboutOpen(false)} />
          <section className="v11-about-card" role="dialog" aria-modal="true" aria-labelledby="v11-about-title" data-testid="about-card">
            <button type="button" className="v11-about-close" aria-label="关闭" onClick={() => setAboutOpen(false)} data-testid="about-close"><Close size={17} /></button>
            <div className="v11-about-hero">
              <span className="v11-about-logo" aria-hidden="true">
                <svg viewBox="0 0 44 44" width="48" height="48">
                  <defs>
                    <linearGradient id="v11AboutGrad" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" stopColor="#25dd8d" />
                      <stop offset="1" stopColor="#05ad5d" />
                    </linearGradient>
                  </defs>
                  <rect width="44" height="44" rx="13" fill="url(#v11AboutGrad)" />
                  <path d="M10.5 17.5c0-4.2 4-7.5 9.5-7.5s9.5 3.3 9.5 7.5-4 7.5-9.5 7.5c-1.1 0-2.2-.15-3.2-.42L12 27.5l1.3-4.3c-1.8-1.37-2.8-3.33-2.8-5.7Z" fill="#fff" />
                  <circle cx="16.4" cy="17.4" r="1.55" fill="#0aad5e" />
                  <circle cx="23.5" cy="17.4" r="1.55" fill="#0aad5e" />
                </svg>
              </span>
              <h2 id="v11-about-title">微聊工坊</h2>
              <span className="v11-about-version" data-testid="about-version">版本 1.2.1</span>
              <p>iOS 微信聊天模拟与长图导出工具</p>
              <p className="v11-about-creator" data-testid="about-creator">创作人 <strong>A-BIG-LEMON</strong><span aria-hidden="true">×</span><strong>DeepSeek</strong></p>
            </div>
            <div className="v11-about-links">
              <span className="v11-about-link-label">项目开源地址</span>
              <a href="https://github.com/A-BIG-LEMON/wxchat-studio" target="_blank" rel="noreferrer noopener" data-testid="about-github">
                <span className="v11-about-github-mark" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><path d="M12 .8a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2.2c-3.22.7-3.9-1.37-3.9-1.37-.53-1.34-1.29-1.7-1.29-1.7-1.05-.72.08-.71.08-.71 1.16.09 1.78 1.2 1.78 1.2 1.04 1.78 2.72 1.26 3.38.96.1-.75.4-1.26.73-1.55-2.57-.3-5.27-1.29-5.27-5.73 0-1.27.45-2.3 1.2-3.11-.12-.29-.52-1.47.11-3.07 0 0 .98-.31 3.2 1.19a11.1 11.1 0 0 1 5.82 0c2.22-1.5 3.2-1.19 3.2-1.19.63 1.6.23 2.78.11 3.07.75.81 1.2 1.84 1.2 3.11 0 4.45-2.7 5.43-5.28 5.72.42.36.79 1.07.79 2.16v3.2c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .8Z" /></svg>
                </span>
                <span><strong>A-BIG-LEMON / wxchat-studio</strong><small>github.com/A-BIG-LEMON/wxchat-studio</small></span>
              </a>
            </div>
            <p className="v11-about-note">聊天外观、官方素材与文字标点均来自本地授权样本，仅供本地模拟与创作使用。</p>
            <button type="button" className="v11-about-done" onClick={() => setAboutOpen(false)}>好的</button>
          </section>
        </div>
      )}
      <span className="v11-a11y-status" hidden>{dirty ? '有未保存更改' : '已保存'}</span>
      <Warning size={0} />
      <Info size={0} />
    </div>
  );
}

export default V11Studio;
