import type {
  AvatarGender,
  AvatarPool,
  BackgroundPool,
  LibraryImageItem,
  NicknamePool,
  Project,
  RandomAppliedSnapshot,
  RandomHistoryEntry,
  RandomLockKey,
  RandomState,
  RandomTemplate,
  StatusBarConfig,
  StatusDraft,
  User,
} from '../model/types';
import { createBlankProject, createDefaultRandomLocks, createDefaultRandomState, uid } from '../model/defaults';
import { describeStatus, randomStatus, randomStatusWithOptions, statusDraftFromConfig } from '../model/status';

export const RANDOM_ITEMS: RandomLockKey[] = ['avatar', 'nickname', 'identity', 'background', 'status'];
export const RANDOM_ITEM_LABELS: Record<RandomLockKey, string> = {
  avatar: '头像',
  nickname: '昵称',
  identity: '身份',
  background: '背景',
  status: '状态栏',
};

export interface RandomSkip {
  key: RandomLockKey;
  reason: string;
}

export interface RandomOutcome {
  seed: number;
  targetUserId: string;
  userName: string;
  userPatch: Partial<User> | null;
  appearancePatch: { background: string } | null;
  chatPatch: { title: string } | null;
  statusPatch: Partial<StatusBarConfig> | null;
  snapshot: RandomAppliedSnapshot;
  historyEntry: RandomHistoryEntry | null;
  changed: RandomLockKey[];
  skipped: RandomSkip[];
  randomState: RandomState;
}

export interface RandomRequest {
  /** Explicit target; otherwise uses randomState.targetUserId and falls back to the first other member. */
  targetUserId?: string | null;
  /** Explicit item list for single-item buttons; omits the enabledItems filter, locks still apply. */
  items?: RandomLockKey[];
  seed?: number;
  now?: string;
  label?: string;
}

export interface TemplateOutcome {
  project: Project;
  seed: number;
  templateName: string;
  memberNames: string[];
}

export function normalizeSeed(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return (Math.trunc(value) >>> 0);
}

/** Small deterministic PRNG (Mulberry32). Same seed + same pools + same request = same result. */
export function mulberry32(seed: number): () => number {
  let state = normalizeSeed(seed);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fresh 32-bit seed from the local browser CSPRNG (no network). */
export function freshSeed(): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buffer = new Uint32Array(1);
    crypto.getRandomValues(buffer);
    return buffer[0] >>> 0;
  }
  return (Math.floor(Math.random() * 0xffffffff) + 1) >>> 0;
}

function unit(rng: () => number): number {
  return Math.min(0.999999999, Math.max(0, rng()));
}

function pickOne<T>(items: T[], rng: () => number): T | null {
  if (items.length === 0) return null;
  return items[Math.min(items.length - 1, Math.floor(unit(rng) * items.length))];
}

function pickWeighted<T>(items: T[], weight: (item: T) => number, rng: () => number): T | null {
  const eligible = items.filter((item) => weight(item) > 0);
  if (eligible.length === 0) return null;
  const total = eligible.reduce((sum, item) => sum + weight(item), 0);
  let cursor = unit(rng) * total;
  for (const item of eligible) {
    cursor -= weight(item);
    if (cursor < 0) return item;
  }
  return eligible[eligible.length - 1];
}

function isRandomItem(value: string): value is RandomLockKey {
  return (RANDOM_ITEMS as string[]).includes(value);
}

function enabledAvatarPools(project: Project, rs: RandomState, targetId: string): AvatarPool[] {
  const member = rs.memberAvatarPoolIds?.[targetId];
  const sourceIds = Array.isArray(member) && member.length > 0 ? member : rs.selectedAvatarPoolIds;
  const selected = new Set(sourceIds);
  return project.assetLibrary.avatarPools.filter(
    (pool) => selected.has(pool.id) && pool.enabled && pool.weight > 0 && pool.items.length > 0,
  );
}

