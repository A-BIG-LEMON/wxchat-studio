/**
 * WxChat Studio 2.0 real portable EXE smoke test.
 * Launched by scripts/smoke/smoke-release-v20.ps1 through WebView2 CDP (9223).
 * Native save/open dialogs are filled by dialog-helper.ps1; nothing in the
 * packaged app or Rust backend is mocked.
 */
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const outDir = path.join(root, 'artifacts', 'v20', 'release-smoke');
fs.mkdirSync(outDir, { recursive: true });
const dialogDir = process.env.SMOKE_DIALOG_DIR ?? outDir;
const projectPath = path.join(dialogDir, 'release-smoke-v20.wxchat');
const pngPath = path.join(dialogDir, 'release-smoke-v20-export.png');
for (const file of [projectPath, pngPath]) fs.rmSync(file, { force: true });
const customEvidence = path.join(outDir, 'release-smoke-v20-custom-export.png');
const fullEvidence = path.join(outDir, 'release-smoke-v20-full-export.png');
for (const file of [customEvidence, fullEvidence]) fs.rmSync(file, { force: true });

const port = process.env.SMOKE_CDP_PORT ?? '9223';
const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
const pages = browser.contexts().flatMap((context) => context.pages());
const page = pages.find((p) => p.url().includes('tauri.localhost')) ?? pages[0];
assert.ok(page, 'Tauri WebView2 page not found over CDP');

const runtimeErrors = [];
const failedResponses = [];
page.on('pageerror', (error) => runtimeErrors.push(`pageerror: ${error.message}`));
page.on('console', (message) => { if (message.type() === 'error') runtimeErrors.push(`console: ${message.text()}`); });
page.on('response', (response) => { if (response.status() >= 400) failedResponses.push(`${response.status()} ${response.url()}`); });

const readPng = (file) => {
  assert.ok(fs.existsSync(file), `PNG was not written: ${file}`);
  const bytes = fs.readFileSync(file);
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(bytes.subarray(12, 16).toString('ascii'), 'IHDR');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), bytes: bytes.length };
};
const waitExport = async () => {
  await page.getByTestId('export-result').waitFor({ state: 'visible', timeout: 90_000 });
  assert.match(await page.getByTestId('export-result').innerText(), /PNG 已成功保存/);
};

const summary = {};
const phone = page.getByTestId('phone-preview');
await phone.waitFor({ state: 'visible', timeout: 20_000 });
assert.equal(await page.title(), '微聊工坊 · iOS 微信聊天模拟生成器');
assert.equal(await page.evaluate(() => '__TAURI_INTERNALS__' in window), true, 'not the Tauri runtime');
assert.match(await page.locator('header').innerText(), /微聊工坊\s*2\.0/);
assert.equal(await page.locator('.message-item').count(), 11);
assert.match(await phone.locator('.pc-nav-title').innerText(), /周末小聚/);
summary.startup = { title: await page.title(), badge: '2.0', messages: 11, runtime: 'Tauri WebView2 packaged EXE' };
await page.screenshot({ path: path.join(outDir, '01-startup.png') });

// 1. New in 2.0: dark iOS mode + adjustable typography.
const fontBefore = await phone.locator('.pc-bubble.pc-text').first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
await page.getByTestId('tab-chat').click();
await page.getByTestId('theme-dark').click();
await phone.waitFor({ state: 'visible' });
await page.waitForFunction(() => document.querySelector('[data-testid="phone-preview"]')?.getAttribute('data-theme') === 'dark');
const chatBg = await phone.locator('.pc-chat').evaluate((el) => getComputedStyle(el).backgroundColor);
assert.notEqual(chatBg, 'rgb(237, 237, 237)', 'dark theme did not change chat background');
await page.getByTestId('font-scale-xlarge').click();
await page.waitForFunction(() => document.querySelector('[data-testid="font-scale-value"]')?.textContent?.includes('120%'));
const fontAfter = await phone.locator('.pc-bubble.pc-text').first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
assert.ok(fontAfter > fontBefore * 1.15, `font size did not grow enough: ${fontBefore} -> ${fontAfter}`);
assert.match(await page.getByTestId('font-scale-value').innerText(), /120%/);
await page.screenshot({ path: path.join(outDir, '02-dark-font-120.png') });
summary.darkModeAndFont = { theme: await phone.getAttribute('data-theme'), themeMode: await phone.getAttribute('data-theme-mode'), chatBackground: chatBg, fontBeforePx: fontBefore, fontAfterPx: fontAfter, preset: '特大 120%' };

