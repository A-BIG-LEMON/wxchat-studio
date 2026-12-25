import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  LIMITS,
  findMe,
  findUser,
  type Message,
  type MessageKind,
  type MessageQuote,
  type Project,
  type Sticker,
  type ComposerKind,
  type User,
} from '../model/types';
import type { AppDispatch } from '../model/reducer';
import {
  clockLabel,
  createDefaultLocation,
  createMessage,
  nextUserDefaultName,
  uid,
} from '../model/defaults';
import {
  IMAGE_RULES,
  formatBytes,
  nameFromFile,
  readImageFile,
  stickerMimeFromDataUrl,
} from '../model/files';
import { formatMoney } from '../model/locationMap';
import type { EmojiAsset } from '../emoji/registry';
import { Modal } from './Modal';
import { StickerLibrary } from './StickerLibrary';
import { Avatar } from './PhoneScreen';
import {
  ArrowDown,
  ArrowUp,
  Clock,
  Copy,
  EditIcon,
  Gift,
  ImageIcon,
  MapPin,
  Mic,
  Plus,
  Smile,
  Trash,
  Transfer,
  Users,
} from './icons';
import type { Notify } from './notifier';

const KIND_LABEL: Record<MessageKind, string> = {
  text: '文字',
  image: '图片',
  sticker: '表情',
  voice: '语音',
  redPacket: '红包',
  transfer: '转账',
  location: '位置',
  time: '时间分隔',
};

function previewOf(message: Message): string {
  switch (message.kind) {
    case 'text':
      return message.text.replace(/\s+/g, ' ').trim() || '（空白文字）';
    case 'image':
      return '[图片]';
    case 'sticker':
      return message.source === 'wxgf'
        ? `[微信表情] ${message.name ?? 'WXGF 表情'}`
        : message.source === 'custom'
          ? `[表情包] ${message.name ?? '自定义贴图'}`
          : `[表情] ${message.content}`;
    case 'voice':
      return `[语音] ${message.duration}''`;
    case 'redPacket':
      return `[红包] ${message.greeting}`;
    case 'transfer':
      return `[转账] ¥${formatMoney(message.amount)}${message.note.trim() ? ` · ${message.note}` : ''}`;
    case 'location':
      return `[位置] ${message.location.name}`;
    case 'time':
      return message.text || '（空时间分隔）';
  }
}

export interface LeftPanelProps {
  project: Project;
  dispatch: AppDispatch;
  selectedId: string | null;
  senderId: string;
  onSelectMessage: (id: string | null) => void;
  onSenderChange: (id: string) => void;
  onSendSticker: (sticker: Sticker) => boolean;
  onSendEmoji: (emoji: string) => boolean;
  onSendBuiltin: (asset: EmojiAsset) => boolean;
  quoteDraft?: MessageQuote | null;
  onQuoteConsumed?: () => void;
  notify: Notify;
}

