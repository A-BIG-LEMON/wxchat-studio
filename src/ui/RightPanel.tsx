import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import {
  FONT_SCALE_PRESETS,
  LIMITS,
  MAX_FONT_SCALE,
  MIN_FONT_SCALE,
  findMe,
  findUser,
  isEmojiCharacter,
  type Message,
  type MessageKind,
  type Project,
  type Sticker,
  type StatusRandomRuleKey,
  type User,
} from '../model/types';
import type { AppDispatch } from '../model/reducer';
import { clockLabel, createMessage, uid } from '../model/defaults';
import {
  IMAGE_RULES,
  formatBytes,
  readImageFile,
  stickerMimeFromDataUrl,
  validateStickerImage,
} from '../model/files';
import { formatMoney, parseMoneyInput } from '../model/locationMap';
import { describeStatus, statusDraftFromConfig } from '../model/status';
import { quoteSummary } from '../model/quotes';
import { BUILTIN_EMOJI_BY_ID, type EmojiAsset } from '../emoji/registry';
import { WXGF_EMOJI_BY_ID, WXGF_STICKER_MAX, WXGF_STICKER_MIN } from '../wxgf/registry';
import { WxgfEmoji } from '../wxgf/WxgfEmoji';
import { StickerLibrary } from './StickerLibrary';
import { LocationEditor } from './LocationEditor';
import { Modal } from './Modal';
import {
  Check,
  Clock,
  Copy,
  EditIcon,
  Gift,
  ImageIcon,
  Info,
  Layers,
  MapPin,
  Mic,
  Phone,
  Plus,
  RotateCcw,
  Shuffle,
  Smile,
  Sparkles,
  Transfer,
  Trash,
  Warning,
} from './icons';
import type { Notify } from './notifier';

export type InspectorTab = 'message' | 'chat' | 'status' | 'stickers';

export interface RightPanelProps {
  project: Project;
  dispatch: AppDispatch;
  selectedId: string | null;
  senderId: string;
  tab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  onSelectMessage: (id: string | null) => void;
  onSendSticker: (sticker: Sticker) => boolean;
  onSendEmoji: (emoji: string) => boolean;
  onSendBuiltin: (asset: EmojiAsset) => boolean;
  onRandomizeStatus: () => void;
  notify: Notify;
}

const KIND_LABEL: Record<MessageKind, string> = {
  text: '文字消息',
  image: '图片消息',
  sticker: '表情消息',
  voice: '语音消息',
  redPacket: '红包',
  transfer: '转账',
  location: '位置',
  time: '时间分隔线',
};

function KindGlyph({ kind, size = 16 }: { kind: MessageKind; size?: number }) {
  switch (kind) {
    case 'text':
      return <EditIcon size={size} />;
    case 'image':
      return <ImageIcon size={size} />;
    case 'sticker':
      return <Smile size={size} />;
    case 'voice':
      return <Mic size={size} />;
    case 'redPacket':
      return <Gift size={size} />;
    case 'transfer':
      return <Transfer size={size} />;
    case 'location':
      return <MapPin size={size} />;
    case 'time':
      return <Clock size={size} />;
  }
}

function SectionTitle({ children, step }: { children: ReactNode; step?: string }) {
  return (
    <div className="section-title">
      <span>{children}</span>
      {step && <span className="section-step">{step}</span>}
    </div>
  );
}

function CharCount({ value, max }: { value: string; max: number }) {
  return <span className={`char-count${value.length >= max ? ' is-limit' : ''}`}>{value.length} / {max}</span>;
}

