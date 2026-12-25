import { describe, expect, it } from 'vitest';
import { createDemoProject } from '../model/defaults';
import { projectReducer, type ProjectAction } from '../model/reducer';
import { parseProjectJson } from '../model/validation';
import type { Project } from '../model/types';
import {
  BUILTIN_RANDOM_TEMPLATES,
  RANDOM_ITEMS,
  applyRandomOutcome,
  createRandomOutcome,
  createTemplateProject,
  restoreRandomHistory,
  allRandomTemplates,
} from './engine';

function run(project: Project, ...actions: ProjectAction[]): Project {
  return actions.reduce((current, action) => projectReducer(current, action), project);
}

function target(project: Project) {
  return project.users.find((user) => !user.isMe)!;
}

function randomize(project: Project, seed: number, items = RANDOM_ITEMS) {
  const t = target(project);
  const outcome = createRandomOutcome(project, { targetUserId: t.id, seed, items, now: '2026-12-25T03:00:00.000Z' });
  return { outcome, project: applyRandomOutcome(project, outcome) };
}

describe('random character engine', () => {
  it('is deterministic for a fixed seed and never touches other users', () => {
    const project = createDemoProject();
    const t = target(project);
    const before = JSON.stringify(project.users.filter((u) => u.id !== t.id));
    const a = randomize(project, 424242);
    const b = randomize(project, 424242);
    expect(a.outcome.seed).toBe(424242);
    expect(b.outcome).toEqual(a.outcome);
    expect(JSON.stringify(a.project.users.filter((u) => u.id !== t.id))).toBe(before);
    expect(a.project.users.find((u) => u.id === t.id)!.avatar).toBe(b.project.users.find((u) => u.id === t.id)!.avatar);
    expect(a.project.randomState.recentAvatarIds[0]).toBe(a.outcome.snapshot.avatarItemId);
  });

  it('respects locks and leaves locked projects unchanged', () => {
    const project = createDemoProject();
    const { outcome, project: first } = randomize(project, 11);
    const locked = run(
      first,
      { type: 'randomState/set', patch: { locks: { avatar: true, nickname: true, identity: true, background: true, status: true } } },
    );
    const again = createRandomOutcome(locked, { targetUserId: outcome.targetUserId, seed: 99999, items: RANDOM_ITEMS });
    expect(again.changed).toHaveLength(0);
    expect(again.skipped.every((item) => item.reason.includes('锁定'))).toBe(true);
    expect(applyRandomOutcome(locked, again)).toBe(locked);
  });

  it('allows randomizing only one unlocked item', () => {
    const project = createDemoProject();
    const first = randomize(project, 7).project;
    const t = target(first);
    const locked = run(first, {
      type: 'randomState/set',
      patch: { locks: { avatar: true, nickname: false, identity: true, background: true, status: true } },
    });
    const next = randomize(locked, 123456, ['nickname']).project;
    const before = target(first);
    const after = target(next);
    expect(after.avatar).toBe(before.avatar);
    expect(after.identity).toBe(before.identity);
    expect(next.statusBar).toEqual(first.statusBar);
    expect(after.name.length).toBeGreaterThan(0);
    // A single-member direct chat title follows the generated nickname.
    if (next.users.filter((user) => !user.isMe).length === 1) expect(next.chat.title).toBe(after.name);
  });

  it('samples only enabled selected pools and applies gender / identity filters', () => {
    const project = createDemoProject();
    const malePools = project.assetLibrary.avatarPools.filter((pool) => pool.gender === 'male' && pool.items.length > 0);
    expect(malePools.length).toBeGreaterThan(0);
    const selected = malePools.slice(0, 2);
    const restricted = run(project, {
      type: 'randomState/set',
      patch: { selectedAvatarPoolIds: selected.map((pool) => pool.id), avatarGenderFilter: 'male' },
    });
    for (let seed = 1; seed <= 16; seed += 1) {
      const { outcome } = randomize(restricted, seed, ['avatar', 'identity']);
      expect(outcome.changed.length).toBeGreaterThan(0);
      expect(outcome.snapshot.gender).toBe('male');
      expect(selected.map((pool) => pool.id)).toContain(outcome.snapshot.avatarPoolId);
      expect(selected.flatMap((pool) => pool.items.map((item) => item.id))).toContain(outcome.snapshot.avatarItemId);
    }
  });

  it('automatically locks a manually edited nickname', () => {
    const project = createDemoProject();
    const t = target(project);
    expect(project.randomState.locks.nickname).toBe(false);
    const edited = run(project, { type: 'user/update', id: t.id, patch: { name: '小柠檬手改昵称' } });
    expect(edited.randomState.locks.nickname).toBe(true);
    const next = randomize(edited, 8888, ['nickname']).project;
    expect(target(next).name).toBe('小柠檬手改昵称');
  });

  it('keeps status bar visibility switches independent from random status', () => {
    const project = createDemoProject();
    const hidden = run(project, {
      type: 'statusDisplay/set',
      patch: { showTime: false, showBattery: false, showBatteryPercent: false, showSignal: false, showNetwork: false },
    });
    for (let seed = 1; seed <= 12; seed += 1) {
      const next = randomize(hidden, seed, ['status']).project;
      expect(next.statusDisplay).toEqual(hidden.statusDisplay);
      expect(next.statusDisplay.showTime).toBe(false);
      expect(next.statusDisplay.showBattery).toBe(false);
      expect(next.statusDisplay.showSignal).toBe(false);
    }
  });

  it('records bounded history, favorites entries, and restores the saved snapshot', () => {
    const project = createDemoProject();
    const { outcome, project: first } = randomize(project, 101);
    expect(first.randomState.history).toHaveLength(1);
    const entry = first.randomState.history[0];
    expect(entry.seed).toBe(101);
    expect(entry.snapshot).toEqual(outcome.snapshot);
    const hidden = run(first, { type: 'statusDisplay/set', patch: { showBatteryPercent: false } });
    const altered: Project = {
      ...hidden,
      users: hidden.users.map((user) => (user.id === outcome.targetUserId ? { ...user, name: '已手动变更', avatar: 'avatar:x' } : user)),
      appearance: { ...hidden.appearance, background: null },
    };
    const restored = restoreRandomHistory(altered, entry.id).randomState;
    expect(restored.seed).toBe(101);
    const after = restoreRandomHistory(altered, entry.id);
    const t = after.users.find((user) => user.id === outcome.targetUserId)!;
    expect(t.name).toBe(entry.snapshot.nickname);
    expect(after.appearance.background).toBe(first.appearance.background);
    expect(after.statusDisplay.showBatteryPercent).toBe(false);
    expect(restoreRandomHistory(project, 'missing')).toBe(project);
  });

  it('caps history at 30 entries and keeps favorites when trimming', () => {
    let current = createDemoProject();
    for (let seed = 1; seed <= 34; seed += 1) {
      const next = randomize(current, seed);
      current = next.project;
      // Make outcomes differ even if a random draw collides with the previous value.
      current = { ...current, users: current.users.map((user) => (user.id === next.outcome.targetUserId ? { ...user, avatar: 'avatar:reset', name: '初始昵称' } : user)) };
      if (seed === 1) {
        current = run(current, { type: 'randomState/set', patch: { history: current.randomState.history.map((entry) => ({ ...entry, favorite: true })) } });
      }
    }
    expect(current.randomState.history.length).toBeLessThanOrEqual(30);
    expect(current.randomState.history.some((entry) => entry.favorite)).toBe(true);
  });

  it('builds a real blank template scene, persists it and supports custom templates', () => {
    const project = createDemoProject();
    const template = BUILTIN_RANDOM_TEMPLATES.find((item) => item.id === 'tpl-classmates')!;
    const result = createTemplateProject(project, template, 20261225, '2026-12-25T03:00:00.000Z');
    const scene = result.project;
    expect(scene.messages).toHaveLength(0);
    expect(scene.users).toHaveLength(template.memberCount);
    expect(new Set(scene.users.map((user) => user.name)).size).toBe(scene.users.length);
    expect(scene.meta.id).not.toBe(project.meta.id);
    expect(scene.statusDisplay).toEqual(project.statusDisplay);
    expect(scene.exportRange.mode).toBe('all');
    const saved = parseProjectJson(JSON.stringify(scene));
    expect(saved.assetLibrary).toEqual(scene.assetLibrary);
    expect(saved.randomState.seed).toBe(20261225);
    expect(saved.meta.name).toBe(template.name + ' · 随机场景');
    const cloned = createTemplateProject(project, template, 20261225, '2026-12-25T03:00:00.000Z').project;
    expect(cloned.users.map((user) => user.name)).toEqual(scene.users.map((user) => user.name));
    const custom = { ...template, id: 'tpl-custom', name: '我的小群', builtin: false };
    expect(allRandomTemplates({ ...project, randomState: { ...project.randomState, templates: [custom] } })).toContainEqual(custom);
  });

  it('round-trips all 2.0 project fields through validation', () => {
    const project = createDemoProject();
    const updated = run(
      project,
      { type: 'appearance/set', patch: { backgroundZoom: 1.4, backgroundX: 20, backgroundY: 70, backgroundOpacity: 0.8 } },
      { type: 'statusDisplay/set', patch: { showBatteryIcon: false } },
      { type: 'randomState/set', patch: { seed: 77, fixedSeed: true, locks: { avatar: false, nickname: false, identity: false, background: true, status: false } } },
      { type: 'exportRange/set', range: { mode: 'custom', startMessageId: project.messages[0].id, endMessageId: project.messages[2].id } },
    );
    const parsed = parseProjectJson(JSON.stringify(updated));
    expect(parsed).toEqual(updated);
    expect(updated.appearance).toMatchObject({ backgroundZoom: 1.4, backgroundX: 20, backgroundY: 70, backgroundOpacity: 0.8 });
    expect(updated.statusDisplay.showBatteryIcon).toBe(false);
    expect(updated.randomState.locks.background).toBe(true);
    expect(updated.exportRange.startMessageId).toBe(project.messages[0].id);
  });

  it('keeps legacy projects readable with safe 2.0 defaults', () => {
    const legacy = JSON.parse(JSON.stringify(createDemoProject()));
    delete legacy.statusDisplay;
    delete legacy.assetLibrary;
    delete legacy.randomState;
    delete legacy.exportRange;
    delete legacy.appearance.backgroundZoom;
    delete legacy.appearance.backgroundX;
    delete legacy.appearance.backgroundY;
    delete legacy.appearance.backgroundOpacity;
    const parsed = parseProjectJson(JSON.stringify(legacy));
    expect(parsed.statusDisplay.showBattery).toBe(true);
    expect(parsed.assetLibrary.avatarPools.length).toBeGreaterThan(0);
    expect(parsed.randomState.seed).toBe(20261225);
    expect(parsed.exportRange).toEqual({ mode: 'all', startMessageId: null, endMessageId: null });
    expect(parsed.appearance).toMatchObject({ backgroundZoom: 1, backgroundX: 50, backgroundY: 50, backgroundOpacity: 1 });
  });

  it('rejects malformed custom library data and duplicate ids', () => {
    const project = createDemoProject();
    const broken = JSON.parse(JSON.stringify(project));
    broken.assetLibrary.avatarPools[0].items.push(broken.assetLibrary.avatarPools[0].items[0]);
    expect(() => parseProjectJson(JSON.stringify(broken))).toThrow(/头像 ID 重复/);
    const badUrl = JSON.parse(JSON.stringify(project));
    badUrl.assetLibrary.backgroundPools[0].items[0].dataUrl = 'javascript:alert(1)';
    expect(() => parseProjectJson(JSON.stringify(badUrl))).toThrow();
  });
});
