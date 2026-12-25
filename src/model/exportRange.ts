import type { Message, Project } from './types';

export interface ExportRangeResolution {
  /** Inclusive zero-based indices in project.messages. */
  startIndex: number;
  endIndex: number;
  /** Number of message records (including separators) in the exported slice. */
  count: number;
  total: number;
  /** True when a valid custom sub-range is narrower than the whole conversation. */
  isCustom: boolean;
  /** A project clone whose messages contain only the selected export range. */
  project: Project;
}

/**
 * Resolve the persisted export range against the current message list.
 * A stale or missing boundary falls back to the nearest end of the chat, so
 * deleting a message can never produce an empty or out-of-bounds export.
 */
export function resolveExportRange(project: Project): ExportRangeResolution {
  const total = project.messages.length;
  if (total === 0) {
    return { startIndex: 0, endIndex: -1, count: 0, total: 0, isCustom: false, project };
  }
  const lastIndex = total - 1;
  let startIndex = 0;
  let endIndex = lastIndex;
  if (project.exportRange.mode === 'custom') {
    const startAt = project.exportRange.startMessageId
      ? project.messages.findIndex((message) => message.id === project.exportRange.startMessageId)
      : -1;
    const endAt = project.exportRange.endMessageId
      ? project.messages.findIndex((message) => message.id === project.exportRange.endMessageId)
      : -1;
    startIndex = startAt >= 0 ? startAt : 0;
    endIndex = endAt >= 0 ? endAt : lastIndex;
    if (startIndex > endIndex) [startIndex, endIndex] = [endIndex, startIndex];
  }
  const count = endIndex - startIndex + 1;
  const isCustom = startIndex !== 0 || endIndex !== lastIndex;
  if (!isCustom) {
    return { startIndex: 0, endIndex: lastIndex, count: total, total, isCustom: false, project };
  }
  return {
    startIndex,
    endIndex,
    count,
    total,
    isCustom: true,
    project: { ...project, messages: project.messages.slice(startIndex, endIndex + 1) },
  };
}

/** Human-readable one-line summary for a range picker option. */
export function exportMessageLabel(message: Message, index: number): string {
  const order = String(index + 1).padStart(2, '0');
  if (message.kind === 'time') return `${order} · 时间分隔线 · ${message.text}`;
  if (message.kind === 'sticker') return `${order} · 表情 · ${message.name ?? '表情'}`;
  if (message.kind === 'image') return `${order} · 图片`;
  if (message.kind === 'voice') return `${order} · 语音 ${message.duration}"`;
  if (message.kind === 'redPacket') return `${order} · 红包 · ${message.greeting}`;
  if (message.kind === 'transfer') return `${order} · 转账 · ¥${message.amount}`;
  if (message.kind === 'location') return `${order} · 位置 · ${message.location.name}`;
  const plain = (message.text ?? '').replace(/\{\{wxgf:[^}]+\}\}/gi, '[表情]').replace(/\s+/g, ' ').trim();
  return `${order} · 文字 · ${plain.length > 22 ? `${plain.slice(0, 22)}…` : plain}`;
}
