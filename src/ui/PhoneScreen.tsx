import { memo, useEffect, useRef, useState } from 'react';
import type { CSSProperties, MouseEvent, ReactNode, RefObject } from 'react';
import {
  findUser,
  type Message,
  type Project,
  type SentMessage,
  type StickerMessage,
  type TextMessage,
  type ImageMessage,
  type VoiceMessage,
  type RedPacketMessage,
  type TransferMessage,
  type LocationMessage,
  type MarkerPosition,
  type MessageQuote,
  type PhoneTheme,
  type User,
} from '../model/types';
import { clockLabel } from '../model/defaults';
import { formatMoney } from '../model/locationMap';
import { BUILTIN_EMOJI_BY_ID } from '../emoji/registry';
import { parseInlineWxgf, WXGF_EMOJI_BY_ID, WXGF_INLINE_MIN } from '../wxgf/registry';
import { WxgfEmoji } from '../wxgf/WxgfEmoji';
import {
  BackChevron,
  Bolt,
  Close,
  Copy,
  EditIcon,
  KeyboardIcon,
  MapPinGlyph,
  MoreDots,
  MuteBell,
  PlusCircleIcon,
  RedPacketGlyph,
  SmileyIcon,
  Trash,
  TransferGlyph,
  VoiceButtonIcon,
} from './icons';

export type MessageMenuAction = 'quote' | 'edit' | 'duplicate' | 'delete';

export interface PhoneScreenProps {
  project: Project;
  /** Enables hot-spots that open the corresponding editor panel. */
  interactive?: boolean;
  onStatusClick?: () => void;
  onTitleClick?: () => void;
  onMoreClick?: () => void;
  onInputClick?: () => void;
  onVoiceClick?: () => void;
  onEmojiClick?: () => void;
  onPlusClick?: () => void;
  /** Interactive preview: clicking a chat avatar selects that participant as the next speaker. */
  onAvatarClick?: (user: User) => void;
  /** @deprecated Kept only for the archived AppLegacy harness. */
  onMessageContextMenu?: (message: Message, x: number, y: number) => void;
  /** The participant currently holding the composer (interactive only). */
  activeSenderId?: string;
  /** Interactive preview: write the draft text of the bottom composer. */
  onComposerChange?: (value: string) => void;
  /** Interactive preview: send the draft as a text message. */
  onComposerSend?: () => void;
  /** Interactive preview: commit an inline bubble edit. Return false to keep editing. */
  onInlineTextCommit?: (id: string, text: string) => boolean;
  emojiButtonRef?: RefObject<HTMLDivElement | null>;
  emojiOpen?: boolean;
  /** Interactive preview only: run a message action chosen from the avatar hover menu. */
  onMessageAction?: (message: Message, action: MessageMenuAction) => void;
  /** Interactive preview only: switch an official money card between awaiting and received. */
  onFinanceAction?: (message: RedPacketMessage | TransferMessage) => void;
  /** Interactive preview only: select a message by clicking it in the phone. */
  onMessageClick?: (message: Message) => void;
  /** Interactive preview only: the pending quoted snapshot consumed by the next reply. */
  quoteDraft?: MessageQuote | null;
  onCancelQuote?: () => void;
  /** Controlled quick-reply field shown above the input bar while a quote is pending. */
  quoteReplyText?: string;
  onQuoteReplyTextChange?: (value: string) => void;
  onQuoteReplySend?: () => void;
  /** Export / static preview: WXGF animations render a deterministic still frame. */
  exportStill?: boolean;
}

interface LayoutRow {
  message: Message;
  showTime: boolean;
  timeLabel: string;
}

/** Determines which subtle gray time separators are visible above messages. */
export function buildChatRows(messages: Message[]): LayoutRow[] {
  let lastTime: string | null = null;
  return messages.map((message) => {
    if (message.kind === 'time') {
      const label = message.text.trim();
      lastTime = label || null;
      return { message, showTime: false, timeLabel: '' };
    }
    const label = (message.time ?? '').trim();
    const showTime = label.length > 0 && label !== lastTime;
    if (label.length > 0) lastTime = label;
    return { message, showTime, timeLabel: label };
  });
}

const AVATAR_GRADIENTS = [
  ['#f7b267', '#f4845f'],
  ['#8ecae6', '#219ebc'],
  ['#b8c0ff', '#8e9aaf'],
  ['#cdb4db', '#a2d2ff'],
  ['#ffc8dd', '#ffafcc'],
  ['#a7e8bd', '#67c6a5'],
  ['#ffe08a', '#f6bd60'],
  ['#9ad7c9', '#5fa8d3'],
];

function avatarColors(user: User): [string, string] {
  let hash = 0;
  for (let i = 0; i < user.id.length; i += 1) hash = (hash * 31 + user.id.charCodeAt(i)) >>> 0;
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length] as [string, string];
}

export function Avatar({ user, interactive = false }: { user: User; interactive?: boolean }) {
  if (user.avatar) {
    return <img className="pc-avatar" src={user.avatar} alt={interactive ? `${user.name}的头像` : ''} draggable={false} />;
  }
  const [from, to] = avatarColors(user);
  const initial = Array.from(user.name.trim())[0] ?? '友';
  return (
    <div
      className="pc-avatar pc-avatar-fallback"
      style={{ background: `linear-gradient(145deg, ${from}, ${to})` }}
      aria-label={interactive ? `${user.name}的头像` : undefined}
    >
      <span>{initial}</span>
    </div>
  );
}

function QuoteMenuGlyph({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M10.2 6.5H5.8A1.8 1.8 0 0 0 4 8.3v3.4a1.8 1.8 0 0 0 1.8 1.8h2.3c-.2 1.8-1.3 2.9-3 3.5l.8 1.9c3.4-1.1 5.3-3.7 5.3-7.7V8.3a1.8 1.8 0 0 0-1-1.8Zm9.2 0h-4.4A1.8 1.8 0 0 0 13.2 8.3v3.4a1.8 1.8 0 0 0 1.8 1.8h2.2c-.2 1.8-1.3 2.9-3 3.5l.8 1.9c3.4-1.1 5.3-3.7 5.3-7.7V8.3a1.8 1.8 0 0 0-.9-1.8Z"
        fill="currentColor"
      />
    </svg>
  );
}

/**
 * An avatar that still switches the speaker on click, and reveals a compact
 * message-action card beside itself while hovered (or reached by keyboard).
 * The card lives inside the phone so its placement always hugs the avatar.
 */
