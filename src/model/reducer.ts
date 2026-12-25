import {
  DEFAULT_CATEGORY_ID,
  isEmojiCharacter,
  LIMITS,
  MAX_EXPORT_WIDTH,
  MIN_EXPORT_WIDTH,
} from './types';
import type {
  AppearanceConfig,
  AssetLibrary,
  Board,
  ChatConfig,
  ExportRange,
  Message,
  Project,
  RandomLockKey,
  RandomState,
  StatusBarConfig,
  StatusDraft,
  StatusDisplayConfig,
  StatusLocks,
  StatusPreset,
  StatusRandomRules,
  Sticker,
  StickerCategory,
  User,
} from './types';
import { BUILTIN_EMOJI_BY_ID } from '../emoji/registry';
import { WXGF_EMOJI_BY_ID, WXGF_ANIMATED_ASSETS } from '../wxgf/registry';
import { applyRandomOutcome, normalizeSeed, RANDOM_ITEMS, restoreRandomHistory } from '../random/engine';
import type { RandomOutcome } from '../random/engine';

export type ProjectAction =
  | { type: 'chat/set'; patch: Partial<ChatConfig> }
  | { type: 'appearance/set'; patch: Partial<AppearanceConfig> }
  | { type: 'statusDisplay/set'; patch: Partial<StatusDisplayConfig> }
  | { type: 'status/set'; patch: Partial<StatusDraft> }
  | { type: 'status/random'; status: StatusDraft }
  | { type: 'status/randomFields'; fields: Partial<StatusDraft> }
  | { type: 'status/locks/set'; patch: Partial<StatusLocks> }
  | { type: 'status/rules/set'; patch: Partial<StatusRandomRules> }
  | { type: 'status/preset/save'; preset: StatusPreset }
  | { type: 'status/preset/apply'; id: string }
  | { type: 'status/preset/delete'; id: string }
  | { type: 'status/preset/rename'; id: string; name: string }
  | { type: 'exportWidth/set'; width: number }
  | { type: 'user/add'; user: User }
  | { type: 'user/update'; id: string; patch: Partial<Pick<User, 'name' | 'avatar'>> }
  | { type: 'user/delete'; id: string }
  | { type: 'message/add'; message: Message; afterId?: string }
  | { type: 'message/update'; id: string; patch: Record<string, unknown> }
  | { type: 'message/delete'; id: string }
  | { type: 'message/clear' }
  | { type: 'message/restore'; messages: Message[] }
  | { type: 'message/reorder'; id: string; toIndex: number }
  | { type: 'message/duplicate'; id: string; newId: string }
  | { type: 'category/add'; category: StickerCategory }
  | { type: 'category/rename'; id: string; name: string }
  | { type: 'category/delete'; id: string }
  | { type: 'sticker/addBatch'; stickers: Sticker[] }
  | { type: 'sticker/update'; id: string; patch: Partial<Pick<Sticker, 'name' | 'categoryId' | 'favorite'>> }
  | { type: 'sticker/delete'; id: string }
  | { type: 'favoriteEmoji/toggle'; emoji: string }
  | { type: 'favoriteBuiltinEmoji/toggle'; id: string }
  | { type: 'favoriteWxgfEmoji/toggle'; id: string }
  | { type: 'wxgf/recordRecent'; id: string }
  | {
      type: 'wxgf/settings';
      patch: Partial<Pick<Project, 'wxgfStickerSize' | 'wxgfInlineSize' | 'wxgfExportFrame'>>;
    }
  | { type: 'assetLibrary/set'; library: AssetLibrary }
  | { type: 'randomState/set'; patch: Partial<RandomState> }
  | { type: 'random/apply'; outcome: RandomOutcome }
  | { type: 'random/restore'; id: string }
  | { type: 'exportRange/set'; range: ExportRange };

export type BoardAction =
  | ProjectAction
  | { type: 'board/replace'; project: Project }
  | { type: 'board/markSaved'; revision: number; savedAt: string; projectId: string };