export function LeftPanel({
  project,
  dispatch,
  selectedId,
  senderId,
  onSelectMessage,
  onSenderChange,
  onSendSticker,
  onSendEmoji,
  onSendBuiltin,
  quoteDraft = null,
  onQuoteConsumed,
  notify,
}: LeftPanelProps) {
  const [tab, setTab] = useState<'messages' | 'users'>('messages');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<{ user: User; isNew: boolean } | null>(null);
  const [listeningFocus, setListeningFocus] = useState(false);

  useEffect(() => {
    const focusComposer = () => {
      setTab('messages');
      setListeningFocus(true);
    };
    window.addEventListener('wxchat:focus-composer', focusComposer);
    return () => window.removeEventListener('wxchat:focus-composer', focusComposer);
  }, []);

  // Close transient editors when another project is loaded underneath them.
  useEffect(() => {
    setPickerOpen(false);
    setEditingUser(null);
    setListeningFocus(false);
  }, [project.meta.id]);

  const currentUser = project.users.find((u) => u.id === senderId) ?? findMe(project);

  return (
    <aside className="left-panel" aria-label="聊天内容编辑">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">CONTENT</span>
          <h2>内容与角色</h2>
        </div>
        <span className="panel-badge">{project.messages.length} 条消息</span>
      </div>
      <div className="panel-tabs" role="tablist" aria-label="左侧编辑分类">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'messages'}
          className={`panel-tab${tab === 'messages' ? ' active' : ''}`}
          onClick={() => setTab('messages')}
        >
          <EditIcon size={15} /> 消息记录
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'users'}
          className={`panel-tab${tab === 'users' ? ' active' : ''}`}
          onClick={() => setTab('users')}
        >
          <Users size={15} /> 聊天成员 <span className="tab-count">{project.users.length}</span>
        </button>
      </div>

      {tab === 'messages' ? (
        <MessagesTab
          project={project}
          dispatch={dispatch}
          selectedId={selectedId}
          senderId={currentUser.id}
          onSelectMessage={onSelectMessage}
          onSenderChange={onSenderChange}
          onOpenStickerPicker={() => setPickerOpen(true)}
          notify={notify}
          focusComposer={listeningFocus}
          onFocused={() => setListeningFocus(false)}
          quoteDraft={quoteDraft}
          onQuoteConsumed={onQuoteConsumed}
        />
      ) : (
        <UsersTab
          project={project}
          onEdit={(user, isNew) => setEditingUser({ user, isNew })}
          notify={notify}
          dispatch={dispatch}
        />
      )}

      {pickerOpen && (
        <Modal
          title="选择表情"
          subtitle={`点击表情即可由「${currentUser.name}」发送到聊天`}
          width="xl"
          onClose={() => setPickerOpen(false)}
          testId="emoji-picker-modal"
        >
          <StickerLibrary
            project={project}
            dispatch={dispatch}
            notify={notify}
            onPickSticker={(sticker) => {
              if (onSendSticker(sticker)) setPickerOpen(false);
            }}
            onPickBuiltin={(asset) => {
              if (onSendBuiltin(asset)) setPickerOpen(false);
            }}
            onPickEmoji={(emoji) => {
              if (onSendEmoji(emoji)) setPickerOpen(false);
            }}
          />
        </Modal>
      )}

      {editingUser && (
        <UserEditorModal
          key={editingUser.user.id}
          user={editingUser.user}
          isNew={editingUser.isNew}
          dispatch={dispatch}
          notify={notify}
          onClose={() => setEditingUser(null)}
        />
      )}
    </aside>
  );
}

interface MessagesTabProps {
  project: Project;
  dispatch: AppDispatch;
  selectedId: string | null;
  senderId: string;
  onSelectMessage: (id: string | null) => void;
  onSenderChange: (id: string) => void;
  onOpenStickerPicker: () => void;
  notify: Notify;
  focusComposer: boolean;
  onFocused: () => void;
  quoteDraft: MessageQuote | null;
  onQuoteConsumed?: () => void;
}

const ADD_TILES: { kind: ComposerKind; label: string; title: string }[] = [
  { kind: 'text', label: '文字', title: '添加普通文字消息' },
  { kind: 'image', label: '图片', title: '上传本地图片消息（PNG / JPG / WebP）' },
  { kind: 'gif', label: '动图', title: '上传本地 GIF 动图消息' },
  { kind: 'sticker', label: '表情', title: '打开表情面板：Emoji、GIF、自定义表情包' },
  { kind: 'voice', label: '语音', title: '添加语音消息，可调整时长与声波方向' },
  { kind: 'redPacket', label: '红包', title: '添加微信红包样式消息' },
  { kind: 'transfer', label: '转账', title: '添加微信转账样式消息' },
  { kind: 'location', label: '位置', title: '添加可自定义地图的位置卡片' },
  { kind: 'time', label: '时间分隔', title: '插入独立的时间分隔线' },
];

function TileIcon({ kind }: { kind: ComposerKind }) {
  switch (kind) {
    case 'text':
      return <span className="tile-letter">文</span>;
    case 'image':
      return <ImageIcon size={18} />;
    case 'gif':
      return <span className="tile-gif">GIF</span>;
    case 'sticker':
      return <Smile size={18} />;
    case 'voice':
      return <Mic size={18} />;
    case 'redPacket':
      return <Gift size={18} />;
    case 'transfer':
      return <Transfer size={18} />;
    case 'location':
      return <MapPin size={18} />;
    case 'time':
      return <Clock size={18} />;
  }
}