function AvatarWithActions({
  sender,
  message,
  current,
  onAvatarClick,
  onMessageAction,
}: {
  sender: User;
  message: Message;
  current: boolean;
  onAvatarClick: (user: User) => void;
  onMessageAction: (message: Message, action: MessageMenuAction) => void;
}) {
  const zoneRef = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<'down' | 'up'>('down');

  const choosePlacement = () => {
    const zone = zoneRef.current;
    const chat = zone?.closest('.pc-chat');
    if (!zone || !chat) return;
    const avatar = zone.getBoundingClientRect();
    const viewport = chat.getBoundingClientRect();
    // The card is about 152 CSS px tall at phone scale 1; account for a
    // zoomed preview by deriving the current visual scale from the avatar.
    const scale = avatar.height > 0 ? avatar.height / 40 : 1;
    const cardHeight = 156 * scale;
    const roomBelow = viewport.bottom - avatar.top - 6;
    setPlacement(roomBelow >= cardHeight ? 'down' : 'up');
  };

  const act = (action: MessageMenuAction) => (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    onMessageAction(message, action);
  };

  return (
    <div ref={zoneRef} className="pc-avatar-zone" data-placement={placement} onMouseEnter={choosePlacement}>
      <button
        type="button"
        className={`pc-avatar-hit${current ? ' is-current' : ''}`}
        data-testid={`row-avatar-${sender.id}`}
        aria-label={`以${sender.name}的身份发言`}
        aria-pressed={current}
        title={`点击切换到 ${sender.name} 发言 · 悬停管理消息`}
        onClick={(event) => {
          event.stopPropagation();
          onAvatarClick(sender);
        }}
      >
        <Avatar user={sender} interactive />
      </button>
      <div
        className="pc-hover-menu message-context-menu"
        role="menu"
        aria-label={`${sender.name}的消息操作`}
        data-testid="message-context-menu"
        data-message-id={message.id}
        onClick={(event) => event.stopPropagation()}
        onContextMenu={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        <button type="button" role="menuitem" className="message-context-item is-primary" data-testid="context-quote" onClick={act('quote')}>
          <QuoteMenuGlyph />
          <span>引用消息</span>
        </button>
        <button type="button" role="menuitem" className="message-context-item" data-testid="context-edit" onClick={act('edit')}>
          <EditIcon size={15} />
          <span>编辑消息</span>
        </button>
        <button type="button" role="menuitem" className="message-context-item" data-testid="context-duplicate" onClick={act('duplicate')}>
          <Copy size={15} />
          <span>复制消息</span>
        </button>
        <div className="message-context-divider" />
        <button type="button" role="menuitem" className="message-context-item is-danger" data-testid="context-delete" onClick={act('delete')}>
          <Trash size={15} />
          <span>删除消息</span>
        </button>
      </div>
    </div>
  );
}

function StatusBar({ project, interactive, onClick }: { project: Project; interactive: boolean; onClick?: () => void }) {
  const status = project.statusBar;
  const display = project.statusDisplay;
  const batteryLow = status.battery <= 20;
  const batteryWidth = Math.max(0, Math.min(100, status.battery));
  const batteryText = (
    <>
      {status.charging && <Bolt size={8.2} />}
      {status.battery}
    </>
  );
  const handleClick = (event: MouseEvent) => {
    if (!interactive || !onClick) return;
    event.stopPropagation();
    onClick();
  };
  return (
    <div
      className={`pc-status${interactive && onClick ? ' is-clickable' : ''}`}
      onClick={handleClick}
      title={interactive ? '点击设置状态栏' : undefined}
      data-testid="phone-status"
    >
      <div className="pc-status-left">
        {display.showTime && <span className="pc-status-clock" data-testid="status-clock">{clockLabel(status)}</span>}
        {status.muted && <MuteBell size={14.5} className="pc-mute" />}
      </div>
      <div className="pc-status-right">
        {status.network === 'wifi' ? (
          <>
            {display.showSignal && (
              <img
                className="pc-status-bitmap pc-status-wifi"
                src={`/wechat-native/status/ios-wifi-${Math.max(1, Math.min(3, status.wifiBars))}-dark.png`}
                alt=""
                draggable={false}
                data-testid="status-signal"
              />
            )}
            {display.showNetwork && <span className="pc-network" data-testid="status-network">Wi-Fi</span>}
          </>
        ) : (
          <>
            {display.showSignal && (
              <img
                className="pc-status-bitmap pc-status-cellular"
                src={`/wechat-native/status/ios-single-${Math.max(1, Math.min(4, status.signal))}-dark.png`}
                alt=""
                draggable={false}
                data-testid="status-signal"
              />
            )}
            {display.showNetwork && <span className="pc-network" data-testid="status-network">{status.network === '4g' ? '4G' : '5G'}</span>}
          </>
        )}
        {display.showBattery && (
          display.showBatteryIcon ? (
            <div
              className={`pc-battery${batteryLow ? ' low' : ''}${status.charging ? ' is-charging' : ''}`}
              data-testid="status-battery"
              aria-label={`电量 ${status.battery}%${status.charging ? '，充电中' : ''}`}
            >
              <div className="pc-battery-fill" style={{ width: `${batteryWidth}%` }} />
              {display.showBatteryPercent && <span className="pc-battery-text" data-testid="status-battery-percent">{batteryText}</span>}
              {/* White digits clipped to the actual fill width; hidden independently by the percentage switch. */}
              {display.showBatteryPercent && (
                <span
                  className="pc-battery-fill-text"
                  style={{ clipPath: `inset(0 ${100 - batteryWidth}% 0 0)` }}
                  aria-hidden="true"
                >
                  {batteryText}
                </span>
              )}
            </div>
          ) : display.showBatteryPercent ? (
            <span className="pc-battery-plain" data-testid="status-battery-percent">
              {status.charging && <Bolt size={9} />}
              {status.battery}%
            </span>
          ) : null
        )}
      </div>
    </div>
  );
}

function NavBar({
  project,
  interactive,
  onTitleClick,
  onMoreClick,
}: {
  project: Project;
  interactive: boolean;
  onTitleClick?: () => void;
  onMoreClick?: () => void;
}) {
  const { chat } = project;
  const unread = chat.showUnread && chat.unreadCount > 0;
  const displayTitle = groupChatTitle(chat.title, project.users.length);
  return (
    <div className="pc-nav">
      <div className="pc-nav-left" aria-hidden={unread ? undefined : true}>
        <BackChevron size={25} />
        {unread && <span className="pc-unread" data-testid="phone-unread">{chat.unreadCount > 99 ? '99+' : chat.unreadCount}</span>}
      </div>
      <div
        className={`pc-nav-title${interactive ? ' is-clickable' : ''}`}
        onClick={interactive ? onTitleClick : undefined}
        title={interactive ? '点击编辑聊天信息' : undefined}
      >
        {displayTitle}
      </div>
      <div
        className={`pc-nav-right${interactive ? ' is-clickable' : ''}`}
        onClick={interactive ? onMoreClick : undefined}
        title={interactive ? '聊天信息' : undefined}
      >
        <MoreDots size={22} />
      </div>
    </div>
  );
}

/**
 * WeChat appends the member count to a group title. Chat titles are stored without
 * the suffix so adding/removing a participant always shows the current headcount.
 */
export function groupChatTitle(title: string, userCount: number): string {
  const base = title.replace(/\s*[（(]\s*\d+\s*[）)]\s*$/u, '').trimEnd();
  if (userCount < 3) return base || title;
  return `${base || '群聊'}（${userCount}）`;
}

function QuoteStrip({ quote }: { quote: MessageQuote }) {
  const builtin = quote.builtinId ? BUILTIN_EMOJI_BY_ID.get(quote.builtinId) : undefined;
  const wxgf = quote.builtinId ? WXGF_EMOJI_BY_ID.get(quote.builtinId) : undefined;
  const thumb = quote.kind === 'sticker' ? (builtin?.url ?? wxgf?.staticUrl ?? quote.thumbnail) : undefined;
  const sender = quote.senderName.trim();
  const displayText = quote.text.replace(/\s+/g, ' ').trim();
  return (
    <div
      className={`pc-quote${thumb ? ' has-thumb' : ''}`}
      data-testid="message-quote"
      data-quote-id={quote.messageId}
      data-quote-kind={quote.kind}
    >
      {thumb && <img className="pc-quote-thumb" src={thumb} alt="" draggable={false} />}
      {!thumb && quote.kind === 'emoji' && <span className="pc-quote-emoji" aria-hidden="true">{quote.text}</span>}
      <span className="pc-quote-copy">
        {sender && <span className="pc-quote-sender">{sender}：</span>}
        {(quote.kind !== 'emoji' || thumb) && <span className="pc-quote-text">{displayText}</span>}
      </span>
    </div>
  );
}

function Bubble({
  side,
  kind,
  children,
  style,
  quote,
}: {
  side: 'me' | 'other';
  kind: string;
  children: ReactNode;
  style?: CSSProperties;
  quote?: MessageQuote;
}) {
  return (
    <div className={`pc-bubble pc-${kind} ${side}${quote ? ' has-quote' : ''}`} style={style}>
      {(kind === 'text' || kind === 'voice') && <span className={`pc-native-tail is-${side}`} aria-hidden="true" />}
      {quote && <QuoteStrip quote={quote} />}
      {children}
    </div>
  );
}

function TextBubble({
  message,
  side,
  still,
  exportFrame,
  editable = false,
  onCommit,
}: {
  message: TextMessage;
  side: 'me' | 'other';
  still: boolean;
  exportFrame: number;
  editable?: boolean;
  onCommit?: (id: string, text: string) => boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.text);
  const editorRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!editing) return;
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    editor.select();
  }, [editing]);

  useEffect(() => {
    if (!editing) setDraft(message.text);
  }, [message.text, editing]);

  const beginEditing = () => {
    if (!editable || !onCommit) return;
    setDraft(message.text);
    setEditing(true);
  };

  const commit = () => {
    if (!editing || !onCommit) return;
    const next = draft.replace(/\r\n/g, '\n').trim();
    if (!next) {
      setDraft(message.text);
      setEditing(false);
      return;
    }
    if (next === message.text) {
      setEditing(false);
      return;
    }
    const accepted = onCommit(message.id, next);
    if (accepted !== false) {
      setEditing(false);
    } else {
      setDraft(message.text);
      setEditing(false);
    }
  };

  const longestLine = Math.max(...draft.split('\n').map((line) => Array.from(line).length), 1);
  const lineCount = draft.split('\n').length;
  const editor = (
    <textarea
      ref={editorRef}
      className="pc-inline-editor"
      data-testid="inline-text-editor"
      aria-label="编辑消息文字"
      value={draft}
      maxLength={2000}
      rows={Math.min(8, lineCount + Math.floor(Array.from(draft).length / 18))}
      cols={Math.min(20, Math.max(5, longestLine + 1))}
      spellCheck={false}
      onClick={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          setDraft(message.text);
          setEditing(false);
        } else if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault();
          commit();
        }
      }}
    />
  );
  if (editing) {
    return <Bubble side={side} kind="text" quote={message.quote}>{editor}</Bubble>;
  }
  const editableProps = editable && onCommit && !message.text.includes('{{wxgf:')
    ? {
        role: 'button',
        tabIndex: 0,
        title: '点击直接编辑文字',
        'data-editable': 'true',
        onClick: (event: MouseEvent<HTMLDivElement>) => {
          event.stopPropagation();
          beginEditing();
        },
        onKeyDown: (event: { key: string; preventDefault: () => void }) => {
          if (event.key === 'Enter' || event.key === 'F2') {
            event.preventDefault();
            beginEditing();
          }
        },
      }
    : {};
  if (!message.text.includes('{{wxgf:')) {
    return (
      <div className={`pc-bubble-wrap${editable && onCommit ? ' is-editable' : ''}`} {...editableProps}>
        <Bubble side={side} kind="text" quote={message.quote}>{message.text}</Bubble>
      </div>
    );
  }
  const segments = parseInlineWxgf(message.text);
  if (!segments.some((segment) => segment.type === 'wxgf')) {
    return <Bubble side={side} kind="text" quote={message.quote}>{message.text}</Bubble>;
  }
  return (
    <Bubble side={side} kind="text" quote={message.quote}>
      <span className="pc-text-rich">
        {segments.map((segment, index) =>
          segment.type === 'text' ? (
            <span key={`t-${index}`}>{segment.text}</span>
          ) : (
            <span
              className="pc-wxgf-inline"
              key={`w-${index}-${segment.asset.id}`}
              data-wxgf-id={segment.asset.id}
              data-wxgf-inline-size={segment.size}
            >
              <WxgfEmoji
                asset={segment.asset}
                size={segment.size}
                minSize={WXGF_INLINE_MIN}
                still={still}
                exportFrame={exportFrame}
                title={`微信表情：${segment.asset.name}`}
              />
            </span>
          ),
        )}
      </span>
    </Bubble>
  );
}

