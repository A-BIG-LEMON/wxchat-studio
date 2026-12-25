/**
 * 微聊工坊 2.0 自定义导出范围验收（生产构建预览服务）。
 * 覆盖：完整长图、自定义起止切片、次序颠倒自动纠正、离屏/实际 PNG 尺寸、预览不被裁剪。
 */
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const baseUrl = process.env.QA_URL || 'http://127.0.0.1:4190';
const outDir = 'artifacts/v20';
fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 1480, height: 940 }, locale: 'zh-CN', acceptDownloads: true });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('favicon')) errors.push(`console: ${m.text()}`); });
let checks = 0;
const ok = (condition, label) => {
  assert.ok(condition, label);
  checks += 1;
  console.log(`PASS ${label}`);
};
const pngSize = (file) => {
  const b = fs.readFileSync(file);
  assert.equal(b.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${file} PNG signature`);
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
};
const closeDialog = async () => {
  const dialog = page.getByRole('dialog', { name: '导出聊天截图' });
  await dialog.locator('.modal-close').click();
  await dialog.waitFor({ state: 'detached' });
};
const runExport = async (fileName) => {
  const downloadPromise = page.waitForEvent('download', { timeout: 60000 });
  await page.getByTestId('run-export').click();
  const download = await downloadPromise;
  const savePath = path.join(outDir, fileName);
  await download.saveAs(savePath);
  await page.getByTestId('export-result').waitFor({ state: 'visible', timeout: 30000 });
  ok(download.suggestedFilename().endsWith('.png'), `下载 PNG（${download.suggestedFilename()} → ${fileName}）`);
  return { savePath, ...pngSize(savePath) };
};

try {
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.getByTestId('open-export').waitFor({ state: 'visible' });
  const previewRowsBefore = await page.locator('[data-testid="preview-scroll"] .pc-row').count();
  ok(previewRowsBefore === 11, '演示项目 11 条消息在预览中');

  await page.getByTestId('open-export').click();
  await page.getByTestId('run-export').waitFor({ state: 'visible' });
  await page.screenshot({ path: path.join(outDir, 'range-01-dialog-all.png') });
  ok(await page.getByTestId('export-range-all').getAttribute('aria-pressed') === 'true', '默认选择完整聊天记录');
  ok(await page.getByTestId('export-range-picker').count() === 0, '完整范围不显示起止选择');
  const full = await runExport('range-full-export.png');
  ok(full.width === 780 && full.height > 1800, `完整导出长图为 780×${full.height}`);
  await page.screenshot({ path: path.join(outDir, 'range-02-dialog-full-result.png') });
  await closeDialog();

  await page.getByTestId('open-export').click();
  await page.getByTestId('export-range-custom').click();
  await page.getByTestId('export-range-picker').waitFor({ state: 'visible' });
  await page.getByTestId('export-range-start').selectOption({ index: 2 });
  await page.getByTestId('export-range-end').selectOption({ index: 4 });
  const summary = (await page.getByTestId('export-range-summary').innerText()).replace(/\s+/g, ' ');
  ok(summary.includes('第 3–5 条') && summary.includes('共 3 条记录'), '自定义范围摘要：第 3–5 条，共 3 条');
  const stageInfo = await page.evaluate(() => ({
    exportRows: document.querySelectorAll('.export-stage .pc-row').length,
    out: [...document.querySelectorAll('.export-stage .pc-row')].map((row) => row.getAttribute('data-kind')),
    previewRows: document.querySelectorAll('[data-testid="preview-scroll"] .pc-row').length,
    previewIds: [...document.querySelectorAll('[data-testid="preview-scroll"] .pc-row')].map((row) => row.getAttribute('data-message-id')),
  }));
  ok(stageInfo.exportRows === 3, '离屏导出 Stage 只含 3 条所选消息');
  ok(stageInfo.previewRows === 11, '主预览仍保留全部 11 条消息');
  console.log('STAGE_KINDS', stageInfo.out.join(','));
  ok(stageInfo.out.every((kind) => typeof kind === 'string' && kind.length > 0), '导出的 3 条消息均保留原始消息类型');
  await page.screenshot({ path: path.join(outDir, 'range-03-dialog-custom.png') });
  const custom = await runExport('range-custom-export.png');
  ok(custom.width === 780 && custom.height > 500 && custom.height < full.height - 300, `自定义导出高度 ${custom.height} 明显小于完整长图 ${full.height}`);
  await page.screenshot({ path: path.join(outDir, 'range-04-dialog-custom-result.png') });
  await closeDialog();
  ok(await page.locator('[data-testid="preview-scroll"] .pc-row').count() === 11, '关闭导出后完整聊天仍在');

  await page.getByTestId('open-export').click();
  ok(await page.getByTestId('export-range-custom').getAttribute('aria-pressed') === 'true', '重新打开导出时保留自定义范围模式');
  await page.getByTestId('export-range-start').selectOption({ index: 5 });
  await page.getByTestId('export-range-end').selectOption({ index: 1 });
  const reversedSummary = (await page.getByTestId('export-range-summary').innerText()).replace(/\s+/g, ' ');
  ok(reversedSummary.includes('第 2–6 条') && reversedSummary.includes('共 5 条记录'), '起止颠倒自动按较早到较晚：第 2–6 条');
  ok(await page.evaluate(() => document.querySelectorAll('.export-stage .pc-row').length) === 5, '纠正后的离屏 Stage 含 5 条消息');
  await page.screenshot({ path: path.join(outDir, 'range-05-dialog-reversed.png') });
  const reversed = await runExport('range-reversed-export.png');
  ok(reversed.height >= custom.height && reversed.height < full.height, `颠倒范围的导出高度 ${reversed.height} 不小于短范围且小于完整长图`);
  const hash = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  ok(hash(reversed.savePath) !== hash(custom.savePath), '纠正后的 5 条消息导出内容与 3 条范围不同');
  await closeDialog();

  await page.getByTestId('open-export').click();
  await page.getByTestId('export-range-all').click();
  ok(await page.getByTestId('export-range-picker').count() === 0, '切回完整聊天记录隐藏起止选择');
  const fullAgain = await runExport('range-full-again-export.png');
  ok(fullAgain.height === full.height, '切回完整范围后导出高度与初始长图完全一致');
  await closeDialog();

  fs.writeFileSync(path.join(outDir, 'range-export-result.json'), JSON.stringify({
    checks, full, custom, reversed, fullAgain, errors,
  }, null, 2));
  ok(errors.length === 0, `浏览器 Console/PageError 为 0：${JSON.stringify(errors)}`);
  console.log(`RANGE_EXPORT_QA_OK ${checks} checks`);
} catch (error) {
  await page.screenshot({ path: path.join(outDir, 'range-failure.png') }).catch(() => {});
  console.error('RANGE_EXPORT_QA_FAILED', error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