function Toggle({
  checked,
  onChange,
  label,
  description,
  testId,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  testId?: string;
}) {
  return (
    <label className="toggle-row">
      <span className="toggle-copy">
        <strong>{label}</strong>
        {description && <span>{description}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        className="switch-input"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        data-testid={testId}
      />
      <span className="switch-track" aria-hidden="true"><span /></span>
    </label>
  );
}

export function RightPanel({
  project,
  dispatch,
  selectedId,
  senderId,
  tab,
  onTabChange,
  onSelectMessage,
  onSendSticker,
  onSendEmoji,
  onSendBuiltin,
  onRandomizeStatus,
  notify,
}: RightPanelProps) {
  const selected = project.messages.find((message) => message.id === selectedId) ?? null;
  const tabs: { id: InspectorTab; label: string; icon: ReactNode }[] = [
    { id: 'message', label: '消息', icon: <EditIcon size={15} /> },
    { id: 'chat', label: '会话', icon: <Phone size={15} /> },
    { id: 'status', label: '状态栏', icon: <Clock size={15} /> },
    { id: 'stickers', label: '表情', icon: <Smile size={15} /> },
  ];
  const currentSender = project.users.find((u) => u.id === senderId) ?? findMe(project);

  return (
    <aside className="right-panel" aria-label="属性编辑面板">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">INSPECTOR</span>
          <h2>属性面板</h2>
        </div>
        <span className="panel-badge live-badge"><span className="live-dot" />实时同步</span>
      </div>
      <div className="right-tabs" role="tablist" aria-label="属性面板分类">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`right-tab${tab === item.id ? ' active' : ''}`}
            onClick={() => onTabChange(item.id)}
            data-testid={`tab-${item.id}`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      <div className="right-body">
        {tab === 'message' && (
          selected ? (
            <MessageInspector
              key={selected.id}
              project={project}
              dispatch={dispatch}
              message={selected}
              onSelectMessage={onSelectMessage}
              onOpenLibrary={() => onTabChange('stickers')}
              notify={notify}
            />
          ) : (
            <div className="inspector-empty" data-testid="message-inspector-empty">
              <div className="empty-illustration"><EditIcon size={28} /></div>
              <h3>选一条消息开始编辑</h3>
              <p>在左侧消息记录里点选任意一条消息，这里会显示它的内容、发送人、时间与专属设置。</p>
              <div className="empty-shortcuts">
                <button type="button" className="shortcut-card" onClick={() => onTabChange('chat')}>
                  <Phone size={17} /><span><strong>会话信息</strong><small>标题 · 未读数 · 输入栏 · 水印</small></span>
                </button>
                <button type="button" className="shortcut-card" onClick={() => onTabChange('status')}>
                  <Clock size={17} /><span><strong>手机状态栏</strong><small>时间 · 电量 · 信号 · 随机生成</small></span>
                </button>
                <button type="button" className="shortcut-card" onClick={() => onTabChange('stickers')}>
                  <Smile size={17} /><span><strong>表情与表情包</strong><small>Emoji · GIF · 自定义贴图 · 分类</small></span>
                </button>
              </div>
            </div>
          )
        )}
        {tab === 'chat' && <ChatInspector project={project} dispatch={dispatch} notify={notify} />}
        {tab === 'status' && (
          <StatusInspector
            project={project}
            dispatch={dispatch}
            notify={notify}
            onRandomizeStatus={onRandomizeStatus}
          />
        )}
        {tab === 'stickers' && (
          <div className="inspector-library" data-testid="inspector-library">
            <div className="library-send-hint">
              点击下方任意表情，立即以「<strong>{currentSender.name}</strong>」的身份插入一条新消息。
            </div>
            <StickerLibrary
              project={project}
              dispatch={dispatch}
              notify={notify}
              dense
              onPickSticker={(sticker) => { onSendSticker(sticker); }}
              onPickEmoji={(emoji) => { onSendEmoji(emoji); }}
              onPickBuiltin={(asset) => { onSendBuiltin(asset); }}
            />
          </div>
        )}
      </div>
    </aside>
  );
}

/* ------------------------------------------------------------------ */
/* Message inspector                                                   */
/* ------------------------------------------------------------------ */

interface MessageInspectorProps {
  project: Project;
  dispatch: AppDispatch;
  message: Message;
  onSelectMessage: (id: string | null) => void;
  onOpenLibrary: () => void;
  notify: Notify;
}

function MessageInspector({
  project,
  dispatch,
  message,
  onSelectMessage,
  onOpenLibrary,
  notify,
}: MessageInspectorProps) {
  const patch = (value: Record<string, unknown>) => dispatch({ type: 'message/update', id: message.id, patch: value });
  const index = project.messages.findIndex((m) => m.id === message.id);
  const isTime = message.kind === 'time';
  const sender = isTime ? null : findUser(project, message.senderId);

  const duplicate = () => {
    if (project.messages.length >= LIMITS.maxMessages) {
      notify('error', `消息数量已达上限 ${LIMITS.maxMessages} 条`);
      return;
      }
      const newId = uid('m');
      if (!dispatch({ type: 'message/duplicate', id: message.id, newId })) return;
      onSelectMessage(newId);
    notify('ok', '已复制消息，可继续编辑副本');
  };

  const remove = () => {
    const remaining = project.messages.filter((m) => m.id !== message.id);
    const next = remaining[Math.min(Math.max(index, 0), remaining.length - 1)] ?? null;
    dispatch({ type: 'message/delete', id: message.id });
    onSelectMessage(next ? next.id : null);
    notify('ok', `已删除第 ${index + 1} 条${KIND_LABEL[message.kind]}`);
  };

  return (
    <div className="inspector-pane" data-testid="message-inspector">
      <div className={`selected-kind-card kind-card-${message.kind}`}>
        <div className="selected-kind-icon"><KindGlyph kind={message.kind} size={22} /></div>
        <div className="selected-kind-copy">
          <span className="selected-kind-eyebrow">正在编辑 · 第 {index + 1} 条</span>
          <strong>{KIND_LABEL[message.kind]}</strong>
        </div>
        <span className="selected-id" title="消息唯一标识">{message.id}</span>
      </div>

      <div className="inspector-actions">
        <button type="button" className="btn btn-soft btn-sm" onClick={duplicate} data-testid="inspector-duplicate">
          <Copy size={14} /> 复制消息
        </button>
        <button type="button" className="btn btn-danger-soft btn-sm" onClick={remove} data-testid="inspector-delete">
          <Trash size={14} /> 删除消息
        </button>
      </div>

      {!isTime && message.quote && (
        <div className="editor-section quote-inspector" data-testid="inspector-quote">
          <SectionTitle step="引用">引用快照</SectionTitle>
          <div className="quote-inspector-card">
            <span className="quote-inspector-sender">引用自 {message.quote.senderName.trim() || '该消息'}</span>
            <p>{quoteSummary(message.quote)}</p>
          </div>
          <div className="quote-inspector-foot">
            <p className="field-hint">引用是发送时保存的快照；原消息之后被修改或删除，也不会改变这条回复里的引用内容。</p>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                if (patch({ quote: undefined })) notify('info', '已移除这条消息的引用');
              }}
              data-testid="inspector-remove-quote"
            >
              移除引用
            </button>
          </div>
        </div>
      )}

      <div className="editor-section">
        <SectionTitle step="01">基础属性</SectionTitle>
        {!isTime && (
          <>
            <label className="field-label" htmlFor="insp-sender">发送人</label>
            <div className="sender-select-row">
              <span className="sender-dot" />
              <select
                id="insp-sender"
                className="select-input"
                value={message.senderId}
                onChange={(event) => patch({ senderId: event.target.value })}
                data-testid="message-sender-select"
              >
                {project.users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}{user.isMe ? '（我 · 右侧绿色气泡）' : '（对方 · 左侧白色气泡）'}
                  </option>
                ))}
              </select>
            </div>
            {!sender && <p className="inline-error">发送人不存在，请重新选择。</p>}
          </>
        )}
        <label className="field-label" htmlFor="insp-time">{isTime ? '时间分隔文字' : '消息时间'}</label>
        <div className="input-with-action">
          <input
            id="insp-time"
            className="text-input"
            value={message.time}
            maxLength={30}
            placeholder={isTime ? '例如 16:24' : '例如 16:24 或 昨天 21:36'}
            onChange={(event) => patch({ time: event.target.value })}
            data-testid="message-time-input"
          />
          <button
            type="button"
            className="btn btn-ghost btn-sm input-action-btn"
            onClick={() => patch({ time: clockLabel(project.statusBar) })}
            title="填入当前状态栏时间"
          >
            同状态栏
          </button>
        </div>
        <p className="field-hint">
          {isTime
            ? '时间分隔线居中显示，不带头像和气泡，可自由输入任意日期或文字。'
            : '仅当它与上一条消息的时间文字不同时，预览里才会在这条消息上方显示该时间。'}
        </p>
      </div>

      {message.kind !== 'time' && (
        <div className="editor-section">
          <SectionTitle step="02">{KIND_LABEL[message.kind]}内容</SectionTitle>
          {message.kind === 'text' && <TextFields message={message} patch={patch} />}
          {message.kind === 'image' && <ImageFields dispatch={dispatch} message={message} notify={notify} />}
          {message.kind === 'sticker' && (
            <StickerFields dispatch={dispatch} message={message} onOpenLibrary={onOpenLibrary} notify={notify} />
          )}
          {message.kind === 'voice' && <VoiceFields message={message} patch={patch} />}
          {message.kind === 'redPacket' && <RedPacketFields message={message} patch={patch} />}
          {message.kind === 'transfer' && <TransferFields message={message} patch={patch} />}
          {message.kind === 'location' && (
            <LocationEditor
              location={message.location}
              onChange={(locationPatch) => patch({ location: { ...message.location, ...locationPatch } })}
              notify={notify}
            />
          )}
        </div>
      )}
      {isTime && (
        <div className="info-callout">
          <Clock size={16} />
          <p>提示：除了手动插入的时间分隔线，普通消息也会在时间文字变化时自动生成分隔线。若要隐藏某个时间，只要把它改成与上一条相同即可。</p>
        </div>
      )}
    </div>
  );
}

function TextFields({ message, patch }: { message: Extract<Message, { kind: 'text' }>; patch: (v: Record<string, unknown>) => void }) {
  return (
    <>
      <label className="field-label" htmlFor="insp-text">文字内容</label>
      <textarea
        id="insp-text"
        className="text-input textarea-input"
        rows={6}
        value={message.text}
        maxLength={LIMITS.maxMessageText}
        placeholder="输入聊天文字…"
        onChange={(event) => patch({ text: event.target.value })}
        data-testid="message-text-input"
      />
      <div className="field-meta-row">
        <span className="field-hint">换行会保留；气泡宽度随内容自适应。</span>
        <CharCount value={message.text} max={LIMITS.maxMessageText} />
      </div>
    </>
  );
}

function ImageFields({
  dispatch,
  message,
  notify,
}: {
  dispatch: AppDispatch;
  message: Extract<Message, { kind: 'image' }>;
  notify: Notify;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const isGif = message.image.startsWith('data:image/gif');

  const replace = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    setReading(true);
    setError('');
    try {
      const isGifFile = file.type === 'image/gif' || /\.gif$/i.test(file.name);
      const dataUrl = await readImageFile(file, isGifFile ? 'gif' : 'image');
      if (!dispatch({ type: 'message/update', id: message.id, patch: { image: dataUrl } })) return;
      notify('ok', isGifFile ? '已替换为 GIF 动图' : '已替换图片，预览已同步');
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      setError(reason);
      notify('error', `图片替换失败：${reason}`);
    } finally {
      setReading(false);
    }
  };

  return (
    <>
      <div className="media-preview-card image-thumb-card">
        <img src={message.image} alt="当前图片消息预览" />
        <span className="media-format-badge">{isGif ? 'GIF 动图' : '静态图片'}</span>
      </div>
      <div className="button-row">
        <button type="button" className="btn btn-soft btn-sm" onClick={() => inputRef.current?.click()} disabled={reading}>
          <ImageIcon size={14} /> {reading ? '读取中…' : '替换图片'}
        </button>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.webp,.gif,image/png,image/jpeg,image/webp,image/gif"
        className="file-input-hidden"
        onChange={replace}
        data-testid="replace-image-input"
        aria-label="替换图片或 GIF 文件"
      />
      <p className="field-hint">PNG / JPG / WebP 最大 {formatBytes(IMAGE_RULES.image.maxBytes)}，GIF 最大 {formatBytes(IMAGE_RULES.gif.maxBytes)}。图片内嵌保存，离线也能导出。</p>
      {error && <p className="inline-error" role="alert">{error}</p>}
    </>
  );
}