function MessagesTab({
  project,
  dispatch,
  selectedId,
  senderId,
  onSelectMessage,
  onSenderChange,
  onOpenStickerPicker,
  notify,
  focusComposer,
  onFocused,
  quoteDraft,
  onQuoteConsumed,
}: MessagesTabProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLElement>(null);
  const assetInputRef = useRef<HTMLInputElement>(null);
  const assetKindRef = useRef<'image' | 'gif'>('image');
  const [importingAsset, setImportingAsset] = useState(false);
  const full = project.messages.length >= LIMITS.maxMessages;

  useEffect(() => {
    if (!selectedId || !listRef.current) return;
    const items = Array.from(listRef.current.querySelectorAll<HTMLElement>('[data-list-id]'));
    const target = items.find((item) => item.getAttribute('data-list-id') === selectedId);
    target?.scrollIntoView({ block: 'nearest' });
  }, [selectedId, project.messages.length]);

  // The preview's "+" brings the user here and lands focus on the primary
  // "add text" action instead of being a decorative button.
  useEffect(() => {
    if (!focusComposer || !composerRef.current) return;
    composerRef.current.scrollIntoView({ block: 'nearest' });
    composerRef.current.querySelector<HTMLElement>('[data-testid="add-text"]')?.focus({ preventScroll: true });
    onFocused();
  }, [focusComposer, onFocused]);

  const handleAdd = (kind: ComposerKind) => {
    if (kind === 'sticker') {
      onOpenStickerPicker();
      return;
    }
    if (kind === 'image' || kind === 'gif') {
      assetKindRef.current = kind;
      const input = assetInputRef.current;
      if (!input) return;
      input.accept = IMAGE_RULES[kind].accept;
      input.value = '';
      input.click();
      return;
    }
    if (full) {
      notify('error', `消息数量已达上限 ${LIMITS.maxMessages} 条，请先删除不需要的消息`);
      return;
    }
    const nowLabel = clockLabel(project.statusBar);
    let message: Message;
    if (kind === 'location') {
      message = createMessage('location', uid('m'), senderId, nowLabel, {
        location: { ...createDefaultLocation('新地点'), address: '', markerLabel: '新地点' },
      });
    } else if (kind === 'time') {
      message = createMessage('time', uid('m'), '', nowLabel, { text: nowLabel });
    } else {
      message = createMessage(kind, uid('m'), senderId, nowLabel);
    }
    if (quoteDraft && message.kind !== 'time') {
      message = { ...message, quote: quoteDraft } as Message;
    }
    if (!dispatch({ type: 'message/add', message })) return;
    if (quoteDraft && message.kind !== 'time') onQuoteConsumed?.();
    onSelectMessage(message.id);
    notify('ok', `${quoteDraft && message.kind !== 'time' ? '已添加带引用的' : '已添加'}${KIND_LABEL[message.kind]}消息，可在右侧继续编辑`);
  };

  const handleAssetFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    const kind = assetKindRef.current;
    input.value = '';
    if (!file) return;
    if (full) {
      notify('error', `消息数量已达上限 ${LIMITS.maxMessages} 条，请先删除不需要的消息`);
      return;
    }
    setImportingAsset(true);
    try {
      const dataUrl = await readImageFile(file, kind);
      let message: Message = createMessage('image', uid('m'), senderId, clockLabel(project.statusBar), { image: dataUrl });
      if (quoteDraft) message = { ...message, quote: quoteDraft } as Message;
      if (!dispatch({ type: 'message/add', message })) return;
      if (quoteDraft) onQuoteConsumed?.();
      onSelectMessage(message.id);
      notify('ok', `已添加${kind === 'gif' ? ' GIF 动图' : '图片'}消息（${nameFromFile(file.name, '图片')}）`);
    } catch (error) {
      notify('error', `添加失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setImportingAsset(false);
    }
  };

  const duplicateMessage = (message: Message) => {
    if (full) {
      notify('error', `消息数量已达上限 ${LIMITS.maxMessages} 条`);
      return;
    }
    const newId = uid('m');
    if (!dispatch({ type: 'message/duplicate', id: message.id, newId })) return;
    onSelectMessage(newId);
  };

  const deleteMessage = (message: Message) => {
    const index = project.messages.findIndex((m) => m.id === message.id);
    const remaining = project.messages.filter((m) => m.id !== message.id);
    const next = remaining[Math.min(index, remaining.length - 1)] ?? null;
    dispatch({ type: 'message/delete', id: message.id });
    if (selectedId === message.id) onSelectMessage(next ? next.id : null);
  };

  return (
    <div className="messages-tab" data-testid="messages-tab">
      <input
        ref={assetInputRef}
        type="file"
        accept={IMAGE_RULES.image.accept}
        className="file-input-hidden"
        data-testid="image-file-input"
        aria-label="选择聊天图片或 GIF"
        onChange={handleAssetFile}
      />
      <section className="composer-card" aria-label="添加消息" ref={composerRef}>
        <div className="composer-sender-row">
          <label htmlFor="composer-sender">以谁的身份发送</label>
          <div className="select-wrap">
            <select
              id="composer-sender"
              className="select-input"
              value={senderId}
              onChange={(event) => onSenderChange(event.target.value)}
              data-testid="composer-sender"
            >
              {project.users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}{user.isMe ? '（我）' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="add-grid">
          {ADD_TILES.map((tile) => (
            <button
              key={tile.kind}
              type="button"
              className="add-tile"
              onClick={() => handleAdd(tile.kind)}
              title={tile.title}
              aria-label={tile.title}
              data-testid={`add-${tile.kind}`}
              disabled={importingAsset && (tile.kind === 'image' || tile.kind === 'gif')}
            >
              <span className={`tile-icon tile-${tile.kind}`}><TileIcon kind={tile.kind} /></span>
              <span>{tile.label}</span>
            </button>
          ))}
        </div>
        <p className="composer-tip">
          <span className="tip-dot" />
          当前消息时间取自状态栏；时间分隔按「与上一条不同」自动显示，也可手动插入。
        </p>
      </section>

      <div className="message-list-heading">
        <span>消息记录</span>
        <span className="subtle">{project.messages.length} / {LIMITS.maxMessages}</span>
      </div>
      <div className="message-list" ref={listRef} data-testid="message-list">
        {project.messages.length === 0 ? (
          <div className="list-empty">
            <div className="list-empty-icon"><EditIcon size={24} /></div>
            <strong>聊天还是空的</strong>
            <span>点上方任意消息类型开始创建，或从顶部菜单载入示例项目。</span>
          </div>
        ) : (
          project.messages.map((message, index) => {
            const sender = message.kind === 'time' ? null : findUser(project, message.senderId);
            const active = message.id === selectedId;
            return (
              <div
                key={message.id}
                className={`message-item${active ? ' active' : ''}${message.kind === 'time' ? ' is-time' : ''}`}
                data-list-id={message.id}
                onClick={() => onSelectMessage(message.id)}
                role="button"
                tabIndex={0}
                aria-label={`${index + 1}. ${KIND_LABEL[message.kind]}消息 ${previewOf(message)}`}
                aria-pressed={active}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return;
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onSelectMessage(message.id);
                  }
                }}
              >
                <span className="message-index">{String(index + 1).padStart(2, '0')}</span>
                <span className={`kind-pill kind-${message.kind}`}>{KIND_LABEL[message.kind]}</span>
                <div className="message-item-main">
                  <div className="message-item-top">
                    <span className="message-sender">
                      {sender ? `${sender.name}${sender.isMe ? ' · 我' : ''}` : '时间线'}
                    </span>
                    {message.kind !== 'time' && message.quote && (
                      <span className="message-quote-indicator" title="这条消息带有引用快照">引用</span>
                    )}
                    {message.kind !== 'time' && <span className="message-time-label">{message.time || '未设时间'}</span>}
                  </div>
                  <div className="message-preview">{previewOf(message)}</div>
                </div>
                <div className="message-actions" onClick={(event) => event.stopPropagation()}>
                  <button
                    type="button"
                    className="icon-btn micro"
                    disabled={index === 0}
                    onClick={() => dispatch({ type: 'message/reorder', id: message.id, toIndex: index - 1 })}
                    aria-label={`上移 ${index + 1}`}
                    title="上移"
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn micro"
                    disabled={index === project.messages.length - 1}
                    onClick={() => dispatch({ type: 'message/reorder', id: message.id, toIndex: index + 1 })}
                    aria-label={`下移 ${index + 1}`}
                    title="下移"
                  >
                    <ArrowDown size={13} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn micro"
                    onClick={() => duplicateMessage(message)}
                    aria-label={`复制 ${index + 1}`}
                    title="复制一条"
                  >
                    <Copy size={13} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn micro danger"
                    onClick={() => deleteMessage(message)}
                    aria-label={`删除 ${index + 1}`}
                    title="删除"
                  >
                    <Trash size={13} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

interface UsersTabProps {
  project: Project;
  dispatch: AppDispatch;
  onEdit: (user: User, isNew: boolean) => void;
  notify: Notify;
}

function UsersTab({ project, dispatch, onEdit, notify }: UsersTabProps) {
  const addUser = () => {
    if (project.users.length >= LIMITS.maxUsers) {
      notify('error', `成员数量已达上限 ${LIMITS.maxUsers} 人`);
      return;
    }
    const user: User = {
      id: uid('u'),
      name: nextUserDefaultName(project.users),
      avatar: null,
      isMe: false,
    };
    if (!dispatch({ type: 'user/add', user })) return;
    onEdit(user, true);
  };

  const deleteUser = (user: User) => {
    const target = findUser(project, user.id);
    if (!target || target.isMe) return;
    if (project.users.length <= 2) {
      notify('info', '至少保留「我」和一位聊天对象，不能删除最后一位成员');
      return;
    }
    const owned = project.messages.filter((m) => m.kind !== 'time' && m.senderId === user.id);
    const prompt = owned.length > 0
      ? `删除成员「${user.name}」？Ta 发出的 ${owned.length} 条消息会一并从聊天中移除，此操作不可撤销。`
      : `确定删除成员「${user.name}」吗？`;
    if (!window.confirm(prompt)) return;
    dispatch({ type: 'user/delete', id: user.id });
    notify('ok', `已删除成员「${user.name}」${owned.length > 0 ? `及 ${owned.length} 条消息` : ''}`);
  };

  return (
    <div className="users-tab" data-testid="users-tab">
      <div className="users-summary">
        <div>
          <strong>{project.users.length} 位聊天成员</strong>
          <p>头像与昵称只保存在本地项目里。点消息列表里的某条消息可修改它的发送人。</p>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={addUser}
          disabled={project.users.length >= LIMITS.maxUsers}
          data-testid="add-user"
        >
          <Plus size={14} /> 添加成员
        </button>
      </div>
      <div className="user-list">
        {project.users.map((user) => {
          const count = project.messages.filter((m) => m.kind !== 'time' && m.senderId === user.id).length;
          const lockedDelete = user.isMe || project.users.length <= 2;
          return (
            <div className="user-card" key={user.id} data-testid={`user-${user.id}`}>
              <div className="user-card-avatar"><Avatar user={user} interactive /></div>
              <div className="user-card-main">
                <div className="user-card-name">
                  {user.name}
                  {user.isMe && <span className="me-badge">我</span>}
                </div>
                <div className="user-card-meta">{count} 条消息 · {user.avatar ? '已上传头像' : '默认渐变头像'}</div>
              </div>
              <div className="user-card-actions">
                <button type="button" className="icon-btn" onClick={() => onEdit(user, false)} aria-label={`编辑成员 ${user.name}`} title="编辑昵称与头像">
                  <EditIcon size={15} />
                </button>
                <button
                  type="button"
                  className="icon-btn danger"
                  disabled={lockedDelete}
                  onClick={() => deleteUser(user)}
                  aria-label={`删除成员 ${user.name}`}
                  title={user.isMe ? '不能删除自己' : project.users.length <= 2 ? '至少保留两位成员' : '删除成员'}
                >
                  <Trash size={15} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <div className="users-note">
        <strong>多人聊天</strong>
        <p>添加多位成员后，可在消息记录顶部切换「以谁的身份发送」，同一条聊天里即可出现不同成员的头像与左右气泡。</p>
      </div>
    </div>
  );
}

function UserEditorModal({
  user,
  isNew,
  dispatch,
  notify,
  onClose,
}: {
  user: User;
  isNew: boolean;
  dispatch: AppDispatch;
  notify: Notify;
  onClose: () => void;
}) {
  const [name, setName] = useState(user.name);
  const [avatar, setAvatar] = useState<string | null>(user.avatar);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const avatarRequest = useRef(0);

  const handleAvatar = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const request = avatarRequest.current + 1;
    avatarRequest.current = request;
    setReading(true);
    setError('');
    try {
      const dataUrl = await readImageFile(file, 'avatar');
      if (avatarRequest.current !== request) return;
      setAvatar(dataUrl);
    } catch (err) {
      if (avatarRequest.current !== request) return;
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (avatarRequest.current === request) setReading(false);
    }
  };

  const save = () => {
    if (reading) {
      setError('头像正在读取，请稍候再保存');
      return;
    }
    const trimmed = name.trim();
    if (!trimmed) {
      setError('昵称不能为空');
      return;
    }
    if (trimmed.length > 40) {
      setError('昵称不能超过 40 个字符');
      return;
    }
    if (!dispatch({ type: 'user/update', id: user.id, patch: { name: trimmed, avatar } })) return;
    notify('ok', isNew ? `已添加成员「${trimmed}」` : `已更新成员「${trimmed}」`);
    onClose();
  };

  const previewUser: User = { ...user, name: name.trim() || user.name, avatar };

  return (
    <Modal
      title={isNew ? '添加聊天成员' : '编辑成员'}
      subtitle={user.isMe ? '这是你自己的资料，会显示在右侧绿色气泡旁。' : '昵称与头像会立即同步到预览中的每条消息。'}
      width="sm"
      onClose={onClose}
      testId="user-editor-modal"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>取消</button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={reading} data-testid="save-user">
            {reading ? '正在读取头像…' : '保存成员'}
          </button>
        </>
      }
    >
      <div className="user-editor">
        <div className="user-editor-avatar">
          <Avatar user={previewUser} interactive />
        </div>
        <div className="user-editor-fields">
          <label className="field-label" htmlFor="user-name-input">昵称</label>
          <input
            id="user-name-input"
            className="text-input"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (error) setError('');
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                save();
              }
            }}
            maxLength={40}
            placeholder="输入成员昵称"
            data-testid="user-name-input"
            autoFocus
          />
          <div className="avatar-actions">
            <button type="button" className="btn btn-soft btn-sm" onClick={() => fileRef.current?.click()} disabled={reading}>
              <ImageIcon size={14} /> {reading ? '读取中…' : '上传头像'}
            </button>
            {avatar && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  avatarRequest.current += 1;
                  setReading(false);
                  setAvatar(null);
                }}
                disabled={reading}
              >
                移除头像
              </button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept={IMAGE_RULES.avatar.accept}
              className="file-input-hidden"
              onChange={handleAvatar}
              data-testid="avatar-file-input"
              aria-label="上传头像文件"
            />
          </div>
          <p className="field-hint">PNG / JPG / WebP，最大 {formatBytes(IMAGE_RULES.avatar.maxBytes)}。方形图片显示效果最佳。</p>
          {error && <p className="inline-error" role="alert">{error}</p>}
        </div>
      </div>
      {isNew && (
        <p className="modal-note">
          新成员已加入项目；点「保存成员」确认昵称和头像。取消则保留默认昵称，之后仍可回来编辑。
        </p>
      )}
      <div className="mime-note">
        当前头像格式：{avatar ? (stickerMimeFromDataUrl(avatar) ?? 'image/png').replace('image/', '').toUpperCase() : '默认渐变'}
        {avatar ? ` · ${formatBytes(Math.round((avatar.length * 3) / 4))}` : ''}
      </div>
    </Modal>
  );
}