function ImageBubble({ message }: { message: ImageMessage }) {
  return (
    <div className="pc-image">
      <img src={message.image} alt="" draggable={false} />
    </div>
  );
}

function StickerBubble({
  message,
  still,
  exportFrame,
}: {
  message: StickerMessage;
  still: boolean;
  exportFrame: number;
}) {
  if (message.source === 'wxgf') {
    const wxgf = message.stickerId ? WXGF_EMOJI_BY_ID.get(message.stickerId) : undefined;
    return (
      <div
        className="pc-sticker pc-sticker-custom pc-sticker-wxgf"
        data-emoji-id={message.stickerId}
        data-wxgf-kind={wxgf?.kind}
      >
        {wxgf ? (
          <WxgfEmoji
            asset={wxgf}
            size={message.wxgfSize ?? 120}
            still={still}
            exportFrame={exportFrame}
            startFrame={message.wxgfFrame ?? 0}
            title={`表情：${message.name ?? wxgf.name}`}
          />
        ) : (
          <span className="wxgf-fallback" role="img" aria-label="微信表情资源缺失">表情</span>
        )}
      </div>
    );
  }
  const builtin = message.stickerId ? BUILTIN_EMOJI_BY_ID.get(message.stickerId) : undefined;
  if (builtin) {
    return (
      <div className="pc-sticker pc-sticker-custom pc-sticker-builtin" data-emoji-id={builtin.id}>
        <img src={builtin.url} alt={`表情：${builtin.name}`} draggable={false} />
      </div>
    );
  }
  if (message.source === 'custom') {
    return (
      <div className="pc-sticker pc-sticker-custom">
        <img src={message.content} alt={message.name ? `表情：${message.name}` : ''} draggable={false} />
      </div>
    );
  }
  return (
    <div className="pc-sticker pc-sticker-emoji" aria-label={message.name ?? '表情'}>
      {message.content}
    </div>
  );
}