const QUICK_EMOJIS = ['😀', '😂', '🥹', '😍', '🤔', '😎', '👍', '❤️', '🎉', '🥳', '🙏', '✨'];

function StickerFields({
  dispatch,
  message,
  onOpenLibrary,
  notify,
}: {
  dispatch: AppDispatch;
  message: Extract<Message, { kind: 'sticker' }>;
  onOpenLibrary: () => void;
  notify: Notify;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const builtinAsset = message.stickerId ? BUILTIN_EMOJI_BY_ID.get(message.stickerId) : undefined;
  const wxgfAsset =
    message.source === 'wxgf' && message.stickerId ? WXGF_EMOJI_BY_ID.get(message.stickerId) : undefined;

  const replaceCustom = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    setReading(true);
    setError('');
    try {
      const raw = await readImageFile(file, 'sticker');
      const checked = await validateStickerImage(raw, file.name);
      if (!dispatch({ type: 'message/update', id: message.id, patch: { content: checked.dataUrl, name: checked.name } })) return;
      notify('ok', '自定义表情贴图已更新');
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      setError(reason);
      notify('error', `贴图更新失败：${reason}`);
    } finally {
      setReading(false);
    }
  };

  if (message.source === 'wxgf') {
    const wxgfSize = message.wxgfSize ?? 120;
    const wxgfFrame = message.wxgfFrame ?? 0;
    const frameMax = wxgfAsset ? Math.max(0, wxgfAsset.frames.length - 1) : 0;
    return (
      <>
        <div className="media-preview-card sticker-thumb-card builtin-thumb-card wxgf-inspector-preview">
          {wxgfAsset ? (
            <WxgfEmoji asset={wxgfAsset} size={104} />
          ) : (
            <span className="wxgf-fallback" style={{ width: 104, height: 104 }}>表情</span>
          )}
          <span className="media-format-badge">
            微信表情 · {wxgfAsset?.kind === 'animated' ? `WXGF 动态 ${wxgfAsset.frames.length} 帧` : 'WXGF 静态 PNG'}
          </span>
        </div>
        <div className="info-callout">
          <Layers size={16} />
          <p>
            {wxgfAsset
              ? `${wxgfAsset.sourceLabel} · ${wxgfAsset.nameEn || wxgfAsset.name}${wxgfAsset.token ? ` · ${wxgfAsset.token}` : ''}。项目只保存统一索引 ID 与显示参数，不内嵌原始帧；面板与聊天读取同一份本地资源。`
              : '当前项目引用的 WXGF 资源不在本地索引中，请重新选择表情或恢复项目文件。'}
            {wxgfAsset && !wxgfAsset.isChatEmoji ? ' 此条为非官方样本，仅用于验证动态解码与播放。' : ''}
          </p>
        </div>
        <label className="field-label" htmlFor="insp-sticker-name">表情名称</label>
        <input
          id="insp-sticker-name"
          className="text-input"
          value={message.name ?? wxgfAsset?.name ?? ''}
          maxLength={40}
          placeholder="给这个表情起个名字"
          onChange={(event) => dispatch({ type: 'message/update', id: message.id, patch: { name: event.target.value } })}
          data-testid="sticker-name-input"
        />
        <label className="field-label" htmlFor="insp-wxgf-size">
          表情尺寸 <span className="field-value">{wxgfSize}px</span>
        </label>
        <input
          id="insp-wxgf-size"
          type="range"
          className="wxgf-range"
          min={WXGF_STICKER_MIN}
          max={WXGF_STICKER_MAX}
          step={4}
          value={wxgfSize}
          onChange={(event) =>
            dispatch({ type: 'message/update', id: message.id, patch: { wxgfSize: Number(event.target.value) } })
          }
          data-testid="wxgf-message-size"
        />
        <p className="field-hint">固定尺寸 64–240px，透明背景，不随气泡宽度拉伸；每条消息独立保存。</p>
        {wxgfAsset?.kind === 'animated' && (
          <>
            <label className="field-label" htmlFor="insp-wxgf-frame">
              预览循环起始帧 <span className="field-value">{wxgfFrame + 1} / {wxgfAsset.frames.length}</span>
            </label>
            <input
              id="insp-wxgf-frame"
              type="range"
              className="wxgf-range"
              min={0}
              max={frameMax}
              step={1}
              value={Math.min(wxgfFrame, frameMax)}
              onChange={(event) =>
                dispatch({ type: 'message/update', id: message.id, patch: { wxgfFrame: Number(event.target.value) } })
              }
              data-testid="wxgf-message-frame"
            />
            <p className="field-hint">
              聊天预览从该帧开始按每帧 {wxgfAsset.frameDelaysMs[0]} ms 循环播放 {wxgfAsset.frames.length} 帧；PNG 无法播放动画，导出用的静态帧请到「导出 PNG → 动态表情导出帧」选择。
            </p>
          </>
        )}
        <div className="button-row">
          <button type="button" className="btn btn-soft btn-sm" onClick={onOpenLibrary}>
            <Smile size={14} /> 去表情素材库
          </button>
        </div>
      </>
    );
  }

  if (builtinAsset) {
    return (
      <>
        <div className="media-preview-card sticker-thumb-card builtin-thumb-card">
          <img src={builtinAsset.url} alt={`原创表情 ${builtinAsset.name}`} />
          <span className="media-format-badge">原创表情 · 本地矢量</span>
        </div>
        <div className="info-callout">
          <Sparkles size={16} />
          <p>这枚表情来自内置原创表情包「小柠檬原创贴纸」，随项目本地保存和导出，不依赖网络，也不会因为清除自选素材而丢失。</p>
        </div>
        <label className="field-label" htmlFor="insp-sticker-name">表情名称</label>
        <input
          id="insp-sticker-name"
          className="text-input"
          value={message.name ?? builtinAsset.name}
          maxLength={40}
          placeholder="给这个表情起个名字"
          onChange={(event) => dispatch({ type: 'message/update', id: message.id, patch: { name: event.target.value } })}
          data-testid="sticker-name-input"
        />
        <div className="button-row">
          <button type="button" className="btn btn-soft btn-sm" onClick={onOpenLibrary}>
            <Smile size={14} /> 去表情素材库挑选其他表情
          </button>
        </div>
        <p className="field-hint">如需换成别的表情，也可以删除本条消息后，从表情面板或素材库重新发送。</p>
      </>
    );
  }

  if (message.source === 'custom') {
    return (
      <>
        <div className="media-preview-card sticker-thumb-card">
          <img src={message.content} alt="当前自定义表情预览" />
          <span className="media-format-badge">自定义表情包</span>
        </div>
        <label className="field-label" htmlFor="insp-sticker-name">表情名称</label>
        <input
          id="insp-sticker-name"
          className="text-input"
          value={message.name ?? ''}
          maxLength={40}
          placeholder="给这个表情起个名字"
          onChange={(event) => dispatch({ type: 'message/update', id: message.id, patch: { name: event.target.value } })}
          data-testid="sticker-name-input"
        />
        <div className="button-row">
          <button type="button" className="btn btn-soft btn-sm" onClick={() => inputRef.current?.click()} disabled={reading}>
            <ImageIcon size={14} /> {reading ? '读取中…' : '更换贴图'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenLibrary}>
            <Smile size={14} /> 打开表情库
          </button>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept={IMAGE_RULES.sticker.accept}
          className="file-input-hidden"
          onChange={replaceCustom}
          data-testid="replace-sticker-input"
          aria-label="替换自定义表情贴图"
        />
        <p className="field-hint">支持 PNG / GIF / WebP，最大 {formatBytes(IMAGE_RULES.sticker.maxBytes)}。GIF 会保留动画。</p>
        {error && <p className="inline-error" role="alert">{error}</p>}
      </>
    );
  }

  const emojiValue = message.content;
  const invalid = !emojiValue.trim();
  return (
    <>
      <div className="emoji-hero-card" aria-label={`当前表情 ${emojiValue}`}>
        <span className="emoji-hero-glyph">{emojiValue || '？'}</span>
        <div>
          <span className="selected-kind-eyebrow">UNICODE EMOJI</span>
          <strong>原生 Emoji 表情</strong>
          <p>透明背景大图显示，随系统字体渲染。</p>
        </div>
      </div>
      <label className="field-label" htmlFor="insp-emoji">表情字符</label>
      <input
        id="insp-emoji"
        className="text-input emoji-text-input"
        value={emojiValue}
          maxLength={64}
        placeholder="输入或粘贴一个 Emoji"
        onChange={(event) => dispatch({ type: 'message/update', id: message.id, patch: { content: event.target.value } })}
        data-testid="sticker-emoji-input"
      />
      {invalid && <p className="field-hint">表情不能为空；保存项目前请填入一个有效 Emoji。</p>}
      {!invalid && !isEmojiCharacter(emojiValue) && (
        <p className="field-hint">当前内容包含非 Emoji 字符；建议使用下方快捷表情或粘贴标准 Emoji。</p>
      )}
      <div className="quick-emoji-grid" aria-label="快捷替换表情">
        {QUICK_EMOJIS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            className={`quick-emoji-btn${emojiValue === emoji ? ' active' : ''}`}
            onClick={() => dispatch({ type: 'message/update', id: message.id, patch: { content: emoji } })}
            aria-label={`替换为 ${emoji}`}
            title={`替换为 ${emoji}`}
          >
            {emoji}
          </button>
        ))}
      </div>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenLibrary}>
        <Smile size={14} /> 从表情库里挑选或导入新的表情
      </button>
    </>
  );
}