/** Returns false when an edit is stale (project switched) or would exceed the project size budget. */
export type AppDispatch = (action: BoardAction) => boolean;

export function isDirty(board: Board): boolean {
  return board.revision !== board.savedRevision;
}

function replaceMessage(project: Project, id: string, transform: (message: Message) => Message): Project {
  let changed = false;
  const messages = project.messages.map((message) => {
    if (message.id !== id) return message;
    const next = transform(message);
    if (next !== message) changed = true;
    return next;
  });
  return changed ? { ...project, messages } : project;
}

function projectReducerInner(project: Project, action: ProjectAction): Project {
  switch (action.type) {
    case 'chat/set':
      return { ...project, chat: { ...project.chat, ...action.patch } };
    case 'appearance/set':
      return { ...project, appearance: { ...project.appearance, ...action.patch } };
    case 'statusDisplay/set': {
      // Display switches only govern visibility. Random/manual status updates never write here.
      const next: StatusDisplayConfig = { ...project.statusDisplay };
      for (const key of [
        'showBattery',
        'showBatteryIcon',
        'showBatteryPercent',
        'showSignal',
        'showNetwork',
        'showTime',
      ] as const) {
        if (action.patch[key] !== undefined) next[key] = Boolean(action.patch[key]);
      }
      return { ...project, statusDisplay: next };
    }
    case 'assetLibrary/set': {
      const library = action.library;
      const rs = project.randomState;
      const validAvatars = new Set(library.avatarPools.map((pool) => pool.id));
      const validNicknames = new Set(library.nicknamePools.map((pool) => pool.id));
      const validBackgrounds = new Set(library.backgroundPools.map((pool) => pool.id));
      const validAvatarItems = new Set(library.avatarPools.flatMap((pool) => pool.items.map((item) => item.id)));
      const validNickValues = new Set(library.nicknamePools.flatMap((pool) => pool.items.map((item) => item.value)));
      const memberAvatarPoolIds: Record<string, string[]> = {};
      for (const [userId, ids] of Object.entries(rs.memberAvatarPoolIds)) {
        const kept = ids.filter((id) => validAvatars.has(id));
        if (kept.length > 0) memberAvatarPoolIds[userId] = kept;
      }
      const nextRandom: RandomState = {
        ...rs,
        targetUserId: rs.targetUserId && project.users.some((user) => user.id === rs.targetUserId) ? rs.targetUserId : null,
        selectedAvatarPoolIds: rs.selectedAvatarPoolIds.filter((id) => validAvatars.has(id)),
        memberAvatarPoolIds,
        selectedNicknamePoolIds: rs.selectedNicknamePoolIds.filter((id) => validNicknames.has(id)),
        selectedBackgroundPoolIds: rs.selectedBackgroundPoolIds.filter((id) => validBackgrounds.has(id)),
        recentAvatarIds: rs.recentAvatarIds.filter((id) => validAvatarItems.has(id)),
        recentNicknameValues: rs.recentNicknameValues.filter((value) => validNickValues.has(value)),
      };
      return { ...project, assetLibrary: library, randomState: nextRandom };
    }
    case 'randomState/set': {
      const current = project.randomState;
      const next: RandomState = { ...current, ...action.patch };
      next.seed = normalizeSeed(next.seed);
      next.locks = { ...current.locks, ...(action.patch.locks ?? {}) };
      const seen = new Set<RandomLockKey>();
      next.enabledItems = (next.enabledItems ?? current.enabledItems).filter(
        (key) => RANDOM_ITEMS.includes(key) && !seen.has(key) && Boolean(seen.add(key)),
      );
      return { ...project, randomState: next };
    }
    case 'random/apply': {
      if (!project.users.some((user) => user.id === action.outcome.targetUserId)) return project;
      return applyRandomOutcome(project, action.outcome);
    }
    case 'random/restore':
      return restoreRandomHistory(project, action.id);
    case 'exportRange/set': {
      const existing = new Set(project.messages.map((message) => message.id));
      const mode = action.range.mode === 'custom' ? 'custom' : 'all';
      const start = mode === 'custom' && action.range.startMessageId && existing.has(action.range.startMessageId)
        ? action.range.startMessageId
        : null;
      const end = mode === 'custom' && action.range.endMessageId && existing.has(action.range.endMessageId)
        ? action.range.endMessageId
        : null;
      if (
        project.exportRange.mode === mode &&
        project.exportRange.startMessageId === start &&
        project.exportRange.endMessageId === end
      ) return project;
      return { ...project, exportRange: { mode, startMessageId: start, endMessageId: end } };
    }
    case 'status/set':
      return {
        ...project,
        statusBar: { ...project.statusBar, ...action.patch, source: 'manual' },
      };
    case 'status/random':
      return {
        ...project,
        // Only the status bar changes. Chat, users and messages stay reference-identical.
        chat: project.chat,
        users: project.users,
        messages: project.messages,
        statusBar: { ...action.status, source: 'random' },
      };
    case 'status/randomFields': {
      const allowed: Partial<StatusDraft> = {};
      const keys: (keyof StatusDraft)[] = [
        'hour',
        'minute',
        'battery',
        'charging',
        'signal',
        'network',
        'wifiBars',
        'muted',
      ];
      for (const key of keys) {
        if (action.fields[key] !== undefined) {
          // Each draft field has its own primitive type; the lookup above keeps copied fields limited to status data.
          (allowed as Record<string, unknown>)[key] = action.fields[key];
        }
      }
      if (Object.keys(allowed).length === 0) return project;
      return {
        ...project,
        statusBar: { ...project.statusBar, ...allowed, source: 'random' },
      };
    }
    case 'status/locks/set': {
      const next: StatusLocks = { ...project.statusLocks };
      if (action.patch.time !== undefined) next.time = action.patch.time;
      if (action.patch.battery !== undefined) next.battery = action.patch.battery;
      if (action.patch.signal !== undefined) next.signal = action.patch.signal;
      if (action.patch.network !== undefined) next.network = action.patch.network;
      return { ...project, statusLocks: next };
    }
    case 'status/rules/set': {
      const next: StatusRandomRules = { ...project.statusRandomRules };
      for (const key of ['time', 'battery', 'charging', 'signal', 'network', 'muted'] as const) {
        if (action.patch[key] !== undefined) next[key] = action.patch[key] as boolean;
      }
      return { ...project, statusRandomRules: next };
    }
    case 'status/preset/save': {
      const index = project.statusPresets.findIndex((preset) => preset.id === action.preset.id);
      if (index < 0 && project.statusPresets.length >= LIMITS.maxStatusPresets) return project;
      const presets =
        index < 0
          ? [...project.statusPresets, action.preset]
          : project.statusPresets.map((preset, i) => (i === index ? action.preset : preset));
      return { ...project, statusPresets: presets };
    }
    case 'status/preset/apply': {
      const preset = project.statusPresets.find((entry) => entry.id === action.id);
      if (!preset) return project;
      return {
        ...project,
        statusBar: { ...project.statusBar, ...preset.status, source: 'manual' },
      };
    }
    case 'status/preset/delete': {
      if (!project.statusPresets.some((entry) => entry.id === action.id)) return project;
      return { ...project, statusPresets: project.statusPresets.filter((entry) => entry.id !== action.id) };
    }
    case 'status/preset/rename': {
      if (!project.statusPresets.some((entry) => entry.id === action.id)) return project;
      return {
        ...project,
        statusPresets: project.statusPresets.map((entry) =>
          entry.id === action.id ? { ...entry, name: action.name } : entry,
        ),
      };
    }
    case 'exportWidth/set': {
      if (!Number.isFinite(action.width)) return project;
      const width = Math.round(Math.min(MAX_EXPORT_WIDTH, Math.max(MIN_EXPORT_WIDTH, action.width)));
      return width === project.exportWidth ? project : { ...project, exportWidth: width };
    }
    case 'user/add': {
      if (project.users.length >= LIMITS.maxUsers) return project;
      if (project.users.some((u) => u.id === action.user.id)) return project;
      // There is always exactly one "me"; added members are always the other side.
      return { ...project, users: [...project.users, { ...action.user, isMe: false }] };
    }
    case 'user/update': {
      if (!project.users.some((u) => u.id === action.id)) return project;
      const allowed: Partial<Pick<User, 'name' | 'avatar'>> = {};
      if (action.patch.name !== undefined) allowed.name = action.patch.name;
      if (action.patch.avatar !== undefined) allowed.avatar = action.patch.avatar;
      const previous = project.users.find((u) => u.id === action.id);
      const nameEdited = action.patch.name !== undefined && action.patch.name !== previous?.name;
      return {
        ...project,
        users: project.users.map((u) => (u.id === action.id ? { ...u, ...allowed, id: u.id, isMe: u.isMe } : u)),
        // A manually typed nickname is protected from later random runs until the user unlocks it.
        randomState: nameEdited
          ? { ...project.randomState, locks: { ...project.randomState.locks, nickname: true } }
          : project.randomState,
      };
    }
    case 'user/delete': {
      const target = project.users.find((u) => u.id === action.id);
      if (!target || target.isMe || project.users.length <= 2) return project;
      const memberAvatarPoolIds = { ...project.randomState.memberAvatarPoolIds };
      delete memberAvatarPoolIds[action.id];
      return {
        ...project,
        users: project.users.filter((u) => u.id !== action.id),
        messages: project.messages.filter((m) => m.kind === 'time' || m.senderId !== action.id),
        randomState: {
          ...project.randomState,
          targetUserId: project.randomState.targetUserId === action.id ? null : project.randomState.targetUserId,
          memberAvatarPoolIds,
        },
      };
    }
    case 'message/add': {
      if (project.messages.length >= LIMITS.maxMessages) return project;
      if (project.messages.some((m) => m.id === action.message.id)) return project;
      if (action.afterId) {
        const index = project.messages.findIndex((m) => m.id === action.afterId);
        if (index >= 0) {
          const messages = [...project.messages];
          messages.splice(index + 1, 0, action.message);
          return { ...project, messages };
        }
      }
      return { ...project, messages: [...project.messages, action.message] };
    }
    case 'message/update':
      return replaceMessage(project, action.id, (message) => {
        const next = {
          ...message,
          ...action.patch,
          id: message.id,
          kind: message.kind,
        } as Message;
        // Replacing a bundled sticker with an uploaded image or a Unicode
        // emoji turns it into an ordinary sticker again.
        if (
          message.kind === 'sticker' &&
          next.kind === 'sticker' &&
          message.stickerId &&
          action.patch.stickerId === undefined &&
          (action.patch.content !== undefined || action.patch.source !== undefined)
        ) {
          delete next.stickerId;
        }
        return next;
      });
    case 'message/delete': {
      if (!project.messages.some((m) => m.id === action.id)) return project;
      return { ...project, messages: project.messages.filter((m) => m.id !== action.id) };
    }
    case 'message/clear': {
      // Only the transcript is cleared. Participants, theme, assets and the rest of the project stay as they are.
      if (project.messages.length === 0) return project;
      return { ...project, messages: [] };
    }
    case 'message/restore': {
      if (!Array.isArray(action.messages)) return project;
      if (action.messages.length === project.messages.length
        && action.messages.every((message, index) => message === project.messages[index])) return project;
      return { ...project, messages: action.messages.slice(0, LIMITS.maxMessages) };
    }
    case 'message/reorder': {
      const from = project.messages.findIndex((m) => m.id === action.id);
      if (from < 0) return project;
      const to = Math.max(0, Math.min(project.messages.length - 1, action.toIndex));
      if (from === to) return project;
      const messages = [...project.messages];
      const [moved] = messages.splice(from, 1);
      messages.splice(to, 0, moved);
      return { ...project, messages };
    }
    case 'message/duplicate': {
      if (project.messages.length >= LIMITS.maxMessages) return project;
      if (project.messages.some((m) => m.id === action.newId)) return project;
      const index = project.messages.findIndex((m) => m.id === action.id);
      if (index < 0) return project;
      const copy = JSON.parse(JSON.stringify(project.messages[index])) as Message;
      copy.id = action.newId;
      const messages = [...project.messages];
      messages.splice(index + 1, 0, copy);
      return { ...project, messages };
    }
    case 'category/add': {
      if (project.stickerCategories.length >= LIMITS.maxStickerCategories) return project;
      if (project.stickerCategories.some((c) => c.id === action.category.id)) return project;
      return { ...project, stickerCategories: [...project.stickerCategories, action.category] };
    }
    case 'category/rename': {
      if (!project.stickerCategories.some((c) => c.id === action.id)) return project;
      return {
        ...project,
        stickerCategories: project.stickerCategories.map((c) =>
          c.id === action.id ? { ...c, name: action.name } : c,
        ),
      };
    }
    case 'category/delete': {
      if (action.id === DEFAULT_CATEGORY_ID || project.stickerCategories.length <= 1) return project;
      const remaining = project.stickerCategories.filter((c) => c.id !== action.id);
      if (remaining.length === project.stickerCategories.length) return project;
      const fallback = remaining.find((c) => c.id === DEFAULT_CATEGORY_ID) ?? remaining[0];
      return {
        ...project,
        stickerCategories: remaining,
        stickers: project.stickers.map((s) => (s.categoryId === action.id ? { ...s, categoryId: fallback.id } : s)),
      };
    }
    case 'sticker/addBatch': {
      const fallback = project.stickerCategories.find((c) => c.id === DEFAULT_CATEGORY_ID) ?? project.stickerCategories[0];
      if (!fallback) return project;
      const categoryIds = new Set(project.stickerCategories.map((c) => c.id));
      const existing = new Set(project.stickers.map((s) => s.id));
      const room = Math.max(0, LIMITS.maxStickers - project.stickers.length);
      const fresh = action.stickers
        .filter((s) => {
          if (!s || typeof s.id !== 'string' || s.id.length === 0 || existing.has(s.id)) return false;
          existing.add(s.id);
          return true;
        })
        .slice(0, room)
        .map((s) => (categoryIds.has(s.categoryId) ? s : { ...s, categoryId: fallback.id }));
      if (fresh.length === 0) return project;
      return { ...project, stickers: [...project.stickers, ...fresh] };
    }
    case 'sticker/update': {
      const old = project.stickers.find((s) => s.id === action.id);
      if (!old) return project;
      const next: Sticker = { ...old };
      if (action.patch.name !== undefined) next.name = action.patch.name;
      if (action.patch.favorite !== undefined) next.favorite = action.patch.favorite;
      if (
        action.patch.categoryId !== undefined &&
        project.stickerCategories.some((c) => c.id === action.patch.categoryId)
      ) {
        next.categoryId = action.patch.categoryId;
      }
      return { ...project, stickers: project.stickers.map((s) => (s.id === action.id ? next : s)) };
    }
    case 'sticker/delete': {
      if (!project.stickers.some((s) => s.id === action.id)) return project;
      return { ...project, stickers: project.stickers.filter((s) => s.id !== action.id) };
    }
    case 'favoriteEmoji/toggle': {
      const emoji = action.emoji.trim();
      if (!isEmojiCharacter(emoji)) return project;
      if (project.favoriteEmojis.includes(emoji)) {
        return { ...project, favoriteEmojis: project.favoriteEmojis.filter((e) => e !== emoji) };
      }
      if (project.favoriteEmojis.length >= LIMITS.maxFavoriteEmojis) return project;
      return { ...project, favoriteEmojis: [...project.favoriteEmojis, emoji] };
    }
    case 'favoriteBuiltinEmoji/toggle': {
      if (!BUILTIN_EMOJI_BY_ID.has(action.id)) return project;
      if (project.favoriteBuiltinEmojis.includes(action.id)) {
        return {
          ...project,
          favoriteBuiltinEmojis: project.favoriteBuiltinEmojis.filter((id) => id !== action.id),
        };
      }
      if (project.favoriteBuiltinEmojis.length >= LIMITS.maxFavoriteEmojis) return project;
      return { ...project, favoriteBuiltinEmojis: [...project.favoriteBuiltinEmojis, action.id] };
    }
    case 'favoriteWxgfEmoji/toggle': {
      if (!WXGF_EMOJI_BY_ID.has(action.id)) return project;
      if (project.favoriteWxgfEmojis.includes(action.id)) {
        return {
          ...project,
          favoriteWxgfEmojis: project.favoriteWxgfEmojis.filter((id) => id !== action.id),
        };
      }
      if (project.favoriteWxgfEmojis.length >= LIMITS.maxFavoriteEmojis) return project;
      return { ...project, favoriteWxgfEmojis: [...project.favoriteWxgfEmojis, action.id] };
    }
    case 'wxgf/recordRecent': {
      if (!WXGF_EMOJI_BY_ID.has(action.id)) return project;
      if (project.wxgfRecentIds[0] === action.id && project.wxgfRecentIds.length <= LIMITS.maxWxgfRecent) return project;
      const next = [action.id, ...project.wxgfRecentIds.filter((id) => id !== action.id)].slice(0, LIMITS.maxWxgfRecent);
      return { ...project, wxgfRecentIds: next };
    }
    case 'wxgf/settings': {
      const maxFrame = Math.max(0, ...WXGF_ANIMATED_ASSETS.map((a) => a.frames.length - 1));
      const clampInt = (value: number | undefined, min: number, max: number, old: number) => {
        if (value === undefined) return old;
        const n = Math.round(Number(value));
        return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : old;
      };
      const wxgfStickerSize = clampInt(
        action.patch.wxgfStickerSize, LIMITS.minWxgfStickerSize, LIMITS.maxWxgfStickerSize, project.wxgfStickerSize,
      );
      const wxgfInlineSize = clampInt(
        action.patch.wxgfInlineSize, LIMITS.minWxgfInlineSize, LIMITS.maxWxgfInlineSize, project.wxgfInlineSize,
      );
      const wxgfExportFrame = clampInt(action.patch.wxgfExportFrame, 0, maxFrame, project.wxgfExportFrame);
      if (
        wxgfStickerSize === project.wxgfStickerSize &&
        wxgfInlineSize === project.wxgfInlineSize &&
        wxgfExportFrame === project.wxgfExportFrame
      ) return project;
      return { ...project, wxgfStickerSize, wxgfInlineSize, wxgfExportFrame };
    }
    default:
      return project;
  }
}

export function projectReducer(project: Project, action: ProjectAction): Project {
  return projectReducerInner(project, action);
}

export function boardReducer(board: Board, action: BoardAction): Board {
  if (action.type === 'board/replace') {
    return { project: action.project, revision: 0, savedRevision: 0 };
  }
  if (action.type === 'board/markSaved') {
    if (action.projectId !== board.project.meta.id) return board;
    const saved = Math.max(board.savedRevision, Math.min(action.revision, board.revision));
    if (board.revision === action.revision) {
      return {
        project: { ...board.project, meta: { ...board.project.meta, updatedAt: action.savedAt } },
        revision: board.revision,
        savedRevision: saved,
      };
    }
    return { ...board, savedRevision: saved };
  }
  const project = projectReducerInner(board.project, action);
  if (project === board.project) return board;
  return { ...board, project, revision: board.revision + 1 };
}
