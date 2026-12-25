import { useEffect, useMemo, useRef, useState } from 'react';
import { WXGF_IOS_ASSETS, WXGF_EMOJI_BY_ID } from '../wxgf/registry';
import { UNICODE_GROUPS } from '../emoji/unicode';

export type NativeEmojiTab = 'recent' | 'wechat' | 'emoji';

export interface NativeEmojiPanelProps {
  recentIds: string[];
  onPickWechat: (asset: (typeof WXGF_IOS_ASSETS)[number]) => void;
  onPickUnicode: (char: string) => void;
  onDeleteDraft: () => void;
  onClose: () => void;
}

function HistoryIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.4 11.2A9 9 0 1 1 5.8 17" /><path d="M3.2 5.5v5.7h5.7M12 7.4v5l3.2 1.9" />
    </svg>
  );
}
function SmileTabIcon({ active }: { active: boolean }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9.2" fill={active ? '#8fd39a' : 'none'} stroke="currentColor" strokeWidth="1.7" />
      <circle cx="8.8" cy="9.8" r="1.25" fill="currentColor" /><circle cx="15.2" cy="9.8" r="1.25" fill="currentColor" />
      <path d="M7.6 14.1c1.1 2.1 2.7 3 4.4 3s3.3-.9 4.4-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}
function EmojiTabIcon() {
  return (
    <svg width="23" height="23" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9.2" fill="#ffd95e" stroke="#d9ad3c" strokeWidth="1.1" />
      <circle cx="8.8" cy="9.7" r="1.25" fill="#4b3523" /><circle cx="15.2" cy="9.7" r="1.25" fill="#4b3523" />
      <path d="M7.5 13.7c1 2.4 2.7 3.2 4.5 3.2s3.5-.8 4.5-3.2Z" fill="#9e3d2d" />
      <path d="M8.1 14.1h7.8c-.7.8-2.1 1.2-3.9 1.2s-3.2-.4-3.9-1.2Z" fill="#f36b6b" />
    </svg>
  );
}
function BackspaceIcon() {
  return (
    <svg width="25" height="22" viewBox="0 0 27 22" fill="none" aria-hidden="true">
      <path d="M10.4 2.3h12.1a2.6 2.6 0 0 1 2.6 2.6v12.2a2.6 2.6 0 0 1-2.6 2.6H10.4a3 3 0 0 1-2.2-1L1.7 11.8a1.3 1.3 0 0 1 0-1.6l6.5-6.9a3 3 0 0 1 2.2-1Z" stroke="currentColor" strokeWidth="1.45" />
      <path d="m12.4 7.4 7 7m0-7-7 7" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Docked emoji board shaped like the iOS WeChat input extension: only the
 * official WeChat face set, a small recent shelf and the system emoji set.
 * No search field, pack shop or size banner in the composer flow.
 */
export function NativeEmojiPanel({ recentIds, onPickWechat, onPickUnicode, onDeleteDraft, onClose }: NativeEmojiPanelProps) {
  const [tab, setTab] = useState<NativeEmojiTab>('wechat');
  const scrollRef = useRef<HTMLDivElement>(null);
  const recentAssets = useMemo(
    () => recentIds.map((id) => WXGF_EMOJI_BY_ID.get(id)).filter((a): a is (typeof WXGF_IOS_ASSETS)[number] => Boolean(a && a.source === 'ios-expression')),
    [recentIds],
  );
  const unicode = useMemo(() => UNICODE_GROUPS.flatMap((group) => group.items), []);
  useEffect(() => { scrollRef.current?.scrollTo({ top: 0 }); }, [tab]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <section className="wechat-emoji-panel" data-testid="native-emoji-panel" aria-label="微信表情面板">
      <div className="wechat-emoji-scroll" ref={scrollRef}>
        {tab === 'recent' && (
          recentAssets.length > 0 ? (
            <div className="wechat-emoji-grid" data-testid="emoji-grid-recent">
              {recentAssets.map((asset) => (
                <button type="button" key={asset.id} title={asset.name} aria-label={asset.name} onClick={() => onPickWechat(asset)}>
                  <img src={asset.staticUrl} alt="" draggable={false} />
                </button>
              ))}
            </div>
          ) : <div className="wechat-emoji-empty">发送过的微信表情会出现在这里</div>
        )}
        {tab === 'wechat' && (
          <div className="wechat-emoji-grid" data-testid="emoji-grid-wechat">
            {WXGF_IOS_ASSETS.map((asset) => (
              <button type="button" key={asset.id} data-testid={`face-${asset.id}`} title={asset.name} aria-label={asset.name} onClick={() => onPickWechat(asset)}>
                <img src={asset.staticUrl} alt="" draggable={false} />
              </button>
            ))}
          </div>
        )}
        {tab === 'emoji' && (
          <div className="wechat-emoji-grid is-unicode" data-testid="emoji-grid-unicode">
            {unicode.map((item) => (
              <button type="button" key={item.char} title={item.name} aria-label={item.name} onClick={() => onPickUnicode(item.char)}>
                <span>{item.char}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <footer className="wechat-emoji-dock">
        <button type="button" className={tab === 'recent' ? 'is-active' : ''} onClick={() => setTab('recent')} aria-label="最近使用" title="最近使用" data-testid="emoji-tab-recent"><HistoryIcon /></button>
        <button type="button" className={tab === 'wechat' ? 'is-active' : ''} onClick={() => setTab('wechat')} aria-label="微信表情" title="微信表情" data-testid="emoji-tab-wechat"><SmileTabIcon active={tab === 'wechat'} /></button>
        <button type="button" className={tab === 'emoji' ? 'is-active' : ''} onClick={() => setTab('emoji')} aria-label="Emoji" title="Emoji" data-testid="emoji-tab-unicode"><EmojiTabIcon /></button>
        <span className="wechat-emoji-dock-spacer" />
        <button type="button" className="wechat-emoji-backspace" onClick={onDeleteDraft} aria-label="删除输入框末尾内容" title="退格" data-testid="emoji-backspace"><BackspaceIcon /></button>
      </footer>
    </section>
  );
}