function VoiceFields({
  message,
  patch,
}: {
  message: Extract<Message, { kind: 'voice' }>;
  patch: (v: Record<string, unknown>) => void;
}) {
  return (
    <>
      <div className="voice-readout-card">
        <div className="voice-readout-icon"><Mic size={20} /></div>
        <div>
          <span className="selected-kind-eyebrow">语音时长</span>
          <strong>{message.duration} 秒</strong>
        </div>
        <div className="voice-mini-wave" aria-hidden="true">
          {Array.from({ length: 13 }).map((_, index) => (
            <span key={index} style={{ height: `${8 + ((index * 7) % 16)}px` }} />
          ))}
        </div>
      </div>
      <div className="range-field">
        <div className="range-label-row">
          <label htmlFor="insp-duration">时长（1–60 秒）</label>
          <span>{message.duration}″</span>
        </div>
        <input
          id="insp-duration"
          type="range"
          min={1}
          max={60}
          step={1}
          value={message.duration}
          onChange={(event) => patch({ duration: Math.min(60, Math.max(1, Math.round(Number(event.target.value)))) })}
          data-testid="voice-duration-range"
        />
      </div>
      <div className="quick-number-row">
        {[3, 6, 10, 15, 30, 60].map((duration) => (
          <button
            key={duration}
            type="button"
            className={`quick-chip${message.duration === duration ? ' active' : ''}`}
            onClick={() => patch({ duration })}
          >
            {duration}″
          </button>
        ))}
      </div>
      <div className="field-label" style={{ marginTop: 16 }}>精确时长</div>
      <input
        type="number"
        className="text-input"
        min={1}
        max={60}
        step={1}
        value={message.duration}
        onChange={(event) => {
          if (event.target.value.trim() === '') return;
          const value = Number(event.target.value);
          if (Number.isFinite(value)) patch({ duration: Math.min(60, Math.max(1, Math.round(value))) });
        }}
        data-testid="voice-duration-input"
        aria-label="精确语音时长（秒）"
      />
      <p className="field-hint">气泡宽度会随秒数增加；自己发送声波朝右，对方发送声波朝左。</p>
    </>
  );
}

function RedPacketFields({
  message,
  patch,
}: {
  message: Extract<Message, { kind: 'redPacket' }>;
  patch: (v: Record<string, unknown>) => void;
}) {
  return (
    <>
      <div className="redpacket-preview-strip">
        <Gift size={18} />
        <div><span>微信红包</span><strong>{message.greeting || '（请输入祝福语）'}</strong></div>
      </div>
      <label className="field-label" htmlFor="insp-greeting">红包祝福语</label>
      <textarea
        id="insp-greeting"
        className="text-input textarea-input"
        rows={3}
        value={message.greeting}
        maxLength={80}
        placeholder="恭喜发财，大吉大利"
        onChange={(event) => patch({ greeting: event.target.value })}
        onBlur={() => {
          if (!message.greeting.trim()) patch({ greeting: '恭喜发财，大吉大利' });
        }}
        data-testid="redpacket-greeting-input"
      />
      <div className="field-meta-row">
        <span className="field-hint">显示在红包卡片左上角；橙色卡片与图标为微信样式。</span>
        <CharCount value={message.greeting} max={80} />
      </div>
    </>
  );
}

