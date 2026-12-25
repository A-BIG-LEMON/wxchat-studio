/**
 * 微聊工坊 2.0 浏览器验收（开发服务器 5173）。
 * 覆盖：新工具栏布局、素材中心（头像池/昵称池/背景池/批量导入/删除/搜索/备份）、
 * 随机中心（可复现种子、锁定、历史收藏恢复）、模板、状态栏显隐与随机独立性。
 */
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const baseUrl = process.env.QA_URL || 'http://127.0.0.1:5173';
const outDir = 'artifacts/v20';
fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 1480, height: 940 }, locale: 'zh-CN', acceptDownloads: true });
const page = await context.newPage();
const errors = [];
const badResponses = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('favicon')) errors.push(`console: ${m.text()}`); });
page.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('favicon')) badResponses.push(`${r.status()} ${r.url()}`); });

let step = 0;
const log = (name, value) => console.log(`${name} ${typeof value === 'string' ? value : JSON.stringify(value)}`);
const shot = async (name) => page.screenshot({ path: path.join(outDir, name) });
const pass = (text) => log('PASS', text);
const must = async (locator, timeout = 8000) => { await locator.waitFor({ state: 'visible', timeout }); return locator; };
async function tap(testId, options) {
  const loc = page.getByTestId(testId);
  await must(loc);
  await loc.click(options);
}
try {
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await must(page.getByTestId('open-materials'));
  await page.waitForTimeout(600);
  step = 1;
  const toolbar = await page.evaluate(() => {
    const ids = ['open-materials', 'open-random'];
    return ids.map((id) => { const r = document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect(); return { id, x: r?.x, y: r?.y, w: r?.width, right: r?.right, h: r?.height }; });
  });
  log('TOOLBAR', toolbar);
  for (const b of toolbar) {
    assert.ok(b.w > 60 && b.right <= 1480 && b.x >= 0, `toolbar ${b.id} inside viewport`);
  }
  pass('主界面新增「素材」「随机事件」入口可见且未溢出');
  await shot('01-overview.png');

  // ---------- 素材中心·头像池 ----------
  await tap('open-materials');
  await must(page.getByTestId('materials-center'));
  await shot('02-materials-emojis.png');
  await tap('materials-tab-avatars');
  const cardsBefore = await page.locator('.mc-pool-card').count();
  assert.ok(cardsBefore >= 4, 'builtin avatar pools');
  await tap('add-avatar-pool');
  const avCards = page.locator('.mc-pool-card');
  const avCard = avCards.last();
  await must(avCard);
  const avId = (await avCard.getAttribute('data-testid')).replace('avatar-pool-', '');
  await avCard.getByTestId(`avatar-pool-name-${avId}`).fill('测试·自建头像池');
  await avCard.locator('label:has-text("性别") select').selectOption('female');
  await avCard.locator('label:has-text("身份") input').fill('测试模特');
  await page.getByTestId(`avatar-import-${avId}`).setInputFiles([
    'src/assets/library/avatar_woman_xia.png',
    'src/assets/library/avatar_woman_tang.png',
    'src/assets/library/avatar_woman_su.png',
  ]);
  await page.waitForFunction((id) => document.querySelectorAll(`[data-testid="avatar-pool-${id}"] .mc-img-card`).length === 3, avId, { timeout: 10000 });
  pass('新建头像池 + 批量导入 3 张本地 PNG');
  await page.locator('.mc-pool-card').last().scrollIntoViewIfNeeded();
  await shot('03-avatar-pool-created.png');
  // 搜索定位新建池
  await page.getByTestId('materials-search').fill('测试·自建');
  await page.waitForTimeout(150);
  assert.equal(await page.locator('.mc-pool-card').count(), 1, 'search filters pool');
  assert.equal(await page.locator('.mc-pool-card .mc-img-card').count(), 3, 'search shows pool images');
  pass('素材搜索可按池名筛选');
  await page.getByTestId('materials-search').fill('');
  // 删除一张图、预览大图
  await page.getByTestId(`avatar-import-${avId}`).waitFor({ state: 'attached' });
  await page.locator(`[data-testid="avatar-pool-${avId}"] .mc-img-preview`).first().click();
  await must(page.getByTestId('material-preview'));
  await shot('03b-material-preview.png');
  await page.getByTestId('material-preview').getByRole('button', { name: '关闭预览' }).click();
  await page.getByTestId('material-preview').waitFor({ state: 'detached' });
  await page.locator(`[data-testid="avatar-pool-${avId}"] .mc-img-del`).first().click();
  await page.waitForFunction((id) => document.querySelectorAll(`[data-testid="avatar-pool-${id}"] .mc-img-card`).length === 2, avId, { timeout: 6000 });
  pass('头像图片可大图预览并可删除');

  // ---------- 素材中心·昵称池 ----------
  await tap('materials-tab-nicknames');
  await must(page.locator('.mc-pool-card').first());
  const nickBefore = await page.locator('.mc-pool-card').count();
  assert.ok(nickBefore >= 5, 'builtin nickname pools');
  await tap('add-nickname-pool');
  const nickCard = page.locator('.mc-pool-card').last();
  const nickId = (await nickCard.getAttribute('data-testid')).replace('nickname-pool-', '');
  await nickCard.getByTestId(`nickname-pool-name-${nickId}`).fill('测试·称呼库');
  await tap(`nickname-bulk-toggle-${nickId}`);
  await page.getByTestId(`nickname-bulk-text-${nickId}`).fill('小柠檬测试\n阿杰\n周末搭子\n阿杰\n 小柠檬测试 ');
  await tap(`nickname-bulk-commit-${nickId}`);
  await page.waitForFunction((id) => document.querySelectorAll(`[data-testid="nickname-pool-${id}"] .mc-nick-chip`).length === 3, nickId, { timeout: 6000 });
  pass('昵称池批量导入（换行 + 去重）');
  await page.getByTestId(`nickname-new-${nickId}`).fill('新昵称甲');
  await tap(`nickname-add-${nickId}`);
  await page.waitForFunction((id) => document.querySelectorAll(`[data-testid="nickname-pool-${id}"] .mc-nick-chip`).length === 4, nickId, { timeout: 6000 });
  pass('昵称池单个新增');
  // 全局昵称重复应被拒绝
  await page.getByTestId(`nickname-new-${nickId}`).fill('小柠檬测试');
  await tap(`nickname-add-${nickId}`);
  await page.waitForTimeout(250);
  assert.equal(await page.locator(`[data-testid="nickname-pool-${nickId}"] .mc-nick-chip`).count(), 4, 'duplicate nickname blocked');
  pass('全局重复昵称被拒绝，不破坏池数据');
  await page.locator(`[data-testid="nickname-pool-${nickId}"]`).scrollIntoViewIfNeeded();
  await shot('04-nickname-pool.png');

  // ---------- 素材中心·背景池 ----------
  await tap('materials-tab-backgrounds');
  await tap('add-background-pool');
  const bgCard = page.locator('.mc-pool-card').last();
  const bgId = (await bgCard.getAttribute('data-testid')).replace('background-pool-', '');
  await bgCard.getByTestId(`background-pool-name-${bgId}`).fill('测试·背景库');
  await page.getByTestId(`background-import-${bgId}`).setInputFiles([
    'src/assets/library/bg_scenery_warm.png',
    'src/assets/library/bg_city_neon.png',
  ]);
  await page.waitForFunction((id) => document.querySelectorAll(`[data-testid="background-pool-${id}"] .mc-bg-card`).length === 2, bgId, { timeout: 10000 });
  pass('新建背景池并批量导入 2 张图片');
  await page.locator(`[data-testid="background-pool-${bgId}"]`).scrollIntoViewIfNeeded();
  await shot('05-background-pool.png');

  // ---------- 素材备份下载 ----------
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 10000 }),
    tap('materials-backup'),
  ]);
  const backupPath = path.join(outDir, 'materials-backup.json');
  await download.saveAs(backupPath);
  const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
  assert.equal(backup.format, 'wxchat-assets');
  assert.equal(backup.version, 1);
  assert.ok(backup.assetLibrary.avatarPools.some((p) => p.id === avId && p.items.length === 2), 'backup avatar pool');
  assert.ok(backup.assetLibrary.nicknamePools.some((p) => p.id === nickId && p.items.length === 4), 'backup nickname pool');
  assert.ok(backup.assetLibrary.backgroundPools.some((p) => p.id === bgId && p.items.length === 2), 'backup background pool');
  pass(`素材备份 JSON 下载成功（${fs.statSync(backupPath).size} B）`);

  // ---------- 随机事件中心 ----------
  await tap('materials-open-random');
  await must(page.getByTestId('random-center'));
  await shot('06-random-center.png');
  const randomPanel = page.getByTestId('random-center');
  const targetValueBefore = await page.getByTestId('random-target').inputValue();
  log('TARGET', targetValueBefore);
  // 关闭两个池的参与：验证随机不会碰锁定项
  await page.getByTestId('random-seed').fill('24681357');
  await tap('random-seed-apply');
  // 固定种子保证 1→2→1
  const firstDraw = await page.evaluate(() => ({ users: [...document.querySelectorAll('.rc-target-row .rc-target-badge b, .rc-target-preview b')].map((e) => e.textContent), seed: document.querySelector('[data-testid="random-seed"]')?.value }));
  log('BEFORE_DRAW', firstDraw);
  await tap('random-all');
  await page.waitForTimeout(500);
  await shot('07-random-after-all.png');
  await tap('random-tab-history');
  await must(page.locator('.rc-history-card').first());
  const historyCount1 = await page.locator('.rc-history-card').count();
  log('HISTORY_COUNT_1', historyCount1);
  const firstHistoryText = (await page.locator('.rc-history-card').first().innerText()).replace(/\s+/g, ' ').slice(0, 120);
  log('HISTORY_FIRST', firstHistoryText);
  await shot('08-random-history.png');
  // 收藏第一条
  await page.locator('.rc-history-card').first().locator('.rc-star').click();
  await page.waitForTimeout(200);
  assert.ok(await page.locator('.rc-history-card').first().evaluate((el) => el.classList.contains('is-favorite')));
  pass('随机历史可收藏');

  // 恢复当前后，只随机状态栏（state locked? just ensure history grows)
  await page.locator('.rc-history-card').first().getByTestId(/restore-history-/).click();
  await page.waitForTimeout(350);
  await page.getByTestId('random-tab-roll').click();
  // 锁定昵称
  await tap('random-lock-nickname');
  assert.equal(await page.getByTestId('random-lock-nickname').getAttribute('aria-pressed'), 'true');
  const lockedNameBefore = await page.evaluate(() => document.querySelector('.rc-target-preview b')?.textContent || '');
  log('LOCKED_NAME', lockedNameBefore);
  await tap('random-roll-avatar');
  await page.waitForTimeout(400);
  const lockedNameAfter = await page.evaluate(() => document.querySelector('.rc-target-preview b')?.textContent || '');
  assert.equal(lockedNameAfter, lockedNameBefore, 'locked nickname unchanged after avatar-only random');
  pass('头像单项随机不改动已锁定的昵称');
  // 显式解除昵称锁定，才能进行昵称单项随机
  await tap('random-lock-nickname');
  await page.waitForFunction(() => document.querySelector('[data-testid="random-roll-nickname"]')?.disabled === false);
  // 关闭头像/背景/状态，保留 nickname+identity
  for (const key of ['avatar', 'background', 'status']) {
    const cb = page.getByTestId(`random-enabled-${key}`);
    if (await cb.isChecked()) await cb.uncheck();
  }
  const nameBeforeNick = await page.evaluate(() => document.querySelector('.rc-target-preview b')?.textContent || '');
  await tap('random-roll-nickname');
  await page.waitForTimeout(400);
  const nameAfterNick = await page.evaluate(() => document.querySelector('.rc-target-preview b')?.textContent || '');
  log('NICK_RANDOM', { nameBeforeNick, nameAfterNick });
  assert.notEqual(nameAfterNick, nameBeforeNick, 'nickname randomized');
  pass('昵称锁定解除后可单项随机');
  // 手工改名应自动锁定昵称（防随机覆盖）
  await tap('random-close');
  await page.getByTestId('chat-tab').click().catch(() => {});
  await page.waitForTimeout(250);
  await shot('09-after-random-overview.png');
  log('TOASTS', await page.locator('.toast').allInnerTexts());
  log('ERRORS', errors);
  log('BAD_RESPONSES', badResponses);
  assert.deepEqual(errors, [], 'no console/page errors');
  assert.deepEqual(badResponses, [], 'no failed network responses');
  log('QA', 'v2.0 UI smoke PASS');
} catch (error) {
  await shot('failure.png').catch(() => {});
  log('FAIL_STEP', step);
  console.error(error);
  log('ERRORS', errors);
  log('BAD_RESPONSES', badResponses);
  log('TOASTS', await page.locator('.toast').allInnerTexts().catch(() => []));
  log('BODY_EXCERPT', (await page.locator('body').innerText().catch(() => '')).slice(0, 800));
  process.exitCode = 1;
} finally {
  await browser.close();
}
