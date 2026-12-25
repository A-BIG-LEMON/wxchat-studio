import { useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  WXGF_CATEGORIES,
  WXGF_STATS,
} from '../wxgf/registry';
import { BUILTIN_RANDOM_TEMPLATES } from '../random/engine';
import { createSticker } from '../model/defaults';
import { formatBytes, loadImageElement, projectSerializedBytes, readImageFile } from '../model/files';
import { normalizeProject } from '../model/validation';
import { LIMITS } from '../model/types';
import type {
  AssetLibrary,
  AvatarGender,
  AvatarPool,
  BackgroundPool,
  LibraryImageItem,
  NicknamePool,
  Project,
} from '../model/types';
import type { ProjectAction } from '../model/reducer';
import { Modal } from './Modal';

type MaterialTab = 'emojis' | 'avatars' | 'nicknames' | 'backgrounds' | 'templates';
type Notify = (tone: 'ok' | 'error' | 'info', text: string) => void;

interface Props {
  project: Project;
  dispatch: (action: ProjectAction) => boolean;
  notify: Notify;
  onClose: () => void;
  onOpenRandom: () => void;
}

const TABS: { id: MaterialTab; label: string; icon: string }[] = [
  { id: 'emojis', label: '微信表情', icon: '😊' },
  { id: 'avatars', label: '头像池', icon: '👤' },
  { id: 'nicknames', label: '昵称池', icon: '🏷️' },
  { id: 'backgrounds', label: '背景池', icon: '🖼️' },
  { id: 'templates', label: '场景模板', icon: '🧩' },
];

const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const enc = new TextEncoder();

function normalizeName(value: string, fallback: string): string {
  return value.trim().slice(0, 40) || fallback;
}

function fileFormat(file: File): 'png' | 'jpeg' | 'webp' {
  if (file.type === 'image/png') return 'png';
  if (file.type === 'image/webp') return 'webp';
  if (file.type === 'image/jpeg' || file.type === 'image/jpg') return 'jpeg';
  if (/\.webp$/i.test(file.name)) return 'webp';
  if (/\.png$/i.test(file.name)) return 'png';
  if (/\.jpe?g$/i.test(file.name)) return 'jpeg';
  throw new Error('仅支持 PNG / JPG / JPEG / WebP');
}

function parseNicknames(raw: string): string[] {
  return raw
    .split(/[\n\r,，;；]+/)
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
}