function TransferFields({
  message,
  patch,
}: {
  message: Extract<Message, { kind: 'transfer' }>;
  patch: (v: Record<string, unknown>) => void;
}) {
  const [amountText, setAmountText] = useState(formatMoney(message.amount));
  const [amountError, setAmountError] = useState('');
  const parsed = parseMoneyInput(amountText);

  return (
    <>
      <div className="transfer-preview-strip">
        <Transfer size={18} />
        <div><span>微信转账</span><strong>¥ {parsed === null ? '—' : formatMoney(parsed)}</strong></div>
      </div>
      <label className="field-label" htmlFor="insp-amount">转账金额（元）</label>
      <div className="money-input-wrap">
        <span>¥</span>
        <input
          id="insp-amount"
          className={`text-input money-input${amountError ? ' has-error' : ''}`}
          inputMode="decimal"
          value={amountText}
          maxLength={10}
          placeholder="0.01 – 200000.00"
          onChange={(event) => {
            const next = event.target.value;
            setAmountText(next);
            const value = parseMoneyInput(next);
            if (value === null) {
              setAmountError('金额需在 0.01–200000 之间，最多保留两位小数');
            } else {
              setAmountError('');
              patch({ amount: value });
            }
          }}
          onBlur={() => {
            const value = parseMoneyInput(amountText);
            if (value === null) {
              setAmountText(formatMoney(message.amount));
              setAmountError('');
            } else {
              setAmountText(formatMoney(value));
            }
          }}
          data-testid="transfer-amount-input"
        />
      </div>
      {amountError && <p className="inline-error" role="alert">{amountError}</p>}
      <div className="quick-number-row">
        {[5, 20, 52, 88, 100, 200].map((value) => (
          <button
            key={value}
            type="button"
            className={`quick-chip${parsed === value ? ' active' : ''}`}
            onClick={() => {
              setAmountText(formatMoney(value));
              setAmountError('');
              patch({ amount: value });
            }}
          >
            ¥{value}
          </button>
        ))}
      </div>
      <label className="field-label" htmlFor="insp-transfer-note">转账说明</label>
      <input
        id="insp-transfer-note"
        className="text-input"
        value={message.note}
        maxLength={80}
        placeholder="例如：AA 制聚餐 / 房租"
        onChange={(event) => patch({ note: event.target.value })}
        data-testid="transfer-note-input"
      />
      <div className="field-meta-row">
        <span className="field-hint">可留空；金额在输入有效时实时同步到预览。</span>
        <CharCount value={message.note} max={80} />
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Chat inspector                                                      */
/* ------------------------------------------------------------------ */

function ChatInspector({
  project,
  dispatch,
  notify,
}: {
  project: Project;
  dispatch: AppDispatch;
  notify: Notify;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const { chat, appearance } = project;

  const uploadBackground = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const dataUrl = await readImageFile(file, 'background');
      if (!dispatch({ type: 'appearance/set', patch: { background: dataUrl } })) return;
      notify('ok', '聊天背景已更新，仅影响聊天区域');
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      setError(reason);
      notify('error', `背景上传失败：${reason}`);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="inspector-pane" data-testid="chat-inspector">
      <div className="editor-section">
        <SectionTitle step="01">外观 · 深浅模式与字体</SectionTitle>
        <div className="field-label">手机界面模式</div>
        <div className="segmented-control theme-segmented" role="group" aria-label="手机界面深浅模式">
          {([
            { value: 'light', label: '浅色' },
            { value: 'dark', label: '深色' },
            { value: 'system', label: '跟随系统' },
          ] as const).map((option) => (
            <button
              key={option.value}
              type="button"
              className={appearance.theme === option.value ? 'active' : ''}
              aria-pressed={appearance.theme === option.value}
              onClick={() => {
                if (!dispatch({ type: 'appearance/set', patch: { theme: option.value } })) return;
                notify(
                  'ok',
                  option.value === 'dark'
                    ? '已切换 iOS 深色模式；预览与导出 PNG 同步'
                    : option.value === 'system'
                      ? '手机界面将跟随系统深浅色；预览与导出使用同一结果'
                      : '已切换浅色模式；预览与导出 PNG 同步',
                );
              }}
              data-testid={`theme-${option.value}`}
            >
              {option.label}
            </button>
          ))}
        </div>
        <p className="field-hint">
          {appearance.theme === 'system'
            ? '正在跟随 Windows 系统的深浅色设置，自动切换状态栏、气泡、输入栏与表情面板。'
            : '仅改变手机里的 iOS 微信界面，不改变桌面编辑器配色；深色 PNG 可直接导出。'}
        </p>

        <div className="font-control-head">
          <label className="field-label" htmlFor="font-scale-range">微信字体大小</label>
          <span className="font-scale-value" data-testid="font-scale-value">
            {Math.round(appearance.fontScale * 100)}% · 正文 {Math.round(16 * appearance.fontScale)}px
          </span>
        </div>
        <div className="font-scale-presets" role="group" aria-label="字体大小预设">
          {FONT_SCALE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={Math.abs(appearance.fontScale - preset.scale) < 0.011 ? 'active' : ''}
              aria-pressed={Math.abs(appearance.fontScale - preset.scale) < 0.011}
              onClick={() => dispatch({ type: 'appearance/set', patch: { fontScale: preset.scale } })}
              data-testid={`font-scale-${preset.id}`}
              title={`正文约 ${Math.round(16 * preset.scale)}px`}
            >
              <span style={{ fontSize: `${11 + (preset.scale - 0.9) * 15}px` }}>字</span>
              {preset.label}
            </button>
          ))}
        </div>
        <div className="font-range-row">
          <span className="font-range-end">小</span>
          <input
            id="font-scale-range"
            type="range"
            min={MIN_FONT_SCALE}
            max={MAX_FONT_SCALE}
            step={0.01}
            value={appearance.fontScale}
            aria-label="调整微信字体大小"
            data-testid="font-scale-range"
            onChange={(event) => {
              const value = Math.round(Number(event.target.value) * 100) / 100;
              dispatch({ type: 'appearance/set', patch: { fontScale: value } });
            }}
          />
          <span className="font-range-end">大</span>
        </div>
        <p className="field-hint">可调范围 85%–135%。聊天气泡、时间、导航标题与输入栏随字号同步伸缩，图片、表情与头像按原始比例显示。</p>
      </div>

      <div className="editor-section">
        <SectionTitle step="02">顶部导航栏</SectionTitle>
        <label className="field-label" htmlFor="chat-title">聊天对象名称</label>
        <input
          id="chat-title"
          className="text-input"
          value={chat.title}
          maxLength={60}
          placeholder="聊天对象 / 群聊名称"
          onChange={(event) => dispatch({ type: 'chat/set', patch: { title: event.target.value } })}
          onBlur={() => {
            if (!chat.title.trim()) dispatch({ type: 'chat/set', patch: { title: '微信聊天' } });
          }}
          data-testid="chat-title-input"
        />
        <p className="field-hint">显示在导航栏正中，最多 60 个字符。备注名、群名或昵称均可。</p>
        <Toggle
          checked={chat.showUnread}
          onChange={(showUnread) => dispatch({ type: 'chat/set', patch: { showUnread } })}
          label="显示返回旁未读数"
          description="关闭后左上角只保留返回箭头。"
          testId="chat-show-unread"
        />
        <div className={`number-inline${chat.showUnread ? '' : ' is-disabled'}`}>
          <div>
            <label className="field-label" htmlFor="chat-unread">未读消息数量</label>
            <span className="field-hint">范围 0–9999，0 时仅显示数字 0。</span>
          </div>
          <input
            id="chat-unread"
            type="number"
            className="text-input number-small"
            min={0}
            max={9999}
            step={1}
            value={chat.unreadCount}
            disabled={!chat.showUnread}
            onChange={(event) => {
              if (event.target.value.trim() === '') return;
              const value = Number(event.target.value);
              if (Number.isFinite(value)) {
                dispatch({ type: 'chat/set', patch: { unreadCount: Math.min(9999, Math.max(0, Math.round(value))) } });
              }
            }}
            data-testid="chat-unread-input"
          />
        </div>
      </div>

      <div className="editor-section">
        <SectionTitle step="03">底部输入栏</SectionTitle>
        <div className="field-label">输入栏状态</div>
        <div className="segmented-control" role="group" aria-label="输入栏状态">
          <button
            type="button"
            className={chat.inputMode === 'voice' ? 'active' : ''}
            aria-pressed={chat.inputMode === 'voice'}
            onClick={() => dispatch({ type: 'chat/set', patch: { inputMode: 'voice' } })}
            data-testid="input-mode-voice"
          >
            <Mic size={14} /> 按住说话
          </button>
          <button
            type="button"
            className={chat.inputMode === 'text' ? 'active' : ''}
            aria-pressed={chat.inputMode === 'text'}
            onClick={() => dispatch({ type: 'chat/set', patch: { inputMode: 'text' } })}
            data-testid="input-mode-text"
          >
            <EditIcon size={14} /> 键盘输入
          </button>
        </div>
        {chat.inputMode === 'voice' ? (
          <>
            <label className="field-label" htmlFor="chat-input-text">语音按钮文字</label>
            <input
              id="chat-input-text"
              className="text-input"
              value={chat.inputText}
              maxLength={100}
              placeholder="可按住 转文字"
              onChange={(event) => dispatch({ type: 'chat/set', patch: { inputText: event.target.value } })}
              data-testid="chat-input-text-input"
            />
            <p className="field-hint">显示在底部输入框中间的灰色占位文字，参考截图中为「可按住 转文字」。</p>
          </>
        ) : (
          <p className="field-hint">键盘输入模式只展示空白输入框进行模拟，不会接收或保存真实输入内容。</p>
        )}
      </div>

      <div className="editor-section">
        <SectionTitle step="04">聊天背景与水印</SectionTitle>
        <div className="appearance-preview-row">
          <div
            className={`appearance-thumb${appearance.background ? ' has-image' : ''}`}
            style={appearance.background ? { backgroundImage: `url("${appearance.background.replace(/"/g, '%22')}")` } : undefined}
          >
            {!appearance.background && <span>默认灰底</span>}
          </div>
          <div className="appearance-copy">
            <strong>{appearance.background ? '已设置自定义聊天背景' : '默认浅灰聊天背景'}</strong>
            <p>背景会覆盖聊天滚动区域，不影响状态栏、导航栏与输入栏。</p>
            <div className="button-row">
              <button
                type="button"
                className="btn btn-soft btn-sm"
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                data-testid="upload-background"
              >
                <ImageIcon size={14} /> {uploading ? '读取中…' : appearance.background ? '更换背景' : '上传背景图'}
              </button>
              {appearance.background && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    if (!dispatch({ type: 'appearance/set', patch: { background: null } })) return;
                    notify('info', '已恢复默认浅灰聊天背景');
                  }}
                >
                  移除背景
                </button>
              )}
            </div>
          </div>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept={IMAGE_RULES.background.accept}
          className="file-input-hidden"
          onChange={uploadBackground}
          data-testid="background-file-input"
          aria-label="选择聊天背景图片"
        />
        {appearance.background && (
          <div className="v2-bg-controls" data-testid="background-adjustments">
            <div className="v2-bg-control">
              <label htmlFor="bg-zoom">背景缩放 <b>{Math.round(appearance.backgroundZoom * 100)}%</b></label>
              <input id="bg-zoom" type="range" min="1" max="3" step="0.05" value={appearance.backgroundZoom} data-testid="background-zoom" onChange={(event) => dispatch({ type: 'appearance/set', patch: { backgroundZoom: Number(event.target.value) } })} />
            </div>
            <div className="v2-bg-control">
              <label htmlFor="bg-x">水平位置 <b>{Math.round(appearance.backgroundX)}%</b></label>
              <input id="bg-x" type="range" min="0" max="100" step="1" value={appearance.backgroundX} data-testid="background-x" onChange={(event) => dispatch({ type: 'appearance/set', patch: { backgroundX: Number(event.target.value) } })} />
            </div>
            <div className="v2-bg-control">
              <label htmlFor="bg-y">垂直位置 <b>{Math.round(appearance.backgroundY)}%</b></label>
              <input id="bg-y" type="range" min="0" max="100" step="1" value={appearance.backgroundY} data-testid="background-y" onChange={(event) => dispatch({ type: 'appearance/set', patch: { backgroundY: Number(event.target.value) } })} />
            </div>
            <div className="v2-bg-control">
              <label htmlFor="bg-opacity">背景透明度 <b>{Math.round(appearance.backgroundOpacity * 100)}%</b></label>
              <input id="bg-opacity" type="range" min="0.05" max="1" step="0.05" value={appearance.backgroundOpacity} data-testid="background-opacity" onChange={(event) => dispatch({ type: 'appearance/set', patch: { backgroundOpacity: Number(event.target.value) } })} />
            </div>
          </div>
        )}
        <p className="field-hint">PNG / JPG / WebP，最大 {formatBytes(IMAGE_RULES.background.maxBytes)}；图片内嵌到项目文件中。</p>
        {error && <p className="inline-error" role="alert">{error}</p>}
        <div className="info-callout marker-moved-note" data-testid="marker-moved-note">
          <Info size={16} />
          <p>「模拟内容标识」已移到实时预览顶部的工具条：可在那里开关、修改文案与调整六种位置，导出的 PNG 会原样包含当前标识。</p>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Status bar inspector                                                */