function filterPoolsForRequest(pools: AvatarPool[], rs: RandomState): AvatarPool[] {
  return pools.filter((pool) => {
    if (rs.avatarGenderFilter !== 'any' && pool.gender !== rs.avatarGenderFilter) return false;
    if (rs.avatarIdentityFilter && rs.avatarIdentityFilter !== 'any' && pool.identity !== rs.avatarIdentityFilter) return false;
    return true;
  });
}

function pickAvatarPool(project: Project, rs: RandomState, targetId: string, rng: () => number): AvatarPool | null {
  const filtered = filterPoolsForRequest(enabledAvatarPools(project, rs, targetId), rs);
  return pickWeighted(filtered, (pool) => pool.weight, rng);
}

function pickNicknamePool(project: Project, rs: RandomState, rng: () => number): NicknamePool | null {
  const selected = new Set(rs.selectedNicknamePoolIds);
  const pools = project.assetLibrary.nicknamePools.filter(
    (pool) => selected.has(pool.id) && pool.enabled && pool.weight > 0 && pool.items.length > 0,
  );
  return pickWeighted(pools, (pool) => pool.weight, rng);
}

function pickBackgroundPool(project: Project, rs: RandomState, rng: () => number): BackgroundPool | null {
  const selected = new Set(rs.selectedBackgroundPoolIds);
  const pools = project.assetLibrary.backgroundPools.filter(
    (pool) => selected.has(pool.id) && pool.enabled && pool.weight > 0 && pool.items.length > 0,
  );
  return pickWeighted(pools, (pool) => pool.weight, rng);
}

function findAvatar(project: Project, avatar: string | null): { pool: AvatarPool; item: LibraryImageItem } | null {
  if (!avatar) return null;
  for (const pool of project.assetLibrary.avatarPools) {
    const item = pool.items.find((entry) => entry.dataUrl === avatar);
    if (item) return { pool, item };
  }
  return null;
}

function findBackground(project: Project, background: string | null): { pool: BackgroundPool; item: LibraryImageItem } | null {
  if (!background) return null;
  for (const pool of project.assetLibrary.backgroundPools) {
    const item = pool.items.find((entry) => entry.dataUrl === background);
    if (item) return { pool, item };
  }
  return null;
}

function clockLabel(status: Pick<StatusDraft, 'hour' | 'minute'>): string {
  return `${String(status.hour).padStart(2, '0')}:${String(status.minute).padStart(2, '0')}`;
}

export function resolveRandomTarget(project: Project, explicit?: string | null): User {
  if (explicit) {
    const chosen = project.users.find((user) => user.id === explicit);
    if (chosen) return chosen;
  }
  const remembered = project.randomState.targetUserId
    ? project.users.find((user) => user.id === project.randomState.targetUserId)
    : null;
  if (remembered) return remembered;
  return project.users.find((user) => !user.isMe) ?? project.users[0];
}

function trimHistory(entries: RandomHistoryEntry[], max = 30): RandomHistoryEntry[] {
  const list = [...entries];
  while (list.length > max) {
    let removeAt = -1;
    for (let index = list.length - 1; index >= 0; index -= 1) {
      if (!list[index].favorite) {
        removeAt = index;
        break;
      }
    }
    list.splice(removeAt === -1 ? list.length - 1 : removeAt, 1);
  }
  return list;
}

export function pushRandomHistory(existing: RandomHistoryEntry[], entry: RandomHistoryEntry): RandomHistoryEntry[] {
  return trimHistory([entry, ...existing.filter((item) => item.id !== entry.id)]);
}

function stableHistoryId(seed: number, targetId: string, now: string): string {
  // Deterministic for the same seed/target/timestamp, while still unique across ordinary clicks.
  let hash = 2166136261;
  const source = `${seed}|${targetId}|${now}`;
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `rh-${seed}-${(hash >>> 0).toString(36)}`;
}

/**
 * Generates a reproducible random combination. Never mutates the project.
 * Locked items, disabled rules, missing pools and filters are reported in `skipped`.
 */
