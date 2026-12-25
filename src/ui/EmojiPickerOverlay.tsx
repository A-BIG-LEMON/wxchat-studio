import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  BUILTIN_EMOJI_ASSETS,
  BUILTIN_EMOJI_BY_CATEGORY,
  BUILTIN_EMOJI_BY_ID,
  BUILTIN_EMOJI_CATEGORIES,
  searchBuiltinEmoji,
  type EmojiAsset,
} from '../emoji/registry';
import {
  QUICK_EMOJIS,
  UNICODE_GROUPS,
  findUnicodeEmoji,
  searchUnicodeEmoji,
  type UnicodeEmoji,
} from '../emoji/unicode';
import type { AppDispatch } from '../model/reducer';
import type { Project, Sticker } from '../model/types';
import {
  WXGF_ANIMATED_ASSETS,
  WXGF_CATEGORIES,
  WXGF_EMOJI_ASSETS,
  WXGF_INLINE_MAX,
  WXGF_INLINE_MIN,
  WXGF_STICKER_MAX,
  WXGF_STICKER_MIN,
  formatMs,
  searchWxgfEmoji,
  type WxgfAsset,
  type WxgfFilter,
} from '../wxgf/registry';
import { preloadWxgfAsset, WxgfEmoji } from '../wxgf/WxgfEmoji';
import {
  Close,
  Folder,
  Heart,
  Layers,
  Settings,
  Smile,
  Sparkles,
  Star,
} from './icons';
import type { Notify } from './notifier';

type OverlayTab = 'recent' | 'wxgf' | 'builtin' | 'emoji' | 'custom';

type RecentPick =
  | { key: string; kind: 'builtin'; asset: EmojiAsset }
  | { key: string; kind: 'emoji'; emoji: UnicodeEmoji }
  | { key: string; kind: 'custom'; sticker: Sticker };

export interface EmojiPickerOverlayProps {
  project: Project;
  dispatch: AppDispatch;
  notify: Notify;
  anchorRef: RefObject<HTMLDivElement | null>;
  onSendBuiltin: (asset: EmojiAsset) => boolean;
  onSendSticker: (sticker: Sticker) => boolean;
  onSendEmoji: (emoji: string) => boolean;
  onSendWxgf: (asset: WxgfAsset) => boolean;
  onInsertWxgf: (asset: WxgfAsset) => boolean;
  /** Index + text of the currently selected text message, if any. */
  insertTarget: { index: number } | null;
  mode: 'insert' | 'send';
  onModeChange: (mode: 'insert' | 'send') => void;
  onInsertEmoji: (emoji: string) => boolean;
  onManage: () => void;
  onClose: () => void;
}

const TABS: { id: OverlayTab; label: string; icon: typeof Smile }[] = [
  { id: 'recent', label: '常用', icon: Heart },
  { id: 'wxgf', label: '微信', icon: Layers },
  { id: 'builtin', label: '原创', icon: Sparkles },
  { id: 'emoji', label: 'Emoji', icon: Smile },
  { id: 'custom', label: '自选', icon: Folder },
];

const WXGF_FILTERS: { id: WxgfFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'chat', label: '聊天表情' },
  { id: 'animated', label: '动态' },
  { id: 'recent', label: '最近' },
  { id: 'favorites', label: '收藏' },
];

function normalizeKeyword(value: string): string {
  return value.trim().toLowerCase();
}

function matchesText(fields: string[], query: string): boolean {
  const needle = normalizeKeyword(query);
  if (!needle) return true;
  const haystack = fields.join(' ').toLowerCase();
  return needle.split(/\s+/).every((token) => haystack.includes(token));
}