function VoiceBubble({ message, side }: { message: VoiceMessage; side: 'me' | 'other' }) {
  const width = Math.min(196, 78 + Math.max(1, message.duration) * 8.5);
  const duration = `${message.duration}''`;
  return (
    <Bubble side={side} kind="voice" style={{ width: message.quote ? Math.max(width, 186) : width }} quote={message.quote}>
      <div className="pc-voice-inner">
        {side === 'other' ? (
          <>
            <span className={`pc-voice-glyph is-${side}`} aria-hidden="true" />
            <span>{duration}</span>
          </>
        ) : (
          <>
            <span>{duration}</span>
            <span className={`pc-voice-glyph is-${side}`} aria-hidden="true" />
          </>
        )}
      </div>
    </Bubble>
  );
}

function FinanceAction({
  message,
  onAction,
  children,
}: {
  message: RedPacketMessage | TransferMessage;
  onAction?: (message: RedPacketMessage | TransferMessage) => void;
  children: ReactNode;
}) {
  const handled = message.status === 'completed';
  const interactive = Boolean(onAction);
  return (
    <div
      className={`pc-finance-action${interactive ? ' is-interactive' : ''}`}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      data-testid={interactive ? `finance-toggle-${message.id}` : undefined}
      aria-label={interactive ? (handled ? '恢复为待收款状态' : '标记为已收款') : undefined}
      title={interactive ? (handled ? '点击恢复为待领取／待收款' : '点击模拟已领取／已收款') : undefined}
      onClick={interactive ? (event) => {
        event.stopPropagation();
        onAction?.(message);
      } : undefined}
      onKeyDown={interactive ? (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          event.stopPropagation();
          onAction?.(message);
        }
      } : undefined}
    >
      {children}
    </div>
  );
}

