import { BUILTIN_EMOJI_BY_ID } from '../emoji/registry';
import { WXGF_EMOJI_BY_ID } from '../wxgf/registry';
import { formatMoney } from './locationMap';
import type { Message, MessageQuote } from './types';

/**
 * Snapshot the display-relevant parts of a message at the moment the user
 * clicks "引用". The returned value contains only plain strings (plus a data
 * URL or bundled sticker id), so later edits / deletes cannot affect it.
 */
export function createQuoteSnapshot(message: Message, senderName: string): MessageQuote {
  const base = { messageId: message.id, senderName };
  switch (message.kind) {
    case 'time':
      return { ...base, senderName: '', kind: 'text', text: message.text };
    case 'text':
      return { ...base, kind: 'text', text: message.text };
    case 'image':
      return { ...base, kind: 'image', text: '[图片]' };
    case 'voice':
      return { ...base, kind: 'voice', text: `[语音] ${message.duration}''` };
    case 'redPacket':
      return { ...base, kind: 'redPacket', text: `[微信红包] ${message.greeting}` };
    case 'transfer':
      return {
        ...base,
        kind: 'transfer',
        text: `[微信转账] ¥${formatMoney(message.amount)}${message.note.trim() ? ` ${message.note.trim()}` : ''}`,
      };
    case 'location':
      return { ...base, kind: 'location', text: `[位置] ${message.location.name}` };
    case 'sticker': {
      if (message.source === 'wxgf' && message.stickerId) {
        const wxgf = WXGF_EMOJI_BY_ID.get(message.stickerId);
        if (wxgf) {
          return { ...base, kind: 'sticker', text: wxgf.name, builtinId: wxgf.id };
        }
      }
      if (message.stickerId) {
        const asset = BUILTIN_EMOJI_BY_ID.get(message.stickerId);
        if (asset) {
          return { ...base, kind: 'sticker', text: asset.name, builtinId: asset.id };
        }
      }
      if (message.source === 'emoji') {
        return { ...base, kind: 'emoji', text: message.content };
      }
      return {
        ...base,
        kind: 'sticker',
        text: message.name?.trim() || '自定义表情',
        // This data URL is the snapshot: replacing or deleting the imported
        // sticker later cannot break the quoted thumbnail.
        thumbnail: message.content,
      };
    }
  }
}

/** Label used in quote drafts, menus and the inspector. */
export function quoteSummary(quote: MessageQuote): string {
  if (quote.kind === 'emoji') return `${quote.senderName ? `${quote.senderName}：` : ''}${quote.text}`;
  const text = quote.text.replace(/\s+/g, ' ').trim();
  return `${quote.senderName ? `${quote.senderName}：` : ''}${text}`;
}

/** Every sent message can be quoted; only time separators cannot be replied to. */
export function supportsQuote(kind: Message['kind']): boolean {
  return kind !== 'time';
}