export function createRandomOutcome(project: Project, request: RandomRequest = {}): RandomOutcome {
  const rs = project.randomState;
  const seed = normalizeSeed(request.seed ?? rs.seed);
  const rng = mulberry32(seed);
  const target = resolveRandomTarget(project, request.targetUserId);
  const explicitItems = request.items !== undefined;
  const requested = (explicitItems ? request.items! : rs.enabledItems).filter(isRandomItem);
  const active = new Set(requested);
  const changed: RandomLockKey[] = [];
  const skipped: RandomSkip[] = [];

  const initialAvatar = findAvatar(project, target.avatar);
  let avatarUrl = target.avatar;
  let avatarPoolId: string | null = initialAvatar?.pool.id ?? null;
  let avatarItemId: string | null = initialAvatar?.item.id ?? null;
  let avatarChanged = false;
  let avatarPoolUsed: AvatarPool | null = null;

  if (active.has('avatar')) {
    if (rs.locks.avatar) {
      skipped.push({ key: 'avatar', reason: '头像已锁定' });
    } else {
      const pool = pickAvatarPool(project, rs, target.id, rng);
      if (!pool) {
        skipped.push({ key: 'avatar', reason: '没有符合筛选条件且有素材的已选头像池' });
      } else {
        const recent = new Set(rs.recentAvatarIds);
        let candidates = rs.excludeRecentAvatars ? pool.items.filter((item) => !recent.has(item.id)) : pool.items;
        if (candidates.length === 0) candidates = pool.items;
        // Prefer a visibly different avatar when the pool offers one.
        const different = candidates.filter((item) => item.dataUrl !== avatarUrl);
        const item = pickOne(different.length > 0 ? different : candidates, rng)!;
        avatarChanged = item.dataUrl !== avatarUrl;
        avatarUrl = item.dataUrl;
        avatarPoolId = pool.id;
        avatarItemId = item.id;
        avatarPoolUsed = pool;
        if (avatarChanged) changed.push('avatar');
      }
    }
  }

  let name = target.name;
  let identity = target.identity ?? '朋友';
  let gender: AvatarGender = target.gender ?? avatarPoolUsed?.gender ?? 'neutral';
  if (avatarPoolUsed) gender = avatarPoolUsed.gender;

  if (active.has('identity')) {
    if (rs.locks.identity) {
      skipped.push({ key: 'identity', reason: '身份已锁定' });
    } else {
      let pool: AvatarPool | null = avatarPoolUsed;
      if (!pool) {
        pool = pickAvatarPool(project, rs, target.id, rng);
      }
      if (!pool) {
        skipped.push({ key: 'identity', reason: '没有可用于抽取身份的已选头像池' });
      } else {
        const nextIdentity = pool.identity || '朋友';
        gender = pool.gender;
        if (nextIdentity !== identity) {
          identity = nextIdentity;
          changed.push('identity');
        } else if (target.gender !== gender) {
          changed.push('identity');
        }
      }
    }
  }

  if (active.has('nickname')) {
    if (rs.locks.nickname) {
      skipped.push({ key: 'nickname', reason: '昵称已锁定（手动修改昵称会自动锁定）' });
    } else {
      let chosen: string | null = null;
      let nicknamePools = project.assetLibrary.nicknamePools.filter(
        (pool) => rs.selectedNicknamePoolIds.includes(pool.id) && pool.enabled && pool.weight > 0 && pool.items.length > 0,
      );
      if (nicknamePools.length === 0) {
        skipped.push({ key: 'nickname', reason: '没有符合条件且有昵称的已选昵称池' });
      } else {
        const excluded = new Set(rs.recentNicknameValues);
        const otherNames = new Set(project.users.filter((user) => user.id !== target.id).map((user) => user.name));
        const tryPools = (pools: NicknamePool[], filter: (value: string) => boolean): string | null => {
          let remaining = pools.filter((pool) => pool.items.some((item) => filter(item.value)));
          const pickedPools: NicknamePool[] = [];
          const usedValues = new Set<string>();
          while (remaining.length > 0) {
            const pool = pickWeighted(remaining, (entry) => entry.weight, rng);
            if (!pool) break;
            const item = pickOne(pool.items.filter((entry) => filter(entry.value) && !usedValues.has(entry.value)), rng);
            if (item) return item.value;
            pickedPools.push(pool);
            remaining = remaining.filter((entry) => !pickedPools.includes(entry) && entry.items.some((it) => filter(it.value)));
          }
          return null;
        };
        const pool = pickWeighted(nicknamePools, (entry) => entry.weight, rng);
        // First preference: unused by anyone and outside the recent window.
        for (const attempt of rs.excludeUsedNicknames
          ? [
              (value: string) => value !== name && !excluded.has(value) && !otherNames.has(value),
              (value: string) => value !== name && !otherNames.has(value),
              (value: string) => value !== name,
              () => true,
            ]
          : [(value: string) => value !== name, () => true]) {
          if (pool) {
            const candidate = pickOne(pool.items.filter((item) => attempt(item.value)), rng);
            if (candidate) {
              chosen = candidate.value;
              break;
            }
          }
          chosen = tryPools(nicknamePools, attempt);
          if (chosen) break;
        }
        if (chosen === null) {
          skipped.push({ key: 'nickname', reason: '昵称池中没有可用昵称' });
        } else if (chosen !== name) {
          name = chosen;
          changed.push('nickname');
        }
      }
    }
  }

  const initialBackground = findBackground(project, project.appearance.background);
  let backgroundPoolId: string | null = initialBackground?.pool.id ?? null;
  let backgroundItemId: string | null = initialBackground?.item.id ?? null;
  let backgroundPatch: { background: string } | null = null;
  if (active.has('background')) {
    if (rs.locks.background) {
      skipped.push({ key: 'background', reason: '背景已锁定' });
    } else {
      const pool = pickBackgroundPool(project, rs, rng);
      if (!pool) {
        skipped.push({ key: 'background', reason: '没有符合条件且有素材的已选背景池' });
      } else {
        const different = pool.items.filter((item) => item.dataUrl !== project.appearance.background);
        const item = pickOne(different.length > 0 ? different : pool.items, rng)!;
        backgroundPoolId = pool.id;
        backgroundItemId = item.id;
        if (item.dataUrl !== project.appearance.background) {
          backgroundPatch = { background: item.dataUrl };
          changed.push('background');
        }
      }
    }
  }

  let statusDraft = statusDraftFromConfig(project.statusBar);
  let statusPatch: Partial<StatusBarConfig> | null = null;
  if (active.has('status')) {
    if (rs.locks.status) {
      skipped.push({ key: 'status', reason: '状态栏已锁定' });
    } else {
      const patch = randomStatusWithOptions(statusDraft, project.statusLocks, project.statusRandomRules, rng);
      if (!patch) {
        skipped.push({ key: 'status', reason: '状态栏规则全部关闭或字段均被锁定' });
      } else {
        const nextDraft: StatusDraft = { ...statusDraft, ...patch };
        const differs = (Object.keys(patch) as (keyof StatusDraft)[]).some((key) => patch[key] !== statusDraft[key]);
        statusDraft = nextDraft;
        if (differs) {
          statusPatch = { ...patch, source: 'manual' };
          changed.push('status');
        }
      }
    }
  }

  const directOtherCount = project.users.filter((user) => !user.isMe).length;
  let title = project.chat.title;
  if (changed.includes('nickname') && !target.isMe && directOtherCount === 1) {
    title = name;
  }
  const chatPatch = title !== project.chat.title ? { title } : null;

  const updatedRandomState: RandomState = {
    ...rs,
    seed,
    targetUserId: target.id,
    recentAvatarIds:
      avatarChanged && avatarItemId
        ? [avatarItemId, ...rs.recentAvatarIds.filter((id) => id !== avatarItemId)].slice(0, 30)
        : rs.recentAvatarIds,
    recentNicknameValues:
      changed.includes('nickname')
        ? [name, ...rs.recentNicknameValues.filter((value) => value !== name)].slice(0, 30)
        : rs.recentNicknameValues,
  };

  const snapshot: RandomAppliedSnapshot = {
    targetUserId: target.id,
    userName: name,
    avatarPoolId,
    avatarItemId,
    nickname: name,
    identity,
    gender,
    chatTitle: title,
    backgroundPoolId,
    backgroundItemId,
    status: { ...statusDraft, muted: statusDraft.muted },
  };

  const userPatch: Partial<User> | null =
    name !== target.name ||
    avatarUrl !== target.avatar ||
    identity !== (target.identity ?? '朋友') ||
    gender !== (target.gender ?? 'neutral')
      ? { name, avatar: avatarUrl, identity, gender }
      : null;

  let historyEntry: RandomHistoryEntry | null = null;
  if (changed.length > 0) {
    const label = (request.label ?? `${name}（${identity}）· ${clockLabel(statusDraft)}`).slice(0, 60);
    const createdAt = request.now ?? new Date().toISOString();
    historyEntry = {
      id: stableHistoryId(seed, target.id, createdAt),
      createdAt,
      seed,
      favorite: false,
      label,
      snapshot,
    };
    updatedRandomState.history = pushRandomHistory(rs.history, historyEntry);
  }

  return {
    seed,
    targetUserId: target.id,
    userName: name,
    userPatch,
    appearancePatch: backgroundPatch,
    chatPatch,
    statusPatch,
    snapshot,
    historyEntry,
    changed,
    skipped,
    randomState: updatedRandomState,
  };
}