// 2. New in 2.0: independent status display switches survive random status.
await page.getByTestId('tab-status').click();
const batteryIcon = page.getByTestId('status-display-showBatteryIcon');
await batteryIcon.waitFor({ state: 'visible' });
await batteryIcon.uncheck();
await page.getByTestId('status-random').click();
await page.waitForTimeout(350);
assert.equal(await batteryIcon.isChecked(), false, 'random status re-enabled a hidden item');
summary.statusDisplay = { showBatteryIconAfterRandom: false };

// 3. New in 2.0: custom export range through the real Rust write_png + native save dialog.
await page.getByTestId('tab-chat').click();
await page.getByTestId('open-export').click();
await page.getByTestId('run-export').waitFor({ state: 'visible' });
await page.getByTestId('export-range-custom').click();
await page.getByTestId('export-range-picker').waitFor({ state: 'visible' });
await page.getByTestId('export-range-start').selectOption({ index: 2 });
await page.getByTestId('export-range-end').selectOption({ index: 4 });
const rangeSummary = (await page.getByTestId('export-range-summary').innerText()).replace(/\s+/g, ' ');
assert.match(rangeSummary, /第 3–5 条/);
assert.match(rangeSummary, /共 3 条/);
await page.getByTestId('run-export').click();
await waitExport();
const customPng = readPng(pngPath);
fs.copyFileSync(pngPath, customEvidence);
assert.ok(customPng.width >= 780 && customPng.height >= 1688, `unexpected custom PNG ${customPng.width}x${customPng.height}`);
await page.screenshot({ path: path.join(outDir, '03-custom-export-result.png') });
// The native Windows Save dialog briefly holds focus; the WebView modal itself
// remains open with the result preview. Only one modal is open at this point.
await page.locator('.modal-close').click({ force: true });
await page.getByTestId('run-export').waitFor({ state: 'detached' });
fs.rmSync(pngPath, { force: true });

// 4. Full long screenshot in dark mode + 120% typography.
await page.getByTestId('open-export').click();
await page.getByTestId('run-export').waitFor({ state: 'visible' });
assert.equal(await page.getByTestId('export-range-custom').getAttribute('aria-pressed'), 'true', 'custom range preference not retained');
await page.getByTestId('export-range-all').click();
assert.equal(await page.getByTestId('export-range-picker').count(), 0);
await page.getByTestId('run-export').click();
await waitExport();
const fullPng = readPng(pngPath);
fs.copyFileSync(pngPath, fullEvidence);
assert.equal(fullPng.width, customPng.width);
assert.ok(fullPng.height > customPng.height + 600, `full screenshot ${fullPng.height} should be taller than custom ${customPng.height}`);
await page.screenshot({ path: path.join(outDir, '04-full-dark-export-result.png') });
await page.locator('.modal-close').click({ force: true });
await page.getByTestId('run-export').waitFor({ state: 'detached' });
summary.exportPng = { custom: customPng, fullDark120: fullPng, nativeRustWrite: true };

// 5. Save through the real Rust write_project command (native Save dialog).
// Keep a custom range selected so persistence of the new range is also checked.
await page.getByTestId('open-export').click();
await page.getByTestId('run-export').waitFor({ state: 'visible' });
await page.getByTestId('export-range-custom').click();
await page.getByTestId('export-range-start').selectOption({ index: 2 });
await page.getByTestId('export-range-end').selectOption({ index: 4 });
await page.locator('.modal-close').click({ force: true });
await page.getByTestId('run-export').waitFor({ state: 'detached' });
await page.getByTestId('save-project').click();
await page.getByText(/项目已保存：release-smoke-v20\.wxchat/).waitFor({ timeout: 15_000 });
assert.ok(fs.existsSync(projectPath), 'project file was not written');
const saved = JSON.parse(fs.readFileSync(projectPath, 'utf8'));
assert.equal(saved.schemaVersion, 1);
assert.equal(saved.messages.length, 11);
assert.equal(saved.appearance.theme, 'dark');
assert.equal(saved.appearance.fontScale, 1.2);
assert.equal(saved.statusDisplay.showBatteryIcon, false);
assert.equal(saved.exportRange.mode, 'custom');
assert.equal(saved.exportRange.startMessageId, saved.messages[2].id);
assert.equal(saved.exportRange.endMessageId, saved.messages[4].id);
assert.ok(saved.assetLibrary?.avatarPools?.length >= 4, 'v2 asset library missing from persisted project');
assert.ok(Array.isArray(saved.randomState?.templates), 'v2 random state missing from persisted project');
assert.ok(saved.randomState.history.length === 0, 'a random draw before the first click should not create history');
summary.save = { bytes: fs.statSync(projectPath).size, schemaVersion: 1, theme: 'dark', fontScale: 1.2, batteryIconHidden: true, exportRange: 'messages 3–5', assetLibraryPools: saved.assetLibrary.avatarPools.length, randomTemplates: saved.randomState.templates.length };