/** Official-style navy-white receipt marks used on money cards once handled. */
function FinanceCheckMark() {
  return (
    <svg width="38" height="38" viewBox="0 0 38 38" fill="none" aria-hidden="true">
      <circle cx="19" cy="19" r="16.3" stroke="currentColor" strokeWidth="2.5" />
      <path d="m11.4 19.4 5.2 5.2 10.3-11" stroke="currentColor" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Red envelope glyph for the white-on-orange official money card. */
function FinanceEnvelopeMark() {
  return (
    <svg width="33" height="42" viewBox="0 0 33 42" fill="none" aria-hidden="true">
      <rect x="1" y="2" width="31" height="38" rx="3.2" fill="#f35c4b" />
      <path d="M1 5.2A3.2 3.2 0 0 1 4.2 2h23.6A3.2 3.2 0 0 1 31 5.2V18c-3.1 3.3-6.7 5.1-10.8 5.1h-7.4C8.7 23.1 5.1 21.3 2 18V5.2Z" fill="#e84b3e" />
      <circle cx="16.5" cy="19.1" r="6" fill="#ffd36a" />
      <path d="M13.6 17.7h5.8M13.8 20.6h5.4M16.5 16.4v7.4M14.1 16.4l2.4 2.3 2.4-2.3" stroke="#d98b24" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function RedPacketBubble({
  message,
  side,
  onFinanceAction,
}: {
  message: RedPacketMessage;
  side: 'me' | 'other';
  onFinanceAction?: (message: RedPacketMessage | TransferMessage) => void;
}) {
  const handled = message.status === 'completed';
  return (
    <FinanceAction message={message} onAction={onFinanceAction}>
      <Bubble side={side} kind="redpacket" quote={message.quote}>
        <div className={`pc-finance-content is-redpacket${handled ? ' is-handled' : ' is-pending'}`}>
          <div className="pc-finance-main">
            {handled
              ? <span className="pc-finance-mark"><FinanceEnvelopeMark /></span>
              : <span className="pc-finance-envelope"><FinanceEnvelopeMark /></span>}
            <div className="pc-finance-copy">
              <div className="pc-finance-greeting">{message.greeting}</div>
              {side === 'other' && handled && <div className="pc-finance-status">已领取</div>}
              {side === 'me' && handled && <div className="pc-finance-status">已领取</div>}
            </div>
          </div>
          <div className="pc-finance-foot">微信红包</div>
        </div>
      </Bubble>
    </FinanceAction>
  );
}

function TransferBubble({
  message,
  side,
  onFinanceAction,
}: {
  message: TransferMessage;
  side: 'me' | 'other';
  onFinanceAction?: (message: RedPacketMessage | TransferMessage) => void;
}) {
  const handled = message.status === 'completed';
  const status = handled
    ? side === 'me' ? '已收款' : '已被接收'
    : side === 'me' ? '你发起了一笔转账' : '待确认收款';
  return (
    <FinanceAction message={message} onAction={onFinanceAction}>
      <Bubble side={side} kind="transfer" quote={message.quote}>
        <div className={`pc-finance-content is-transfer${handled ? ' is-handled' : ' is-pending'}`}>
          <div className="pc-finance-main">
            <span className="pc-finance-mark">{handled ? <FinanceCheckMark /> : <TransferGlyph size={38} />}</span>
            <div className="pc-finance-copy">
              <div className="pc-finance-amount">¥{formatMoney(message.amount)}</div>
              <div className="pc-finance-status">{status}</div>
              {message.note.trim() && <div className="pc-finance-note">{message.note}</div>}
            </div>
          </div>
          <div className="pc-finance-foot">转账</div>
        </div>
      </Bubble>
    </FinanceAction>
  );
}

/** Original vector illustration shown when no local map screenshot is uploaded. */
export function SchematicMap() {
  return (
    <svg className="pc-schematic-map" viewBox="0 0 492 248" preserveAspectRatio="none" aria-hidden="true">
      <rect width="492" height="248" fill="#eae7df" />
      {/* city blocks — drawn at 2× detail so the default 2× crop is readable */}
      <g fill="#f7f4ee" stroke="#d4cfc5" strokeWidth="1.15">
        <path d="M24 24 L108 22 L122 62 L36 82 Z" />
        <path d="M136 20 L186 18 L199 58 L150 64 Z" />
        <path d="M208 18 L264 24 L272 55 L218 60 Z" />
        <path d="M282 22 L324 20 L335 58 L290 62 Z" />
        <path d="M365 22 L444 18 L451 58 L372 62 Z" />
        <path d="M462 26 L489 24 L492 72 L472 76 Z" />
        <path d="M26 101 L72 93 L86 122 L38 135 Z" />
        <path d="M154 75 L188 70 L199 90 L160 97 Z" />
        <path d="M244 73 L278 67 L282 88 L250 96 Z" />
        <path d="M298 73 L319 70 L321 89 L301 94 Z" />
        <path d="M379 73 L451 66 L455 106 L386 112 Z" />
        <path d="M155 137 L193 131 L203 160 L162 165 Z" />
        <path d="M206 126 L238 119 L245 151 L214 158 Z" />
        <path d="M306 125 L345 118 L355 154 L317 162 Z" />
        <path d="M367 130 L450 122 L456 170 L375 180 Z" />
        <path d="M257 166 L312 160 L323 192 L270 198 Z" />
        <path d="M332 182 L386 177 L394 232 L340 236 Z" />
        <path d="M148 180 L193 173 L205 232 L161 238 Z" />
        <path d="M26 188 L100 176 L111 230 L37 238 Z" />
        <path d="M410 191 L478 184 L486 232 L423 238 Z" />
      </g>
      <g fill="#efebe2" stroke="#d9d3c8" strokeWidth="0.8">
        <path d="M40 32 L62 31 L67 48 L44 53 Z" />
        <path d="M75 30 L102 29 L111 45 L80 51 Z" />
        <path d="M216 26 L240 28 L246 48 L220 51 Z" />
        <path d="M293 30 L320 28 L326 48 L298 51 Z" />
        <path d="M394 28 L422 26 L426 48 L398 51 Z" />
        <path d="M159 78 L183 75 L189 86 L163 91 Z" />
        <path d="M249 77 L273 72 L275 84 L253 89 Z" />
        <path d="M399 79 L444 75 L447 100 L403 106 Z" />
        <path d="M160 143 L188 139 L194 154 L164 158 Z" />
        <path d="M212 131 L233 126 L238 145 L218 150 Z" />
        <path d="M315 131 L346 124 L349 147 L321 152 Z" />
        <path d="M386 135 L443 129 L447 160 L391 167 Z" />
        <path d="M270 172 L308 167 L315 187 L277 192 Z" />
        <path d="M168 191 L194 187 L199 226 L172 230 Z" />
        <path d="M343 194 L381 189 L386 226 L349 229 Z" />
        <path d="M53 197 L94 189 L100 224 L58 231 Z" />
      </g>
      {/* parks */}
      <path d="M322 16 C314 44 322 80 334 104 C344 122 362 132 370 154 C360 172 340 182 322 192 L296 162 C292 140 304 120 304 96 C304 68 300 42 310 18 Z" fill="#c4e4b7" />
      <path d="M22 26 L108 22 L128 67 L80 84 L28 92 Z" fill="#c9e7bb" />
      <path d="M404 164 L484 160 L486 222 L428 228 L396 204 Z" fill="#c9e7bb" />
      <path d="M362 24 L439 20 L445 55 L370 59 Z" fill="#d3ebb9" opacity="0.7" />
      <g fill="#9fcf90">
        <circle cx="322" cy="37" r="5" /><circle cx="345" cy="33" r="4" /><circle cx="360" cy="41" r="5" /><circle cx="401" cy="42" r="4" /><circle cx="414" cy="28" r="5" /><circle cx="432" cy="45" r="4" />
        <circle cx="316" cy="92" r="5" /><circle cx="343" cy="112" r="4" /><circle cx="359" cy="130" r="5" /><circle cx="325" cy="173" r="4" /><circle cx="350" cy="184" r="5" /><circle cx="410" cy="184" r="4" /><circle cx="470" cy="172" r="5" /><circle cx="421" cy="220" r="4" /><circle cx="461" cy="214" r="4" />
        <circle cx="44" cy="52" r="4" /><circle cx="70" cy="62" r="4" /><circle cx="89" cy="48" r="3.5" /><circle cx="40" cy="78" r="3.5" /><circle cx="104" cy="64" r="4" />
      </g>
      {/* river + promenade */}
      <path d="M-20 190 C70 158 150 170 218 150 C294 128 374 122 510 72" fill="none" stroke="#b6dcee" strokeWidth="52" />
      <path d="M-20 202 C82 172 144 183 218 162 C294 142 372 132 510 86" fill="none" stroke="#d5eef7" strokeWidth="7" />
      <path d="M-20 190 C70 158 150 170 218 150 C294 128 374 122 510 72" fill="none" stroke="#f8f4e9" strokeWidth="62" opacity="0.5" />
      <path d="M-20 190 C70 158 150 170 218 150 C294 128 374 122 510 72" fill="none" stroke="#b6dcee" strokeWidth="47" />
      <path d="M218 150 C242 145 260 154 282 155 C310 155 330 140 350 130" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeDasharray="3 5" opacity="0.8" />
      <g fill="#8ebdcb" fontSize="8.5" fontFamily='"Noto Sans SC Variable", "Microsoft YaHei", "PingFang SC", sans-serif' letterSpacing="1.5">
        <text x="388" y="121" transform="rotate(-12 388 121)" fill="#f3fbff">滨河景观带</text>
        <text x="44" y="186" transform="rotate(-18 44 186)" fill="#f3fbff">清江水岸</text>
      </g>
      {/* minor lanes */}
      <g fill="none" stroke="#ffffff" strokeLinecap="round">
        <path d="M142 62 L177 166 L193 242" strokeWidth="4.5" />
        <path d="M282 60 L270 112 L290 182" strokeWidth="4.2" />
        <path d="M128 105 C186 90 236 86 304 78 C362 71 414 66 468 58" strokeWidth="4.6" />
        <path d="M184 178 C226 168 280 157 330 154 C380 151 420 145 458 132" strokeWidth="4.6" />
        <path d="M304 22 C298 46 303 66 311 88 C322 115 333 135 350 150" strokeWidth="5.5" />
        <path d="M372 150 C360 168 354 182 352 204" strokeWidth="4.2" />
        <path d="M196 80 L196 160 L186 220" strokeWidth="3.4" />
      </g>
      <g fill="none" stroke="#e6dfd2" strokeWidth="0.8" strokeDasharray="2 3">
        <path d="M142 62 L177 166 L193 242" />
      </g>
      {/* main roads */}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M-12 121 C110 108 204 98 312 76 C390 60 446 52 512 38" stroke="#f7f5ef" strokeWidth="17" />
        <path d="M-12 121 C110 108 204 98 312 76 C390 60 446 52 512 38" stroke="#f5d58a" strokeWidth="9.5" />
        <path d="M-12 121 C110 108 204 98 312 76 C390 60 446 52 512 38" stroke="#ffffff" strokeWidth="1.2" strokeDasharray="8 9" opacity="0.9" />
        <path d="M116 -8 C112 56 128 122 148 194 C154 214 166 232 182 256" stroke="#f7f5ef" strokeWidth="15" />
        <path d="M116 -8 C112 56 128 122 148 194 C154 214 166 232 182 256" stroke="#f3d183" strokeWidth="8" />
        <path d="M116 -8 C112 56 128 122 148 194 C154 214 166 232 182 256" stroke="#ffffff" strokeWidth="1" strokeDasharray="6 8" />
        <path d="M342 -10 C330 50 322 108 304 152 C282 204 242 228 224 256" stroke="#f7f5ef" strokeWidth="15" />
        <path d="M342 -10 C330 50 322 108 304 152 C282 204 242 228 224 256" stroke="#f3d183" strokeWidth="8" />
        <path d="M-10 39 C100 30 250 42 372 34 C426 30 466 24 504 18" stroke="#ffffff" strokeWidth="9" />
        <path d="M-12 226 C100 208 190 198 280 190 C356 183 448 180 508 166" stroke="#ffffff" strokeWidth="10" />
        <path d="M208 0 C220 62 232 118 246 186 C250 206 254 230 256 254" stroke="#ffffff" strokeWidth="7" />
        <path d="M412 0 C404 56 396 122 386 190 C382 212 380 228 376 250" stroke="#ffffff" strokeWidth="7" />
      </g>
      {/* small landmarks */}
      <g>
        <rect x="206" y="104" width="10" height="8" rx="1.5" fill="#d4b6a2" stroke="#a88b78" strokeWidth="0.6" />
        <rect x="324" y="70" width="12" height="9" rx="1.5" fill="#e5c39e" stroke="#b39272" strokeWidth="0.6" />
        <circle cx="299" cy="107" r="5.4" fill="#cfe8d4" stroke="#96bca2" strokeWidth="1" />
        <circle cx="242" cy="170" r="4.5" fill="#f4e0a4" stroke="#d1b572" strokeWidth="0.8" />
        <circle cx="333" cy="143" r="6.4" fill="#b8deed" stroke="#86b5c7" strokeWidth="1" />
        <path d="M324 143 L342 141" stroke="#ffffff" strokeWidth="2.2" />
        <rect x="373" y="97" width="12" height="6" rx="2" fill="#ddb6a0" stroke="#b78c72" strokeWidth="0.5" />
      </g>
      <g fill="#8b9594" fontSize="8" fontFamily='"Noto Sans SC Variable", "Microsoft YaHei", "PingFang SC", sans-serif' letterSpacing="0.7">
        <text x="168" y="52">松林里</text>
        <text x="242" y="44">云栖花园</text>
        <text x="318" y="47" fill="#6e9670">云栖公园</text>
        <text x="407" y="45">滨河公寓</text>
        <text x="46" y="62" fill="#6e9670">清江绿地</text>
        <text x="166" y="86">城市书房</text>
        <text x="248" y="85">梧桐里</text>
        <text x="405" y="92">云幕大厦</text>
        <text x="164" y="151">江畔广场</text>
        <text x="216" y="144">观景台</text>
        <text x="316" y="142">镜湖</text>
        <text x="382" y="148">滨河商业街</text>
        <text x="273" y="184">晚风巷</text>
        <text x="172" y="213">青石路</text>
        <text x="342" y="215">南门里</text>
        <text x="60" y="212">江湾社区</text>
        <text x="416" y="210" fill="#6e9670">街角公园</text>
        <text x="208" y="103" fill="#7b8b8e" transform="rotate(-11 208 103)">滨河大道</text>
        <text x="120" y="154" fill="#7b8b8e" transform="rotate(75 120 154)">江景路</text>
        <text x="295" y="165" fill="#7b8b8e" transform="rotate(-15 295 165)">云栖路</text>
      </g>
      <g fill="#6f9fb3" fontSize="8.2" fontFamily='"Noto Sans SC Variable", "Microsoft YaHei", sans-serif' letterSpacing="1">
        <text x="158" y="178" transform="rotate(-9 158 178)">清江</text>
      </g>
      <g fill="#788583" fontSize="7.2" fontFamily='"Noto Sans SC Variable", "Microsoft YaHei", sans-serif'>
        <text x="10" y="147">步行街</text>
        <text x="232" y="230">水岸步道</text>
      </g>
    </svg>
  );
}

const MAP_VIEW_WIDTH = 246;
const MAP_VIEW_HEIGHT = 124;

function approxLabelWidth(label: string): number {
  let width = 16;
  for (const ch of Array.from(label)) {
    width += /[\u2E80-\uFFFF]/.test(ch) ? 11.3 : 6.5;
  }
  return Math.min(146, Math.max(30, width));
}

function LocationBubble({ message, side }: { message: LocationMessage; side: 'me' | 'other' }) {
  const loc = message.location;
  const crop = loc.crop;
  const contentStyle: CSSProperties = {
    width: `${100 / crop.width}%`,
    height: `${100 / crop.height}%`,
    left: `${(-crop.x * 100) / crop.width}%`,
    top: `${(-crop.y * 100) / crop.height}%`,
  };
  return (
    <Bubble side={side} kind="location" quote={message.quote}>
      <div className="pc-location-head">
        <div className="pc-location-name">{loc.name}</div>
        {loc.address.trim() && <div className="pc-location-address">{loc.address}</div>}
      </div>
      <div className="pc-location-map">
        <div className="pc-map-content" style={contentStyle}>
          {loc.mapImage ? (
            <img src={loc.mapImage} alt="" draggable={false} />
          ) : (
            <SchematicMap />
          )}
        </div>
        <div
          className="pc-map-marker"
          style={{ left: `${loc.markerX * 100}%`, top: `${loc.markerY * 100}%` }}
        >
          <span className="pc-map-pin"><MapPinGlyph size={27} /></span>
        </div>
        {!loc.mapImage && <span className="pc-map-caption">腾讯地图</span>}
      </div>
    </Bubble>
  );
}

function MessageContent({
  message,
  side,
  still,
  exportFrame,
  editable,
  onCommit,
  onFinanceAction,
}: {
  message: SentMessage;
  side: 'me' | 'other';
  still: boolean;
  exportFrame: number;
  editable?: boolean;
  onCommit?: (id: string, text: string) => boolean;
  onFinanceAction?: (message: RedPacketMessage | TransferMessage) => void;
}) {
  let body: ReactNode;
  switch (message.kind) {
    case 'text':
      return <TextBubble message={message} side={side} still={still} exportFrame={exportFrame} editable={editable} onCommit={onCommit} />;
    case 'image':
      body = <ImageBubble message={message} />;
      break;
    case 'sticker':
      body = <StickerBubble message={message} still={still} exportFrame={exportFrame} />;
      break;
    case 'voice':
      return <VoiceBubble message={message} side={side} />;
    case 'redPacket':
      return <RedPacketBubble message={message} side={side} onFinanceAction={onFinanceAction} />;
    case 'transfer':
      return <TransferBubble message={message} side={side} onFinanceAction={onFinanceAction} />;
    case 'location':
      return <LocationBubble message={message} side={side} />;
  }
  if (message.quote) {
    return (
      <div className="pc-quote-outside">
        <QuoteStrip quote={message.quote} />
        {body}
      </div>
    );
  }
  return body;
}

function ChatInputBar({
  project,
  interactive,
  onInputClick,
  onVoiceClick,
  onEmojiClick,
  onPlusClick,
  emojiButtonRef,
  emojiOpen,
  quoteDraft,
  onCancelQuote,
  quoteReplyText = '',
  onQuoteReplyTextChange,
  onQuoteReplySend,
  onComposerChange,
  onComposerSend,
}: PhoneScreenProps) {
  const { chat } = project;
  const typed = chat.inputMode === 'text';
  return (
    <div className="pc-inputbar">
      {interactive && quoteDraft && (
        <div className="pc-quote-compose" data-testid="quote-compose">
          <div className="pc-quote-draft" data-testid="quote-draft">
            <QuoteStrip quote={quoteDraft} />
            <button
              type="button"
              className="pc-quote-draft-close"
              aria-label="取消引用"
              title="取消引用"
              onClick={(event) => {
                event.stopPropagation();
                onCancelQuote?.();
              }}
            >
              <Close size={13} />
            </button>
          </div>
          <div className="pc-quote-reply">
            <input
              type="text"
              className="pc-quote-reply-input"
              data-testid="quote-reply-input"
              aria-label="输入引用回复"
              placeholder={`回复 ${quoteDraft.senderName || '这条消息'}…`}
              value={quoteReplyText}
              maxLength={2000}
              onChange={(event) => onQuoteReplyTextChange?.(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  if (quoteReplyText.trim()) onQuoteReplySend?.();
                }
              }}
            />
            <button
              type="button"
              className="pc-quote-reply-send"
              data-testid="quote-reply-send"
              disabled={!quoteReplyText.trim()}
              onClick={() => onQuoteReplySend?.()}
            >
              发送
            </button>
          </div>
        </div>
      )}
      <div className="pc-input-row">
        <div
          className={`pc-input-btn${interactive ? ' is-clickable' : ''}`}
          onClick={interactive ? onVoiceClick : undefined}
          title={interactive ? (typed ? '切换为按住说话样式' : '切换为键盘输入样式') : undefined}
          data-testid={interactive ? 'phone-input-mode' : undefined}
        >
          {typed ? <VoiceButtonIcon /> : <KeyboardIcon />}
        </div>
        {interactive && typed ? (
          <div className="pc-input-box has-input">
            <input
              type="text"
              className="pc-composer-input"
              data-testid="phone-composer-input"
              aria-label="聊天输入框"
              placeholder="发消息…"
              value={chat.inputText}
              maxLength={2000}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => onComposerChange?.(event.target.value)}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === 'Enter') {
                  event.preventDefault();
                  if (chat.inputText.trim()) onComposerSend?.();
                }
              }}
            />
            {chat.inputText.trim().length > 0 && (
              <button
                type="button"
                className="pc-composer-send"
                data-testid="phone-composer-send"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onComposerSend?.()}
              >
                发送
              </button>
            )}
          </div>
        ) : (
          <div
            className={`pc-input-box${interactive ? ' is-clickable' : ''}`}
            onClick={interactive ? onInputClick : undefined}
            title={interactive ? '切换为键盘输入后即可打字发消息' : undefined}
          >
            <span className={`pc-input-text${typed ? ' typed' : ' muted'}`}>
              {typed ? (interactive ? '切换为键盘输入后即可打字' : (chat.inputText || '发消息…')) : '按住 说话'}
            </span>
          </div>
        )}
        <div
          ref={emojiButtonRef}
          className={`pc-input-btn pc-emoji-trigger${interactive ? ' is-clickable' : ''}${emojiOpen ? ' is-active' : ''}`}
          onClick={interactive ? onEmojiClick : undefined}
          title={interactive ? '打开表情与贴图面板' : undefined}
          role={interactive ? 'button' : undefined}
          aria-label={interactive ? '打开表情面板' : undefined}
          aria-haspopup={interactive ? 'dialog' : undefined}
          aria-expanded={interactive ? Boolean(emojiOpen) : undefined}
          data-testid={interactive ? 'phone-emoji-button' : undefined}
        >
          <SmileyIcon size={28} />
        </div>
        <div
          className={`pc-input-btn pc-plus-trigger${interactive ? ' is-clickable' : ''}`}
          onClick={interactive ? onPlusClick : undefined}
          title={interactive ? '打开更多功能：图片、表情、角色与设置' : undefined}
          role={interactive ? 'button' : undefined}
          aria-label={interactive ? '打开更多功能' : undefined}
          data-testid={interactive ? 'phone-plus-button' : undefined}
        >
          <PlusCircleIcon size={28} />
        </div>
      </div>
      <div className="pc-home-indicator" />
    </div>
  );
}