/** Pure application used by the reducer. Only unlocked/changed values from the outcome are written. */
export function applyRandomOutcome(project: Project, outcome: RandomOutcome): Project {
  if (
    !outcome.userPatch &&
    !outcome.appearancePatch &&
    !outcome.chatPatch &&
    !outcome.statusPatch
  ) return project;
  const users = outcome.userPatch
    ? project.users.map((user) => (user.id === outcome.targetUserId ? { ...user, ...outcome.userPatch } : user))
    : project.users;
  const statusBar = outcome.statusPatch ? { ...project.statusBar, ...outcome.statusPatch } : project.statusBar;
  return {
    ...project,
    users,
    appearance: outcome.appearancePatch
      ? { ...project.appearance, background: outcome.appearancePatch.background }
      : project.appearance,
    chat: outcome.chatPatch ? { ...project.chat, title: outcome.chatPatch.title } : project.chat,
    statusBar,
    randomState: outcome.randomState,
  };
}

export const BUILTIN_RANDOM_TEMPLATES: RandomTemplate[] = [
  {
    id: 'tpl-friends', name: '普通朋友', description: '轻松日常的两人聊天环境', memberCount: 2, identity: '朋友', genderBias: 'any',
    avatarPoolIds: ['pool_men', 'pool_women', 'pool_students'], nicknamePoolIds: ['nick_net', 'nick_student', 'nick_men', 'nick_women'],
    backgroundPoolIds: ['bg_wechat', 'bg_cute', 'bg_scenery'], titlePattern: '{name}', builtin: true,
  },
  {
    id: 'tpl-couple', name: '情侣', description: '两个人的甜蜜日常', memberCount: 2, identity: '恋人', genderBias: 'any',
    avatarPoolIds: ['pool_men', 'pool_women'], nicknamePoolIds: ['nick_net', 'nick_english', 'nick_women', 'nick_men'],
    backgroundPoolIds: ['bg_cute', 'bg_scenery'], titlePattern: '{name} ❤', builtin: true,
  },
  {
    id: 'tpl-classmates', name: '同学', description: '热闹的学生群聊', memberCount: 4, identity: '同学', genderBias: 'any',
    avatarPoolIds: ['pool_students', 'pool_men', 'pool_women'], nicknamePoolIds: ['nick_student', 'nick_net', 'nick_men', 'nick_women'],
    backgroundPoolIds: ['bg_scenery', 'bg_wechat', 'bg_cute'], titlePattern: '{name}的同学们', builtin: true,
  },
  {
    id: 'tpl-colleagues', name: '同事', description: '简洁的工作沟通群', memberCount: 3, identity: '同事', genderBias: 'any',
    avatarPoolIds: ['pool_business', 'pool_men', 'pool_women'], nicknamePoolIds: ['nick_business', 'nick_net', 'nick_men', 'nick_women'],
    backgroundPoolIds: ['bg_city', 'bg_wechat'], titlePattern: '{identity}工作群', builtin: true,
  },
  {
    id: 'tpl-business', name: '商务沟通', description: '商务人士头像与昵称组合', memberCount: 3, identity: '客户', genderBias: 'any',
    avatarPoolIds: ['pool_business', 'pool_women', 'pool_men'], nicknamePoolIds: ['nick_business'],
    backgroundPoolIds: ['bg_dark', 'bg_wechat'], titlePattern: '{name} · 项目沟通', builtin: true,
  },
  {
    id: 'tpl-family', name: '家庭群聊', description: '长辈与家人组成的家庭群', memberCount: 4, identity: '家人', genderBias: 'any',
    avatarPoolIds: ['pool_elders', 'pool_men', 'pool_women'], nicknamePoolIds: ['nick_elders', 'nick_net', 'nick_men', 'nick_women'],
    backgroundPoolIds: ['bg_wechat', 'bg_scenery', 'bg_cute'], titlePattern: '相亲相爱一家人', builtin: true,
  },
  {
    id: 'tpl-roommates', name: '室友', description: '年轻人的合租日常', memberCount: 3, identity: '室友', genderBias: 'any',
    avatarPoolIds: ['pool_students', 'pool_men', 'pool_women'], nicknamePoolIds: ['nick_student', 'nick_net', 'nick_english'],
    backgroundPoolIds: ['bg_cute', 'bg_wechat', 'bg_scenery'], titlePattern: '{name}的室友群', builtin: true,
  },
  {
    id: 'tpl-gaming', name: '游戏好友', description: '一起开黑的队友群', memberCount: 4, identity: '队友', genderBias: 'any',
    avatarPoolIds: ['pool_students', 'pool_men', 'pool_women'], nicknamePoolIds: ['nick_net', 'nick_english'],
    backgroundPoolIds: ['bg_dark', 'bg_city', 'bg_scenery'], titlePattern: '开黑小分队', builtin: true,
  },
  {
    id: 'tpl-strangers', name: '陌生人', description: '初次添加的简洁对话', memberCount: 2, identity: '朋友', genderBias: 'any',
    avatarPoolIds: ['pool_men', 'pool_women', 'pool_business'], nicknamePoolIds: ['nick_net', 'nick_english', 'nick_business'],
    backgroundPoolIds: ['bg_wechat', 'bg_dark'], titlePattern: '{name}', builtin: true,
  },
];

