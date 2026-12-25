import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const outDir = path.join(root, 'artifacts', 'v11', 'e2e');
fs.mkdirSync(outDir, { recursive: true });

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

async function openStudio(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('phone-preview')).toBeVisible();
  await expect(page.locator('.message-item')).toHaveCount(11);
}

function readPng(file: string): { width: number; height: number; bytes: number } {
  const data = fs.readFileSync(file);
  expect(data.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20), bytes: data.length };
}

test('11 · 每条消息独立头像、对齐与自适应间距，iOS 顶部毛玻璃样式', async ({ page }) => {
  const errors = collectErrors(page);
  await openStudio(page);
  const phone = page.getByTestId('phone-preview');
  const rows = phone.locator('.pc-row');
  await expect(rows).toHaveCount(11);
  await expect(phone.locator('.pc-row .pc-avatar')).toHaveCount(11);

  const metrics = await phone.locator('.pc-chat').evaluate((chat) => {
    const allRows = Array.from(chat.querySelectorAll<HTMLElement>('.pc-row'));
    const rects = allRows.map((row) => {
      const rect = row.getBoundingClientRect();
      const avatar = row.querySelector<HTMLElement>('.pc-avatar');
      const avatarRect = avatar?.getBoundingClientRect();
      return {
        me: row.classList.contains('me'),
        top: rect.top,
        bottom: rect.bottom,
        height: rect.height,
        center: rect.top + rect.height / 2,
        avatarCenter: avatarRect ? avatarRect.top + avatarRect.height / 2 : Number.NaN,
        avatarHeight: avatarRect?.height ?? 0,
        avatarTop: avatarRect?.top ?? Number.NaN,
      };
    });
    return rects;
  });

  // Every message — including consecutive messages from the same sender — has its own
  // avatar whose top edge lines up with the top of its bubble / media card, as in iOS WeChat.
  for (const row of metrics) {
    expect(row.avatarHeight).toBeGreaterThanOrEqual(38);
    expect(Math.abs(row.avatarTop - row.top)).toBeLessThanOrEqual(1.6);
    expect(row.avatarCenter).toBeGreaterThanOrEqual(row.top);
    expect(row.avatarCenter).toBeLessThanOrEqual(row.bottom);
  }

  const sameSenderGaps: number[] = [];
  const crossSenderGaps: number[] = [];
  for (let i = 0; i < metrics.length - 1; i += 1) {
    const gap = metrics[i + 1].top - metrics[i].bottom;
    if (metrics[i].me === metrics[i + 1].me) sameSenderGaps.push(gap);
    else if (gap < 30) crossSenderGaps.push(gap); // ignore gaps that also contain a timestamp separator
  }
  expect(sameSenderGaps.length).toBeGreaterThanOrEqual(2);
  expect(crossSenderGaps.length).toBeGreaterThanOrEqual(4);
  for (const gap of sameSenderGaps) {
    // Consecutive messages keep a compact but readable rhythm; all avatars remain visible.
    expect(gap).toBeGreaterThanOrEqual(10);
    expect(gap).toBeLessThanOrEqual(18);
  }
  for (const gap of crossSenderGaps) {
    expect(gap).toBeGreaterThanOrEqual(10);
    expect(gap).toBeLessThanOrEqual(18);
  }

  // The top bar uses a translucent frosted fill and blur filter styling.
  const glass = await phone.locator('.pc-top-glass').evaluate((nav) => {
    const style = getComputedStyle(nav);
    return {
      backdrop: style.backdropFilter || style.webkitBackdropFilter || '',
      background: style.backgroundColor,
      position: style.position,
    };
  });
  expect(glass.backdrop).toContain('blur');
  expect(glass.background).toMatch(/rgba\(/);
  expect(glass.position).toBe('relative');
  const brand = await phone.locator('.pc-status-clock').evaluate((el) => getComputedStyle(el).fontFamily);
  expect(brand).toMatch(/PingFang SC|Microsoft YaHei/);

  await page.screenshot({ path: path.join(outDir, '11-message-layout.png') });
  expect(errors).toEqual([]);
});

test('12 · 表情面板：标题、连续发送、光标插入、原创素材选择与收藏', async ({ page }) => {
  const errors = collectErrors(page);
  await openStudio(page);
  const phone = page.getByTestId('phone-preview');
  const editor = page.getByTestId('message-text-input');
  const popover = page.getByTestId('emoji-popover');
  const glyphs = popover.locator('.ep-glyph-grid .ep-glyph-btn');

  await page.getByTestId('phone-emoji-button').click();
  await expect(popover).toBeVisible();
  await expect(popover.locator('.ep-panel-title')).toHaveText('表情');
  await expect(page.getByTestId('emoji-mode-insert')).toBeDisabled();
  await page.getByTestId('emoji-tab-emoji').click();
  await glyphs.first().click();
  await expect(page.locator('.message-item')).toHaveCount(12);
  await expect(popover).toBeVisible();

  await page.getByTestId('emoji-popover-close').click();
  await page.locator('.message-item').first().click();
  await editor.evaluate((el: HTMLTextAreaElement) => {
    el.focus();
    el.setSelectionRange(0, 0);
  });
  await page.getByTestId('phone-emoji-button').click();
  await expect(popover).toBeVisible();
  await expect(page.getByTestId('emoji-mode-insert')).toBeEnabled();
  await page.getByTestId('emoji-tab-emoji').click();
  await expect(glyphs.first()).toBeVisible();
  await glyphs.first().click();
  await expect(editor).toHaveValue('😀周末要不要去江边看日落？');
  await glyphs.nth(1).click();
  await expect(editor).toHaveValue('😀😁周末要不要去江边看日落？');
  expect(await editor.evaluate((el: HTMLTextAreaElement) => el.selectionStart)).toBe(4);
  await expect(page.locator('.message-item')).toHaveCount(12);
  await expect(popover).toBeVisible();
  await page.screenshot({ path: path.join(outDir, '12-emoji-insert.png') });

  await page.getByTestId('emoji-mode-send').click();
  await glyphs.nth(2).click();
  await expect(page.locator('.message-item')).toHaveCount(13);
  await page.getByTestId('emoji-tab-builtin').click();
  await expect(popover.locator('.ep-builtin-main')).toHaveCount(8);
  await popover.locator('.ep-builtin-main').first().click();
  await expect(page.locator('.message-item')).toHaveCount(14);
  await expect(phone.locator('.pc-sticker-custom img').last()).toBeVisible();

  await page.getByTestId('emoji-popover-close').click();
  await page.getByTestId('tab-stickers').click();
  await expect(page.getByTestId('sticker-tab-builtin')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.builtin-lib-card')).toHaveCount(27);
  await expect(page.getByTestId('sticker-tab-favorites')).toContainText('收藏表情');
  await expect(page.getByTestId('sticker-tab-favorites')).toContainText('8');
  await page.getByTestId('sticker-tab-favorites').click();
  await expect(page.getByTestId('favorite-builtins').locator('.lib-fav-asset-cell')).toHaveCount(1);
  await page.getByTestId('favorite-builtins').locator('.lib-fav-asset-main').first().click();
  await expect(page.locator('.message-item')).toHaveCount(15);
  expect(errors).toEqual([]);
});

test('13 · 引用回复：右键菜单、快照独立、输入条发送与移除引用', async ({ page }) => {
  const errors = collectErrors(page);
  await openStudio(page);
  const phone = page.getByTestId('phone-preview');
  const firstRow = phone.locator('.pc-row[data-message-id]').first();
  await expect(firstRow.locator('.pc-bubble')).toHaveText('周末要不要去江边看日落？');
  await firstRow.click({ button: 'right' });
  const menu = page.getByTestId('message-context-menu');
  await expect(menu).toBeVisible();
  await expect(page.getByTestId('context-quote')).toBeVisible();
  await expect(page.getByTestId('context-duplicate')).toBeVisible();
  await expect(page.getByTestId('context-edit')).toBeVisible();
  await expect(page.getByTestId('context-delete')).toBeVisible();
  await page.getByTestId('context-quote').click();
  await expect(page.getByTestId('quote-compose')).toBeVisible();
  await expect(page.getByTestId('quote-draft')).toContainText('周末要不要去江边看日落？');
  await page.getByTestId('quote-reply-input').fill('好呀，茶我来请！');
  await page.getByTestId('quote-reply-send').click();
  await expect(page.locator('.message-item')).toHaveCount(12);
  const newest = phone.locator('.pc-row[data-message-id]').last();
  await expect(newest.locator('[data-testid="message-quote"]')).toContainText('林小满：周末要不要去江边看日落？');
  await expect(newest.locator('.pc-bubble')).toContainText('好呀，茶我来请！');

  // Editing the original must not rewrite the quoted snapshot stored on the new message.
  await page.locator('.message-item').first().click();
  await page.getByTestId('message-text-input').fill('原消息已被改写，不应影响引用');
  await expect(phone.locator('.pc-row[data-message-id]').first().locator('.pc-bubble')).toHaveText('原消息已被改写，不应影响引用');
  await expect(newest.locator('[data-testid="message-quote"]')).toContainText('林小满：周末要不要去江边看日落？');

  await page.locator('.message-item').last().click();
  await expect(page.getByTestId('inspector-quote')).toBeVisible();
  await expect(page.getByTestId('inspector-quote')).toContainText('林小满：周末要不要去江边看日落？');
  await page.screenshot({ path: path.join(outDir, '13-quote-reply.png') });
  await page.getByTestId('inspector-remove-quote').click();
  await expect(newest.locator('[data-testid="message-quote"]')).toHaveCount(0);
  await expect(newest.locator('.pc-bubble')).toHaveText('好呀，茶我来请！');
  expect(errors).toEqual([]);
});

test('14 · 模拟内容标识：默认关闭、自定义文案/位置，导出与预览使用相同配置', async ({ page }) => {
  const errors = collectErrors(page);
  await openStudio(page);
  const phone = page.getByTestId('phone-preview');
  const toolbar = page.getByTestId('preview-marker-toolbar');
  await expect(phone.locator('[data-testid="simulation-mark"]')).toHaveCount(0);
  await expect(page.getByTestId('simulation-mark-toggle')).not.toBeChecked();

  await page.getByTestId('marker-text-input').fill('演示内容 · 请勿当真');
  await page.getByTestId('marker-position-top-left').click();
  await page.getByTestId('simulation-mark-toggle').check();
  const mark = phone.locator('[data-testid="simulation-mark"]');
  await expect(mark).toBeVisible();
  await expect(mark).toHaveText('演示内容 · 请勿当真');
  await expect(mark).toHaveAttribute('data-position', 'top-left');
  const markMetrics = await phone.evaluate((rootEl) => {
    const chat = rootEl.querySelector('.pc-chat')!.getBoundingClientRect();
    const markEl = rootEl.querySelector('[data-testid="simulation-mark"]')!.getBoundingClientRect();
    const status = rootEl.querySelector('[data-testid="phone-status"]')!.getBoundingClientRect();
    return { chatLeft: chat.left, chatTop: chat.top, top: markEl.top, left: markEl.left, statusBottom: status.bottom };
  });
  expect(markMetrics.left).toBeGreaterThanOrEqual(markMetrics.chatLeft);
  expect(markMetrics.top).toBeGreaterThanOrEqual(markMetrics.chatTop - 1);
  expect(markMetrics.top).toBeGreaterThan(markMetrics.statusBottom);
  await toolbar.screenshot({ path: path.join(outDir, '14-marker-toolbar.png') });
  await page.screenshot({ path: path.join(outDir, '14-marker-on.png') });

  await page.getByTestId('open-export').click();
  const modal = page.getByTestId('export-modal');
  await expect(modal).toBeVisible();
  await expect(page.locator('[data-testid="phone-export"] [data-testid="simulation-mark"]')).toHaveText('演示内容 · 请勿当真');
  await expect(page.locator('[data-testid="phone-export"] [data-testid="simulation-mark"]')).toHaveAttribute('data-position', 'top-left');
  await page.getByTestId('export-preset-standard').click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('run-export').click();
  const download = await downloadPromise;
  const exported = path.join(outDir, '14-export-with-marker.png');
  await download.saveAs(exported);
  const png = readPng(exported);
  expect(png.width).toBe(390);
  expect(png.height).toBeGreaterThan(900);
  expect(png.bytes).toBeGreaterThan(25_000);
  await expect(page.getByTestId('export-result')).toBeVisible();
  await page.getByTestId('export-modal').getByLabel('关闭', { exact: true }).click();

  await page.getByTestId('simulation-mark-toggle').uncheck();
  await expect(phone.locator('[data-testid="simulation-mark"]')).toHaveCount(0);
  await page.getByTestId('marker-position-bottom-right').click();
  await page.getByTestId('simulation-mark-toggle').check();
  await expect(mark).toHaveClass(/at-bottom/);
  await expect(mark).toHaveClass(/at-right/);
  expect(errors).toEqual([]);
});

test('15 · 状态栏：手动输入、常用组合、字段锁定、独立随机、保存与导出同步', async ({ page }) => {
  const errors = collectErrors(page);
  await openStudio(page);
  const phone = page.getByTestId('phone-preview');
  const status = phone.getByTestId('phone-status');
  await page.getByTestId('tab-status').click();
  const inspector = page.getByTestId('status-inspector');
  await expect(inspector).toBeVisible();

  await page.getByTestId('status-hour-input').fill('8');
  await page.getByTestId('status-minute-input').fill('5');
  await page.getByTestId('status-battery-input').fill('73');
  await page.getByTestId('status-network-5g').click();
  await page.getByTestId('status-signal-2').click();
  await page.getByTestId('status-charging').check({ force: true });
  await expect(page.getByTestId('status-inspector')).toBeVisible();
  await expect(status.locator('.pc-status-clock')).toHaveText('08:05');
  await expect(phone.locator('.pc-battery')).toHaveAttribute('aria-label', /电量 73%.*充电中/);
  await expect(phone.locator('.pc-network')).toHaveText('5G');

  // Save the current status as a named combination.
  await page.getByTestId('status-preset-save').click();
  await page.getByTestId('preset-name-input').fill('早八通勤');
  await page.getByTestId('preset-save-confirm').click();
  const presetRow = inspector.locator('.status-preset-row').first();
  await expect(presetRow).toContainText('早八通勤');
  const presetTestId = await presetRow.getAttribute('data-testid');
  expect(presetTestId).toMatch(/^status-preset-/);
  const presetId = presetTestId!.replace('status-preset-', '');

  // Change everything manually, then apply the saved combination.
  await page.getByTestId('status-hour-input').fill('21');
  await page.getByTestId('status-minute-input').fill('30');
  await page.getByTestId('status-battery-input').fill('42');
  await page.getByTestId('status-network-wifi').click();
  await expect(status.locator('.pc-status-clock')).toHaveText('21:30');
  await expect(phone.locator('.pc-network')).toHaveText('Wi-Fi');
  await page.getByTestId(`status-preset-apply-${presetId}`).click();
  await expect(status.locator('.pc-status-clock')).toHaveText('08:05');
  await expect(phone.locator('.pc-battery')).toHaveAttribute('aria-label', /电量 73%，充电中/);
  await expect(phone.locator('.pc-network')).toHaveText('5G');

  // Lock battery and signal, and only leave "时间" enabled for random generation.
  await page.getByTestId('status-lock-battery').click();
  await page.getByTestId('status-lock-signal').click();
  await expect(page.getByTestId('status-lock-battery')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('status-lock-signal')).toHaveAttribute('aria-pressed', 'true');
  for (const rule of ['battery', 'charging', 'network', 'muted']) {
    await page.getByTestId(`status-rule-${rule}`).click();
    await expect(page.getByTestId(`status-rule-${rule}`)).toHaveAttribute('aria-checked', 'false');
  }
  const randomButton = page.getByTestId('status-random');
  await randomButton.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(outDir, '15-status-controls.png') });
  let clock = '';
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await randomButton.click();
    clock = (await status.locator('.pc-status-clock').innerText()).trim();
    if (clock !== '08:05') break;
  }
  expect(clock).not.toBe('08:05');
  expect(clock).toMatch(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
  await expect(phone.locator('.pc-battery')).toHaveAttribute('aria-label', /电量 73%，充电中/);
  await expect(phone.locator('.pc-network')).toHaveText('5G');
  expect(await phone.locator('.pc-status-right svg rect[opacity="1"]').count()).toBe(2);

  // Saving persists status, clock, lock state, rules, and saved presets into the project file.
  const savedPath = path.join(outDir, '15-status-persisted.wxchat');
  const saveDownload = page.waitForEvent('download');
  await page.getByTestId('save-project').click();
  const saved = await saveDownload;
  await saved.saveAs(savedPath);
  const savedProject = JSON.parse(fs.readFileSync(savedPath, 'utf8'));
  expect(savedProject.statusBar.battery).toBe(73);
  expect(savedProject.statusBar.charging).toBe(true);
  expect(savedProject.statusBar.network).toBe('5g');
  expect(savedProject.statusLocks.battery).toBe(true);
  expect(savedProject.statusLocks.signal).toBe(true);
  expect(savedProject.statusRandomRules.time).toBe(true);
  expect(savedProject.statusRandomRules.battery).toBe(false);
  expect(savedProject.statusPresets[0].name).toBe('早八通勤');
  expect(savedProject.statusPresets[0].status.battery).toBe(73);
  const persistedClock = (await status.locator('.pc-status-clock').innerText()).trim();

  // The export canvas sees the same persisted status.
  await page.getByTestId('open-export').click();
  const modal = page.getByTestId('export-modal');
  await expect(page.locator('[data-testid="phone-export"] .pc-status-clock')).toHaveText(persistedClock);
  await expect(page.locator('[data-testid="phone-export"] .pc-battery')).toHaveAttribute('aria-label', /电量 73%，充电中/);
  await page.getByTestId('export-preset-standard').click();
  const exportDownload = page.waitForEvent('download');
  await page.getByTestId('run-export').click();
  const exported = await exportDownload;
  const exportedPath = path.join(outDir, '15-status-export.png');
  await exported.saveAs(exportedPath);
  const png = readPng(exportedPath);
  expect(png.width).toBe(390);
  expect(png.bytes).toBeGreaterThan(25_000);
  await expect(page.getByTestId('export-result')).toBeVisible();
  await page.getByTestId('export-modal').getByLabel('关闭', { exact: true }).click();

  // Reopen the saved file after loading another project and verify browser state restoration.
  // Picking an export preset updates exportWidth, so the project is dirty again.
  // Accept the native "unsaved changes" confirmation before loading the demo.
  page.once('dialog', async (dialog) => {
    expect(dialog.message()).toContain('未保存');
    await dialog.accept();
  });
  await page.getByTestId('load-demo').click();
  await expect(phone.locator('.pc-status-clock')).toHaveText('16:24');
  const openChooser = page.waitForEvent('filechooser');
  await page.getByTestId('open-project').click();
  (await openChooser).setFiles(savedPath);
  await expect(page.getByTestId('toast')).toContainText('已打开项目');
  await page.getByTestId('tab-status').click();
  await expect(phone.locator('.pc-status-clock')).toHaveText(persistedClock);
  await expect(phone.locator('.pc-battery')).toHaveAttribute('aria-label', /电量 73%，充电中/);
  await expect(page.getByTestId('status-lock-battery')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('status-lock-signal')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('status-rule-battery')).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('.status-preset-row').first()).toContainText('早八通勤');
  expect(errors).toEqual([]);
});