const MARK_ALIGNMENT: Record<MarkerPosition, string> = {
  'top-left': 'at-top at-left',
  'top-center': 'at-top at-center',
  'top-right': 'at-top at-right',
  'bottom-left': 'at-bottom at-left',
  'bottom-center': 'at-bottom at-center',
  'bottom-right': 'at-bottom at-right',
};

export function markPositionOf(project: Project): MarkerPosition {
  return project.appearance.markerPosition ?? 'bottom-center';
}

function SimulationMark({ project, position }: { project: Project; position: MarkerPosition }) {
  if (!project.appearance.showSimulationMark) return null;
  const text = project.appearance.markerText;
  // Keep normal-length marks on one line in exported images (font metrics in
  // the rasterizer can differ slightly from the live preview); only long,
  // user-written marks are allowed to wrap at the pill's width.
  const visualLength = Array.from(text).reduce(
    (sum, char) => sum + (char.codePointAt(0)! > 0x2e7f ? 1 : 0.58),
    0,
  );
  return (
    <div
      className={`pc-simulation-mark ${MARK_ALIGNMENT[position]}${visualLength > 28 ? ' is-long' : ''}`}
      data-position={position}
      data-testid="simulation-mark"
    >
      <span>{text}</span>
    </div>
  );
}

/**
 * The single iOS WeChat chat renderer. The scaled live preview, the offscreen
 * export stage and the DOM tests all mount this exact component, so exported
 * PNG pixels come from the same layout/styles the user is editing.
 */
