import { useEffect, useState, type Dispatch } from 'react';
import {
  EXPORT_PRESETS,
  MAX_EXPORT_WIDTH,
  MIN_EXPORT_WIDTH,
  type Project,
} from '../model/types';
import type { BoardAction } from '../model/reducer';
import { formatBytes } from '../model/files';
import { blobToBase64, renderChatToPng } from '../model/exportImage';
import { exportMessageLabel, resolveExportRange } from '../model/exportRange';
import { persistPngFile } from '../desktop';
import { Modal } from './Modal';
import { Check, ImageIcon, Warning } from './icons';
import type { Notify } from './notifier';
import { WXGF_ANIMATED_ASSETS, WXGF_EMOJI_BY_ID } from '../wxgf/registry';
import { WxgfEmoji } from '../wxgf/WxgfEmoji';

export interface ExportModalProps {
  project: Project;
  dispatch: Dispatch<BoardAction>;
  onClose: () => void;
  notify: Notify;
}

interface ExportResult {
  url: string;
  width: number;
  height: number;
  bytes: number;
  fileName: string;
  path: string;
}

type ExportPhase = 'idle' | 'rendering' | 'saving' | 'done';

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Export flow: validate width → rasterize the offscreen PhoneScreen at exact
 * pixel width via html-to-image → let Rust (or browser fallback) save PNG →
 * show the actual rendered result for visual verification.
 */
