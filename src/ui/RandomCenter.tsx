import { useMemo, useState } from 'react';
import { Modal } from './Modal';
import {
  allRandomTemplates,
  createRandomOutcome,
  createTemplateProject,
  describeRandomOutcome,
  describeSnapshot,
  freshSeed,
  normalizeSeed,
  RANDOM_ITEM_LABELS,
  RANDOM_ITEMS,
  resolveRandomTarget,
} from '../random/engine';
import { BUILTIN_RANDOM_TEMPLATES } from '../random/engine';
import { WXGF_STATS } from '../wxgf/registry';
import type { AvatarGender, Project, RandomLockKey, RandomState, RandomTemplate, User } from '../model/types';
import type { AppDispatch } from '../model/reducer';

type RandomTab = 'roll' | 'templates' | 'history';
type Notify = (tone: 'ok' | 'error' | 'info', text: string) => void;

interface Props {
  project: Project;
  dispatch: AppDispatch;
  notify: Notify;
  onClose: () => void;
  onOpenMaterials: () => void;
}

const ITEM_ICONS: Record<RandomLockKey, string> = {
  avatar: '👤',
  nickname: '🏷️',
  identity: '🪪',
  background: '🖼️',
  status: '📶',
};

const ITEM_HINTS: Record<RandomLockKey, string> = {
  avatar: '从选中的头像池抽取并应用到当前聊天对象',
  nickname: '从选中的昵称池抽取，排除已使用与最近使用项',
  identity: '为对方生成身份与职业描述',
  background: '从选中的背景池抽取并应用到聊天背景',
  status: '随机时间、电量、信号、网络、充电与静音；显隐开关保持不变',
};

const TEMPLATE_BLANK = {
  name: '',
  description: '',
  memberCount: 2,
  identity: '朋友',
  genderBias: 'any' as 'any' | 'male' | 'female',
  titlePattern: '{name}',
  avatarPoolIds: [] as string[],
  nicknamePoolIds: [] as string[],
  backgroundPoolIds: [] as string[],
};

function localTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('zh-CN', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function WeightBar({ pools }: { pools: { id: string; name: string; weight: number }[] }) {
  const total = pools.reduce((sum, pool) => sum + Math.max(0, pool.weight), 0);
  if (pools.length === 0) return <div className="rc-weight-empty">尚未选择素材池</div>;
  if (total <= 0) return <div className="rc-weight-empty">选中的素材池权重均为 0，随机时将均匀抽取</div>;
  const colors = ['#07c160', '#4a90e2', '#f2a93b', '#9b6be8', '#e86f99', '#38b2ac', '#64748b', '#e87a5d'];
  return (
    <div className="rc-weight-wrap">
      <div className="rc-weight-bar">
        {pools.map((pool, index) => (
          <span key={pool.id} style={{ width: `${(Math.max(0, pool.weight) / total) * 100}%`, background: colors[index % colors.length] }} title={`${pool.name} ${pool.weight}`} />
        ))}
      </div>
      <div className="rc-weight-legend">
        {pools.map((pool, index) => (
          <span key={pool.id}><i style={{ background: colors[index % colors.length] }} />{pool.name} <b>{Math.round((Math.max(0, pool.weight) / total) * 100)}%</b></span>
        ))}
      </div>
    </div>
  );
}

function TargetBadge({ user }: { user: User }) {
  return (
    <span className="rc-target-badge">
      {user.avatar
        ? user.avatar.startsWith('data:')
          ? <img src={user.avatar} alt="" />
          : <span className="rc-avatar-letter" data-avatar-kind={user.avatar}>{user.name.slice(0, 1)}</span>
        : <span className="rc-avatar-letter">{user.name.slice(0, 1)}</span>}
      <span><b>{user.name}</b><small>{user.identity || (user.isMe ? '我' : '聊天对象')}</small></span>
    </span>
  );
}

export function RandomCenter({ project, dispatch, notify, onClose, onOpenMaterials }: Props) {
  const [tab, setTab] = useState<RandomTab>('roll');
  const [seedDraft, setSeedDraft] = useState(String(project.randomState.seed));
  const [targetId, setTargetId] = useState<string>(() => resolveRandomTarget(project, project.randomState.targetUserId).id);
  const [form, setForm] = useState({ ...TEMPLATE_BLANK });
  const rs = project.randomState;
  const library = project.assetLibrary;
  const target = resolveRandomTarget(project, targetId);
  const otherUsers = project.users.filter((user) => !user.isMe);
  const identities = Array.from(new Set(library.avatarPools.map((pool) => pool.identity).filter(Boolean)));
  const templates = allRandomTemplates(project);
  const enabledItemList = rs.enabledItems ?? [...RANDOM_ITEMS];

  const patchState = (patch: Partial<RandomState>, message?: string): boolean => {
    const ok = dispatch({ type: 'randomState/set', patch });
    if (ok && message) notify('ok', message);
    return ok;
  };

  const togglePool = (key: 'selectedAvatarPoolIds' | 'selectedNicknamePoolIds' | 'selectedBackgroundPoolIds', id: string) => {
    const current = rs[key];
    patchState({ [key]: current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id] } as Partial<RandomState>);
  };

  const toggleItem = (key: RandomLockKey) => {
    const current = rs.enabledItems ?? [...RANDOM_ITEMS];
    patchState({ enabledItems: current.includes(key) ? current.filter((entry) => entry !== key) : [...current, key] });
  };

  const validateSeed = (): number => {
    const raw = seedDraft.trim();
    if (!/^\d{1,10}$/.test(raw)) {
      notify('error', '随机种子应为 0–4294967295 的整数');
      return NaN;
    }
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value < 0 || value > 4_294_967_295) {
      notify('error', '随机种子应为 0–4294967295 的整数');
      return NaN;
    }
    return value;
  };

  const applySeed = () => {
    const seed = validateSeed();
    if (Number.isNaN(seed)) return;
    if (patchState({ seed }, `已设定随机种子 ${seed}${rs.fixedSeed ? '（固定种子已开启）' : ''}`)) setSeedDraft(String(seed));
  };

  const draw = (items?: RandomLockKey[]) => {
    const seedInput = seedDraft.trim() === '' ? rs.seed : validateSeed();
    if (Number.isNaN(seedInput)) return;
    if (items && items.length === 1 && rs.locks[items[0]]) {
      notify('info', `${RANDOM_ITEM_LABELS[items[0]]}已锁定，先解锁后再随机`);
      return;
    }
    if (!items && enabledItemList.length === 0) {
      notify('error', '请至少勾选一个参与随机的项目');
      return;
    }
    const outcome = createRandomOutcome(project, {
      targetUserId: targetId,
      seed: seedInput,
      items,
      now: new Date().toISOString(),
    });
    const skippedByLock = outcome.skipped.filter((entry) => entry.reason.includes('锁定'));
    if (outcome.changed.length === 0) {
      notify('info', skippedByLock.length ? `没有改动：${skippedByLock.map((entry) => RANDOM_ITEM_LABELS[entry.key]).join('、')}已锁定` : `${outcome.skipped[0]?.reason ?? '没有可用的随机条件'}`);
      return;
    }
    const ok = dispatch({ type: 'random/apply', outcome });
    if (!ok) {
      notify('error', '随机结果未能应用：请检查项目大小或当前项目状态');
      return;
    }
    if (!rs.fixedSeed) {
      const nextSeed = Math.floor(Math.random() * 4_294_967_296) >>> 0;
      setSeedDraft(String(nextSeed));
      dispatch({ type: 'randomState/set', patch: { seed: nextSeed } });
      notify('ok', `${describeRandomOutcome(outcome)} · 下次种子 ${nextSeed}`);
    } else {
      setSeedDraft(String(seedInput));
      notify('ok', `${describeRandomOutcome(outcome)} · 固定种子 ${seedInput} 可复现`);
    }
  };

  const rollFreshSeed = () => {
    const next = freshSeed();
    setSeedDraft(String(next));
    patchState({ seed: next }, `已生成新种子 ${next}`);
  };

  const useTemplate = (template: RandomTemplate) => {
    const seed = validateSeed();
    if (Number.isNaN(seed)) return;
    try {
      const result = createTemplateProject(project, template, seed, new Date().toISOString());
      const ok = dispatch({ type: 'board/replace', project: result.project });
      if (!ok) {
        notify('error', '模板场景未能应用：项目超出大小限制或状态已变化');
        return;
      }
      notify('ok', `已应用「${template.name}」：${result.memberNames.length} 位成员、空白对话环境，种子 ${result.seed}；模板不会编造聊天内容`);
      setTab('roll');
    } catch (error) {
      notify('error', error instanceof Error ? error.message : '模板应用失败');
    }
  };

  const saveTemplate = () => {
    const name = form.name.trim();
    if (!name) {
      notify('error', '请填写模板名称');
      return;
    }
    if (name.length > 24) {
      notify('error', '模板名称最长 24 个字符');
      return;
    }
    if (templates.some((entry) => entry.name === name)) {
      notify('error', `模板「${name}」已存在，请换一个名称`);
      return;
    }
    if (rs.templates.length >= 24) {
      notify('error', '自定义模板最多 24 个，请先删除不用的模板');
      return;
    }
    const template: RandomTemplate = {
      id: `tpl-custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      description: form.description.trim().slice(0, 100),
      memberCount: Math.max(2, Math.min(12, Math.round(form.memberCount || 2))),
      identity: form.identity.trim().slice(0, 30) || '朋友',
      genderBias: form.genderBias,
      avatarPoolIds: [...form.avatarPoolIds],
      nicknamePoolIds: [...form.nicknamePoolIds],
      backgroundPoolIds: [...form.backgroundPoolIds],
      titlePattern: form.titlePattern.trim().slice(0, 40) || '{name}',
      builtin: false,
    };
    if (patchState({ templates: [...rs.templates, template] }, `已保存自定义模板「${template.name}」`)) setForm({ ...TEMPLATE_BLANK });
  };

  const deleteTemplate = (template: RandomTemplate) => {
    if (template.builtin) {
      notify('info', '内置模板不可删除，可以直接使用');
      return;
    }
    patchState({ templates: rs.templates.filter((entry) => entry.id !== template.id) }, `已删除自定义模板「${template.name}」`);
  };

  const selectedForWeights = useMemo(
    () => ({
      avatars: library.avatarPools.filter((pool) => pool.enabled && rs.selectedAvatarPoolIds.includes(pool.id)),
      nicknames: library.nicknamePools.filter((pool) => pool.enabled && rs.selectedNicknamePoolIds.includes(pool.id)),
      backgrounds: library.backgroundPools.filter((pool) => pool.enabled && rs.selectedBackgroundPoolIds.includes(pool.id)),
    }),
    [library, rs.selectedAvatarPoolIds, rs.selectedNicknamePoolIds, rs.selectedBackgroundPoolIds],
  );

  const footer = (
    <div className="rc-footer-row">
      <button type="button" className="btn btn-ghost" onClick={onOpenMaterials}>📚 打开素材管理中心</button>
      <span className="rc-foot-hint">同一种子 + 相同素材库版本 = 相同随机结果；结果仅在点击随机后写入项目。</span>
      <button type="button" className="btn btn-dark" data-testid="random-close" onClick={onClose}>完成</button>
    </div>
  );

  return (
    <Modal title="随机事件中心" subtitle="随机人物 · 状态栏 · 背景 · 权重 · 锁定 · 历史 · 种子 · 场景模板" onClose={onClose} width="xl" testId="random-center" footer={footer}>
      <div className="rc-shell">
        <div className="rc-topbar">
          <button type="button" className={`rc-tab${tab === 'roll' ? ' is-active' : ''}`} data-testid="random-tab-roll" onClick={() => setTab('roll')}>🎲 随机工作台</button>
          <button type="button" className={`rc-tab${tab === 'templates' ? ' is-active' : ''}`} data-testid="random-tab-templates" onClick={() => setTab('templates')}>🧩 场景模板 <b>{templates.length}</b></button>
          <button type="button" className={`rc-tab${tab === 'history' ? ' is-active' : ''}`} data-testid="random-tab-history" onClick={() => setTab('history')}>🕘 历史记录 <b>{rs.history.length}</b></button>
        </div>

        {tab === 'roll' && (
          <div className="rc-roll">
            <section className="rc-card rc-seed-card">
              <div className="rc-card-head"><h3>随机目标</h3><small>头像 / 昵称 / 身份只应用到选中的聊天对象，不误改其他成员</small></div>
              <div className="rc-target-row">
                <label>聊天对象
                  <select data-testid="random-target" value={targetId} onChange={(event) => { setTargetId(event.target.value); patchState({ targetUserId: event.target.value, locks: { ...rs.locks, nickname: false } }); }}>
                    {otherUsers.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}
                  </select>
                </label>
                <TargetBadge user={target} />
                <button type="button" className="btn btn-primary btn-sm" data-testid="random-all" onClick={() => draw()}>🎲 一键随机所选项目</button>
              </div>
            </section>

            <div className="rc-grid">
              <div className="rc-items">
                <div className="rc-card-head"><h3>参与随机的项目</h3><small>锁定后，单项随机与一键随机都不会改变它</small></div>
                {RANDOM_ITEMS.map((key) => {
                  const locked = rs.locks[key];
                  const enabled = enabledItemList.includes(key);
                  return (
                    <div key={key} className={`rc-item${locked ? ' is-locked' : ''}${enabled ? '' : ' is-excluded'}`} data-testid={`random-item-${key}`}>
                      <label className="rc-item-check" title="是否参与一键随机"><input type="checkbox" data-testid={`random-enabled-${key}`} checked={enabled} onChange={() => toggleItem(key)} /><span>{ITEM_ICONS[key]}</span></label>
                      <div className="rc-item-main"><b>{RANDOM_ITEM_LABELS[key]}{locked && <em>已锁定</em>}{!enabled && <em className="muted">不参与一键随机</em>}</b><small>{ITEM_HINTS[key]}</small></div>
                      <button type="button" className={`btn btn-xs ${locked ? 'btn-lock-active' : 'btn-ghost'}`} data-testid={`random-lock-${key}`} aria-pressed={locked} onClick={() => patchState({ locks: { ...rs.locks, [key]: !locked } })}>{locked ? '🔒 已锁定' : '🔓 锁定'}</button>
                      <button type="button" className="btn btn-soft btn-xs" data-testid={`random-roll-${key}`} disabled={locked} onClick={() => draw([key])}>随机</button>
                    </div>
                  );
                })}
                <div className="rc-card rc-target-card">
                  <div className="rc-card-head"><h3>当前随机结果预览</h3><small>{target.name} · 仅点击随机后才会改变</small></div>
                  <div className="rc-target-preview">
                    {target.avatar?.startsWith('data:') && <img src={target.avatar} alt={target.name} />}
                    <div><b>{target.name}</b><small>{target.identity || '未设置身份'} · {target.gender === 'male' ? '男性' : target.gender === 'female' ? '女性' : '未限定性别'}</small></div>
                    <div className="rc-target-chat"><b>{project.chat.title}</b><small>聊天背景：{project.appearance.background ? (rs.history[0]?.snapshot.backgroundItemId ? '已应用随机背景' : '自定义背景') : '默认微信灰'}</small></div>
                  </div>
                </div>
              </div>

              <div className="rc-settings">
                <section className="rc-card rc-seed-card">
                  <div className="rc-card-head"><h3>随机种子</h3><small>相同种子 + 相同素材库版本可复现；关闭固定时每次抽取后自动换种子</small></div>
                  <div className="rc-seed-row">
                    <input data-testid="random-seed" type="text" inputMode="numeric" value={seedDraft} onChange={(event) => setSeedDraft(event.target.value.replace(/[^\d]/g, '').slice(0, 10))} aria-label="随机种子" />
                    <button type="button" className="btn btn-soft btn-xs" data-testid="random-seed-apply" onClick={applySeed}>应用种子</button>
                    <button type="button" className="btn btn-soft btn-xs" data-testid="random-fresh-seed" onClick={rollFreshSeed}>换一个</button>
                  </div>
                  <label className="rc-check"><input type="checkbox" data-testid="random-fixed-seed" checked={rs.fixedSeed} onChange={(event) => patchState({ fixedSeed: event.target.checked })} />固定种子（开启后每次使用同一种子，直到手动更换）</label>
                </section>

                <section className="rc-card">
                  <div className="rc-card-head"><h3>头像池与筛选</h3><button type="button" className="rc-link" onClick={onOpenMaterials}>管理素材 →</button></div>
                  <div className="rc-pool-chips">
                    {library.avatarPools.map((pool) => (
                      <label key={pool.id} className={`rc-pool-chip${rs.selectedAvatarPoolIds.includes(pool.id) ? ' is-on' : ''}`}>
                        <input type="checkbox" data-testid={`random-pool-avatar-${pool.id}`} checked={rs.selectedAvatarPoolIds.includes(pool.id)} onChange={() => togglePool('selectedAvatarPoolIds', pool.id)} />
                        <span>{pool.name}</span><small>{pool.gender === 'male' ? '男' : pool.gender === 'female' ? '女' : '不限'} · {pool.items.length} 张{!pool.enabled ? ' · 已停用' : ''}</small>
                      </label>
                    ))}
                  </div>
                  <div className="rc-filter-row">
                    <label>性别限制<select data-testid="random-gender-filter" value={rs.avatarGenderFilter} onChange={(event) => patchState({ avatarGenderFilter: event.target.value as 'any' | 'male' | 'female' })}><option value="any">不限</option><option value="male">男性</option><option value="female">女性</option></select></label>
                    <label>身份限制<select data-testid="random-identity-filter" value={rs.avatarIdentityFilter} onChange={(event) => patchState({ avatarIdentityFilter: event.target.value })}><option value="any">不限身份</option>{identities.map((identity) => <option key={identity} value={identity}>{identity}</option>)}</select></label>
                    <label className="rc-check"><input type="checkbox" data-testid="random-exclude-avatars" checked={rs.excludeRecentAvatars} onChange={(event) => patchState({ excludeRecentAvatars: event.target.checked })} />排除最近头像</label>
                  </div>
                  <div className="rc-weight-label">头像池权重（可拖动素材中心里的滑杆修改）</div>
                  <WeightBar pools={selectedForWeights.avatars} />
                </section>

                <section className="rc-card">
                  <div className="rc-card-head"><h3>昵称池与权重</h3><span className="rc-small-pill">{selectedForWeights.nicknames.reduce((sum, pool) => sum + pool.items.length, 0)} 条可用</span></div>
                  <div className="rc-pool-chips">
                    {library.nicknamePools.map((pool) => (
                      <label key={pool.id} className={`rc-pool-chip${rs.selectedNicknamePoolIds.includes(pool.id) ? ' is-on' : ''}`}>
                        <input type="checkbox" data-testid={`random-pool-nickname-${pool.id}`} checked={rs.selectedNicknamePoolIds.includes(pool.id)} onChange={() => togglePool('selectedNicknamePoolIds', pool.id)} />
                        <span>{pool.name}</span><small>{pool.items.length} 条{!pool.enabled ? ' · 已停用' : ''}</small>
                      </label>
                    ))}
                  </div>
                  <label className="rc-check"><input type="checkbox" data-testid="random-exclude-nicknames" checked={rs.excludeUsedNicknames} onChange={(event) => patchState({ excludeUsedNicknames: event.target.checked })} />排除已使用与最近昵称</label>
                  <WeightBar pools={selectedForWeights.nicknames} />
                </section>

                <section className="rc-card">
                  <div className="rc-card-head"><h3>背景池与权重</h3><button type="button" className="rc-link" onClick={onOpenMaterials}>管理素材 →</button></div>
                  <div className="rc-pool-chips">
                    {library.backgroundPools.map((pool) => (
                      <label key={pool.id} className={`rc-pool-chip${rs.selectedBackgroundPoolIds.includes(pool.id) ? ' is-on' : ''}`}>
                        <input type="checkbox" data-testid={`random-pool-background-${pool.id}`} checked={rs.selectedBackgroundPoolIds.includes(pool.id)} onChange={() => togglePool('selectedBackgroundPoolIds', pool.id)} />
                        <span>{pool.name}</span><small>{pool.items.length} 张{!pool.enabled ? ' · 已停用' : ''}</small>
                      </label>
                    ))}
                  </div>
                  <WeightBar pools={selectedForWeights.backgrounds} />
                  <p className="rc-note">背景随机只替换聊天背景并保留锁定状态；可在右侧「会话」面板裁剪、缩放和调整透明度。已有 {WXGF_STATS.uniqueChat} 个微信表情可用于创作。</p>
                </section>
              </div>
            </div>
          </div>
        )}

        {tab === 'templates' && (
          <div className="rc-templates">
            <div className="rc-template-list">
              {templates.map((template) => (
                <article key={template.id} className="rc-template-card" data-testid={`template-card-${template.id}`}>
                  <div className="rc-template-top"><span className={`rc-small-pill${template.builtin ? '' : ' custom'}`}>{template.builtin ? '内置模板' : '自定义模板'}</span><small>{template.memberCount} 人</small></div>
                  <h3>{template.name}</h3>
                  <p>{template.description}</p>
                  <div className="rc-template-tags"><span>身份：{template.identity}</span><span>{template.genderBias === 'any' ? '性别不限' : template.genderBias === 'male' ? '偏男性' : '偏女性'}</span><span>标题：{template.titlePattern}</span></div>
                  <div className="rc-template-actions">
                    <button type="button" className="btn btn-primary btn-xs" data-testid={`template-use-${template.id}`} onClick={() => useTemplate(template)}>应用模板并随机环境</button>
                    {!template.builtin && <button type="button" className="btn btn-danger-soft btn-xs" data-testid={`template-delete-${template.id}`} onClick={() => deleteTemplate(template)}>删除</button>}
                  </div>
                </article>
              ))}
            </div>
            <aside className="rc-card rc-template-form">
              <div className="rc-card-head"><h3>新建自定义模板</h3><small>模板只生成初始环境，不自动编造聊天内容</small></div>
              <label>模板名称<input data-testid="template-name" value={form.name} maxLength={24} placeholder="例如：周五同事晚餐" onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
              <label>说明<input data-testid="template-desc" value={form.description} maxLength={100} placeholder="这个场景的氛围与用途" onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
              <div className="rc-form-row">
                <label>人数（含我）<input data-testid="template-members" type="number" min={2} max={12} value={form.memberCount} onChange={(event) => setForm({ ...form, memberCount: Math.max(2, Math.min(12, Number(event.target.value) || 2)) })} /></label>
                <label>身份<input data-testid="template-identity" value={form.identity} maxLength={30} onChange={(event) => setForm({ ...form, identity: event.target.value })} /></label>
              </div>
              <div className="rc-form-row">
                <label>性别倾向<select data-testid="template-gender" value={form.genderBias} onChange={(event) => setForm({ ...form, genderBias: event.target.value as 'any' | 'male' | 'female' })}><option value="any">不限</option><option value="male">偏男性</option><option value="female">偏女性</option></select></label>
                <label>标题格式<input data-testid="template-pattern" value={form.titlePattern} maxLength={40} placeholder="{name} / {name}的周末" onChange={(event) => setForm({ ...form, titlePattern: event.target.value })} /></label>
              </div>
              <fieldset><legend>头像池（可多选，不选则用全部启用池）</legend><div className="rc-form-pools">{library.avatarPools.map((pool) => <label key={pool.id}><input type="checkbox" data-testid={`template-avatar-${pool.id}`} checked={form.avatarPoolIds.includes(pool.id)} onChange={() => setForm({ ...form, avatarPoolIds: form.avatarPoolIds.includes(pool.id) ? form.avatarPoolIds.filter((id) => id !== pool.id) : [...form.avatarPoolIds, pool.id] })} />{pool.name} <small>{pool.items.length}</small></label>)}</div></fieldset>
              <fieldset><legend>昵称池</legend><div className="rc-form-pools">{library.nicknamePools.map((pool) => <label key={pool.id}><input type="checkbox" data-testid={`template-nickname-${pool.id}`} checked={form.nicknamePoolIds.includes(pool.id)} onChange={() => setForm({ ...form, nicknamePoolIds: form.nicknamePoolIds.includes(pool.id) ? form.nicknamePoolIds.filter((id) => id !== pool.id) : [...form.nicknamePoolIds, pool.id] })} />{pool.name} <small>{pool.items.length}</small></label>)}</div></fieldset>
              <fieldset><legend>背景池</legend><div className="rc-form-pools">{library.backgroundPools.map((pool) => <label key={pool.id}><input type="checkbox" data-testid={`template-background-${pool.id}`} checked={form.backgroundPoolIds.includes(pool.id)} onChange={() => setForm({ ...form, backgroundPoolIds: form.backgroundPoolIds.includes(pool.id) ? form.backgroundPoolIds.filter((id) => id !== pool.id) : [...form.backgroundPoolIds, pool.id] })} />{pool.name} <small>{pool.items.length}</small></label>)}</div></fieldset>
              <button type="button" className="btn btn-primary btn-sm" data-testid="template-save" onClick={saveTemplate}>保存为自定义模板</button>
              <p className="rc-note">应用模板会以当前种子生成一组新的空白聊天环境并替换当前会话；原有素材库和自定义模板保留。如需保留旧会话，请先另存为项目。</p>
            </aside>
          </div>
        )}

        {tab === 'history' && (
          <div className="rc-history">
            <div className="rc-history-head"><div><h3>最近随机组合</h3><small>每次实际发生改变都会记录快照；收藏的组合不会在超出 30 条时被自动移除。</small></div>{rs.history.length > 0 && <button type="button" className="btn btn-danger-soft btn-xs" data-testid="history-clear" onClick={() => patchState({ history: [] }, '已清空随机历史（收藏条目也会清除，可先另存项目备份）')}>清空历史</button>}</div>
            {rs.history.length === 0 ? <div className="rc-empty">还没有随机记录。到「随机工作台」点击一次随机，结果会保存为可恢复的历史组合。</div> : (
              <div className="rc-history-list">
                {rs.history.map((entry) => (
                  <article key={entry.id} className={`rc-history-card${entry.favorite ? ' is-favorite' : ''}`} data-testid={`history-card-${entry.id}`}>
                    <div className="rc-history-title"><div><b>{entry.label}</b><small>{localTime(entry.createdAt)} · 种子 {entry.seed}</small></div><button type="button" className={`rc-star${entry.favorite ? ' is-on' : ''}`} data-testid={`favorite-history-${entry.id}`} aria-pressed={entry.favorite} onClick={() => patchState({ history: rs.history.map((item) => item.id === entry.id ? { ...item, favorite: !item.favorite } : item) })}>{entry.favorite ? '★ 已收藏' : '☆ 收藏'}</button></div>
                    <p>{describeSnapshot(entry.snapshot)}</p>
                    <div className="rc-history-actions">
                      <button type="button" className="btn btn-primary btn-xs" data-testid={`restore-history-${entry.id}`} onClick={() => { const ok = dispatch({ type: 'random/restore', id: entry.id }); notify(ok ? 'ok' : 'error', ok ? `已恢复组合：${entry.snapshot.userName} / ${entry.snapshot.nickname}` : '无法恢复：目标聊天对象或素材已被删除'); }}>恢复此组合</button>
                      <button type="button" className="btn btn-ghost btn-xs" data-testid={`delete-history-${entry.id}`} onClick={() => patchState({ history: rs.history.filter((item) => item.id !== entry.id) })}>删除记录</button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

void BUILTIN_RANDOM_TEMPLATES;
