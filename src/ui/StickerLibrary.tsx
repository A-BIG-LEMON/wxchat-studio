import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  DEFAULT_CATEGORY_ID,
  LIMITS,
  isEmojiCharacter,
  type Project,
  type Sticker,
} from '../model/types';
import type { AppDispatch } from '../model/reducer';
import { createSticker, createStickerCategory } from '../model/defaults';
import {
  IMAGE_RULES,
  formatBytes,
  nameFromFile,
  readImageFile,
  validateStickerImage,
} from '../model/files';
import {
  BUILTIN_EMOJI_ASSETS,
  BUILTIN_EMOJI_BY_CATEGORY,
  BUILTIN_EMOJI_BY_ID,
  BUILTIN_EMOJI_CATEGORIES,
  searchBuiltinEmoji,
  type EmojiAsset,
} from '../emoji/registry';
import { Check, Heart, Plus, Star, Trash, Upload } from './icons';
import type { Notify } from './notifier';

const EMOJI_PALETTE = [
  '😀', '😄', '😂', '🤣', '😊', '😉', '😍', '🥰', '😘', '😋',
  '😎', '🤔', '😅', '😭', '😡', '🥺', '😴', '🤗', '😜', '🤓',
  '🙃', '😇', '🥳', '😱', '👍', '👌', '👏', '🙌', '🤝', '🙏',
  '💪', '❤️', '💔', '💕', '✨', '🎉', '🎁', '🌹', '🍻', '🍜',
  '🍉', '🧋', '☕', '🐟', '🐱', '🐶', '🌙', '☀️', '🌈', '🫶',
];

type LibraryTab = 'builtin' | 'favorites' | 'mine';

function SearchGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15.2 15.2 4.3 4.3" />
    </svg>
  );
}

export interface StickerLibraryProps {
  project: Project;
  dispatch: AppDispatch;
  notify: Notify;
  onPickBuiltin: (asset: EmojiAsset) => void;
  onPickSticker: (sticker: Sticker) => void;
  onPickEmoji: (emoji: string) => void;
  /** Compact controls for the narrow right-hand panel. */
  dense?: boolean;
}

/**
 * Complete local emoji + sticker library:
 * - 原创表情：内置原创素材包、搜索、分类筛选、收藏、直接发送
 * - 收藏表情：原创表情收藏 / 导入贴纸收藏 / Unicode 常用收藏 的集中管理与发送
 * - 我的素材：Unicode 常用、自定义 Emoji、PNG/GIF/WebP 导入、分类 CRUD 与素材管理
 */
