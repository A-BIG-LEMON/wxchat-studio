/**
 * 微聊工坊 2.1 QA: iOS dark mode + Dynamic Type (font display size).
 * Verifies live preview, inspector, system appearance resolution, quick controls,
 * persistence through .wxchat save/reopen, and dark+scaled PNG export fidelity.
 */
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const baseUrl = process.env.QA_URL || 'http://127.0.0.1:5173';
const outDir = 'artifacts/v20';
fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 1480, height: 940 }, locale: 'zh-CN', acceptDownloads: true, colorScheme: 'light' });
const page = await context.newPage();
const errors = [];
const badResponses = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('favicon')) errors.push(`console: ${m.text()}`); });
page.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('favicon')) badResponses.push(`${r.status()} ${r.url()}`); });
const checks = [];
const log = (name, data) => console.log(`[qa-dark] ${name}`, JSON.stringify(data));
const ok = (name, condition, detail = '') => { if (!condition) throw new Error(`CHECK FAILED: ${name} ${detail}`); checks.push(name); log('PASS', { name }); };
const shot = async (name) => { await page.waitForTimeout(220); await page.screenshot({ path: path.join(outDir, name) }); };

const metrics = () => page.evaluate(() => {
  const style = (root, selector) => {
    const el = root.querySelector(selector);
    if (!el) return null;
    const cs = getComputedStyle(el);
    return { color: cs.color, background: cs.backgroundColor, fontSize: parseFloat(cs.fontSize), lineHeight: parseFloat(cs.lineHeight) };
  };
  const preview = document.querySelector('.phone-showcase .phone-screen');
  const exporter = document.querySelector('.export-stage .phone-screen');
  const read = (root) => ({
    theme: root?.getAttribute('data-theme'),
    mode: root?.getAttribute('data-theme-mode'),
    scale: root?.style.getPropertyValue('--pc-font-scale').trim(),
    chat: style(root, '.pc-chat'),
    nav: style(root, '.pc-nav'),
    navTitle: style(root, '.pc-nav-title'),
    status: style(root, '.pc-status-clock'),
    incoming: style(root, '.pc-bubble.pc-text.other'),
    outgoing: style(root, '.pc-bubble.pc-text.me'),
    input: style(root, '.pc-inputbar input, .pc-inputbar textarea, .pc-input-placeholder'),
    redpacket: style(root, '.pc-bubble.pc-redpacket'),
    avatars: root?.querySelectorAll('.pc-row .pc-avatar').length ?? 0,
    rows: root?.querySelectorAll('.pc-row').length ?? 0,
  });
  return { preview: read(preview), exporter: read(exporter) };
});
const wait = (ms) => page.waitForTimeout(ms);