// 6. Reopen via real Rust read_project + native Open dialog; all new state restores.
await page.getByTestId('open-project').click();
await page.getByText(/已打开项目：release-smoke-v20\.wxchat/).waitFor({ timeout: 15_000 });
assert.equal(await page.locator('.message-item').count(), 11);
assert.equal(await phone.getAttribute('data-theme'), 'dark');
await page.getByTestId('tab-chat').click();
assert.equal(await page.getByTestId('theme-dark').evaluate((el) => el.classList.contains('active')), true);
assert.match(await page.getByTestId('font-scale-value').innerText(), /120%/);
await page.getByTestId('tab-status').click();
assert.equal(await page.getByTestId('status-display-showBatteryIcon').isChecked(), false);
await page.getByTestId('open-export').click();
await page.getByTestId('run-export').waitFor({ state: 'visible' });
assert.equal(await page.getByTestId('export-range-custom').getAttribute('aria-pressed'), 'true');
const restoredSummary = (await page.getByTestId('export-range-summary').innerText()).replace(/\s+/g, ' ');
assert.match(restoredSummary, /第 3–5 条.*共 3 条/);
await page.locator('.modal-close').click({ force: true });
await page.getByTestId('run-export').waitFor({ state: 'detached' });
await page.waitForTimeout(250);
await page.screenshot({ path: path.join(outDir, '05-reopened-dark-120.png') });
summary.reopen = { messages: 11, darkRestored: true, font120Restored: true, batteryIconHidesRestored: true, customRangeRestored: 'messages 3–5' };

// 7. New 2.0 centers are present in the real bundled build and can actually randomize.
await page.getByTestId('open-materials').click();
const materials = page.getByTestId('materials-center');
await materials.waitFor({ state: 'visible' });
assert.match(await materials.innerText(), /素材管理中心/);
assert.ok((await materials.getByTestId('materials-tab-avatars').count()) === 1);
await page.screenshot({ path: path.join(outDir, '06-materials-in-exe.png') });
await materials.locator('.modal-close').click();
await materials.waitFor({ state: 'detached' });
await page.getByTestId('open-random').click();
const random = page.getByTestId('random-center');
await random.waitFor({ state: 'visible' });
assert.match(await random.innerText(), /随机事件中心/);
await page.getByTestId('random-seed').fill('24681357');
await page.getByTestId('random-seed-apply').click();
const navBefore = await phone.locator('.pc-nav-title').innerText();
const rowsBefore = await phone.locator('.pc-row').count();
await page.getByTestId('random-all').click();
await page.waitForTimeout(700);
const navAfter = await phone.locator('.pc-nav-title').innerText();
const rowsAfter = await phone.locator('.pc-row').count();
const historyLabel = await page.getByTestId('random-tab-history').innerText();
await page.screenshot({ path: path.join(outDir, '07-random-in-exe.png') });
assert.match(historyLabel, /历史记录\s*1/);
// A group chat keeps its custom title when a member is randomized; the proof
// of application is the new history entry plus untouched message records.
assert.equal(rowsBefore, 11);
assert.equal(rowsAfter, 11);
await random.getByTestId('random-close').click();
await random.waitFor({ state: 'detached' });
summary.v2Centers = { materialsVisible: true, randomVisible: true, seed: 24681357, navBefore, navAfter, rowsBefore, rowsAfter, history: historyLabel.replace(/\s+/g, ' ') };

summary.runtimeErrors = runtimeErrors;
summary.failedResponses = failedResponses;
assert.deepEqual(runtimeErrors, [], `runtime errors: ${runtimeErrors.join(' | ')}`);
assert.deepEqual(failedResponses, [], `failed responses: ${failedResponses.join(' | ')}`);
summary.backend = 'real packaged Rust commands (write_project/read_project/write_png), no IPC shim';
fs.writeFileSync(path.join(outDir, 'smoke-result.json'), JSON.stringify(summary, null, 2));
console.log('RELEASE_V20_SMOKE_OK');
console.log(JSON.stringify(summary, null, 2));
await browser.close();