export function StickerLibrary({
  project,
  dispatch,
  notify,
  onPickBuiltin,
  onPickSticker,
  onPickEmoji,
  dense = false,
}: StickerLibraryProps) {
  const [libTab, setLibTab] = useState<LibraryTab>('builtin');
  const [query, setQuery] = useState('');
  const [builtinCategory, setBuiltinCategory] = useState('all');
  const [favoritesQuery, setFavoritesQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [emojiDraft, setEmojiDraft] = useState('');
  const [emojiError, setEmojiError] = useState('');
  const [showNewCategory, setShowNewCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [renamingCategory, setRenamingCategory] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const projectRef = useRef(project);
  const categoryIdsRef = useRef<Set<string>>(new Set());

  const categories = project.stickerCategories;
  projectRef.current = project;
  categoryIdsRef.current = new Set(categories.map((c) => c.id));
  const activeCategoryExists = categories.some((c) => c.id === activeCategory);

  useEffect(() => {
    if (activeCategory !== 'all' && activeCategory !== 'favorites' && !activeCategoryExists) {
      setActiveCategory('all');
    }
  }, [activeCategory, activeCategoryExists]);

  useEffect(() => {
    if (!renamingCategory) return;
    if (activeCategory === 'all' || activeCategory === 'favorites') setRenamingCategory(false);
  }, [activeCategory, renamingCategory]);

  useEffect(() => {
    if (builtinCategory !== 'all' && !BUILTIN_EMOJI_BY_CATEGORY.has(builtinCategory)) {
      setBuiltinCategory('all');
    }
  }, [builtinCategory]);

  const currentCategory = categories.find((c) => c.id === activeCategory) ?? null;
  const favoriteEmojis = project.favoriteEmojis;
  const favoriteBuiltinIds = project.favoriteBuiltinEmojis;

  const builtinUsage = useMemo(() => {
    const usage = new Map<string, number>();
    for (const message of project.messages) {
      if (message.kind === 'sticker' && message.source === 'custom' && message.stickerId) {
        usage.set(message.stickerId, (usage.get(message.stickerId) ?? 0) + 1);
      }
    }
    return usage;
  }, [project.messages]);

  const builtinResults = useMemo(() => {
    const searched = query.trim() ? searchBuiltinEmoji(query) : [...BUILTIN_EMOJI_ASSETS];
    return builtinCategory === 'all'
      ? searched
      : searched.filter((asset) => asset.categoryId === builtinCategory);
  }, [builtinCategory, query]);

  const favoriteBuiltinAssets = useMemo(
    () => favoriteBuiltinIds.map((id) => BUILTIN_EMOJI_BY_ID.get(id)).filter((asset): asset is EmojiAsset => Boolean(asset)),
    [favoriteBuiltinIds],
  );
  const favoriteStickers = useMemo(() => project.stickers.filter((sticker) => sticker.favorite), [project.stickers]);

  const filteredFavoritesBuiltin = useMemo(() => {
    const keyword = favoritesQuery.trim().toLowerCase();
    if (!keyword) return favoriteBuiltinAssets;
    return favoriteBuiltinAssets.filter((asset) => [asset.name, ...asset.keywords].join(' ').toLowerCase().includes(keyword));
  }, [favoriteBuiltinAssets, favoritesQuery]);

  const filteredFavoritesStickers = useMemo(() => {
    const keyword = favoritesQuery.trim().toLowerCase();
    if (!keyword) return favoriteStickers;
    return favoriteStickers.filter((sticker) => sticker.name.toLowerCase().includes(keyword));
  }, [favoriteStickers, favoritesQuery]);

  const filteredFavoriteUnicode = useMemo(() => {
    const keyword = favoritesQuery.trim().toLowerCase();
    if (!keyword) return favoriteEmojis;
    return favoriteEmojis.filter((emoji) => emoji.toLowerCase().includes(keyword));
  }, [favoriteEmojis, favoritesQuery]);

  const visibleStickers = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    let list = project.stickers;
    if (activeCategory === 'favorites') list = list.filter((s) => s.favorite);
    else if (activeCategory !== 'all') list = list.filter((s) => s.categoryId === activeCategory);
    if (keyword) {
      list = list.filter((sticker) => {
        const category = categories.find((c) => c.id === sticker.categoryId);
        return `${sticker.name} ${category?.name ?? ''}`.toLowerCase().includes(keyword);
      });
    }
    return list;
  }, [activeCategory, categories, project.stickers, query]);

  const favoriteCount = favoriteBuiltinIds.length + favoriteEmojis.length + favoriteStickers.length;

  const switchTab = (tab: LibraryTab) => {
    setLibTab(tab);
    setQuery('');
    setFavoritesQuery('');
    setShowNewCategory(false);
    setRenamingCategory(false);
    setEmojiError('');
  };

  const submitEmoji = (mode: 'send' | 'favorite') => {
    const value = emojiDraft.trim();
    if (!value) {
      setEmojiError('请先输入或粘贴一个 Emoji');
      return;
    }
    if (!isEmojiCharacter(value)) {
      setEmojiError('一次只能输入一个有效的 Emoji（支持肤色、旗帜与组合表情），不能包含文字或空格');
      return;
    }
    setEmojiError('');
    if (mode === 'send') {
      onPickEmoji(value);
      return;
    }
    if (favoriteEmojis.includes(value)) {
      notify('info', `${value} 已在常用收藏里`);
    } else if (favoriteEmojis.length >= LIMITS.maxFavoriteEmojis) {
      notify('error', `常用表情最多收藏 ${LIMITS.maxFavoriteEmojis} 个`);
    } else {
      if (!dispatch({ type: 'favoriteEmoji/toggle', emoji: value })) return;
      notify('ok', `已收藏 ${value}`);
    }
    setEmojiDraft('');
  };

  const toggleBuiltinFavorite = (asset: EmojiAsset) => {
    const exists = favoriteBuiltinIds.includes(asset.id);
    if (!exists && favoriteBuiltinIds.length >= LIMITS.maxFavoriteEmojis) {
      notify('error', `收藏表情最多 ${LIMITS.maxFavoriteEmojis} 个，请先在「收藏表情」里移除不需要的`);
      return;
    }
    if (!dispatch({ type: 'favoriteBuiltinEmoji/toggle', id: asset.id })) return;
    notify(exists ? 'info' : 'ok', exists ? `已取消收藏「${asset.name}」` : `已收藏原创表情「${asset.name}」，可在「收藏表情」里快速发送`);
  };

  const toggleFavoriteEmoji = (emoji: string) => {
    const exists = favoriteEmojis.includes(emoji);
    if (!exists && favoriteEmojis.length >= LIMITS.maxFavoriteEmojis) {
      notify('error', `常用表情最多收藏 ${LIMITS.maxFavoriteEmojis} 个`);
      return;
    }
    if (!dispatch({ type: 'favoriteEmoji/toggle', emoji })) return;
    notify(exists ? 'info' : 'ok', exists ? `已取消收藏 ${emoji}` : `已收藏 ${emoji}`);
  };

  const toggleFavoriteSticker = (sticker: Sticker) => {
    if (!dispatch({ type: 'sticker/update', id: sticker.id, patch: { favorite: !sticker.favorite } })) return;
    notify(sticker.favorite ? 'info' : 'ok', sticker.favorite ? `已取消收藏「${sticker.name}」` : `已收藏贴纸「${sticker.name}」`);
  };

  const addCategory = () => {
    const name = newCategoryName.trim();
    if (!name) {
      notify('error', '分类名称不能为空');
      return;
    }
    if (name.length > 20) {
      notify('error', '分类名称不能超过 20 个字符');
      return;
    }
    if (categories.some((c) => c.name === name)) {
      notify('error', `分类「${name}」已存在`);
      return;
    }
    if (categories.length >= LIMITS.maxStickerCategories) {
      notify('error', `分类数量已达上限 ${LIMITS.maxStickerCategories} 个`);
      return;
    }
    const category = createStickerCategory(name);
    if (!dispatch({ type: 'category/add', category })) return;
    setNewCategoryName('');
    setShowNewCategory(false);
    setActiveCategory(category.id);
    notify('ok', `已新建分类「${name}」`);
  };

  const startRenameCategory = () => {
    if (!currentCategory) return;
    setRenameDraft(currentCategory.name);
    setRenamingCategory(true);
    setShowNewCategory(false);
  };

  const saveRenameCategory = () => {
    if (!currentCategory) return;
    const name = renameDraft.trim();
    if (!name) {
      notify('error', '分类名称不能为空');
      return;
    }
    if (name.length > 20) {
      notify('error', '分类名称不能超过 20 个字符');
      return;
    }
    if (categories.some((c) => c.id !== currentCategory.id && c.name === name)) {
      notify('error', `分类「${name}」已存在`);
      return;
    }
    if (!dispatch({ type: 'category/rename', id: currentCategory.id, name })) return;
    setRenamingCategory(false);
    notify('ok', `分类已重命名为「${name}」`);
  };

  const deleteCategory = () => {
    if (!currentCategory) return;
    if (currentCategory.id === DEFAULT_CATEGORY_ID) {
      notify('info', '默认分类「我的表情」不能删除，可以重命名');
      return;
    }
    if (categories.length <= 1) {
      notify('info', '至少保留一个表情分类，不能删除最后一个分类');
      return;
    }
    const affected = project.stickers.filter((s) => s.categoryId === currentCategory.id).length;
    const message = affected > 0
      ? `删除分类「${currentCategory.name}」？其中 ${affected} 张表情会移动到「我的表情」，不会被删除。`
      : `删除空分类「${currentCategory.name}」？`;
    if (!window.confirm(message)) return;
    if (!dispatch({ type: 'category/delete', id: currentCategory.id })) return;
    setRenamingCategory(false);
    setActiveCategory('all');
    notify('ok', `已删除分类「${currentCategory.name}」`);
  };

  const handleFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;
    const room = LIMITS.maxStickers - project.stickers.length;
    if (room <= 0) {
      notify('error', `表情库已达上限 ${LIMITS.maxStickers} 张`);
      return;
    }
    setImporting(true);
    const importProject = project;
    const targetCategory =
      activeCategory !== 'all' && activeCategory !== 'favorites' && activeCategoryExists
        ? activeCategory
        : (categories.find((c) => c.id === DEFAULT_CATEGORY_ID) ?? categories[0])?.id ?? DEFAULT_CATEGORY_ID;
    const added: Sticker[] = [];
    const errors: string[] = [];
    for (const file of files.slice(0, room)) {
      try {
        const dataUrl = await readImageFile(file, 'sticker');
        const checked = await validateStickerImage(dataUrl, file.name);
        added.push({
          ...createSticker(nameFromFile(checked.name, '表情'), checked.dataUrl, checked.format, targetCategory),
          favorite: false,
        });
      } catch (error) {
        errors.push(`${file.name}：${error instanceof Error ? error.message : String(error)}`);
      }
    }
    if (projectRef.current !== importProject) {
      setImporting(false);
      return;
    }
    if (!categoryIdsRef.current.has(targetCategory)) {
      setImporting(false);
      notify('info', '目标分类已被删除，本次贴纸导入已取消');
      return;
    }
    if (added.length > 0) {
      const accepted = dispatch({ type: 'sticker/addBatch', stickers: added });
      if (!accepted) {
        setImporting(false);
        return;
      }
      notify('ok', `已导入 ${added.length} 张表情（PNG / GIF / WebP 本地素材）`);
    }
    if (files.length > room) {
      errors.push(`超出上限，仅导入前 ${room} 张（表情库上限 ${LIMITS.maxStickers} 张）`);
    }
    if (errors.length > 0) notify('error', errors.join('；'));
    setImporting(false);
  };

  const categoryName = (asset: EmojiAsset) => BUILTIN_EMOJI_CATEGORIES.find((c) => c.id === asset.categoryId)?.name ?? '原创';

  return (
    <div className={`sticker-library${dense ? ' is-dense' : ''}`} data-testid="sticker-library">
      <div className="lib-tabs" role="tablist" aria-label="表情库分区">
        <button
          type="button"
          role="tab"
          aria-selected={libTab === 'builtin'}
          className={`lib-tab${libTab === 'builtin' ? ' active' : ''}`}
          onClick={() => switchTab('builtin')}
          data-testid="sticker-tab-builtin"
        >
          原创表情 <em>{BUILTIN_EMOJI_ASSETS.length}</em>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={libTab === 'favorites'}
          className={`lib-tab${libTab === 'favorites' ? ' active' : ''}`}
          onClick={() => switchTab('favorites')}
          data-testid="sticker-tab-favorites"
        >
          <Heart size={12} filled={libTab === 'favorites'} /> 收藏表情 <em>{favoriteCount}</em>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={libTab === 'mine'}
          className={`lib-tab${libTab === 'mine' ? ' active' : ''}`}
          onClick={() => switchTab('mine')}
          data-testid="sticker-tab-mine"
        >
          我的素材 <em>{project.stickers.length}</em>
        </button>
      </div>

      {libTab === 'builtin' && (
        <>
          <section className="sticker-section lib-original-section">
            <div className="section-heading">
              <h3>原创表情</h3>
              <span className="subtle">{BUILTIN_EMOJI_ASSETS.length} 枚 · 本地矢量</span>
            </div>
            <p className="import-hint">「微聊工坊」原创手绘 SVG 素材，采用矢量绘制，放大清晰；全部随应用本地打包，无第三方版权素材。</p>
            <div className="lib-search">
              <SearchGlyph />
              <input
                type="search"
                className="text-input"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索原创表情的名称或关键词…"
                aria-label="搜索原创表情"
                data-testid="sticker-search"
              />
              {query && (
                <button type="button" className="lib-search-clear" onClick={() => setQuery('')} aria-label="清空表情搜索">×</button>
              )}
            </div>
            <div className="lib-filter-chips" role="group" aria-label="原创表情分类">
              <button
                type="button"
                className={`lib-filter-chip${builtinCategory === 'all' ? ' active' : ''}`}
                aria-pressed={builtinCategory === 'all'}
                onClick={() => setBuiltinCategory('all')}
                data-testid="builtin-cat-all"
              >
                全部 <em>{BUILTIN_EMOJI_ASSETS.length}</em>
              </button>
              {BUILTIN_EMOJI_CATEGORIES.map((category) => (
                <button
                  type="button"
                  key={category.id}
                  className={`lib-filter-chip${builtinCategory === category.id ? ' active' : ''}`}
                  aria-pressed={builtinCategory === category.id}
                  onClick={() => setBuiltinCategory(category.id)}
                  data-testid={`builtin-cat-${category.id}`}
                >
                  {category.name} <em>{BUILTIN_EMOJI_BY_CATEGORY.get(category.id)?.length ?? 0}</em>
                </button>
              ))}
            </div>
            {builtinResults.length === 0 ? (
              <div className="sticker-empty">
                <div className="sticker-empty-art"><SearchGlyph /></div>
                <strong>没有找到匹配的原创表情</strong>
                <span>换个关键词，或清除搜索与分类筛选试试。</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setQuery(''); setBuiltinCategory('all'); }}>清除筛选</button>
              </div>
            ) : (
              <div className="builtin-library-grid" data-testid="builtin-library-grid">
                {builtinResults.map((asset) => {
                  const favored = favoriteBuiltinIds.includes(asset.id);
                  const usage = builtinUsage.get(asset.id) ?? 0;
                  return (
                    <div className={`builtin-lib-card${favored ? ' is-favored' : ''}`} key={asset.id} data-testid={`builtin-library-${asset.id}`}>
                      <button
                        type="button"
                        className="builtin-lib-pick"
                        onClick={() => onPickBuiltin(asset)}
                        aria-label={`发送原创表情 ${asset.name}`}
                        title={`发送「${asset.name}」`}
                      >
                        <span className="builtin-lib-art"><img src={asset.url} alt={asset.name} draggable={false} /></span>
                        <strong>{asset.name}</strong>
                        <small>{categoryName(asset)} · 已使用 {usage} 次</small>
                      </button>
                      <button
                        type="button"
                        className={`lib-fav-btn${favored ? ' is-active' : ''}`}
                        onClick={() => toggleBuiltinFavorite(asset)}
                        aria-pressed={favored}
                        aria-label={`${favored ? '取消收藏' : '收藏'}原创表情 ${asset.name}`}
                        title={favored ? '取消收藏' : '收藏到「收藏表情」'}
                        data-testid={`builtin-fav-${asset.id}`}
                      >
                        <Star size={14} filled={favored} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
            {builtinResults.length > 0 && (
              <div className="library-footnote">
                <Check size={13} /> 点击卡片即可发送；点星标收藏，在「收藏表情」中集中管理与快速发送。
              </div>
            )}
          </section>

          <section className="sticker-section">
            <div className="section-heading">
              <h3>Unicode Emoji</h3>
              <span className="subtle">点星标收藏 · 点表情直接发送</span>
            </div>
            <div className={`emoji-grid palette-grid${dense ? ' is-dense' : ''}`} data-testid="emoji-palette">
              {EMOJI_PALETTE.map((emoji) => {
                const favored = favoriteEmojis.includes(emoji);
                return (
                  <div className={`emoji-cell${favored ? ' is-favored' : ''}`} key={emoji}>
                    <button type="button" className="emoji-main" onClick={() => onPickEmoji(emoji)} aria-label={`发送表情 ${emoji}`}>
                      {emoji}
                    </button>
                    <button
                      type="button"
                      className="emoji-star"
                      onClick={() => toggleFavoriteEmoji(emoji)}
                      aria-label={`${favored ? '取消收藏' : '收藏'} ${emoji}`}
                      title={favored ? '取消收藏' : '收藏'}
                    >
                      <Star size={11} filled={favored} />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="sticker-section">
            <div className="section-heading">
              <h3>常用表情</h3>
              <span className="subtle">{favoriteEmojis.length} / {LIMITS.maxFavoriteEmojis}</span>
            </div>
            {favoriteEmojis.length === 0 ? (
              <p className="empty-inline">还没有收藏。点击上方 Emoji 右上角的星标，或在下方输入自己的 Emoji。</p>
            ) : (
              <div className="emoji-grid favorites-grid" data-testid="favorite-emojis">
                {favoriteEmojis.map((emoji) => (
                  <div className="emoji-cell favorite" key={emoji}>
                    <button type="button" className="emoji-main" onClick={() => onPickEmoji(emoji)} aria-label={`发送表情 ${emoji}`} title={`发送 ${emoji}`}>
                      {emoji}
                    </button>
                    <button type="button" className="emoji-remove" onClick={() => toggleFavoriteEmoji(emoji)} aria-label={`取消收藏 ${emoji}`} title="取消收藏">
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="emoji-custom-row">
              <input
                className="text-input emoji-input"
                value={emojiDraft}
                onChange={(event) => {
                  setEmojiDraft(event.target.value);
                  if (emojiError) setEmojiError('');
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') submitEmoji('send');
                }}
                placeholder="粘贴一个 Emoji，如 🐟"
                aria-label="自定义 Emoji"
                maxLength={64}
                data-testid="emoji-input"
              />
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => submitEmoji('favorite')}>
                <Heart size={14} /> 收藏
              </button>
              <button type="button" className="btn btn-soft btn-sm" onClick={() => submitEmoji('send')}>
                发送
              </button>
            </div>
            {emojiError && <p className="inline-error" role="alert">{emojiError}</p>}
          </section>
        </>
      )}

      {libTab === 'favorites' && (
        <section className="sticker-section lib-favorites-section">
          <div className="lib-fav-hero">
            <span className="lib-fav-hero-icon"><Heart size={20} filled /></span>
            <div>
              <h3>收藏表情</h3>
              <p>原创表情、导入贴纸和 Unicode 常用集中在这里，点一下就能发到聊天里。</p>
            </div>
            <span className="lib-fav-total">{favoriteCount} / {LIMITS.maxFavoriteEmojis + LIMITS.maxStickers}</span>
          </div>
          <div className="lib-search">
            <SearchGlyph />
            <input
              type="search"
              className="text-input"
              value={favoritesQuery}
              onChange={(event) => setFavoritesQuery(event.target.value)}
              placeholder="搜索收藏的表情名称或 Emoji…"
              aria-label="搜索收藏表情"
              data-testid="sticker-favorites-search"
            />
            {favoritesQuery && (
              <button type="button" className="lib-search-clear" onClick={() => setFavoritesQuery('')} aria-label="清空收藏搜索">×</button>
            )}
          </div>

          {favoriteCount === 0 ? (
            <div className="sticker-empty">
              <div className="sticker-empty-art"><Heart size={26} /></div>
              <strong>还没有收藏表情</strong>
              <span>去「原创表情」点星标收藏原创表情，在「我的素材」里也可以收藏导入贴纸。</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => switchTab('builtin')}>去原创表情看看</button>
            </div>
          ) : (
            <>
              {favoriteBuiltinAssets.length > 0 && (
                <div className="lib-fav-group">
                  <div className="section-heading">
                    <h3>原创表情</h3>
                    <span className="subtle">{filteredFavoritesBuiltin.length} / {favoriteBuiltinAssets.length}</span>
                  </div>
                  {filteredFavoritesBuiltin.length === 0 ? (
                    <p className="empty-inline">没有匹配的原创表情收藏。</p>
                  ) : (
                    <div className="lib-fav-assets-grid" data-testid="favorite-builtins">
                      {filteredFavoritesBuiltin.map((asset) => (
                        <div className="lib-fav-asset-cell" key={asset.id}>
                          <button
                            type="button"
                            className="lib-fav-asset-main"
                            onClick={() => onPickBuiltin(asset)}
                            aria-label={`发送收藏的原创表情 ${asset.name}`}
                            title={`发送「${asset.name}」`}
                          >
                            <img src={asset.url} alt={asset.name} draggable={false} />
                            <span>{asset.name}</span>
                          </button>
                          <button
                            type="button"
                            className="lib-fav-remove"
                            onClick={() => toggleBuiltinFavorite(asset)}
                            aria-label={`取消收藏原创表情 ${asset.name}`}
                            title="取消收藏"
                            data-testid={`favorite-asset-remove-${asset.id}`}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {favoriteStickers.length > 0 && (
                <div className="lib-fav-group">
                  <div className="section-heading">
                    <h3>导入贴纸</h3>
                    <span className="subtle">{filteredFavoritesStickers.length} / {favoriteStickers.length}</span>
                  </div>
                  {filteredFavoritesStickers.length === 0 ? (
                    <p className="empty-inline">没有匹配的导入贴纸收藏。</p>
                  ) : (
                    <div className="lib-fav-stickers-grid" data-testid="favorite-stickers">
                      {filteredFavoritesStickers.map((sticker) => (
                        <div className="lib-fav-sticker-cell" key={sticker.id}>
                          <button
                            type="button"
                            className="lib-fav-sticker-main"
                            onClick={() => onPickSticker(sticker)}
                            aria-label={`发送收藏的贴纸 ${sticker.name}`}
                            title={`发送「${sticker.name}」`}
                          >
                            <span><img src={sticker.dataUrl} alt={sticker.name} draggable={false} /></span>
                            <strong>{sticker.name}</strong>
                          </button>
                          <button
                            type="button"
                            className="lib-fav-remove"
                            onClick={() => toggleFavoriteSticker(sticker)}
                            aria-label={`取消收藏贴纸 ${sticker.name}`}
                            title="取消收藏"
                            data-testid={`favorite-sticker-remove-${sticker.id}`}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {favoriteEmojis.length > 0 && (
                <div className="lib-fav-group">
                  <div className="section-heading">
                    <h3>Unicode 常用</h3>
                    <span className="subtle">{filteredFavoriteUnicode.length} / {favoriteEmojis.length}</span>
                  </div>
                  {filteredFavoriteUnicode.length === 0 ? (
                    <p className="empty-inline">没有匹配的 Emoji 收藏。</p>
                  ) : (
                    <div className="emoji-grid favorites-grid" data-testid="favorite-emojis">
                      {filteredFavoriteUnicode.map((emoji) => (
                        <div className="emoji-cell favorite" key={emoji}>
                          <button type="button" className="emoji-main" onClick={() => onPickEmoji(emoji)} aria-label={`发送表情 ${emoji}`} title={`发送 ${emoji}`}>
                            {emoji}
                          </button>
                          <button type="button" className="emoji-remove" onClick={() => toggleFavoriteEmoji(emoji)} aria-label={`取消收藏 ${emoji}`} title="取消收藏">
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
          <div className="library-footnote">
            <Check size={13} /> 收藏与表情素材只保存在本项目，不会上传到网络；上限随项目一起校验。
          </div>
        </section>
      )}

      {libTab === 'mine' && (
        <section className="sticker-section stickers-section">
          <div className="section-heading">
            <h3>我的素材</h3>
            <div className="heading-actions">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setShowNewCategory((v) => !v);
                  setRenamingCategory(false);
                }}
                data-testid="new-category-trigger"
              >
                <Plus size={13} /> 新分类
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => fileRef.current?.click()}
                disabled={importing}
                data-testid="sticker-import"
              >
                <Upload size={14} /> {importing ? '导入中…' : '导入表情'}
              </button>
              <input
                ref={fileRef}
                type="file"
                multiple
                accept={IMAGE_RULES.sticker.accept}
                className="file-input-hidden"
                onChange={handleFiles}
                data-testid="sticker-file-input"
                aria-label="导入本地表情文件"
              />
            </div>
          </div>
          <p className="import-hint">支持 PNG / GIF / WebP，单张不超过 {formatBytes(IMAGE_RULES.sticker.maxBytes)}。请使用自绘或已获授权的素材。</p>

          <div className="lib-search">
            <SearchGlyph />
            <input
              type="search"
              className="text-input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索我的贴纸名称或分类…"
              aria-label="搜索我的素材"
              data-testid="sticker-mine-search"
            />
            {query && (
              <button type="button" className="lib-search-clear" onClick={() => setQuery('')} aria-label="清空素材搜索">×</button>
            )}
          </div>

          {showNewCategory && (
            <div className="inline-form">
              <input
                className="text-input"
                value={newCategoryName}
                onChange={(event) => setNewCategoryName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') addCategory();
                  if (event.key === 'Escape') {
                    setShowNewCategory(false);
                    setNewCategoryName('');
                  }
                }}
                placeholder="新分类名称（最多 20 字）"
                maxLength={20}
                aria-label="新分类名称"
                autoFocus
                data-testid="new-category-input"
              />
              <button type="button" className="btn btn-primary btn-sm" onClick={addCategory}>确定</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setShowNewCategory(false); setNewCategoryName(''); }}>取消</button>
            </div>
          )}
          {renamingCategory && currentCategory && (
            <div className="inline-form">
              <input
                className="text-input"
                value={renameDraft}
                onChange={(event) => setRenameDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') saveRenameCategory();
                  if (event.key === 'Escape') setRenamingCategory(false);
                }}
                placeholder="分类名称（最多 20 字）"
                maxLength={20}
                aria-label="重命名当前分类"
                autoFocus
              />
              <button type="button" className="btn btn-primary btn-sm" onClick={saveRenameCategory}>保存</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRenamingCategory(false)}>取消</button>
            </div>
          )}

          <div className="category-chips" role="tablist" aria-label="表情包分类">
            <button type="button" role="tab" aria-selected={activeCategory === 'all'} className={`chip${activeCategory === 'all' ? ' active' : ''}`} onClick={() => setActiveCategory('all')}>
              全部 <em>{project.stickers.length}</em>
            </button>
            <button type="button" role="tab" aria-selected={activeCategory === 'favorites'} className={`chip${activeCategory === 'favorites' ? ' active' : ''}`} onClick={() => setActiveCategory('favorites')}>
              <Heart size={12} filled /> 收藏 <em>{project.stickers.filter((s) => s.favorite).length}</em>
            </button>
            {categories.map((category) => (
              <button
                type="button"
                role="tab"
                aria-selected={activeCategory === category.id}
                className={`chip${activeCategory === category.id ? ' active' : ''}`}
                key={category.id}
                onClick={() => setActiveCategory(category.id)}
              >
                {category.name} <em>{project.stickers.filter((s) => s.categoryId === category.id).length}</em>
              </button>
            ))}
          </div>

          {currentCategory && !renamingCategory && (
            <div className="category-tools">
              <span className="subtle">当前分类：{currentCategory.name}</span>
              <span className="category-tool-buttons">
                <button type="button" className="link-btn" onClick={startRenameCategory}>重命名</button>
                <button
                  type="button"
                  className="link-btn danger"
                  onClick={deleteCategory}
                  disabled={currentCategory.id === DEFAULT_CATEGORY_ID || categories.length <= 1}
                  title={currentCategory.id === DEFAULT_CATEGORY_ID
                    ? '默认分类不能删除，可重命名'
                    : categories.length <= 1 ? '至少保留一个分类' : '删除这个分类'}
                >
                  删除
                </button>
              </span>
            </div>
          )}

          {visibleStickers.length === 0 ? (
            <div className="sticker-empty">
              <div className="sticker-empty-art"><Star size={26} /></div>
              <strong>{query.trim() ? '没有找到匹配的贴纸' : activeCategory === 'favorites' ? '还没有收藏的导入贴纸' : '这个分类还是空的'}</strong>
              <span>{query.trim() ? '换个关键词，或清空搜索查看全部素材。' : activeCategory === 'favorites' ? '点击贴纸卡片右下角的星标即可收藏。' : '点击上方「导入表情」，加入 PNG / GIF / WebP 本地素材。'}</span>
              {query.trim() && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQuery('')}>清空搜索</button>
              )}
            </div>
          ) : (
            <div className={`sticker-grid${dense ? ' is-dense' : ''}`} data-testid="sticker-grid">
              {visibleStickers.map((sticker) => (
                <div className={`sticker-card${sticker.favorite ? ' is-favorite' : ''}`} key={sticker.id} data-testid={`sticker-card-${sticker.id}`}>
                  <button type="button" className="sticker-pick" onClick={() => onPickSticker(sticker)} aria-label={`发送表情 ${sticker.name}`} title={`发送「${sticker.name}」`}>
                    <img src={sticker.dataUrl} alt={sticker.name} draggable={false} />
                  </button>
                  <div className="sticker-name" title={sticker.name}>{sticker.name}</div>
                  <div className="sticker-card-tools">
                    <select
                      className="mini-select"
                      value={sticker.categoryId}
                      onChange={(event) => dispatch({ type: 'sticker/update', id: sticker.id, patch: { categoryId: event.target.value } })}
                      aria-label={`${sticker.name} 的分类`}
                      title="移动到分类"
                    >
                      {categories.map((category) => (
                        <option key={category.id} value={category.id}>{category.name}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className={`icon-btn mini${sticker.favorite ? ' is-active' : ''}`}
                      onClick={() => toggleFavoriteSticker(sticker)}
                      aria-label={`${sticker.favorite ? '取消收藏' : '收藏'}表情 ${sticker.name}`}
                      aria-pressed={sticker.favorite}
                      title={sticker.favorite ? '取消收藏' : '收藏'}
                    >
                      <Star size={13} filled={sticker.favorite} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn mini danger"
                      onClick={() => {
                        if (window.confirm(`从表情库删除「${sticker.name}」？已发送到聊天里的表情不会被删除。`)) {
                          if (!dispatch({ type: 'sticker/delete', id: sticker.id })) return;
                          notify('ok', `已从表情库删除「${sticker.name}」`);
                        }
                      }}
                      aria-label={`删除表情 ${sticker.name}`}
                      title="从表情库删除"
                    >
                      <Trash size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="library-footnote">
            <Check size={13} /> 导入的表情保存在当前项目内（随 .wxchat 一起携带），不会上传到网络。
          </div>
        </section>
      )}
    </div>
  );
}