test('16 · 位置卡片：自定义标记名称与图钉位置实时更新', async ({ page }) => {
  const errors = collectErrors(page);
  await openStudio(page);
  const phone = page.getByTestId('phone-preview');
  const locationRow = phone.locator('.pc-row[data-kind="location"]');
  await page.locator('.message-item').filter({ hasText: '[位置] 江畔晚风观景台' }).click();
  await expect(page.getByTestId('location-editor')).toBeVisible();
  await page.getByTestId('loc-marker-label').fill('集合点 · 江边');
  const marker = locationRow.locator('.pc-map-marker');
  await expect(marker.locator('.pc-map-marker-label')).toHaveText('集合点 · 江边');
  await page.getByTestId('loc-marker-x').fill('72');
  await page.getByTestId('loc-marker-y').fill('38');
  await expect(marker).toHaveAttribute('style', /left:\s*72%/);
  await expect(marker).toHaveAttribute('style', /top:\s*38%/);
  const markerBox = await marker.boundingBox();
  const cardBox = await locationRow.boundingBox();
  expect(markerBox).not.toBeNull();
  expect(cardBox).not.toBeNull();
  expect(markerBox!.x).toBeGreaterThan(cardBox!.x);
  expect(markerBox!.x).toBeLessThan(cardBox!.x + cardBox!.width);
  expect(markerBox!.y).toBeGreaterThanOrEqual(cardBox!.y);
  expect(markerBox!.y).toBeLessThan(cardBox!.y + cardBox!.height);
  await page.locator('.inspector-pane').screenshot({ path: path.join(outDir, '16-location-inspector.png') });
  expect(errors).toEqual([]);
});