try {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.locator('.phone-showcase .phone-screen').waitFor();
  await page.getByTestId('tab-chat').click();
  await page.getByTestId('theme-dark').waitFor();
  await shot('10-dark-01-light-inspector.png');

  const base = await metrics();
  log('BASE', base.preview);
  ok('defaults to light', base.preview.theme === 'light' && base.preview.mode === 'light');
  ok('exporter mirrors light', base.exporter.theme === 'light');
  ok('default body text 16px', Math.abs(base.preview.incoming.fontSize - 16) < 0.06, String(base.preview.incoming.fontSize));
  ok('default title 17px', Math.abs(base.preview.navTitle.fontSize - 17) < 0.06, String(base.preview.navTitle.fontSize));
  ok('inspector shows 100%', (await page.getByTestId('font-scale-value').innerText()).includes('100%'));
  ok('dark mode element still shows every avatar', base.preview.rows > 0 && base.preview.avatars === base.preview.rows, `${base.preview.avatars}/${base.preview.rows}`);

  // Switch to dark via inspector.
  await page.getByTestId('theme-dark').click();
  await wait(120);
  const dark = await metrics();
  log('DARK_100', dark.preview);
  ok('dark theme applied to preview', dark.preview.theme === 'dark' && dark.preview.mode === 'dark');
  ok('dark theme mirrored to export source', dark.exporter.theme === 'dark');
  ok('dark chat background', dark.preview.chat.background === 'rgb(17, 17, 17)', dark.preview.chat.background);
  ok('dark incoming bubble', dark.preview.incoming.background === 'rgb(44, 44, 44)', dark.preview.incoming.background);
  ok('dark incoming text readable', dark.preview.incoming.color === 'rgb(236, 236, 236)', dark.preview.incoming.color);
  ok('dark outgoing text dark on green', dark.preview.outgoing.color === 'rgb(12, 26, 18)' && dark.preview.outgoing.background === 'rgb(62, 181, 117)', `${dark.preview.outgoing.color}/${dark.preview.outgoing.background}`);
  ok('dark navigation text light', Number(dark.preview.navTitle.color.match(/rgb\((\d+)/)?.[1] ?? 0) >= 220, dark.preview.navTitle.color);
  ok('dark red packet keeps warm orange', dark.preview.redpacket.background === 'rgb(184, 108, 45)', dark.preview.redpacket.background);
  ok('same text metrics across themes', dark.preview.incoming.fontSize === base.preview.incoming.fontSize);
  ok('avatars visible in dark', dark.preview.avatars === base.preview.avatars);
  await shot('11-dark-02-dark-100-inspector.png');
  await page.locator('.phone-showcase').screenshot({ path: path.join(outDir, '12-dark-03-preview.png') });

  // Inspector presets: xlarge 120%, check all scales move.
  await page.getByTestId('font-scale-xlarge').click();
  await wait(120);
  const big = await metrics();
  log('DARK_120', big.preview);
  ok('inspector shows 120%', (await page.getByTestId('font-scale-value').innerText()).includes('120%'));
  ok('120% base bubble ~19.2px', Math.abs(big.preview.incoming.fontSize - 19.2) < 0.08, String(big.preview.incoming.fontSize));
  ok('nav title scales with body', big.preview.navTitle.fontSize > dark.preview.navTitle.fontSize, `${big.preview.navTitle.fontSize} > ${dark.preview.navTitle.fontSize}`);
  ok('status time scales', big.preview.status.fontSize > dark.preview.status.fontSize);
  ok('line height scales', big.preview.incoming.lineHeight > dark.preview.incoming.lineHeight);
  ok('exporter scaled identically', big.exporter.incoming.fontSize === big.preview.incoming.fontSize && Math.abs(big.exporter.incoming.fontSize - 19.2) < 0.08, String(big.exporter.incoming.fontSize));
  ok('quick control reset shows percentage', (await page.getByTestId('quick-font-reset').innerText()).includes('120%'));
  await shot('13-dark-04-dark-120-inspector.png');
  await page.locator('.phone-showcase').screenshot({ path: path.join(outDir, '14-dark-05-preview-120.png') });

  // Quick controls + boundaries.
  await page.getByTestId('quick-font-increase').click();
  await wait(80);
  ok('quick increase raises to 125%', (await page.getByTestId('quick-font-reset').innerText()).includes('125%') && (await page.getByTestId('font-scale-value').innerText()).includes('125%'));
  // Range to 101% proves continuous slider and not just preset swaps.
  const range = page.getByTestId('font-scale-range');
  await range.evaluate((el) => {
    const input = el;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, '1.01');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await wait(100);
  const custom = await metrics();
  ok('continuous 101% scale applied', Math.abs(custom.preview.incoming.fontSize - 16.16) < 0.08, String(custom.preview.incoming.fontSize));
  ok('range value persisted in UI', (await range.inputValue()) === '1.01');
  for (let i = 0; i < 10; i += 1) await page.getByTestId('quick-font-increase').click({ force: true }).catch(() => {});
  await wait(80);
  const maxed = await metrics();
  ok('scale clamps at 135%', maxed.preview.scale === '1.35' && Math.abs(maxed.preview.incoming.fontSize - 21.6) < 0.1, `${maxed.preview.scale} ${maxed.preview.incoming.fontSize}`);
  ok('increase disabled at max', await page.getByTestId('quick-font-increase').isDisabled());
  const overflow = await page.evaluate(() => {
    const bubbles = [...document.querySelectorAll('.phone-showcase .pc-bubble.pc-text')];
    const clipped = bubbles.filter((b) => {
      const box = b.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(b);
      const text = range.getBoundingClientRect();
      return text.right > box.right + 0.5 || text.left < box.left - 0.5 || text.bottom > box.bottom + 0.5 || text.top < box.top - 0.5;
    });
    // Outgoing bubbles have an intentional decorative tail pseudo-element that
    // contributes to scrollWidth; measure the actual text range instead.
    return { horizontalOverflow: document.querySelector('.phone-showcase .phone-screen').scrollWidth - 390, bubbleOverflow: clipped.length > 0, widestBubble: Math.max(...bubbles.map((b) => b.getBoundingClientRect().width)) };
  });
  log('OVERFLOW_AT_135', overflow);
  ok('no horizontal page overflow at 135%', Math.abs(overflow.horizontalOverflow) <= 1, String(overflow.horizontalOverflow));
  ok('text bubbles do not clip text at 135%', overflow.bubbleOverflow === false);
  await shot('15-dark-06-dark-135.png');
  await page.getByTestId('quick-font-reset').click();
  await wait(100);
  ok('reset returns to 100%', (await page.getByTestId('quick-font-reset').innerText()).includes('100%'));
  ok('reset keeps dark theme', (await metrics()).preview.theme === 'dark');

  // Quick theme toggle dark -> light.
  await page.getByTestId('quick-theme-toggle').click();
  await wait(100);
  const lightAtOne = await metrics();
  ok('quick toggle switches to light', lightAtOne.preview.theme === 'light' && lightAtOne.preview.chat.background !== dark.preview.chat.background, `${lightAtOne.preview.theme}/${lightAtOne.preview.chat.background}`);

  // System mode follows OS preference in both directions.
  await page.getByTestId('theme-system').click();
  await wait(80);
  const sysLight = await metrics();
  ok('system mode resolves light under light OS', sysLight.preview.theme === 'light' && sysLight.preview.mode === 'system', `${sysLight.preview.theme}/${sysLight.preview.mode}`);
  await page.emulateMedia({ colorScheme: 'dark' });
  await wait(180);
  const sysDark = await metrics();
  ok('system mode live-switches to dark', sysDark.preview.theme === 'dark' && sysDark.preview.mode === 'system');
  ok('exporter follows system dark', sysDark.exporter.theme === 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await wait(180);
  const sysBack = await metrics();
  ok('system mode live-switches back to light', sysBack.preview.theme === 'light');
  await page.getByTestId('theme-dark').click();
  await page.getByTestId('font-scale-xlarge').click();
  await wait(160);
  const ready = await metrics();
  ok('dark 120% ready before export', ready.preview.theme === 'dark' && ready.preview.scale === '1.2' && Math.abs(ready.preview.incoming.fontSize - 19.2) < 0.08);

  // Export while in dark mode @120%.
  await page.getByTestId('open-export').click();
  const modal = page.locator('.modal-card').filter({ has: page.getByTestId('run-export') }).first();
  await page.getByTestId('run-export').waitFor();
  const downloadPromise = page.waitForEvent('download', { timeout: 90000 });
  await page.getByTestId('run-export').click();
  const download = await downloadPromise;
  const pngPath = path.join(outDir, 'dark-font120-export.png');
  await download.saveAs(pngPath);
  await page.getByTestId('export-result').waitFor({ timeout: 90000 });
  await wait(300);
  const png = fs.readFileSync(pngPath);
  const pngWidth = png.readUInt32BE(16);
  const pngHeight = png.readUInt32BE(20);
  log('EXPORTED_DARK', { bytes: png.length, pngWidth, pngHeight });
  ok('dark PNG has high-res width', pngWidth === 780, String(pngWidth));
  ok('dark PNG has full long-chat height', pngHeight > 1800, String(pngHeight));
  ok('dark PNG signature valid', png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])));
  const exportAfter = await metrics();
  ok('export did not reset dark/font', exportAfter.preview.theme === 'dark' && exportAfter.preview.scale === '1.2');
  await shot('16-dark-07-export-result.png');
  await page.locator('.modal-close').click();
  await page.locator('.modal-card').waitFor({ state: 'detached' });

  // Save .wxchat and verify persisted values.
  const projectPath = path.join(outDir, 'dark-font120.wxchat');
  const savePromise = page.waitForEvent('download', { timeout: 30000 });
  await page.getByTestId('save-project').click();
  const savedDl = await savePromise;
  await savedDl.saveAs(projectPath);
  const saved = JSON.parse(fs.readFileSync(projectPath, 'utf8'));
  console.log('[qa-dark] SAVED_APPEARANCE', JSON.stringify({ theme: saved.appearance?.theme, fontScale: saved.appearance?.fontScale, hasBackground: Boolean(saved.appearance?.background) }));
  ok('saved file persists dark + 120%', saved.appearance?.theme === 'dark' && saved.appearance?.fontScale === 1.2);
  ok('saved file is still schema v1', saved.schemaVersion === 1);

  // Fresh page in fresh context and reopen project -> exact restore, no random regeneration.
  await page.close();
  const page2 = await context.newPage();
  const errors2 = [];
  page2.on('pageerror', (e) => errors2.push(e.message));
  page2.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('favicon')) errors2.push(m.text()); });
  await page2.emulateMedia({ colorScheme: 'light' });
  await page2.goto(baseUrl, { waitUntil: 'networkidle' });
  await page2.evaluate(() => document.fonts.ready);
  const chooser = page2.waitForEvent('filechooser');
  await page2.getByTestId('open-project').click();
  const fc = await chooser;
  await fc.setFiles(projectPath);
  await page2.waitForFunction(() => document.querySelector('.phone-showcase .phone-screen')?.getAttribute('data-theme') === 'dark');
  await page2.waitForTimeout(350);
  const reMetrics = await page2.evaluate(() => {
    const root = document.querySelector('.phone-showcase .phone-screen');
    const bubble = root?.querySelector('.pc-bubble.pc-text.other');
    return { theme: root?.getAttribute('data-theme'), scale: root?.style.getPropertyValue('--pc-font-scale').trim(), fontSize: bubble ? parseFloat(getComputedStyle(bubble).fontSize) : 0, exportTheme: document.querySelector('.export-stage .phone-screen')?.getAttribute('data-theme'), exportScale: document.querySelector('.export-stage .phone-screen')?.style.getPropertyValue('--pc-font-scale').trim() };
  });
  log('REOPENED', reMetrics);
  ok('reopen restores dark theme', reMetrics.theme === 'dark' && reMetrics.exportTheme === 'dark');
  ok('reopen restores 120% font', reMetrics.scale === '1.2' && Math.abs(reMetrics.fontSize - 19.2) < 0.08, JSON.stringify(reMetrics));
  await page2.getByTestId('tab-chat').click();
  await page2.waitForTimeout(250);
  ok('reopen inspector shows dark + 120%', await page2.getByTestId('theme-dark').evaluate((el) => el.classList.contains('active')) && (await page2.getByTestId('font-scale-value').innerText()).includes('120%'));
  await page2.screenshot({ path: path.join(outDir, '17-dark-08-reopened.png') });

  // Random status should never reset appearance or font.
  await page2.getByTestId('tab-status').click();
  await page2.getByTestId('status-random').click();
  await page2.waitForTimeout(220);
  const afterRandom = await page2.evaluate(() => {
    const root = document.querySelector('.phone-showcase .phone-screen');
    return { theme: root?.getAttribute('data-theme'), scale: root?.style.getPropertyValue('--pc-font-scale').trim() };
  });
  ok('random status preserves dark + 120%', afterRandom.theme === 'dark' && afterRandom.scale === '1.2');
  ok('no runtime console errors', errors.length === 0 && errors2.length === 0, JSON.stringify([...errors, ...errors2]));
  ok('no bad HTTP responses', badResponses.length === 0, badResponses.join(', '));
  console.log(`[qa-dark] ALL_PASS ${checks.length} checks`);
  fs.writeFileSync(path.join(outDir, 'qa-dark-result.json'), JSON.stringify({ checks: checks.length, dark100: dark.preview, big120: big.preview, exported: { width: pngWidth, height: pngHeight, bytes: png.length }, reopened: reMetrics, errors }, null, 2));
} catch (error) {
  await page.screenshot({ path: path.join(outDir, 'dark-failure.png') }).catch(() => {});
  console.error('[qa-dark] FAIL', error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