export function allRandomTemplates(project: Project): RandomTemplate[] {
  return [...BUILTIN_RANDOM_TEMPLATES, ...project.randomState.templates];
}

export function findRandomTemplate(project: Project, id: string): RandomTemplate | null {
  return allRandomTemplates(project).find((template) => template.id === id) ?? null;
}

/**
 * Builds a fresh, empty chat environment from a template (no fabricated messages).
 * Existing projects and materials are not edited in place; the caller replaces the board.
 */
export function createTemplateProject(project: Project, template: RandomTemplate, seedInput?: number, now = new Date().toISOString()): TemplateOutcome {
  const seed = normalizeSeed(seedInput ?? project.randomState.seed);
  const rng = mulberry32(seed);
  const base = createBlankProject();
  const library = project.assetLibrary;
  const selfSource = project.users.find((user) => user.isMe);
  const self: User = {
    id: 'u_me',
    name: selfSource?.name || '我',
    avatar: selfSource?.avatar ?? null,
    isMe: true,
    identity: '自己',
    gender: selfSource?.gender ?? 'neutral',
  };
  const count = Math.max(2, Math.min(12, Math.trunc(template.memberCount) || 2));
  const wantedAvatar = new Set(template.avatarPoolIds);
  const wantedNicks = new Set(template.nicknamePoolIds);
  const wantedBgs = new Set(template.backgroundPoolIds);
  let avatarPools = library.avatarPools.filter((pool) => wantedAvatar.has(pool.id) && pool.enabled && pool.items.length > 0);
  if (template.genderBias !== 'any') {
    const biased = avatarPools.filter((pool) => pool.gender === template.genderBias);
    if (biased.length > 0) avatarPools = biased;
  }
  if (avatarPools.length === 0) avatarPools = library.avatarPools.filter((pool) => pool.enabled && pool.items.length > 0);
  let nickPools = library.nicknamePools.filter((pool) => wantedNicks.has(pool.id) && pool.enabled && pool.items.length > 0);
  if (nickPools.length === 0) nickPools = library.nicknamePools.filter((pool) => pool.enabled && pool.items.length > 0);
  let bgPools = library.backgroundPools.filter((pool) => wantedBgs.has(pool.id) && pool.enabled && pool.items.length > 0);
  if (bgPools.length === 0) bgPools = library.backgroundPools.filter((pool) => pool.enabled && pool.items.length > 0);

  const usedNames = new Set<string>([self.name]);
  const users: User[] = [self];
  const memberNames: string[] = [];
  let firstAvatar: { pool: AvatarPool; item: LibraryImageItem } | null = null;
  for (let index = 0; index < count - 1; index += 1) {
    const pool = pickWeighted(avatarPools, (entry) => Math.max(0.01, entry.weight), rng);
    const item = pool ? pickOne(pool.items, rng) : null;
    let name: string | null = null;
    const tryPools = (pools: NicknamePool[], filter: (value: string) => boolean): string | null => {
      const remaining = pools.filter((entry) => entry.items.some((candidate) => filter(candidate.value)));
      const localPools: NicknamePool[] = [];
      for (let attempt = 0; attempt < remaining.length; attempt += 1) {
        const chosenPool = pickWeighted(remaining.filter((entry) => !localPools.includes(entry)), (entry) => Math.max(0.01, entry.weight), rng);
        if (!chosenPool) break;
        const candidate = pickOne(chosenPool.items.filter((entry) => filter(entry.value)), rng);
        if (candidate) return candidate.value;
        localPools.push(chosenPool);
      }
      return null;
    };
    name = tryPools(nickPools, (value) => !usedNames.has(value));
    if (!name) name = tryPools(nickPools, () => true);
    if (!name) name = `成员 ${index + 1}`;
    if (usedNames.has(name)) name = `${name}${index + 1}`;
    usedNames.add(name);
    memberNames.push(name);
    if (index === 0 && pool && item) firstAvatar = { pool, item };
    users.push({
      id: `u_tpl_${index + 1}`,
      name,
      avatar: item?.dataUrl ?? null,
      isMe: false,
      identity: template.identity || '朋友',
      gender: pool?.gender ?? 'neutral',
    });
  }

  const first = memberNames[0] ?? '聊天';
  const title = (template.titlePattern || '{name}')
    .replaceAll('{name}', first)
    .replaceAll('{identity}', template.identity || '朋友')
    .replaceAll('{n}', String(count))
    .trim()
    .slice(0, 40) || first;

  const bgPool = pickWeighted(bgPools, (entry) => Math.max(0.01, entry.weight), rng);
  const bgItem = bgPool ? pickOne(bgPool.items, rng) : null;
  const status = randomStatus(rng);
  const randomState = createDefaultRandomState(library, 'u_tpl_1');
  randomState.seed = seed;
  randomState.fixedSeed = Boolean(project.randomState.fixedSeed);
  randomState.selectedAvatarPoolIds = avatarPools.map((pool) => pool.id);
  randomState.selectedNicknamePoolIds = nickPools.map((pool) => pool.id);
  randomState.selectedBackgroundPoolIds = bgPools.map((pool) => pool.id);
  randomState.templates = project.randomState.templates;
  randomState.history = [{
    id: uid('rh'),
    createdAt: now,
    seed,
    favorite: false,
    label: `模板 · ${template.name}`,
    snapshot: {
      targetUserId: 'u_tpl_1',
      userName: memberNames[0] ?? title,
      avatarPoolId: firstAvatar?.pool.id ?? null,
      avatarItemId: firstAvatar?.item.id ?? null,
      nickname: memberNames[0] ?? title,
      identity: template.identity || '朋友',
      gender: firstAvatar?.pool.gender ?? 'neutral',
      chatTitle: title,
      backgroundPoolId: bgPool?.id ?? null,
      backgroundItemId: bgItem?.id ?? null,
      status,
    },
  }];

  const next: Project = {
    ...base,
    meta: { id: uid('p'), name: `${template.name} · 随机场景`, createdAt: now, updatedAt: now },
    chat: { ...base.chat, title, inputMode: 'text', inputText: '', unreadCount: 0 },
    appearance: { ...base.appearance, background: bgItem?.dataUrl ?? null },
    statusBar: { ...status, source: 'manual' },
    statusDisplay: { showBattery: true, showBatteryIcon: true, showBatteryPercent: true, showSignal: true, showNetwork: true, showTime: true },
    statusLocks: { time: false, battery: false, signal: false, network: false },
    statusRandomRules: { time: true, battery: true, charging: true, signal: true, network: true, muted: true },
    statusPresets: [],
    users,
    messages: [],
    stickerCategories: project.stickerCategories,
    stickers: project.stickers,
    favoriteEmojis: project.favoriteEmojis,
    favoriteBuiltinEmojis: project.favoriteBuiltinEmojis,
    favoriteWxgfEmojis: project.favoriteWxgfEmojis,
    wxgfRecentIds: project.wxgfRecentIds,
    wxgfStickerSize: project.wxgfStickerSize,
    wxgfInlineSize: project.wxgfInlineSize,
    wxgfExportFrame: project.wxgfExportFrame,
    assetLibrary: library,
    randomState,
    exportRange: { mode: 'all', startMessageId: null, endMessageId: null },
    exportWidth: project.exportWidth,
  };
  return { project: next, seed, templateName: template.name, memberNames };
}