export function EmojiPickerOverlay({
  project,
  dispatch,
  notify,
  anchorRef,
  onSendBuiltin,
  onSendSticker,
  onSendEmoji,
  onSendWxgf,
  onInsertWxgf,
  insertTarget,
  mode,
  onModeChange,
  onInsertEmoji,
  onManage,
  onClose,
}: EmojiPickerOverlayProps) {
  const [tab, setTab] = useState<OverlayTab>('builtin');
  const [packCategory, setPackCategory] = useState(BUILTIN_EMOJI_CATEGORIES[0]?.id ?? '');
  const [unicodeGroup, setUnicodeGroup] = useState(UNICODE_GROUPS[0]?.id ?? '');
  const [customCategory, setCustomCategory] = useState<string>('all');
  const [wxgfFilter, setWxgfFilter] = useState<WxgfFilter>('all');
  const [wxgfCategory, setWxgfCategory] = useState('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // Close when clicking elsewhere in the editor, but keep the smile button as
  // a toggle owned by App so the pointer event does not close and reopen.
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (rootRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [anchorRef, onClose]);

  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  // Keep local category selectors valid if a project is switched while open.
  useEffect(() => {
    if (customCategory !== 'all' && customCategory !== 'favorites' && !project.stickerCategories.some((c) => c.id === customCategory)) {
      setCustomCategory('all');
    }
  }, [customCategory, project.stickerCategories]);
  useEffect(() => {
    if (packCategory && !BUILTIN_EMOJI_BY_CATEGORY.has(packCategory)) {
      setPackCategory(BUILTIN_EMOJI_CATEGORIES[0]?.id ?? '');
    }
  }, [packCategory]);

  const favoriteUnicode = project.favoriteEmojis.map((char) => ({
    char,
    entry: findUnicodeEmoji(char),
  }));
  const favoriteBuiltin = project.favoriteBuiltinEmojis
    .map((id) => BUILTIN_EMOJI_BY_ID.get(id))
    .filter((asset): asset is EmojiAsset => Boolean(asset));

  /** Unique items ordered by the latest sent sticker message. */
  const recentPicks = useMemo<RecentPick[]>(() => {
    const picks: RecentPick[] = [];
    const seen = new Set<string>();
    for (let index = project.messages.length - 1; index >= 0 && picks.length < 20; index -= 1) {
      const message = project.messages[index];
      if (message.kind !== 'sticker') continue;
      if (message.stickerId) {
        const asset = BUILTIN_EMOJI_BY_ID.get(message.stickerId);
        if (!asset) continue;
        const key = `builtin:${asset.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        picks.push({ key, kind: 'builtin', asset });
      } else if (message.source === 'emoji') {
        const key = `emoji:${message.content}`;
        if (seen.has(key)) continue;
        seen.add(key);
        picks.push({
          key,
          kind: 'emoji',
          emoji: findUnicodeEmoji(message.content) ?? { char: message.content, name: message.content, keywords: [] },
        });
      } else {
        const sticker = project.stickers.find((item) => item.dataUrl === message.content);
        if (!sticker) continue;
        const key = `custom:${sticker.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        picks.push({ key, kind: 'custom', sticker });
      }
    }
    return picks;
  }, [project.messages, project.stickers]);

  const normalizedQuery = normalizeKeyword(query);
  const searchActive = searchOpen && normalizedQuery.length > 0;
  const builtinSearch = useMemo(
    () => (searchActive ? searchBuiltinEmoji(normalizedQuery) : []),
    [normalizedQuery, searchActive],
  );
  const unicodeSearch = useMemo(
    () => (searchActive ? searchUnicodeEmoji(normalizedQuery, 120) : []),
    [normalizedQuery, searchActive],
  );
  const customSearch = useMemo(
    () =>
      searchActive
        ? project.stickers.filter((sticker) => matchesText([sticker.name], normalizedQuery))
        : [],
    [normalizedQuery, project.stickers, searchActive],
  );
  const wxgfSearch = useMemo(
    () => (searchActive ? searchWxgfEmoji(normalizedQuery) : []),
    [normalizedQuery, searchActive],
  );
  const wxgfAssets = useMemo(
    () =>
      searchWxgfEmoji('', {
        filter: wxgfFilter,
        categoryId: wxgfCategory,
        recentIds: project.wxgfRecentIds,
        favoriteIds: project.favoriteWxgfEmojis,
      }),
    [project.favoriteWxgfEmojis, project.wxgfRecentIds, wxgfCategory, wxgfFilter],
  );

  const packAssets = BUILTIN_EMOJI_BY_CATEGORY.get(packCategory) ?? [];
  const customAssets = project.stickers.filter((sticker) => {
    if (customCategory === 'favorites') return sticker.favorite;
    if (customCategory === 'all') return true;
    return sticker.categoryId === customCategory;
  });
  const unicodeGroupData = UNICODE_GROUPS.find((group) => group.id === unicodeGroup) ?? UNICODE_GROUPS[0];

  const pickBuiltin = (asset: EmojiAsset) => {
    // Original SVG stickers and custom bitmaps are standalone image messages.
    if (mode !== 'send') onModeChange('send');
    onSendBuiltin(asset);
  };
  const pickEmoji = (char: string) => {
    if (mode === 'insert') onInsertEmoji(char);
    else onSendEmoji(char);
  };
  const pickSticker = (sticker: Sticker) => {
    if (mode !== 'send') onModeChange('send');
    onSendSticker(sticker);
  };
  const emojiActionLabel = mode === 'insert' ? '插入' : '发送';
  const toggleBuiltinFavorite = (asset: EmojiAsset) => {
    const exists = project.favoriteBuiltinEmojis.includes(asset.id);
    if (dispatch({ type: 'favoriteBuiltinEmoji/toggle', id: asset.id })) {
      notify('ok', exists ? `已取消收藏「${asset.name}」` : `已收藏原创表情「${asset.name}」`);
    }
  };
  const toggleWxgfFavorite = (asset: WxgfAsset) => {
    const exists = project.favoriteWxgfEmojis.includes(asset.id);
    if (dispatch({ type: 'favoriteWxgfEmoji/toggle', id: asset.id })) {
      notify('ok', exists ? `已取消收藏「${asset.name}」` : `已收藏微信表情「${asset.name}」`);
    }
  };
  const pickWxgf = (asset: WxgfAsset) => {
    // 动态表情始终作为独立消息循环播放；静态表情可按当前模式插入文字或独立发送。
    if (asset.kind === 'animated') {
      if (mode !== 'send') onModeChange('send');
      onSendWxgf(asset);
      return;
    }
    if (mode === 'insert' && insertTarget) {
      onInsertWxgf(asset);
      return;
    }
    if (mode !== 'send') onModeChange('send');
    onSendWxgf(asset);
  };
  const renderWxgfCard = (asset: WxgfAsset, testIdPrefix: string) => {
    const favorite = project.favoriteWxgfEmojis.includes(asset.id);
    const actionVerb = mode === 'insert' && insertTarget && asset.kind === 'static' ? '插入' : '发送';
    return (
      <div className="ep-wxgf-cell" key={asset.id}>
        <button
          type="button"
          className="ep-wxgf-main"
          onClick={() => pickWxgf(asset)}
          onMouseEnter={() => {
            if (asset.kind === 'animated') void preloadWxgfAsset(asset).catch(() => undefined);
          }}
          aria-label={`${actionVerb}微信表情 ${asset.name}${asset.isAnimated ? '（动态）' : ''}`}
          title={`${asset.name} · ${asset.id}${asset.isAnimated ? ` · ${asset.frames.length} 帧动态` : ''}`}
          data-testid={`${testIdPrefix}-${asset.id}`}
        >
          <span className="ep-wxgf-art">
            <WxgfEmoji asset={asset} size={asset.kind === 'animated' ? 52 : 46} />
            {asset.kind === 'animated' && <span className="ep-wxgf-motion">动</span>}
          </span>
          <span className="ep-wxgf-name">{asset.name}</span>
        </button>
        <button
          type="button"
          className={`ep-wxgf-star${favorite ? ' is-active' : ''}`}
          onClick={() => toggleWxgfFavorite(asset)}
          aria-label={`${favorite ? '取消收藏' : '收藏'}微信表情 ${asset.name}`}
          aria-pressed={favorite}
          title={favorite ? '取消收藏' : '收藏到常用'}
          data-testid={`${testIdPrefix}-star-${asset.id}`}
        >
          <Star size={11} />
        </button>
      </div>
    );
  };

  const renderRecentPick = (pick: RecentPick) => {
    if (pick.kind === 'builtin') {
      return (
        <button
          key={pick.key}
          type="button"
          className="ep-asset-btn"
          onClick={() => pickBuiltin(pick.asset)}
          aria-label={`发送原创表情 ${pick.asset.name}`}
          title={pick.asset.name}
          data-testid={`emoji-recent-builtin-${pick.asset.id}`}
        >
          <img src={pick.asset.url} alt="" draggable={false} />
        </button>
      );
    }
    if (pick.kind === 'emoji') {
      return (
        <button
          key={pick.key}
          type="button"
          className="ep-glyph-btn"
          onClick={() => pickEmoji(pick.emoji.char)}
          aria-label={`${emojiActionLabel}表情 ${pick.emoji.char}`}
          title={pick.emoji.name}
          data-testid={`emoji-recent-emoji-${pick.emoji.char}`}
        >
          {pick.emoji.char}
        </button>
      );
    }
    return (
      <button
        key={pick.key}
        type="button"
        className="ep-asset-btn"
        onClick={() => pickSticker(pick.sticker)}
        aria-label={`发送自定义表情 ${pick.sticker.name}`}
        title={pick.sticker.name}
        data-testid={`emoji-recent-sticker-${pick.sticker.id}`}
      >
        <img src={pick.sticker.dataUrl} alt="" draggable={false} />
      </button>
    );
  };

  const renderBuiltinCard = (asset: EmojiAsset, testIdPrefix: string, showFavorite = true) => {
    const favorite = project.favoriteBuiltinEmojis.includes(asset.id);
    return (
      <div className="ep-builtin-cell" key={asset.id}>
        <button
          type="button"
          className="ep-builtin-main"
          onClick={() => pickBuiltin(asset)}
          aria-label={`发送原创表情 ${asset.name}`}
          title={asset.name}
          data-testid={`${testIdPrefix}-${asset.id}`}
        >
          <img src={asset.url} alt={asset.name} draggable={false} />
          <span>{asset.name}</span>
        </button>
        {showFavorite && (
          <button
            type="button"
            className={`ep-star${favorite ? ' is-active' : ''}`}
            onClick={() => toggleBuiltinFavorite(asset)}
            aria-label={`${favorite ? '取消收藏' : '收藏'}原创表情 ${asset.name}`}
            aria-pressed={favorite}
            title={favorite ? '取消收藏' : '收藏到常用'}
            data-testid={`${testIdPrefix}-star-${asset.id}`}
          >
            <Star size={13} />
          </button>
        )}
      </div>
    );
  };

  const renderCustomGrid = (items: Sticker[], testIdPrefix: string) => (
    <div className="ep-asset-grid" data-testid={`${testIdPrefix}-grid`}>
      {items.map((sticker) => (
        <button
          key={sticker.id}
          type="button"
          className="ep-asset-btn ep-custom-tile"
          onClick={() => pickSticker(sticker)}
          aria-label={`发送自定义表情 ${sticker.name}`}
          title={sticker.name}
          data-testid={`${testIdPrefix}-${sticker.id}`}
        >
          <img src={sticker.dataUrl} alt={sticker.name} draggable={false} />
          <span>{sticker.name}</span>
        </button>
      ))}
    </div>
  );

  return (
    <div
      ref={rootRef}
      className={`pc-emoji-popover${tab === 'wxgf' && !searchActive ? ' is-wxgf' : ''}`}
      role="dialog"
      aria-label="微信表情选择面板"
      data-testid="emoji-popover"
    >
      <div className="ep-topbar">
        <span className="ep-panel-title">表情</span>
        {searchOpen ? (
          <div className="ep-search-wrap">
            <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true">
              <circle cx="8.5" cy="8.5" r="5.2" fill="none" stroke="currentColor" strokeWidth="1.7" />
              <path d="m12.5 12.5 4 4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
            <input
              ref={searchRef}
              className="ep-search-input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索微信表情、原创表情、Emoji 或我的表情包"
              aria-label="搜索表情"
              maxLength={40}
              data-testid="emoji-search-input"
            />
            {query && (
              <button
                type="button"
                className="ep-search-clear"
                onClick={() => {
                  setQuery('');
                  searchRef.current?.focus();
                }}
                aria-label="清空搜索"
              >
                <Close size={12} />
              </button>
            )}
          </div>
        ) : (
          <button
            type="button"
            className="ep-search-trigger"
            onClick={() => setSearchOpen(true)}
            aria-label="搜索表情"
            data-testid="emoji-search-trigger"
          >
            <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true">
              <circle cx="8.5" cy="8.5" r="5.2" fill="none" stroke="currentColor" strokeWidth="1.7" />
              <path d="m12.5 12.5 4 4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
            <span>搜索表情、Emoji 或我的表情包</span>
          </button>
        )}
        {searchOpen ? (
          <button
            type="button"
            className="ep-close"
            onClick={() => {
              setSearchOpen(false);
              setQuery('');
            }}
            aria-label="关闭搜索"
          >
            <Close size={15} />
          </button>
        ) : (
          <button type="button" className="ep-close" onClick={onClose} aria-label="收起表情面板" data-testid="emoji-popover-close">
            <Close size={15} />
          </button>
        )}
      </div>

      <div className="ep-modebar" data-testid="emoji-modebar">
        <div className="ep-mode-switch" role="group" aria-label="表情点击行为">
          <button
            type="button"
            className={`ep-mode-btn${mode === 'insert' ? ' is-active' : ''}`}
            onClick={() => onModeChange('insert')}
            disabled={!insertTarget}
            aria-pressed={mode === 'insert'}
            title={insertTarget ? `插入到第 ${insertTarget.index} 条文字消息的光标处` : '请先在左侧消息记录中选中一条文字消息'}
            data-testid="emoji-mode-insert"
          >
            插入消息
          </button>
          <button
            type="button"
            className={`ep-mode-btn${mode === 'send' ? ' is-active' : ''}`}
            onClick={() => onModeChange('send')}
            aria-pressed={mode === 'send'}
            title="点击 Emoji 作为独立表情消息发送"
            data-testid="emoji-mode-send"
          >
            单独发送
          </button>
        </div>
        <span className="ep-mode-hint" data-testid="emoji-mode-hint">
          {mode === 'insert' && insertTarget
            ? tab === 'wxgf'
              ? `点静态微信表情插入第 ${insertTarget.index} 条 · 动态表情将独立发送`
              : `点 Emoji 插入第 ${insertTarget.index} 条 · 可连续点选`
            : '点击即作为独立表情消息发送，面板保持打开'}
        </span>
      </div>

      {!searchActive && tab === 'builtin' && (
        <div className="ep-subtabs" role="tablist" aria-label="原创表情分类">
          {BUILTIN_EMOJI_CATEGORIES.map((category) => (
            <button
              key={category.id}
              type="button"
              role="tab"
              aria-selected={packCategory === category.id}
              className={`ep-subtab${packCategory === category.id ? ' is-active' : ''}`}
              onClick={() => setPackCategory(category.id)}
              data-testid={`emoji-pack-tab-${category.id}`}
            >
              {category.name}
              <span>{BUILTIN_EMOJI_BY_CATEGORY.get(category.id)?.length ?? 0}</span>
            </button>
          ))}
        </div>
      )}
      {!searchActive && tab === 'emoji' && (
        <div className="ep-subtabs ep-subtabs-scroll" role="tablist" aria-label="Emoji 分类">
          {UNICODE_GROUPS.map((group) => (
            <button
              key={group.id}
              type="button"
              role="tab"
              aria-selected={unicodeGroup === group.id}
              className={`ep-subtab${unicodeGroup === group.id ? ' is-active' : ''}`}
              onClick={() => setUnicodeGroup(group.id)}
              data-testid={`emoji-group-tab-${group.id}`}
            >
              <span aria-hidden="true">{group.icon}</span> {group.name}
            </button>
          ))}
        </div>
      )}
      {!searchActive && tab === 'custom' && (
        <div className="ep-subtabs ep-subtabs-scroll" role="tablist" aria-label="我的表情分类">
          <button
            type="button"
            role="tab"
            aria-selected={customCategory === 'all'}
            className={`ep-subtab${customCategory === 'all' ? ' is-active' : ''}`}
            onClick={() => setCustomCategory('all')}
            data-testid="emoji-custom-tab-all"
          >
            全部 <span>{project.stickers.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={customCategory === 'favorites'}
            className={`ep-subtab${customCategory === 'favorites' ? ' is-active' : ''}`}
            onClick={() => setCustomCategory('favorites')}
            data-testid="emoji-custom-tab-favorites"
          >
            收藏 <span>{project.stickers.filter((item) => item.favorite).length}</span>
          </button>
          {project.stickerCategories.map((category) => (
            <button
              key={category.id}
              type="button"
              role="tab"
              aria-selected={customCategory === category.id}
              className={`ep-subtab${customCategory === category.id ? ' is-active' : ''}`}
              onClick={() => setCustomCategory(category.id)}
              data-testid={`emoji-custom-tab-${category.id}`}
            >
              {category.name}
            </button>
          ))}
        </div>
      )}
      {!searchActive && tab === 'wxgf' && (
        <>
          <div className="ep-wxgf-tools">
            <div className="ep-wxgf-filters" role="tablist" aria-label="微信表情筛选">
              {WXGF_FILTERS.map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  role="tab"
                  aria-selected={wxgfFilter === filter.id}
                  className={`ep-wxgf-filter${wxgfFilter === filter.id ? ' is-active' : ''}`}
                  onClick={() => {
                    setWxgfFilter(filter.id);
                    if (filter.id === 'recent' || filter.id === 'favorites' || filter.id === 'animated') {
                      setWxgfCategory('all');
                    }
                  }}
                  data-testid={`wxgf-filter-${filter.id}`}
                >
                  {filter.label}
                </button>
              ))}
            </div>
            <label
              className="ep-wxgf-size"
              title={
                mode === 'insert' && insertTarget
                  ? '调整插入文字中的微信表情尺寸（16–48px）'
                  : '调整独立发送的微信表情尺寸（64–240px）'
              }
            >
              <span>{mode === 'insert' && insertTarget ? '行内' : '尺寸'}</span>
              <input
                type="range"
                min={mode === 'insert' && insertTarget ? WXGF_INLINE_MIN : WXGF_STICKER_MIN}
                max={mode === 'insert' && insertTarget ? WXGF_INLINE_MAX : WXGF_STICKER_MAX}
                step={mode === 'insert' && insertTarget ? 2 : 4}
                value={mode === 'insert' && insertTarget ? project.wxgfInlineSize : project.wxgfStickerSize}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  dispatch(
                    mode === 'insert' && insertTarget
                      ? { type: 'wxgf/settings', patch: { wxgfInlineSize: value } }
                      : { type: 'wxgf/settings', patch: { wxgfStickerSize: value } },
                  );
                }}
                aria-label={mode === 'insert' && insertTarget ? '文字内微信表情尺寸' : '独立微信表情尺寸'}
                data-testid="wxgf-size-slider"
              />
              <output data-testid="wxgf-size-value">
                {mode === 'insert' && insertTarget ? project.wxgfInlineSize : project.wxgfStickerSize}px
              </output>
            </label>
          </div>
          <div className="ep-subtabs ep-subtabs-scroll ep-wxgf-cats" role="tablist" aria-label="微信表情分类">
            <button
              type="button"
              role="tab"
              aria-selected={wxgfCategory === 'all'}
              className={`ep-subtab${wxgfCategory === 'all' ? ' is-active' : ''}`}
              onClick={() => setWxgfCategory('all')}
              data-testid="wxgf-category-all"
            >
              全部类别
            </button>
            {WXGF_CATEGORIES.map((category) => (
              <button
                key={category.id}
                type="button"
                role="tab"
                aria-selected={wxgfCategory === category.id}
                className={`ep-subtab${wxgfCategory === category.id ? ' is-active' : ''}`}
                onClick={() => {
                  setWxgfCategory(category.id);
                  if (wxgfFilter === 'recent' || wxgfFilter === 'favorites') setWxgfFilter('all');
                }}
                title={category.longLabel}
                data-testid={`wxgf-category-${category.id}`}
              >
                <span aria-hidden="true">{category.icon}</span> {category.label}
                <span>{category.count}</span>
              </button>
            ))}
          </div>
        </>
      )}

      <div className="ep-body" data-testid="emoji-overlay-body">
        {searchActive ? (
          <>
            {builtinSearch.length === 0 && unicodeSearch.length === 0 && customSearch.length === 0 && wxgfSearch.length === 0 && (
              <div className="ep-empty" data-testid="emoji-search-empty">
                <Smile size={26} />
                <strong>没有找到相关表情</strong>
                <span>换个关键词试试，例如「微笑」「开心」「flower」或「收到」。</span>
              </div>
            )}
            {wxgfSearch.length > 0 && (
              <section className="ep-section" aria-label="微信表情搜索结果">
                <div className="ep-section-head">
                  <strong>微信表情</strong>
                  <span>{wxgfSearch.length} 个结果 · 统一索引命中</span>
                </div>
                <div className="ep-wxgf-grid" data-testid="wxgf-search-grid">
                  {wxgfSearch.map((asset) => renderWxgfCard(asset, 'wxgf-search'))}
                </div>
              </section>
            )}
            {builtinSearch.length > 0 && (
              <section className="ep-section" aria-label="原创表情搜索结果">
                <div className="ep-section-head">
                  <strong>原创表情</strong>
                  <span>{builtinSearch.length} 个结果</span>
                </div>
                <div className="ep-builtin-grid">
                  {builtinSearch.map((asset) => renderBuiltinCard(asset, 'emoji-search-builtin'))}
                </div>
              </section>
            )}
            {unicodeSearch.length > 0 && (
              <section className="ep-section" aria-label="Emoji 搜索结果">
                <div className="ep-section-head">
                  <strong>Emoji</strong>
                  <span>{unicodeSearch.length} 个结果</span>
                </div>
                <div className="ep-glyph-grid">
                  {unicodeSearch.map((item) => (
                    <button
                      key={`search-${item.char}`}
                      type="button"
                      className="ep-glyph-btn"
                      onClick={() => pickEmoji(item.char)}
                      aria-label={`${emojiActionLabel}表情 ${item.name} ${item.char}`}
                      title={`${item.name} · ${item.char}`}
                      data-testid={`emoji-search-glyph-${item.char}`}
                    >
                      {item.char}
                    </button>
                  ))}
                </div>
              </section>
            )}
            {customSearch.length > 0 && (
              <section className="ep-section" aria-label="我的表情搜索结果">
                <div className="ep-section-head">
                  <strong>我的表情包</strong>
                  <span>{customSearch.length} 个结果</span>
                </div>
                {renderCustomGrid(customSearch, 'emoji-search-custom')}
              </section>
            )}
          </>
        ) : tab === 'recent' ? (
          <>
            <section className="ep-section" aria-label="收藏的表情">
              <div className="ep-section-head">
                <strong>我的收藏</strong>
                <span>点点星标收藏，常用表情随叫随到</span>
              </div>
              {favoriteBuiltin.length === 0 && favoriteUnicode.length === 0 ? (
                <div className="ep-inline-empty">还没有收藏。在「原创」或「Emoji」里点星标即可收藏。</div>
              ) : (
                <div className="ep-mixed-grid" data-testid="emoji-favorites-grid">
                  {favoriteBuiltin.map((asset) => (
                    <div className="ep-fav-wrap" key={asset.id}>
                      <button
                        type="button"
                        className="ep-asset-btn"
                        onClick={() => pickBuiltin(asset)}
                        aria-label={`发送收藏的原创表情 ${asset.name}`}
                        title={asset.name}
                        data-testid={`emoji-favorite-builtin-${asset.id}`}
                      >
                        <img src={asset.url} alt="" draggable={false} />
                      </button>
                      <button
                        type="button"
                        className="ep-fav-remove"
                        onClick={() => toggleBuiltinFavorite(asset)}
                        aria-label={`取消收藏 ${asset.name}`}
                        title="取消收藏"
                      >
                        <Close size={10} />
                      </button>
                    </div>
                  ))}
                  {favoriteUnicode.map(({ char, entry }) => (
                    <button
                      key={char}
                      type="button"
                      className="ep-glyph-btn"
                      onClick={() => pickEmoji(char)}
                      aria-label={`${emojiActionLabel}表情 ${char}`}
                      title={entry?.name ?? char}
                      data-testid={`emoji-favorite-emoji-${char}`}
                    >
                      {char}
                    </button>
                  ))}
                </div>
              )}
            </section>
            <section className="ep-section" aria-label="最近发送">
              <div className="ep-section-head">
                <strong>最近发送</strong>
                <span>{recentPicks.length > 0 ? '继续点选，连续发送不打断' : '发过的表情会出现在这里'}</span>
              </div>
              {recentPicks.length === 0 ? (
                <div className="ep-mixed-grid" aria-label="快捷表情">
                  {QUICK_EMOJIS.slice(0, 10).map((char) => (
                    <button
                      key={char}
                      type="button"
                      className="ep-glyph-btn"
                      onClick={() => pickEmoji(char)}
                      aria-label={`${emojiActionLabel}表情 ${char}`}
                      title={char}
                    >
                      {char}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="ep-mixed-grid" data-testid="emoji-recent-grid">
                  {recentPicks.map(renderRecentPick)}
                </div>
              )}
            </section>
            <div className="ep-foot-note">
              <Settings size={13} />
              <span>想导入自己的 PNG / GIF / WebP 动图？点右下角「管理」进入表情素材库。</span>
            </div>
          </>
        ) : tab === 'wxgf' ? (
          <>
            {wxgfFilter === 'animated' && wxgfAssets[0] && (
              <div className="ep-wxgf-feature" data-testid="wxgf-animated-preview">
                <div className="ep-wxgf-feature-art">
                  <WxgfEmoji asset={wxgfAssets[0]} size={76} />
                </div>
                <div className="ep-wxgf-feature-copy">
                  <strong>{wxgfAssets[0].name}</strong>
                  <span>
                    {wxgfAssets[0].frames.length} 帧透明 RGBA · {wxgfAssets[0].frameDelaysMs[0]} ms/帧 · 循环 {formatMs(wxgfAssets[0].durationMs)}
                  </span>
                  <span>WXGF v2 透明双流经 Rust + FFmpeg 离线解码；非官方聊天表情，仅作动画管线样本。</span>
                  <button
                    type="button"
                    className="ep-wxgf-send-feature"
                    onClick={() => pickWxgf(wxgfAssets[0])}
                    data-testid="wxgf-send-animated"
                  >
                    发送动态表情 · {project.wxgfStickerSize}px
                  </button>
                </div>
              </div>
            )}
            <div className="ep-section-head ep-wxgf-head">
              <strong>
                {wxgfFilter === 'recent'
                  ? '最近使用'
                  : wxgfFilter === 'favorites'
                    ? '我的收藏'
                    : wxgfFilter === 'animated'
                      ? '动态表情'
                      : wxgfFilter === 'chat'
                        ? '微信聊天表情'
                        : '全部微信表情'}
              </strong>
              <span>
                {wxgfAssets.length} 枚 · {mode === 'insert' && insertTarget ? '静态可插入文字，动态独立发送' : '点图发送，面板保持打开可连续点选'}
              </span>
            </div>
            {wxgfAssets.length === 0 ? (
              <div className="ep-empty" data-testid="wxgf-empty">
                <Layers size={26} />
                <strong>
                  {wxgfFilter === 'recent'
                    ? '还没有最近使用的微信表情'
                    : wxgfFilter === 'favorites'
                      ? '还没有收藏微信表情'
                      : '这个分类里还没有表情'}
                </strong>
                <span>
                  {wxgfFilter === 'recent'
                    ? '发一枚微信表情后，它会自动出现在这里。'
                    : wxgfFilter === 'favorites'
                      ? '在微信表情卡片右上角点星标即可收藏。'
                      : '切回全部类别，或选择其它分类看看。'}
                </span>
                {(wxgfFilter !== 'all' || wxgfCategory !== 'all') && (
                  <button
                    type="button"
                    className="ep-manage-cta"
                    onClick={() => {
                      setWxgfFilter('all');
                      setWxgfCategory('all');
                    }}
                    data-testid="wxgf-reset-filter"
                  >
                    查看全部微信表情
                  </button>
                )}
              </div>
            ) : (
              <div className="ep-wxgf-grid" data-testid="wxgf-grid">
                {wxgfAssets.map((asset) => renderWxgfCard(asset, 'wxgf-asset'))}
              </div>
            )}
            <div className="ep-wxgf-foot">
              <span>
                <Layers size={12} /> 统一索引 {WXGF_EMOJI_ASSETS.length} 条记录 · {WXGF_ANIMATED_ASSETS.length} 个动态 · 离线可用
              </span>
              <button type="button" onClick={() => setTab('custom')} data-testid="wxgf-open-custom">
                自选表情包 →
              </button>
            </div>
          </>
        ) : tab === 'builtin' ? (
          <>
            <div className="ep-section-head">
              <strong>{BUILTIN_EMOJI_CATEGORIES.find((c) => c.id === packCategory)?.name ?? '原创表情'}</strong>
              <span>小柠檬原创贴纸 · 点图即作为独立消息发送 · ★ 收藏</span>
            </div>
            <div className="ep-builtin-grid" data-testid="emoji-builtin-grid">
              {packAssets.map((asset) => renderBuiltinCard(asset, 'emoji-builtin'))}
            </div>
            <div className="ep-foot-note">
              <Sparkles size={13} />
              <span>共 {BUILTIN_EMOJI_ASSETS.length} 枚原创矢量表情，独立绘制、随项目本地渲染，无需联网。</span>
            </div>
          </>
        ) : tab === 'emoji' ? (
          <>
            <div className="ep-section-head">
              <strong>{unicodeGroupData.name}</strong>
              <span>
                {mode === 'insert'
                  ? insertTarget
                    ? '点 Emoji 插入当前文字消息 · 可连续点选'
                    : '请先选中一条文字消息，或切换到「单独发送」'
                  : '点表情作为独立消息发送 · 面板保持打开可连续点选'}
              </span>
            </div>
            <div className="ep-glyph-grid" data-testid="emoji-unicode-grid">
              {unicodeGroupData.items.map((item) => (
                <button
                  key={`unicode-${item.char}`}
                  type="button"
                  className="ep-glyph-btn"
                  onClick={() => pickEmoji(item.char)}
                  aria-label={`${emojiActionLabel}表情 ${item.name} ${item.char}`}
                  title={`${item.name} · ${item.char}`}
                  data-testid={`emoji-glyph-${item.char}`}
                >
                  {item.char}
                </button>
              ))}
            </div>
            <div className="ep-foot-note">
              <Smile size={13} />
              <span>共 {UNICODE_GROUPS.reduce((sum, group) => sum + group.items.length, 0)} 个常用 Unicode Emoji，使用系统字体渲染。</span>
            </div>
          </>
        ) : (
          <>
            <div className="ep-section-head">
              <strong>我的表情包</strong>
              <span>{customAssets.length} 个 · 支持 PNG / GIF / WebP</span>
            </div>
            {customAssets.length > 0 ? (
              renderCustomGrid(customAssets, 'emoji-custom')
            ) : (
              <div className="ep-empty" data-testid="emoji-custom-empty">
                <Folder size={26} />
                <strong>{project.stickers.length === 0 ? '还没有自己的表情包' : '这个分类还没有表情'}</strong>
                <span>到表情素材库导入素材、新建分类并收藏，就可以在聊天中一键发送。</span>
                <button type="button" className="ep-manage-cta" onClick={onManage}>
                  <Settings size={13} /> 去素材库导入
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <div className="ep-tabbar" role="tablist" aria-label="表情面板">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id && !searchActive}
            className={`ep-tab${tab === id && !searchActive ? ' is-active' : ''}`}
            onClick={() => {
              setSearchOpen(false);
              setQuery('');
              setTab(id);
            }}
            data-testid={`emoji-tab-${id}`}
          >
            <Icon size={18} />
            <span>{label}</span>
          </button>
        ))}
        <span className="ep-tab-sep" aria-hidden="true" />
        <button
          type="button"
          className="ep-tab ep-tab-manage"
          onClick={onManage}
          aria-label="管理表情素材"
          title="打开表情素材管理"
          data-testid="emoji-tab-manage"
        >
          <Settings size={18} />
          <span>管理</span>
        </button>
      </div>
    </div>
  );
}