export function ExportModal({ project, dispatch, onClose, notify }: ExportModalProps) {
  const [phase, setPhase] = useState<ExportPhase>('idle');
  const [widthText, setWidthText] = useState(String(project.exportWidth));
  const [inputError, setInputError] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<ExportResult | null>(null);
  const exporting = phase === 'rendering' || phase === 'saving';
  const exportWidth = project.exportWidth;
  const scale = exportWidth / 390;
  const exportRange = resolveExportRange(project);
  const customRange = project.exportRange.mode === 'custom' && project.messages.length > 0;
  const firstMessage = project.messages[0];
  const lastMessage = project.messages[project.messages.length - 1];
  const rangeStartId = project.messages[exportRange.startIndex]?.id ?? '';
  const rangeEndId = project.messages[exportRange.endIndex]?.id ?? '';
  const setExportRange = (patch: Partial<Project['exportRange']>) => {
    if (exporting) return;
    dispatch({
      type: 'exportRange/set',
      range: { ...project.exportRange, ...patch },
    });
  };
  const animatedAsset = WXGF_ANIMATED_ASSETS[0];
  const hasAnimatedWxgf = project.messages.some((message) => {
    if (message.kind === 'sticker' && message.source === 'wxgf' && message.stickerId) {
      return WXGF_EMOJI_BY_ID.get(message.stickerId)?.kind === 'animated';
    }
    if (message.kind === 'text') {
      return WXGF_ANIMATED_ASSETS.some((asset) => message.text.includes(`{{wxgf:${asset.id}:`));
    }
    return false;
  });
  const exportFrame = Math.max(
    0,
    Math.min(animatedAsset ? animatedAsset.frames.length - 1 : 0, project.wxgfExportFrame ?? 0),
  );

  useEffect(() => {
    if (!result) return undefined;
    return () => URL.revokeObjectURL(result.url);
  }, [result]);

  const syncWidthInput = (value: string) => {
    setWidthText(value);
    const trimmed = value.trim();
    const numeric = Number(trimmed);
    if (!/^\d+$/.test(trimmed) || !Number.isInteger(numeric) || numeric < MIN_EXPORT_WIDTH || numeric > MAX_EXPORT_WIDTH) {
      setInputError(`请输入 ${MIN_EXPORT_WIDTH}–${MAX_EXPORT_WIDTH} 之间的整数宽度`);
      return;
    }
    setInputError('');
    if (numeric !== exportWidth) dispatch({ type: 'exportWidth/set', width: numeric });
  };

  const choosePreset = (width: number) => {
    if (exporting) return;
    setWidthText(String(width));
    setInputError('');
    setError('');
    if (width !== exportWidth) dispatch({ type: 'exportWidth/set', width });
  };

  const applySliderWidth = (value: number) => {
    if (exporting) return;
    setWidthText(String(value));
    setInputError('');
    setError('');
    if (value !== exportWidth) dispatch({ type: 'exportWidth/set', width: value });
  };

  const runExport = async () => {
    if (exporting) return;
    const numeric = Number(widthText.trim());
    if (inputError || !Number.isInteger(numeric) || numeric < MIN_EXPORT_WIDTH || numeric > MAX_EXPORT_WIDTH) {
      setInputError(`请输入 ${MIN_EXPORT_WIDTH}–${MAX_EXPORT_WIDTH} 之间的整数宽度`);
      return;
    }
    setError('');
    setPhase('rendering');
    try {
      // Let the modal paint its busy state before the synchronous canvas work.
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      const node = document.querySelector<HTMLElement>('[data-testid="phone-export"]');
      if (!node) throw new Error('找不到聊天导出画布，请关闭导出窗口后重试');
      const rendered = await renderChatToPng(node, numeric);
      setPhase('saving');
      const base64 = await blobToBase64(rendered.blob);
      const saved = await persistPngFile(base64, rendered.blob, project.meta.name);
      if (!saved) {
        setPhase('idle');
        notify('info', '已取消选择 PNG 保存位置');
        return;
      }
      const url = URL.createObjectURL(rendered.blob);
      setResult({
        url,
        width: rendered.width,
        height: rendered.height,
        bytes: saved.bytes,
        fileName: saved.fileName,
        path: saved.path,
      });
      setPhase('done');
      notify('ok', `PNG 已导出：${saved.fileName}（${rendered.width} × ${rendered.height} px）`);
    } catch (err) {
      setPhase('idle');
      const message = errorText(err);
      setError(message);
      notify('error', `导出失败：${message}`);
    }
  };

  const resetForAnotherExport = () => {
    setResult(null);
    setError('');
    setPhase('idle');
  };

  return (
    <Modal
      title="导出聊天截图"
      subtitle="导出的 PNG 只包含手机屏幕内容：没有编辑器工具栏、没有外框，所见即所得。"
      width="lg"
      onClose={onClose}
      testId="export-modal"
      closeDisabled={exporting}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={exporting}>关闭</button>
          {phase === 'done' ? (
            <button type="button" className="btn btn-primary" onClick={resetForAnotherExport} data-testid="export-again">
              <ImageIcon size={15} /> 再次导出
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              onClick={runExport}
              disabled={exporting || Boolean(inputError)}
              data-testid="run-export"
            >
              <ImageIcon size={15} /> {phase === 'rendering' ? '正在渲染…' : phase === 'saving' ? '正在保存…' : '导出 PNG 图片'}
            </button>
          )}
        </>
      }
    >
      <div className="export-flow">
        {phase === 'done' && result ? (
          <div className="export-done" data-testid="export-result">
            <div className="export-done-banner">
              <span className="done-check"><Check size={18} /></span>
              <div>
                <strong>PNG 已成功保存</strong>
                <p>{result.fileName} · {formatBytes(result.bytes)}</p>
              </div>
            </div>
            <div className="export-result-stage">
              <img src={result.url} alt="刚导出的聊天 PNG 预览" data-testid="export-result-image" />
            </div>
            <div className="export-result-meta">
              <div><span>实际像素尺寸</span><strong>{result.width} × {result.height} px</strong></div>
              <div><span>缩放倍率</span><strong>{scale.toFixed(2)}×（按 390 逻辑宽）</strong></div>
              <div className="wide"><span>保存位置</span><strong title={result.path}>{result.path}</strong></div>
            </div>
            <p className="export-done-note">
              上方图片就是本次导出的 PNG 原文件预览。可以滚动检查长消息是否完整；若需分享或提交，请直接使用保存位置中的文件。
            </p>
          </div>
        ) : (
          <>
            <div className="export-section">
              <div className="section-title"><span>选择导出规格</span><span className="section-step">01</span></div>
              <div className="export-presets">
                {EXPORT_PRESETS.map((preset) => {
                  const active = exportWidth === preset.width;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`export-preset${active ? ' active' : ''}`}
                      onClick={() => choosePreset(preset.width)}
                      disabled={exporting}
                      aria-pressed={active}
                      data-testid={`export-preset-${preset.id}`}
                    >
                      <span className="export-preset-scale">{preset.scale}</span>
                      <span className="export-preset-body">
                        <strong>{preset.name}</strong>
                        <span>{preset.width} px 宽</span>
                        <small>{preset.hint}</small>
                      </span>
                      {active && <span className="export-preset-check"><Check size={14} /></span>}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="export-section">
              <div className="section-title"><span>自定义导出宽度</span><span className="section-step">02</span></div>
              <div className="export-width-row">
                <div className="export-width-input">
                  <input
                    type="number"
                    className={`text-input${inputError ? ' has-error' : ''}`}
                    min={MIN_EXPORT_WIDTH}
                    max={MAX_EXPORT_WIDTH}
                    step={1}
                    value={widthText}
                    onChange={(event) => syncWidthInput(event.target.value)}
                    onBlur={() => {
                      if (inputError) {
                        setWidthText(String(exportWidth));
                        setInputError('');
                      }
                    }}
                    disabled={exporting}
                    data-testid="export-width-input"
                    aria-label="自定义导出宽度（像素）"
                  />
                  <span>px</span>
                </div>
                <div className="export-scale-card">
                  <span className="selected-kind-eyebrow">当前倍率</span>
                  <strong>{scale.toFixed(2)}×</strong>
                </div>
              </div>
              <input
                className="export-width-slider"
                type="range"
                min={MIN_EXPORT_WIDTH}
                max={MAX_EXPORT_WIDTH}
                step={10}
                value={exportWidth}
                onChange={(event) => applySliderWidth(Number(event.target.value))}
                disabled={exporting}
                aria-label="拖动选择导出宽度"
              />
              <div className="export-scale-ticks"><span>{MIN_EXPORT_WIDTH} px</span><span>{MAX_EXPORT_WIDTH} px</span></div>
              {inputError && <p className="inline-error" role="alert">{inputError}</p>}
              <p className="field-hint">
                宽度范围 {MIN_EXPORT_WIDTH}–{MAX_EXPORT_WIDTH} px；高度按 390:自动 的聊天总高度等比放大，并保持 iPhone 界面比例。普通截图与长聊天记录使用同一渲染流程。
              </p>
            </div>

              <div className="export-section export-range-section">
                <div className="section-title"><span>截图消息范围</span><span className="section-step">03</span></div>
                <div className="export-range-modes" role="group" aria-label="选择导出的消息范围">
                  <button
                    type="button"
                    className={`export-range-mode${!customRange ? ' active' : ''}`}
                    aria-pressed={!customRange}
                    disabled={exporting}
                    data-testid="export-range-all"
                    onClick={() => setExportRange({ mode: 'all', startMessageId: null, endMessageId: null })}
                  >
                    <strong>完整聊天记录</strong>
                    <small>全部 {project.messages.length} 条记录 · 长截图</small>
                  </button>
                  <button
                    type="button"
                    className={`export-range-mode${customRange ? ' active' : ''}`}
                    aria-pressed={customRange}
                    disabled={exporting || project.messages.length === 0}
                    data-testid="export-range-custom"
                    onClick={() =>
                      setExportRange({
                        mode: 'custom',
                        startMessageId: project.exportRange.startMessageId ?? firstMessage?.id ?? null,
                        endMessageId: project.exportRange.endMessageId ?? lastMessage?.id ?? null,
                      })
                    }
                  >
                    <strong>自定义截图范围</strong>
                    <small>指定起始与结束消息</small>
                  </button>
                </div>
                {customRange && (
                  <div className="export-range-picker" data-testid="export-range-picker">
                    <label>
                      <span>起始消息</span>
                      <select
                        className="text-input"
                        value={rangeStartId}
                        disabled={exporting}
                        data-testid="export-range-start"
                        onChange={(event) => setExportRange({ mode: 'custom', startMessageId: event.target.value })}
                      >
                        {project.messages.map((message, index) => (
                          <option key={message.id} value={message.id}>{exportMessageLabel(message, index)}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span>结束消息</span>
                      <select
                        className="text-input"
                        value={rangeEndId}
                        disabled={exporting}
                        data-testid="export-range-end"
                        onChange={(event) => setExportRange({ mode: 'custom', endMessageId: event.target.value })}
                      >
                        {project.messages.map((message, index) => (
                          <option key={message.id} value={message.id}>{exportMessageLabel(message, index)}</option>
                        ))}
                      </select>
                    </label>
                    <div className="export-range-summary" data-testid="export-range-summary">
                      <span>将导出第 {exportRange.startIndex + 1}–{exportRange.endIndex + 1} 条，共 <b>{exportRange.count}</b> 条记录</span>
                      <small>包含范围起点到终点内的消息与时间分隔线；起止顺序颠倒时自动按先后顺序导出。范围仅影响 PNG，编辑区与项目保存保持完整。</small>
                    </div>
                  </div>
                )}
                {!customRange && (
                  <p className="field-hint">完整聊天记录会生成一张长图；需要只截取其中一段对话时，选择「自定义截图范围」。</p>
                )}
              </div>

              {hasAnimatedWxgf && animatedAsset && (
                <div className="export-section wxgf-export-frame-section">
                <div className="section-title"><span>动态表情导出帧</span><span className="section-step">04</span></div>
                <div className="wxgf-export-frame">
                  <div className="wxgf-export-frame-art" data-testid="wxgf-export-frame-preview">
                    <WxgfEmoji asset={animatedAsset} size={82} still exportFrame={exportFrame} />
                    <span className="wxgf-export-frame-index">{exportFrame + 1} / {animatedAsset.frames.length}</span>
                  </div>
                  <div className="wxgf-export-frame-copy">
                    <strong>{animatedAsset.name} · 选择要写入 PNG 的静态帧</strong>
                    <input
                      type="range"
                      min={0}
                      max={animatedAsset.frames.length - 1}
                      step={1}
                      value={exportFrame}
                      onChange={(event) =>
                        dispatch({ type: 'wxgf/settings', patch: { wxgfExportFrame: Number(event.target.value) } })
                      }
                      disabled={exporting}
                      aria-label="动态表情导出帧"
                      data-testid="wxgf-export-frame"
                    />
                    <p className="field-hint">
                      聊天预览会继续循环播放动画；单张 PNG 无法播放动态，因此导出时固定使用所选的第 {exportFrame + 1} 帧。此样本不在官方聊天表情清单内，仅用于验证动态管线。
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="export-section export-info-section">
              <div className="section-title"><span>输出说明</span><span className="section-step">{hasAnimatedWxgf ? '05' : '04'}</span></div>
              <div className="export-facts">
                <div><span>包含</span><strong>完整手机屏幕 · 状态栏至底部指示条</strong></div>
                <div><span>不包含</span><strong>编辑器工具、手机外框、阴影、背景</strong></div>
                <div><span>模拟标识</span><strong>{project.appearance.showSimulationMark ? `显示：「${project.appearance.markerText}」` : '已关闭'}</strong></div>
                <div>
                  <span>导出范围</span>
                  <strong>
                    {exportRange.isCustom
                      ? `自定义：第 ${exportRange.startIndex + 1}–${exportRange.endIndex + 1} 条，共 ${exportRange.count} 条`
                      : `完整聊天记录：${project.messages.length} 条`}
                  </strong>
                </div>
              </div>
              {exporting && (
                <div className="export-progress" role="status" data-testid="export-progress">
                  <span className="spinner" />
                  <div>
                    <strong>{phase === 'rendering' ? '正在渲染高清 PNG…' : '等待选择保存位置并写入文件…'}</strong>
                    <p>
                      {phase === 'rendering'
                        ? `正在以 ${exportWidth}px 宽度生成，长聊天或高倍率可能需要数秒，请保持窗口开启。`
                        : '若已弹出系统保存对话框，请选择位置并确认；完成前请不要关闭窗口。'}
                    </p>
                  </div>
                </div>
              )}
              {!exporting && error && (
                <div className="export-error" role="alert">
                  <Warning size={17} />
                  <div><strong>本次导出没有完成</strong><p>{error}</p></div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