export function MaterialsCenter({ project, dispatch, notify, onClose, onOpenRandom }: Props) {
  const [tab, setTab] = useState<MaterialTab>('emojis');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ url: string; name: string; meta: string } | null>(null);
  const [bulkPool, setBulkPool] = useState<string | null>(null);
  const [bulkText, setBulkText] = useState('');
  const [newNick, setNewNick] = useState<Record<string, string>>({});
  const [dragOver, setDragOver] = useState<string | null>(null);
  const imageInputs = useRef<Record<string, HTMLInputElement | null>>({});
  const stickerInput = useRef<HTMLInputElement>(null);
  const restoreInput = useRef<HTMLInputElement>(null);
  const search = query.trim().toLowerCase();

  const library = project.assetLibrary;
  const totals = useMemo(
    () => ({
      avatars: library.avatarPools.reduce((sum, pool) => sum + pool.items.length, 0),
      nicknames: library.nicknamePools.reduce((sum, pool) => sum + pool.items.length, 0),
      backgrounds: library.backgroundPools.reduce((sum, pool) => sum + pool.items.length, 0),
    }),
    [library],
  );

  const commit = (next: AssetLibrary, message?: string): boolean => {
    try {
      const candidate = normalizeProject({ ...project, assetLibrary: next });
      if (projectSerializedBytes(candidate) > LIMITS.maxProjectBytes) {
        notify('error', `素材库将超过项目 ${Math.round(LIMITS.maxProjectBytes / 1024 / 1024)} MB 上限，请先压缩图片或删减素材`);
        return false;
      }
      const ok = dispatch({ type: 'assetLibrary/set', library: candidate.assetLibrary });
      if (ok && message) notify('ok', message);
      return ok;
    } catch (error) {
      notify('error', `素材修改未应用：${error instanceof Error ? error.message : '数据不合法'}`);
      return false;
    }
  };

  const updateAvatarPool = (poolId: string, patch: Partial<AvatarPool>) => {
    commit({ ...library, avatarPools: library.avatarPools.map((pool) => (pool.id === poolId ? { ...pool, ...patch } : pool)) });
  };
  const updateNicknamePool = (poolId: string, patch: Partial<NicknamePool>) => {
    commit({ ...library, nicknamePools: library.nicknamePools.map((pool) => (pool.id === poolId ? { ...pool, ...patch } : pool)) });
  };
  const updateBackgroundPool = (poolId: string, patch: Partial<BackgroundPool>) => {
    commit({ ...library, backgroundPools: library.backgroundPools.map((pool) => (pool.id === poolId ? { ...pool, ...patch } : pool)) });
  };

  const addAvatarPool = () => {
    if (library.avatarPools.length >= 30) {
      notify('error', '头像池最多 30 个');
      return;
    }
    const pool: AvatarPool = {
      id: newId('ap'),
      name: `自定义头像池 ${library.avatarPools.length + 1}`,
      category: '自定义',
      gender: 'neutral',
      identity: '自定义',
      enabled: true,
      weight: 60,
      items: [],
    };
    commit({ ...library, avatarPools: [...library.avatarPools, pool] }, `已创建头像池「${pool.name}」`);
  };

  const addNicknamePool = () => {
    if (library.nicknamePools.length >= 30) {
      notify('error', '昵称池最多 30 个');
      return;
    }
    const pool: NicknamePool = { id: newId('np'), name: `自定义昵称池 ${library.nicknamePools.length + 1}`, category: '自定义', enabled: true, weight: 60, items: [] };
    commit({ ...library, nicknamePools: [...library.nicknamePools, pool] }, `已创建昵称池「${pool.name}」`);
  };

  const addBackgroundPool = () => {
    if (library.backgroundPools.length >= 20) {
      notify('error', '背景池最多 20 个');
      return;
    }
    const pool: BackgroundPool = { id: newId('bp'), name: `自定义背景池 ${library.backgroundPools.length + 1}`, category: '自定义', enabled: true, weight: 60, items: [] };
    commit({ ...library, backgroundPools: [...library.backgroundPools, pool] }, `已创建背景池「${pool.name}」`);
  };

  const importImages = async (kind: 'avatar' | 'background', poolId: string, files: FileList | File[]) => {
    if (busy) return;
    const list = Array.from(files);
    if (list.length === 0) return;
    setBusy(true);
    const next: AssetLibrary = structuredClone(library);
    const pools = kind === 'avatar' ? next.avatarPools : next.backgroundPools;
    const pool = pools.find((entry) => entry.id === poolId);
    if (!pool) {
      setBusy(false);
      return;
    }
    const used = new Set(pools.flatMap((entry) => entry.items.map((item) => item.id)));
    const added: LibraryImageItem[] = [];
    const errors: string[] = [];
    for (const file of list.slice(0, 60)) {
      if (pool.items.length + added.length >= 500) {
        errors.push(`每个${kind === 'avatar' ? '头像' : '背景'}池最多 500 张`);
        break;
      }
      try {
        const format = fileFormat(file);
        const dataUrl = await readImageFile(file, kind === 'avatar' ? 'avatar' : 'background');
        const image = await loadImageElement(dataUrl);
        if (image.naturalWidth < 1 || image.naturalHeight < 1) throw new Error('图片尺寸无效');
        let id = newId(kind === 'avatar' ? 'ai' : 'bi');
        while (used.has(id)) id = newId(kind === 'avatar' ? 'ai' : 'bi');
        used.add(id);
        added.push({
          id,
          name: (file.name.replace(/\.[^.]+$/, '').trim() || '未命名素材').slice(0, 80),
          dataUrl,
          format,
          width: image.naturalWidth,
          height: image.naturalHeight,
          bytes: Math.max(1, file.size),
        });
      } catch (error) {
        errors.push(`${file.name}：${error instanceof Error ? error.message : '无法读取'}`);
      }
    }
    if (added.length > 0) {
      pool.items.push(...added);
      const ok = commit(next, `已导入 ${added.length} 张图片到「${pool.name}」${errors.length ? `，${errors.length} 张跳过` : ''}`);
      if (!ok && errors.length) notify('error', errors[0]);
      else if (errors.length) notify('info', errors[0]);
    } else if (errors.length > 0) {
      notify('error', errors[0]);
    }
    setBusy(false);
  };

  const removeImage = (kind: 'avatar' | 'background', poolId: string, itemId: string) => {
    const next: AssetLibrary = structuredClone(library);
    const pools: (AvatarPool | BackgroundPool)[] = kind === 'avatar' ? next.avatarPools : next.backgroundPools;
    const pool = pools.find((entry) => entry.id === poolId);
    if (!pool) return;
    pool.items = pool.items.filter((item) => item.id !== itemId);
    commit(next, '已删除素材图片（内置示例不受影响，仅修改当前项目素材库）');
  };

  const removeAvatarPool = (poolId: string) => {
    const pool = library.avatarPools.find((entry) => entry.id === poolId);
    commit({ ...library, avatarPools: library.avatarPools.filter((entry) => entry.id !== poolId) }, `已删除头像池「${pool?.name ?? ''}」，可重新创建；项目不会引用已删除的池`);
  };

  const importNicknames = (poolId: string, raw: string) => {
    const pool = library.nicknamePools.find((entry) => entry.id === poolId);
    if (!pool) return;
    const used = new Set(library.nicknamePools.flatMap((entry) => entry.items.map((item) => item.value)));
    const fresh: { id: string; value: string }[] = [];
    let tooLong = 0;
    for (const value of parseNicknames(raw)) {
      if (value.length > 24) {
        tooLong += 1;
        continue;
      }
      if (used.has(value) || pool.items.length + fresh.length >= 1000) continue;
      used.add(value);
      fresh.push({ id: newId('ni'), value });
    }
    if (fresh.length === 0) {
      notify('info', tooLong > 0 ? '昵称最长 24 个字符；没有可新增的昵称' : '没有新的昵称可导入（自动去重）');
      return;
    }
    updateNicknamePool(poolId, { items: [...pool.items, ...fresh] });
    setBulkText('');
    setBulkPool(null);
    notify('ok', `已向「${pool.name}」新增 ${fresh.length} 条昵称${tooLong ? `，${tooLong} 条超长已跳过` : ''}`);
  };

  const renameNickname = (poolId: string, itemId: string, value: string) => {
    const trimmed = value.slice(0, 24);
    if (!trimmed.trim()) return;
    const nextValue = trimmed.trim();
    const clash = library.nicknamePools.some((pool) => pool.items.some((item) => item.id !== itemId && item.value === nextValue));
    if (clash) {
      notify('error', `昵称「${nextValue}」已存在，已保留原名`);
      return;
    }
    const next: AssetLibrary = structuredClone(library);
    const pool = next.nicknamePools.find((entry) => entry.id === poolId);
    const item = pool?.items.find((entry) => entry.id === itemId);
    if (item) item.value = nextValue;
    dispatch({ type: 'assetLibrary/set', library: next });
    dispatch({
      type: 'randomState/set',
      patch: { recentNicknameValues: project.randomState.recentNicknameValues.map((v) => (v === value ? nextValue : v)) },
    });
  };

  const importCustomStickers = async (files: FileList | File[]) => {
    if (busy) return;
    const list = Array.from(files);
    if (list.length === 0) return;
    setBusy(true);
    const categoryId = project.stickerCategories[0]?.id;
    if (!categoryId) {
      setBusy(false);
      return;
    }
    const fresh = [];
    const errors: string[] = [];
    for (const file of list) {
      try {
        const format = fileFormat(file);
        if (format === 'jpeg') throw new Error('自选表情仅支持 PNG / WebP');
        if (file.type === 'image/gif' && file.size > 5 * 1024 * 1024) throw new Error('GIF 超过 5 MB');
        const dataUrl = await readImageFile(file, 'sticker');
        fresh.push(createSticker((file.name.replace(/\.[^.]+$/, '').trim() || '自选表情').slice(0, 40), dataUrl, format, categoryId));
      } catch (error) {
        errors.push(`${file.name}：${error instanceof Error ? error.message : '无法读取'}`);
      }
    }
    if (fresh.length > 0) {
      const ok = dispatch({ type: 'sticker/addBatch', stickers: fresh });
      if (ok) notify('ok', `已导入 ${fresh.length} 个自选表情${errors.length ? `，${errors.length} 个跳过` : ''}`);
    }
    if (errors.length > 0) notify('error', errors[0]);
    setBusy(false);
  };

  const backupLibrary = () => {
    const payload = JSON.stringify({ format: 'wxchat-assets', version: 1, exportedAt: new Date().toISOString(), assetLibrary: library }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wxchat-assets-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    notify('ok', `已备份素材库：${library.avatarPools.length} 个头像池 / ${totals.avatars} 张头像 / ${totals.nicknames} 条昵称 / ${totals.backgrounds} 张背景`);
  };

  const restoreLibrary = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > LIMITS.maxProjectBytes) throw new Error('备份文件超过项目大小上限');
      const parsed = JSON.parse(await file.text()) as { format?: string; version?: number; assetLibrary?: AssetLibrary };
      if (parsed.format !== 'wxchat-assets' || parsed.version !== 1 || !parsed.assetLibrary) throw new Error('不是受支持的微聊素材备份（wxchat-assets v1）');
      const next = structuredClone(parsed.assetLibrary);
      if (!commit(next, '已从本地备份恢复素材库；聊天消息与用户头像未被替换，如缺失会在下次保存时自动校正引用')) return;
    } catch (error) {
      notify('error', `备份恢复失败：${error instanceof Error ? error.message : '文件无法解析'}`);
    }
  };

  const footer = (
    <div className="mc-footer-row">
      <button className="btn btn-ghost" data-testid="materials-open-random" onClick={onOpenRandom}>🎲 去随机事件中心</button>
      <span className="mc-foot-hint">全部素材仅保存在本项目或本机备份文件中，不上传网络。</span>
      <button className="btn btn-dark" data-testid="materials-close" onClick={onClose}>完成</button>
    </div>
  );

  return (
    <Modal title="素材管理中心" subtitle="微信表情 · 头像池 · 昵称池 · 背景池 · 场景模板" onClose={onClose} width="xl" testId="materials-center" footer={footer}>
      <div className="mc-shell">
        <aside className="mc-tabs" role="tablist" aria-label="素材分类">
          {TABS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={tab === entry.id}
              data-testid={`materials-tab-${entry.id}`}
              className={`mc-tab${tab === entry.id ? ' is-active' : ''}`}
              onClick={() => { setTab(entry.id); setQuery(''); }}
            >
              <span className="mc-tab-icon">{entry.icon}</span>
              <span>{entry.label}</span>
              <b>
                {entry.id === 'emojis' ? WXGF_STATS.uniqueChat : entry.id === 'avatars' ? totals.avatars : entry.id === 'nicknames' ? totals.nicknames : entry.id === 'backgrounds' ? totals.backgrounds : BUILTIN_RANDOM_TEMPLATES.length + project.randomState.templates.length}
              </b>
            </button>
          ))}
          <div className="mc-local-card">
            <b>本地备份</b>
            <p>把头像池、昵称池和背景池打包为 JSON，随时还原。</p>
            <button type="button" className="btn btn-soft btn-xs" data-testid="materials-backup" onClick={backupLibrary}>下载素材备份</button>
            <button type="button" className="btn btn-ghost btn-xs" data-testid="materials-restore" onClick={() => restoreInput.current?.click()}>恢复素材备份</button>
            <input ref={restoreInput} type="file" accept="application/json,.json" data-testid="materials-restore-input" hidden onChange={(event) => void restoreLibrary(event)} />
          </div>
        </aside>
        <section className="mc-body">
          {tab !== 'templates' && (
            <div className="mc-toolbar">
              <input
                className="mc-search"
                data-testid="materials-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={tab === 'emojis' ? '搜索表情名称或分类…' : '搜索素材池、分类或昵称…'}
              />
              {tab === 'avatars' && <button className="btn btn-primary btn-xs" data-testid="add-avatar-pool" onClick={addAvatarPool}>＋ 新建头像池</button>}
              {tab === 'nicknames' && <button className="btn btn-primary btn-xs" data-testid="add-nickname-pool" onClick={addNicknamePool}>＋ 新建昵称池</button>}
              {tab === 'backgrounds' && <button className="btn btn-primary btn-xs" data-testid="add-background-pool" onClick={addBackgroundPool}>＋ 新建背景池</button>}
              {busy && <span className="mc-busy">正在读取本地图片…</span>}
            </div>
          )}

          {tab === 'emojis' && (
            <div className="mc-emoji-pane">
              <div className="mc-stat-row">
                <div className="mc-stat"><span>已接入的全部表情</span><b>{WXGF_STATS.total}</b><small>APK WXGF {WXGF_STATS.apk} · iOS 原版 {WXGF_STATS.ios} · 动画样本 {WXGF_STATS.animated}</small></div>
                <div className="mc-stat"><span>聊天去重清单</span><b>{WXGF_STATS.uniqueChat}</b><small>静态 PNG，全部可点击发送；重复原图仍保留归档</small></div>
                <div className="mc-stat"><span>原创与用户自选</span><b>27 + {project.stickers.length}</b><small>其中收藏 {project.favoriteWxgfEmojis.length} / 最近使用 {project.wxgfRecentIds.length}</small></div>
              </div>
              <h3 className="mc-section-title">表情分类索引 <small>表情面板与聊天共用同一份 WXGF 本地目录</small></h3>
              <div className="mc-cat-grid">
                {WXGF_CATEGORIES.filter((cat) => !search || cat.label.toLowerCase().includes(search) || cat.id.toLowerCase().includes(search)).map((cat) => (
                  <div className="mc-cat" key={cat.id}>
                    <b>{cat.icon} {cat.label}</b>
                    <span>{cat.count} 个表情</span>
                    <small>{cat.id === 'sample' ? '格式管线样本' : cat.id.startsWith('new-') ? '新版彩蛋表情' : '经典基础表情'}</small>
                  </div>
                ))}
              </div>
              <h3 className="mc-section-title">我的自选表情 <small>PNG / GIF / WebP，仅保存在当前项目</small></h3>
              <div className="mc-inline-actions">
                <button className="btn btn-primary btn-xs" data-testid="materials-import-sticker" onClick={() => stickerInput.current?.click()}>批量导入自定义表情</button>
                <input ref={stickerInput} type="file" accept="image/png,image/webp,image/gif" multiple hidden data-testid="materials-sticker-input" onChange={(event) => { const files = Array.from(event.target.files ?? []); event.target.value = ''; if (files.length) void importCustomStickers(files); }} />
                <button className="btn btn-ghost btn-xs" onClick={() => { onClose(); notify('info', '已关闭素材中心；在右侧「表情」标签中可以继续管理自选表情分类'); }}>打开右侧表情管理</button>
              </div>
              {project.stickers.length === 0 ? (
                <div className="mc-empty">还没有自选表情。导入后可以在表情面板的「自选」分类反复使用。</div>
              ) : (
                <div className="mc-mini-grid">
                  {project.stickers.filter((s) => !search || s.name.toLowerCase().includes(search)).map((sticker) => (
                    <div className="mc-mini-card" key={sticker.id}>
                      <img src={sticker.dataUrl} alt={sticker.name} />
                      <span title={sticker.name}>{sticker.name}</span>
                      <div>
                        <button type="button" className="mc-link-btn" onClick={() => setPreview({ url: sticker.dataUrl, name: sticker.name, meta: `自选 ${sticker.format.toUpperCase()} · ${formatBytes(Math.round(sticker.dataUrl.length * 0.75))}` })}>预览</button>
                        <button type="button" className="mc-link-btn danger" data-testid={`delete-sticker-${sticker.id}`} onClick={() => dispatch({ type: 'sticker/delete', id: sticker.id })}>删除</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'avatars' && (
            <div className="mc-pool-list">
              {library.avatarPools.filter((pool) => !search || pool.name.toLowerCase().includes(search) || pool.category.toLowerCase().includes(search) || pool.identity.toLowerCase().includes(search) || pool.items.some((item) => item.name.toLowerCase().includes(search))).map((pool) => (
                <article key={pool.id} className="mc-pool-card" data-testid={`avatar-pool-${pool.id}`}
                  onDragOver={(event) => { event.preventDefault(); setDragOver(`avatar:${pool.id}`); }}
                  onDragLeave={() => setDragOver(null)}
                  onDrop={(event: DragEvent<HTMLElement>) => { event.preventDefault(); setDragOver(null); if (event.dataTransfer.files.length) void importImages('avatar', pool.id, event.dataTransfer.files); }}
                >
                  <header className="mc-pool-head">
                    <div className="mc-pool-title">
                      <input aria-label="头像池名称" data-testid={`avatar-pool-name-${pool.id}`} value={pool.name} maxLength={40} onChange={(event) => updateAvatarPool(pool.id, { name: normalizeName(event.target.value, pool.name) })} />
                      <span className="mc-pool-meta">{pool.items.length} 张头像</span>
                    </div>
                    <label className="mc-check"><input type="checkbox" checked={pool.enabled} onChange={(event) => updateAvatarPool(pool.id, { enabled: event.target.checked })} />启用</label>
                    <label className="mc-weight">权重 <input type="range" min={0} max={100} value={pool.weight} onChange={(event) => updateAvatarPool(pool.id, { weight: Number(event.target.value) })} /><b>{pool.weight}</b></label>
                    <button type="button" className="btn btn-soft btn-xs" disabled={busy} onClick={() => imageInputs.current[`avatar:${pool.id}`]?.click()}>＋ 批量导入</button>
                    <input ref={(el) => { imageInputs.current[`avatar:${pool.id}`] = el; }} type="file" accept="image/png,image/jpeg,image/webp,.jpg,.jpeg" multiple hidden data-testid={`avatar-import-${pool.id}`} onChange={(event) => { const files = Array.from(event.target.files ?? []); event.target.value = ''; if (files.length) void importImages('avatar', pool.id, files); }} />
                    <button type="button" className="btn btn-danger-soft btn-xs" data-testid={`delete-avatar-pool-${pool.id}`} onClick={() => removeAvatarPool(pool.id)}>删除池</button>
                  </header>
                  <div className="mc-pool-fields">
                    <label>分类<input value={pool.category} maxLength={30} onChange={(event) => updateAvatarPool(pool.id, { category: event.target.value || '自定义' })} /></label>
                    <label>性别<select value={pool.gender} onChange={(event) => updateAvatarPool(pool.id, { gender: event.target.value as AvatarGender })}><option value="male">男性</option><option value="female">女性</option><option value="neutral">不限</option></select></label>
                    <label>身份<input value={pool.identity} maxLength={30} onChange={(event) => updateAvatarPool(pool.id, { identity: event.target.value || '自定义' })} /></label>
                  </div>
                  {pool.items.length === 0 ? (
                    <div className={`mc-drop-zone${dragOver === `avatar:${pool.id}` ? ' is-over' : ''}`}>把 PNG / JPG / WebP 拖到这里，或点击「批量导入」；头像单张最大 3 MB。</div>
                  ) : (
                    <div className="mc-img-grid">
                      {pool.items.filter((item) => !search || pool.name.toLowerCase().includes(search) || pool.category.toLowerCase().includes(search) || pool.identity.toLowerCase().includes(search) || item.name.toLowerCase().includes(search)).map((item) => (
                        <figure key={item.id} className="mc-img-card" data-testid={`avatar-item-${item.id}`}>
                          <button type="button" className="mc-img-preview" onClick={() => setPreview({ url: item.dataUrl, name: item.name, meta: `${item.format.toUpperCase()} · ${item.width}×${item.height} · ${formatBytes(item.bytes)}` })}>
                            <img src={item.dataUrl} alt={item.name} loading="lazy" />
                          </button>
                          <figcaption title={item.name}>{item.name}</figcaption>
                          <button type="button" className="mc-img-del" aria-label={`删除 ${item.name}`} data-testid={`delete-avatar-${item.id}`} onClick={() => removeImage('avatar', pool.id, item.id)}>×</button>
                        </figure>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}

          {tab === 'nicknames' && (
            <div className="mc-pool-list">
              {library.nicknamePools.filter((pool) => !search || pool.name.toLowerCase().includes(search) || pool.category.toLowerCase().includes(search) || pool.items.some((item) => item.value.toLowerCase().includes(search))).map((pool) => (
                <article key={pool.id} className="mc-pool-card" data-testid={`nickname-pool-${pool.id}`}>
                  <header className="mc-pool-head">
                    <div className="mc-pool-title">
                      <input aria-label="昵称池名称" data-testid={`nickname-pool-name-${pool.id}`} value={pool.name} maxLength={40} onChange={(event) => updateNicknamePool(pool.id, { name: normalizeName(event.target.value, pool.name) })} />
                      <span className="mc-pool-meta">{pool.items.length} 条昵称</span>
                    </div>
                    <label className="mc-check"><input type="checkbox" checked={pool.enabled} onChange={(event) => updateNicknamePool(pool.id, { enabled: event.target.checked })} />启用</label>
                    <label className="mc-weight">权重 <input type="range" min={0} max={100} value={pool.weight} onChange={(event) => updateNicknamePool(pool.id, { weight: Number(event.target.value) })} /><b>{pool.weight}</b></label>
                    <button type="button" className="btn btn-soft btn-xs" data-testid={`nickname-bulk-toggle-${pool.id}`} onClick={() => { setBulkPool(bulkPool === pool.id ? null : pool.id); setBulkText(''); }}>批量导入</button>
                    <button type="button" className="btn btn-danger-soft btn-xs" data-testid={`delete-nickname-pool-${pool.id}`} onClick={() => commit({ ...library, nicknamePools: library.nicknamePools.filter((entry) => entry.id !== pool.id) }, `已删除昵称池「${pool.name}」`)}>删除池</button>
                  </header>
                  <div className="mc-pool-fields">
                    <label>分类<input value={pool.category} maxLength={30} onChange={(event) => updateNicknamePool(pool.id, { category: event.target.value || '自定义' })} /></label>
                  </div>
                  {bulkPool === pool.id && (
                    <div className="mc-bulk-box">
                      <textarea data-testid={`nickname-bulk-text-${pool.id}`} value={bulkText} onChange={(event) => setBulkText(event.target.value)} placeholder="每行一个昵称，也支持逗号分隔；最长 24 个字符，自动跳过重复项。" rows={3} />
                      <button type="button" className="btn btn-primary btn-xs" data-testid={`nickname-bulk-commit-${pool.id}`} onClick={() => importNicknames(pool.id, bulkText)}>导入昵称</button>
                    </div>
                  )}
                  <div className="mc-nick-add">
                    <input data-testid={`nickname-new-${pool.id}`} value={newNick[pool.id] ?? ''} maxLength={24} placeholder="新增一个昵称…" onChange={(event) => setNewNick({ ...newNick, [pool.id]: event.target.value })} onKeyDown={(event) => { if (event.key === 'Enter') importNicknames(pool.id, newNick[pool.id] ?? ''); }} />
                    <button type="button" className="btn btn-soft btn-xs" data-testid={`nickname-add-${pool.id}`} onClick={() => { importNicknames(pool.id, newNick[pool.id] ?? ''); setNewNick({ ...newNick, [pool.id]: '' }); }}>添加</button>
                  </div>
                  <div className="mc-nick-list">
                    {pool.items.filter((item) => !search || pool.name.toLowerCase().includes(search) || pool.category.toLowerCase().includes(search) || item.value.toLowerCase().includes(search)).map((item) => (
                      <span key={item.id} className="mc-nick-chip" data-testid={`nickname-item-${item.id}`}>
                        <input aria-label="编辑昵称" defaultValue={item.value} maxLength={24} onBlur={(event) => { if (event.target.value.trim() !== item.value) renameNickname(pool.id, item.id, event.target.value); }} onKeyDown={(event) => { if (event.key === 'Enter') (event.target as HTMLInputElement).blur(); }} />
                        <button type="button" aria-label={`删除 ${item.value}`} onClick={() => updateNicknamePool(pool.id, { items: pool.items.filter((entry) => entry.id !== item.id) })}>×</button>
                      </span>
                    ))}
                    {pool.items.length === 0 && <div className="mc-empty">这个昵称池还是空的，手动新增或批量导入吧。</div>}
                  </div>
                </article>
              ))}
            </div>
          )}

          {tab === 'backgrounds' && (
            <div className="mc-pool-list">
              {library.backgroundPools.filter((pool) => !search || pool.name.toLowerCase().includes(search) || pool.category.toLowerCase().includes(search) || pool.items.some((item) => item.name.toLowerCase().includes(search))).map((pool) => (
                <article key={pool.id} className="mc-pool-card" data-testid={`background-pool-${pool.id}`}
                  onDragOver={(event) => { event.preventDefault(); setDragOver(`background:${pool.id}`); }}
                  onDragLeave={() => setDragOver(null)}
                  onDrop={(event: DragEvent<HTMLElement>) => { event.preventDefault(); setDragOver(null); if (event.dataTransfer.files.length) void importImages('background', pool.id, event.dataTransfer.files); }}
                >
                  <header className="mc-pool-head">
                    <div className="mc-pool-title">
                      <input aria-label="背景池名称" data-testid={`background-pool-name-${pool.id}`} value={pool.name} maxLength={40} onChange={(event) => updateBackgroundPool(pool.id, { name: normalizeName(event.target.value, pool.name) })} />
                      <span className="mc-pool-meta">{pool.items.length} 张背景</span>
                    </div>
                    <label className="mc-check"><input type="checkbox" checked={pool.enabled} onChange={(event) => updateBackgroundPool(pool.id, { enabled: event.target.checked })} />启用</label>
                    <label className="mc-weight">权重 <input type="range" min={0} max={100} value={pool.weight} onChange={(event) => updateBackgroundPool(pool.id, { weight: Number(event.target.value) })} /><b>{pool.weight}</b></label>
                    <button type="button" className="btn btn-soft btn-xs" disabled={busy} onClick={() => imageInputs.current[`background:${pool.id}`]?.click()}>＋ 批量导入</button>
                    <input ref={(el) => { imageInputs.current[`background:${pool.id}`] = el; }} type="file" accept="image/png,image/jpeg,image/webp,.jpg,.jpeg" multiple hidden data-testid={`background-import-${pool.id}`} onChange={(event) => { const files = Array.from(event.target.files ?? []); event.target.value = ''; if (files.length) void importImages('background', pool.id, files); }} />
                    <button type="button" className="btn btn-danger-soft btn-xs" data-testid={`delete-background-pool-${pool.id}`} onClick={() => commit({ ...library, backgroundPools: library.backgroundPools.filter((entry) => entry.id !== pool.id) }, `已删除背景池「${pool.name}」`)}>删除池</button>
                  </header>
                  <div className="mc-pool-fields">
                    <label>分类<input value={pool.category} maxLength={30} onChange={(event) => updateBackgroundPool(pool.id, { category: event.target.value || '自定义' })} /></label>
                  </div>
                  {pool.items.length === 0 ? (
                    <div className={`mc-drop-zone${dragOver === `background:${pool.id}` ? ' is-over' : ''}`}>把风景、城市或纯色图片拖到这里，或点击「批量导入」；背景单张最大 8 MB。</div>
                  ) : (
                    <div className="mc-bg-grid">
                      {pool.items.filter((item) => !search || pool.name.toLowerCase().includes(search) || pool.category.toLowerCase().includes(search) || item.name.toLowerCase().includes(search)).map((item) => (
                        <figure key={item.id} className="mc-bg-card" data-testid={`background-item-${item.id}`}>
                          <button type="button" className="mc-bg-preview" onClick={() => setPreview({ url: item.dataUrl, name: item.name, meta: `${item.format.toUpperCase()} · ${item.width}×${item.height} · ${formatBytes(item.bytes)}` })}>
                            <img src={item.dataUrl} alt={item.name} loading="lazy" />
                          </button>
                          <figcaption><span title={item.name}>{item.name}</span><small>{item.width}×{item.height} · {formatBytes(item.bytes)}</small></figcaption>
                          <button type="button" className="mc-img-del" aria-label={`删除 ${item.name}`} data-testid={`delete-background-${item.id}`} onClick={() => removeImage('background', pool.id, item.id)}>×</button>
                        </figure>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}

          {tab === 'templates' && (
            <div className="mc-templates-pane">
              <div className="mc-note">模板只生成人物与聊天环境，不自动编造任何聊天内容。内置模板随应用提供，自定义模板和修改保存在当前项目中。</div>
              <div className="mc-template-grid">
                {BUILTIN_RANDOM_TEMPLATES.map((template) => (
                  <article key={template.id} className="mc-template-card">
                    <span className="mc-badge">内置</span>
                    <h3>{template.name}</h3>
                    <p>{template.description}</p>
                    <small>{template.memberCount} 人 · 身份：{template.identity} · 昵称样式：{template.titlePattern}</small>
                    <button type="button" className="btn btn-soft btn-xs" onClick={onOpenRandom}>去随机中心使用</button>
                  </article>
                ))}
                {project.randomState.templates.map((template) => (
                  <article key={template.id} className="mc-template-card is-custom" data-testid={`material-template-${template.id}`}>
                    <span className="mc-badge custom">自定义</span>
                    <h3>{template.name}</h3>
                    <p>{template.description || '未填写说明'}</p>
                    <small>{template.memberCount} 人 · 身份：{template.identity} · {template.genderBias === 'any' ? '性别不限' : template.genderBias === 'male' ? '偏男性' : '偏女性'}</small>
                    <button type="button" className="btn btn-danger-soft btn-xs" onClick={() => { dispatch({ type: 'randomState/set', patch: { templates: project.randomState.templates.filter((entry) => entry.id !== template.id) } }); notify('info', `已删除自定义模板「${template.name}」`); }}>删除模板</button>
                  </article>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
      {preview && (
        <div className="mc-lightbox" role="dialog" aria-label="素材大图预览" data-testid="material-preview" onClick={() => setPreview(null)}>
          <div className="mc-lightbox-card" onClick={(event) => event.stopPropagation()}>
            <div className="mc-lightbox-head"><div><b>{preview.name}</b><span>{preview.meta}</span></div><button type="button" aria-label="关闭预览" onClick={() => setPreview(null)}>×</button></div>
            <div className="mc-lightbox-img"><img src={preview.url} alt={preview.name} /></div>
          </div>
        </div>
      )}
    </Modal>
  );
}