interface PhoneScreenBodyProps extends PhoneScreenProps {
  resolvedTheme: 'light' | 'dark';
  themeMode: PhoneTheme;
}

const PhoneScreenBody = memo(function PhoneScreen(props: PhoneScreenBodyProps) {
  const { project, interactive = false, resolvedTheme, themeMode } = props;
  const still = Boolean(props.exportStill);
  const wxgfExportFrame = project.wxgfExportFrame;
  const rows = buildChatRows(project.messages);
  const chatRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!interactive) return;
    const scroller = chatRef.current;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }, [interactive, project.messages.length, project.users.length]);
  const backgroundStyle = project.appearance.background
    ? {
        backgroundImage: `url("${project.appearance.background}")`,
        backgroundSize: `${Math.round(project.appearance.backgroundZoom * 100)}% auto`,
        backgroundPosition: `${project.appearance.backgroundX}% ${project.appearance.backgroundY}%`,
        opacity: project.appearance.backgroundOpacity,
      }
    : undefined;
  const me = project.users.find((u) => u.isMe) ?? project.users[0];
  const markerPosition = markPositionOf(project);
  const markerAtTop = markerPosition.startsWith('top');
  const lastMessageId = [...rows].reverse().find((row) => row.message.kind !== 'time')?.message.id;
  return (
    <div
      className={`phone-screen${interactive ? ' is-interactive' : ''}`}
      data-theme={resolvedTheme}
      data-theme-mode={themeMode}
      data-testid={interactive ? 'phone-preview' : 'phone-export'}
      data-rendered-messages={project.messages.length}
      style={{ '--pc-font-scale': String(project.appearance.fontScale ?? 1) } as CSSProperties}
    >
      <div className="pc-top-glass">
        <StatusBar project={project} interactive={interactive} onClick={props.onStatusClick} />
        <NavBar
          project={project}
          interactive={interactive}
          onTitleClick={props.onTitleClick}
          onMoreClick={props.onMoreClick}
        />
      </div>
      <div ref={chatRef} className={`pc-chat${project.appearance.background ? ' has-background' : ''}`} data-testid={interactive ? 'phone-chat-scroll' : undefined}>
        {backgroundStyle && <div className="pc-chat-background" data-testid="chat-background-layer" style={backgroundStyle} aria-hidden="true" />}
        <div className="pc-chat-inner">
          {markerAtTop && <SimulationMark project={project} position={markerPosition} />}
          {rows.map(({ message, showTime, timeLabel }) => {
            if (message.kind === 'time') {
              return (
                <div className="pc-time-row" key={message.id} data-message-id={message.id} data-kind="time">
                  <span>{message.text}</span>
                </div>
              );
            }
            if (message.kind === 'text' && message.notice?.kind === 'redPacketReceived') {
              return (
                <div className="pc-system-notice" key={message.id} data-testid="system-notice" data-message-id={message.id}>
                  <svg width="15" height="15" viewBox="0 0 18 18" aria-hidden="true">
                    <rect x="1.2" y="2" width="15.6" height="14" rx="2.3" fill="#ed4a43" />
                    <path d="M1.2 4.3A2.3 2.3 0 0 1 3.5 2h11A2.3 2.3 0 0 1 16.8 4.3v2.2c-2 2.1-4.3 3.1-6.8 3.1H8c-2.5 0-4.8-1-6.8-3.1V4.3Z" fill="#d93d39" />
                    <circle cx="9" cy="8.3" r="2.6" fill="#ffd36a" />
                  </svg>
                  <span>你领取了<span className="pc-system-notice-name">{message.notice.senderName}</span>的红包</span>
                </div>
              );
            }
            const sender = findUser(project, message.senderId) ?? me;
            const side: 'me' | 'other' = sender.isMe ? 'me' : 'other';
            return (
              <div className="pc-message-wrap" key={message.id}>
                {showTime && (
                  <div className="pc-time-row pc-message-time">
                    <span>{timeLabel}</span>
                  </div>
                )}
                <div
                  className={`pc-row ${side}`}
                  data-message-id={message.id}
                  data-kind={message.kind}
                  data-sender-id={sender.id}
                  data-last-message={message.id === lastMessageId ? 'true' : undefined}
                  onClick={(event) => {
                    // Let the composer, picker and native controls keep their own click handling.
                    if (!props.onMessageClick) return;
                    if ((event.target as HTMLElement).closest('button, input, textarea, select, audio')) return;
                    props.onMessageClick?.(message);
                  }}
                >
                  {interactive && props.onAvatarClick && props.onMessageAction ? (
                    <AvatarWithActions
                      sender={sender}
                      message={message}
                      current={props.activeSenderId === sender.id}
                      onAvatarClick={props.onAvatarClick}
                      onMessageAction={props.onMessageAction}
                    />
                  ) : interactive && props.onAvatarClick ? (
                    <button
                      type="button"
                      className={`pc-avatar-hit${props.activeSenderId === sender.id ? ' is-current' : ''}`}
                      data-testid={`row-avatar-${sender.id}`}
                      aria-label={`以${sender.name}的身份发言`}
                      aria-pressed={props.activeSenderId === sender.id}
                      title={`点击切换到 ${sender.name} 发言`}
                      onClick={(event) => {
                        event.stopPropagation();
                        props.onAvatarClick?.(sender);
                      }}
                    >
                      <Avatar user={sender} interactive />
                    </button>
                  ) : (
                    <Avatar user={sender} interactive={interactive} />
                  )}
                  {side === 'other' && project.users.length >= 3 ? (
                    <div className="pc-message-stack">
                      <span className="pc-sender-name" data-testid="group-sender-name">{sender.name}</span>
                      <MessageContent
                        message={message}
                        side={side}
                        still={still}
                        exportFrame={wxgfExportFrame}
                        editable={interactive}
                        onCommit={props.onInlineTextCommit}
                        onFinanceAction={interactive ? props.onFinanceAction : undefined}
                      />
                    </div>
                  ) : (
                    <MessageContent
                      message={message}
                      side={side}
                      still={still}
                      exportFrame={wxgfExportFrame}
                      editable={interactive}
                      onCommit={props.onInlineTextCommit}
                      onFinanceAction={interactive ? props.onFinanceAction : undefined}
                    />
                  )}
                </div>
              </div>
            );
          })}
          {interactive && project.messages.length === 0 && (
            <div className="pc-empty-hint">
              <strong>还没有消息</strong>
              <span>点底部输入框直接发消息，点 ＋ 可添加图片、表情或切换角色。</span>
            </div>
          )}
          {!markerAtTop && <SimulationMark project={project} position={markerPosition} />}
        </div>
      </div>
      <ChatInputBar {...props} />
    </div>
  );
});

/**
 * Resolve the iOS appearance preference before entering the pure renderer.
 * `system` listens to the Windows/WebView colour-scheme setting; live preview
 * and the offscreen export tree share the same resolved value and component.
 */
export const PhoneScreen = memo(function PhoneScreen(props: PhoneScreenProps) {
  const preference = props.project.appearance.theme ?? 'light';
  const readSystem = () =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false;
  const [systemDark, setSystemDark] = useState(readSystem);

  useEffect(() => {
    if (preference !== 'system' || typeof window.matchMedia !== 'function') return undefined;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setSystemDark(media.matches);
    update();
    media.addEventListener?.('change', update);
    return () => media.removeEventListener?.('change', update);
  }, [preference]);

  const resolvedTheme = preference === 'dark' || (preference === 'system' && systemDark) ? 'dark' : 'light';
  return <PhoneScreenBody {...props} resolvedTheme={resolvedTheme} themeMode={preference} />;
});