/* ------------------------------------------------------------------ */

const STATUS_RULES: {
  key: StatusRandomRuleKey;
  label: string;
  hint: string;
}[] = [
  { key: 'time', label: '时间', hint: '小时与分钟' },
  { key: 'battery', label: '电量', hint: '1–100% 电量' },
  { key: 'charging', label: '充电状态', hint: '是否显示充电' },
  { key: 'network', label: '网络类型', hint: '5G / 4G / Wi‑Fi' },
  { key: 'signal', label: '信号', hint: '信号格数' },
  { key: 'muted', label: '静音状态', hint: '响铃或静音' },
];

function LockGlyph({ locked }: { locked: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4.5" y="10.5" width="15" height="10" rx="2.6" />
      <path d={locked ? 'M8 10.5V7.7a4 4 0 0 1 8 0v2.8' : 'M8 10.5V7.7a4 4 0 0 1 7.4-1.7'} />
      <circle cx="12" cy="15.4" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

function StatusInspector({
  project,
  dispatch,
  notify,
  onRandomizeStatus,
}: {
  project: Project;
  dispatch: AppDispatch;
  notify: Notify;
  onRandomizeStatus: () => void;
}) {
  const status = project.statusBar;
  const locks = project.statusLocks;
  const rules = project.statusRandomRules;
  const [presetSaving, setPresetSaving] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [editingPresetId, setEditingPresetId] = useState<string | null>(null);
  const [editingPresetName, setEditingPresetName] = useState('');
  const set = (patch: Partial<Project['statusBar']>) => dispatch({ type: 'status/set', patch });
  const setInteger = (key: 'hour' | 'minute' | 'battery' | 'unreadCount', min: number, max: number) => (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.value.trim() === '') return;
    const value = Number(event.target.value);
    if (Number.isFinite(value)) {
      set({ [key]: Math.min(max, Math.max(min, Math.round(value))) });
    }
  };

  useEffect(() => {
    if (editingPresetId && !project.statusPresets.some((preset) => preset.id === editingPresetId)) {
      setEditingPresetId(null);
      setEditingPresetName('');
    }
  }, [editingPresetId, project.statusPresets]);

  const networks: { value: '5g' | '4g' | 'wifi'; label: string }[] = [
    { value: '5g', label: '5G' },
    { value: '4g', label: '4G' },
    { value: 'wifi', label: 'Wi‑Fi' },
  ];
  const lockItems: { key: keyof typeof locks; label: string; hint: string }[] = [
    { key: 'time', label: '时间', hint: '时、分' },
    { key: 'battery', label: '电量', hint: '百分比、充电' },
    { key: 'network', label: '网络', hint: '5G / 4G / Wi‑Fi' },
    { key: 'signal', label: '信号', hint: '信号格数' },
  ];
  const activeRandomLabels: string[] = [];
  if (rules.time && !locks.time) activeRandomLabels.push('时间');
  if ((rules.battery || rules.charging) && !locks.battery) {
    activeRandomLabels.push(rules.battery && rules.charging ? '电量与充电' : rules.battery ? '电量' : '充电状态');
  }
  if (rules.network && !locks.network) activeRandomLabels.push('网络');
  if (rules.signal && !locks.signal) activeRandomLabels.push('信号');
  if (rules.muted) activeRandomLabels.push('静音状态');
  const lockedLabels = lockItems.filter((item) => locks[item.key]).map((item) => item.label);

  const startSavePreset = () => {
    if (project.statusPresets.length >= LIMITS.maxStatusPresets) {
      notify('error', `常用状态组合最多保存 ${LIMITS.maxStatusPresets} 个，请先删除不需要的组合`);
      return;
    }
    setPresetName(`${String(status.hour).padStart(2, '0')}:${String(status.minute).padStart(2, '0')} · ${status.network === 'wifi' ? 'Wi‑Fi' : status.network.toUpperCase()} · ${status.battery}%`);
    setEditingPresetId(null);
    setPresetSaving(true);
  };

  const savePreset = () => {
    const name = presetName.trim();
    if (!name) {
      notify('error', '请输入状态组合名称');
      return;
    }
    if (name.length > 24) {
      notify('error', '状态组合名称不能超过 24 个字符');
      return;
    }
    if (project.statusPresets.length >= LIMITS.maxStatusPresets) {
      notify('error', `常用状态组合最多保存 ${LIMITS.maxStatusPresets} 个，请先删除不需要的组合`);
      return;
    }
    if (!dispatch({
      type: 'status/preset/save',
      preset: { id: uid('preset'), name, status: statusDraftFromConfig(status) },
    })) return;
    setPresetSaving(false);
    setPresetName('');
    notify('ok', `已保存状态组合「${name}」，以后点一下即可套用`);
  };

  const applyPreset = (preset: Project['statusPresets'][number]) => {
    if (!dispatch({ type: 'status/preset/apply', id: preset.id })) return;
    notify('ok', `已套用状态组合「${preset.name}」`);
  };

  const beginRenamePreset = (preset: Project['statusPresets'][number]) => {
    setPresetSaving(false);
    setEditingPresetId(preset.id);
    setEditingPresetName(preset.name);
  };

  const saveRenamePreset = (preset: Project['statusPresets'][number]) => {
    const name = editingPresetName.trim();
    if (!name) {
      notify('error', '状态组合名称不能为空');
      return;
    }
    if (name.length > 24) {
      notify('error', '状态组合名称不能超过 24 个字符');
      return;
    }
    if (!dispatch({ type: 'status/preset/rename', id: preset.id, name })) return;
    setEditingPresetId(null);
    setEditingPresetName('');
    notify('ok', `已重命名为「${name}」`);
  };

  const deletePreset = (preset: Project['statusPresets'][number]) => {
    if (!dispatch({ type: 'status/preset/delete', id: preset.id })) return;
    if (editingPresetId === preset.id) {
      setEditingPresetId(null);
      setEditingPresetName('');
    }
    notify('info', `已删除状态组合「${preset.name}」`);
  };

  return (
    <div className="inspector-pane" data-testid="status-inspector">
      <div className="status-preview-card">
        <div className="status-preview-top">
          <div className="status-preview-time">{String(status.hour).padStart(2, '0')}:{String(status.minute).padStart(2, '0')}</div>
          <span className={`status-source-badge ${status.source}`}>{status.source === 'random' ? '随机生成' : '手动设置'}</span>
        </div>
        <div className="status-preview-meta">
          <span>{status.network === 'wifi' ? 'Wi‑Fi' : status.network.toUpperCase()}</span>
          <span>信号 {status.network === 'wifi' ? `${status.wifiBars}/3` : `${status.signal}/4`}</span>
          <span>电量 {status.battery}%{status.charging ? ' · 充电中' : ''}</span>
          <span>{status.muted ? '静音' : '静音关闭'}</span>
        </div>
        <div className="status-preview-actions">
          <button type="button" className="btn btn-random btn-sm" onClick={onRandomizeStatus} data-testid="status-random">
            <Shuffle size={14} /> 随机生成状态栏
          </button>
          <button
            type="button"
            className="status-settings-jump"
            onClick={() => document.getElementById('status-random-settings')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          >
            调整随机规则与锁定 ↓
          </button>
        </div>
        <div className="status-random-summary" data-testid="status-random-summary">
          {activeRandomLabels.length > 0 ? (
            <>
              <span><Shuffle size={11} /> 随机项：{activeRandomLabels.join('、')}</span>
              {lockedLabels.length > 0 && <span className="is-locked"><LockGlyph locked /> 锁定保留：{lockedLabels.join('、')}</span>}
            </>
          ) : (
            <span className="is-empty"><Info size={11} /> 当前没有可随机项，请在下方开启规则或解除锁定。</span>
          )}
        </div>
        <p>随机只改变状态栏参数，不会覆盖聊天消息、时间分隔线、会话标题或背景。</p>
      </div>

      <div className="editor-section" data-testid="status-display-section">
        <SectionTitle step="显示">独立显示控制</SectionTitle>
        <p className="field-hint">关闭某项后，手动设置和随机生成都只更新数值，不会重新打开开关。</p>
        <div className="v2-toggle-grid">
          {([
            ['showTime', '时间'],
            ['showBattery', '电池整体'],
            ['showBatteryIcon', '电池图标'],
            ['showBatteryPercent', '电量百分比'],
            ['showSignal', '信号图标'],
            ['showNetwork', '网络文字'],
          ] as const).map(([key, label]) => (
            <label className="v2-toggle" key={key}>
              <input
                type="checkbox"
                checked={project.statusDisplay[key]}
                onChange={(event) => dispatch({ type: 'statusDisplay/set', patch: { [key]: event.target.checked } })}
                data-testid={`status-display-${key}`}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
        <p className="field-hint">「电池整体」关闭时隐藏整个电池组；关闭「电池图标」仅保留文字百分比（若百分比也关闭则整组不显示）。</p>
      </div>

      <div className="editor-section">
        <SectionTitle step="01">常用状态组合</SectionTitle>
        <div className="preset-head">
          <p className="field-hint">先手动调好或随机出一组状态，再保存为组合，之后一键套用。</p>
          <button
            type="button"
            className="btn btn-ghost btn-sm preset-save-trigger"
            onClick={startSavePreset}
            disabled={presetSaving}
            data-testid="status-preset-save"
          >
            <Plus size={13} /> 保存当前状态
          </button>
        </div>
        {presetSaving && (
          <div className="preset-save-form">
            <input
              type="text"
              className="text-input"
              value={presetName}
              maxLength={24}
              autoFocus
              onChange={(event) => setPresetName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') savePreset();
                if (event.key === 'Escape') setPresetSaving(false);
              }}
              placeholder="给这组状态起个名字（最多 24 字）"
              aria-label="状态组合名称"
              data-testid="preset-name-input"
            />
            <div className="button-row">
              <button type="button" className="btn btn-primary btn-sm" onClick={savePreset} data-testid="preset-save-confirm">保存组合</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPresetSaving(false)} data-testid="preset-save-cancel">取消</button>
              <span className="preset-char-count">{presetName.length}/24</span>
            </div>
          </div>
        )}
        <div className="status-preset-list" data-testid="status-preset-list">
          {project.statusPresets.length === 0 ? (
            <div className="preset-empty">还没有保存的状态组合。保存后，时间、电量、信号、网络、充电与静音状态都会一并记住。</div>
          ) : (
            project.statusPresets.map((preset) => (
              <div className="status-preset-row" key={preset.id} data-testid={`status-preset-${preset.id}`}>
                {editingPresetId === preset.id ? (
                  <div className="preset-inline-edit">
                    <input
                      type="text"
                      className="text-input"
                      value={editingPresetName}
                      maxLength={24}
                      autoFocus
                      onChange={(event) => setEditingPresetName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') saveRenamePreset(preset);
                        if (event.key === 'Escape') {
                          setEditingPresetId(null);
                          setEditingPresetName('');
                        }
                      }}
                      aria-label={`重命名状态组合 ${preset.name}`}
                      data-testid="preset-rename-input"
                    />
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => saveRenamePreset(preset)} data-testid="preset-rename-confirm">保存</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setEditingPresetId(null); setEditingPresetName(''); }}>取消</button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      className="status-preset-main"
                      onClick={() => applyPreset(preset)}
                      title={`套用「${preset.name}」`}
                      data-testid={`status-preset-apply-${preset.id}`}
                    >
                      <strong>{preset.name}</strong>
                      <span>{describeStatus(preset.status)}</span>
                    </button>
                    <div className="status-preset-actions">
                      <button
                        type="button"
                        className="preset-icon-btn"
                        onClick={() => beginRenamePreset(preset)}
                        aria-label={`重命名状态组合 ${preset.name}`}
                        title="重命名"
                        data-testid={`status-preset-rename-${preset.id}`}
                      >
                        <EditIcon size={13} />
                      </button>
                      <button
                        type="button"
                        className="preset-icon-btn is-danger"
                        onClick={() => deletePreset(preset)}
                        aria-label={`删除状态组合 ${preset.name}`}
                        title="删除这个状态组合"
                        data-testid={`status-preset-delete-${preset.id}`}
                      >
                        <Trash size={13} />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      <div className="editor-section">
        <SectionTitle step="02">时间</SectionTitle>
        <div className="time-input-grid">
          <div>
            <label className="field-label" htmlFor="status-hour">小时（0–23）</label>
            <input
              id="status-hour"
              type="number"
              className="text-input"
              min={0}
              max={23}
              step={1}
              value={status.hour}
              onChange={setInteger('hour', 0, 23)}
              data-testid="status-hour-input"
            />
          </div>
          <span className="time-colon">:</span>
          <div>
            <label className="field-label" htmlFor="status-minute">分钟（0–59）</label>
            <input
              id="status-minute"
              type="number"
              className="text-input"
              min={0}
              max={59}
              step={1}
              value={status.minute}
              onChange={setInteger('minute', 0, 59)}
              data-testid="status-minute-input"
            />
          </div>
        </div>
        <p className="field-hint">24 小时制，左侧状态栏显示为「HH:MM」。手动输入也支持上下方向键微调。</p>
      </div>

      <div className="editor-section">
        <SectionTitle step="03">电量</SectionTitle>
        <div className="range-field">
          <div className="range-label-row">
            <label htmlFor="status-battery">电池百分比</label>
            <span>{status.battery}%</span>
          </div>
          <input
            id="status-battery"
            type="range"
            min={1}
            max={100}
            step={1}
            value={status.battery}
            onChange={(event) => set({ battery: Number(event.target.value) })}
            data-testid="status-battery-range"
          />
        </div>
        <div className="number-inline compact">
          <span className="field-hint">精确数值（1–100）</span>
          <input
            type="number"
            className="text-input number-small"
            min={1}
            max={100}
            step={1}
            value={status.battery}
            onChange={setInteger('battery', 1, 100)}
            data-testid="status-battery-input"
            aria-label="精确电池百分比"
          />
        </div>
        <Toggle
          checked={status.charging}
          onChange={(charging) => set({ charging })}
          label="显示充电中"
          description="电池旁出现闪电标识，电池填充变为绿色。"
          testId="status-charging"
        />
      </div>

      <div className="editor-section">
        <SectionTitle step="04">网络与信号</SectionTitle>
        <div className="field-label">网络类型</div>
        <div className="segmented-control three" role="group" aria-label="网络类型">
          {networks.map((network) => (
            <button
              key={network.value}
              type="button"
              className={status.network === network.value ? 'active' : ''}
              aria-pressed={status.network === network.value}
              onClick={() => {
                const patch: Partial<Project['statusBar']> = { network: network.value };
                if (network.value === 'wifi' && status.wifiBars < 1) patch.wifiBars = 2;
                if (network.value !== 'wifi' && status.signal < 1) patch.signal = 3;
                set(patch);
              }}
              data-testid={`status-network-${network.value}`}
            >
              {network.label}
            </button>
          ))}
        </div>
        {status.network === 'wifi' ? (
          <>
            <div className="field-label">Wi‑Fi 信号强度（1–3 格）</div>
            <div className="signal-bars-picker" role="group" aria-label="Wi-Fi 信号强度">
              {[1, 2, 3].map((bars) => (
                <button
                  key={bars}
                  type="button"
                  className={`signal-option${status.wifiBars === bars ? ' active' : ''}`}
                  aria-pressed={status.wifiBars === bars}
                  onClick={() => set({ wifiBars: bars })}
                  data-testid={`status-wifi-bars-${bars}`}
                >
                  <span className="wifi-glyph">Wi‑Fi</span><span>{bars} 格</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="field-label">蜂窝信号强度（0–4 格）</div>
            <div className="signal-bars-picker four" role="group" aria-label="蜂窝信号强度">
              {[0, 1, 2, 3, 4].map((bars) => (
                <button
                  key={bars}
                  type="button"
                  className={`signal-option${status.signal === bars ? ' active' : ''}`}
                  aria-pressed={status.signal === bars}
                  onClick={() => set({ signal: bars })}
                  data-testid={`status-signal-${bars}`}
                >
                  <span className="signal-glyph" aria-hidden="true">
                    {[0, 1, 2, 3].map((i) => <i key={i} className={i < bars ? 'on' : ''} style={{ height: `${5 + i * 2.5}px` }} />)}
                  </span><span>{bars} 格</span>
                </button>
              ))}
            </div>
          </>
        )}
        <Toggle
          checked={status.muted}
          onChange={(muted) => set({ muted })}
          label="静音模式"
          description="时间右侧显示静音（铃铛斜线）图标。"
          testId="status-muted"
        />
      </div>

      <div className="editor-section" id="status-random-settings">
        <SectionTitle step="05">随机规则</SectionTitle>
        <p className="field-hint">每一项都可以单独开关：关闭后，随机生成不会改动该项。点击顶部「随机生成状态栏」时按这里的规则生效。</p>
        <div className="status-rules-grid" role="group" aria-label="随机生成规则">
          {STATUS_RULES.map((rule) => {
            const on = rules[rule.key];
            return (
              <button
                key={rule.key}
                type="button"
                role="switch"
                aria-checked={on}
                className={`status-rule-chip${on ? ' is-on' : ''}`}
                onClick={() => {
                  if (!dispatch({ type: 'status/rules/set', patch: { [rule.key]: !on } })) return;
                  notify('info', `${on ? '已关闭' : '已开启'}随机规则「${rule.label}」`);
                }}
                data-testid={`status-rule-${rule.key}`}
              >
                <span className="status-rule-check" aria-hidden="true">{on && <Check size={11} />}</span>
                <span className="status-rule-copy">
                  <strong>{rule.label}</strong>
                  <small>{rule.hint}</small>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="editor-section">
        <SectionTitle step="06">字段锁定</SectionTitle>
        <p className="field-hint">锁定某一项后，随机生成会保留它当前的值；随时可以点击取消锁定。锁定不会阻止手动修改。</p>
        <div className="status-locks-grid" role="group" aria-label="随机生成锁定">
          {lockItems.map((item) => {
            const locked = locks[item.key];
            return (
              <button
                key={item.key}
                type="button"
                aria-pressed={locked}
                className={`status-lock-card${locked ? ' is-locked' : ''}`}
                onClick={() => {
                  if (!dispatch({ type: 'status/locks/set', patch: { [item.key]: !locked } })) return;
                  notify('info', `${locked ? '已解除锁定' : '已锁定'}「${item.key === 'signal' ? '信号' : item.label}」，随机时${locked ? '会重新参与' : '将保留当前值'}`);
                }}
                title={`${locked ? '点击解除锁定' : '点击锁定'}${item.label}（${item.hint}）`}
                data-testid={`status-lock-${item.key}`}
              >
                <LockGlyph locked={locked} />
                <span>
                  <strong>{item.label}</strong>
                  <small>{locked ? '已锁定' : '未锁定'}</small>
                </span>
              </button>
            );
          })}
        </div>
        <p className="field-hint">小提示：锁定「电量」会同时保留充电状态；锁定「信号」时，若随机网络切到 Wi‑Fi，仍会为新网络随机合理的格数。</p>
      </div>

      <div className="info-callout">
        <Sparkles size={16} />
        <p>随机规则与锁定只影响「随机生成」的结果，不会改聊天内容。手动修改任意状态参数后，来源标签会回到「手动设置」；状态栏与所有状态组合都会随项目一起保存。</p>
      </div>
    </div>
  );
}
