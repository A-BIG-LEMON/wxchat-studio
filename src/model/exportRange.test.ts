import { describe, expect, it } from 'vitest';
import { createDemoProject, createBlankProject } from './defaults';
import { exportMessageLabel, resolveExportRange } from './exportRange';
import { normalizeProject } from './validation';
import { projectReducer } from './reducer';

describe('v2.0 自定义截图消息范围', () => {
  it('完整范围返回原始项目且不切片', () => {
    const project = createDemoProject();
    const resolution = resolveExportRange(project);
    expect(resolution.isCustom).toBe(false);
    expect(resolution.count).toBe(project.messages.length);
    expect(resolution.startIndex).toBe(0);
    expect(resolution.endIndex).toBe(project.messages.length - 1);
    expect(resolution.project).toBe(project);
  });

  it('自定义范围只切片指定起止消息，不改原项目', () => {
    const project = createDemoProject();
    const messages = project.messages;
    const selected = projectReducer(project, {
      type: 'exportRange/set',
      range: { mode: 'custom', startMessageId: messages[2].id, endMessageId: messages[6].id },
    });
    const resolution = resolveExportRange(selected);
    expect(resolution.isCustom).toBe(true);
    expect(resolution.startIndex).toBe(2);
    expect(resolution.endIndex).toBe(6);
    expect(resolution.count).toBe(5);
    expect(resolution.project.messages.map((message) => message.id)).toEqual(
      messages.slice(2, 7).map((message) => message.id),
    );
    expect(project.messages).toHaveLength(messages.length);
    expect(selected.messages).toHaveLength(messages.length);
  });

  it('起止顺序颠倒时按较早到较晚自动修正', () => {
    const project = createDemoProject();
    const messages = project.messages;
    const selected = projectReducer(project, {
      type: 'exportRange/set',
      range: { mode: 'custom', startMessageId: messages[5].id, endMessageId: messages[1].id },
    });
    const resolution = resolveExportRange(selected);
    expect(resolution.startIndex).toBe(1);
    expect(resolution.endIndex).toBe(5);
    expect(resolution.project.messages.map((message) => message.id)).toEqual(
      messages.slice(1, 6).map((message) => message.id),
    );
  });

  it('缺失或已删除的边界回退到首条或末条', () => {
    const project = createDemoProject();
    const messages = project.messages;
    const withMissingBoundary = {
      ...project,
      exportRange: { mode: 'custom' as const, startMessageId: 'missing', endMessageId: messages[3].id },
    };
    const startFallback = resolveExportRange(withMissingBoundary);
    expect(startFallback.startIndex).toBe(0);
    expect(startFallback.endIndex).toBe(3);
    expect(startFallback.count).toBe(4);

    const otherMissing = {
      ...project,
      exportRange: { mode: 'custom' as const, startMessageId: messages[2].id, endMessageId: 'missing' },
    };
    const endFallback = resolveExportRange(otherMissing);
    expect(endFallback.startIndex).toBe(2);
    expect(endFallback.endIndex).toBe(messages.length - 1);
  });

  it('空消息项目返回安全的空范围', () => {
    const project = createBlankProject();
    project.messages = [];
    const resolution = resolveExportRange(project);
    expect(resolution.count).toBe(0);
    expect(resolution.startIndex).toBe(0);
    expect(resolution.endIndex).toBe(-1);
  });

  it('reducer 拒绝未知消息 ID，完整模式清空边界', () => {
    const project = createDemoProject();
    const messages = project.messages;
    const withUnknown = projectReducer(project, {
      type: 'exportRange/set',
      range: { mode: 'custom', startMessageId: 'nope', endMessageId: messages[4].id },
    });
    expect(withUnknown.exportRange).toEqual({
      mode: 'custom',
      startMessageId: null,
      endMessageId: messages[4].id,
    });
    const reset = projectReducer(withUnknown, {
      type: 'exportRange/set',
      range: { mode: 'all', startMessageId: messages[0].id, endMessageId: messages[4].id },
    });
    expect(reset.exportRange).toEqual({ mode: 'all', startMessageId: null, endMessageId: null });
  });

  it('范围保存在项目中，JSON 往返后仍可恢复', () => {
    const project = createDemoProject();
    const messages = project.messages;
    const selected = projectReducer(project, {
      type: 'exportRange/set',
      range: { mode: 'custom', startMessageId: messages[1].id, endMessageId: messages[4].id },
    });
    const reopened = normalizeProject(JSON.parse(JSON.stringify(selected)));
    expect(reopened.exportRange).toEqual(selected.exportRange);
    const resolution = resolveExportRange(reopened);
    expect(resolution.count).toBe(4);
  });

  it('验证层拒绝非法模式与越界历史数据', () => {
    const project = createDemoProject();
    const invalidMode = JSON.parse(JSON.stringify(project));
    invalidMode.exportRange = { mode: 'weird', startMessageId: null, endMessageId: null };
    expect(() => normalizeProject(invalidMode)).toThrow();
  });

  it('消息标签带序号并可读', () => {
    const project = createDemoProject();
    expect(exportMessageLabel(project.messages[0], 0)).toContain('01');
    expect(exportMessageLabel(project.messages[0], 0)).toContain('文字');
    expect(exportMessageLabel(project.messages[1], 1)).toContain('02');
  });
});