/** Restores the person, wallpaper and status of a history snapshot. Display flags are left untouched. */
export function restoreRandomHistory(project: Project, entryId: string): Project {
  const entry = project.randomState.history.find((item) => item.id === entryId);
  if (!entry) return project;
  const snapshot = entry.snapshot;
  const target = project.users.find((user) => user.id === snapshot.targetUserId);
  if (!target) return project;
  const avatarItem = snapshot.avatarPoolId && snapshot.avatarItemId
    ? project.assetLibrary.avatarPools.find((pool) => pool.id === snapshot.avatarPoolId)?.items.find((item) => item.id === snapshot.avatarItemId)
    : null;
  const backgroundItem = snapshot.backgroundPoolId && snapshot.backgroundItemId
    ? project.assetLibrary.backgroundPools.find((pool) => pool.id === snapshot.backgroundPoolId)?.items.find((item) => item.id === snapshot.backgroundItemId)
    : null;
  const restoredUser: User = {
    ...target,
    name: snapshot.nickname,
    identity: snapshot.identity,
    gender: snapshot.gender,
    ...(avatarItem ? { avatar: avatarItem.dataUrl } : {}),
  };
  const directOtherCount = project.users.filter((user) => !user.isMe).length;
  const title = !target.isMe && directOtherCount === 1 && snapshot.chatTitle ? snapshot.chatTitle : project.chat.title;
  return {
    ...project,
    users: project.users.map((user) => (user.id === target.id ? restoredUser : user)),
    chat: { ...project.chat, title },
    appearance: backgroundItem ? { ...project.appearance, background: backgroundItem.dataUrl } : project.appearance,
    statusBar: { ...project.statusBar, ...snapshot.status, source: 'manual' },
    randomState: { ...project.randomState, seed: entry.seed, targetUserId: target.id },
  };
}

/** A convenient description for notifications. */
export function describeRandomOutcome(outcome: RandomOutcome): string {
  const names = outcome.changed.map((key) => RANDOM_ITEM_LABELS[key]).join('、');
  return names ? `已更新：${names}` : '本次没有可更改的项目';
}

export function describeSnapshot(snapshot: RandomAppliedSnapshot): string {
  return `${snapshot.userName} · ${describeStatus(snapshot.status)}`;
}
