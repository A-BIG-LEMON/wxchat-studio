import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const qaDir = path.join(root, 'artifacts', 'qa');
const assets = path.join(root, 'src', 'assets');
const icons = path.join(root, 'src-tauri', 'icons');
const fixtures = path.join(root, 'tests', 'fixtures');
fs.mkdirSync(qaDir, { recursive: true });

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
  expect(data.subarray(12, 16).toString('ascii')).toBe('IHDR');
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20), bytes: data.length };
}

test('01 · iOS 手机预览与桌面编辑器完整呈现', async ({ page }) => {
  const errors = collectErrors(page);
  await openStudio(page);
  const phone = page.getByTestId('phone-preview');
  await expect(phone.getByTestId('phone-status')).toContainText('16:24');
  await expect(phone.getByTestId('phone-status')).toContainText('5G');
  await expect(phone.getByTestId('phone-status')).toContainText('68');
  await expect(phone.getByTestId('phone-unread')).toHaveText('3');
  await expect(phone.locator('.pc-nav-title')).toHaveText('周末小聚 🍲');
  await expect(phone.locator('.pc-row')).toHaveCount(11);
  await expect(phone.locator('.pc-row[data-kind="location"] .pc-location-name')).toHaveText('江畔晚风观景台');
  await expect(phone.locator('.pc-row[data-kind="redPacket"]')).toContainText('周末开心，奶茶我请');
  await expect(phone.locator('.pc-row[data-kind="transfer"] .pc-transfer-amount')).toContainText('¥128.50');
  await expect(phone.locator('.pc-row[data-kind="voice"]')).toContainText("6''");
  await expect(phone.locator('.pc-sticker-custom img')).toBeVisible();
  await expect(page.getByTestId('phone-export')).toBeAttached();
  await page.screenshot({ path: path.join(qaDir, 'e2e-01-studio.png') });
  expect(errors).toEqual([]);
});

test('02 · 空白项目、文字消息编辑、排序、复制与图片/GIF 导入', async ({ page }) => {
  const errors = collectErrors(page);
  await openStudio(page);
  await page.getByTestId('new-project').click();
  await expect(page.locator('.message-item')).toHaveCount(0);
  await expect(page.getByTestId('phone-preview').locator('.pc-empty-hint')).toContainText('还没有消息');

  // 以聊天对方身份发送一条文字，再在右侧修改内容与发送人
  await page.getByTestId('composer-sender').selectOption({ index: 1 });
  await page.getByTestId('add-text').click();
  await expect(page.locator('.message-item')).toHaveCount(1);
  const textInput = page.getByTestId('message-text-input');
  await expect(textInput).toHaveValue('新消息');
  const edited = '第一行：周末拍照\n第二行：保留换行与中文 "引号" 🪷';
  await textInput.fill(edited);
  const phone = page.getByTestId('phone-preview');
  await expect(phone.locator('.pc-row.other .pc-bubble.pc-text')).toHaveText(edited);
  await page.getByTestId('message-sender-select').selectOption({ index: 0 });
  await expect(phone.locator('.pc-row.me .pc-bubble.pc-text')).toHaveText(edited);
  await page.getByTestId('message-time-input').fill('18:30');
  await expect(phone.locator('.pc-time-row').last()).toContainText('18:30');

  // 第二条消息：发送人不同、气泡方向不同；通过列表上移改变顺序
  await page.getByTestId('composer-sender').selectOption({ index: 1 });
  await page.getByTestId('add-text').click();
  await expect(page.locator('.message-item')).toHaveCount(2);
  await textInput.fill('第二条：稍后把它排在前面');
  await expect(phone.locator('.pc-row.other .pc-bubble.pc-text')).toHaveText('第二条：稍后把它排在前面');
  await page.getByRole('button', { name: '上移 2', exact: true }).click();
  await expect(page.locator('.message-item').first()).toContainText('第二条：稍后把它排在前面');
  await expect(phone.locator('.pc-row').first()).toContainText('第二条：稍后把它排在前面');

  // 从属性面板复制当前选中消息；删除只作用于当前副本
  await page.getByTestId('inspector-duplicate').click();
  await expect(page.locator('.message-item')).toHaveCount(3);
  await page.getByTestId('inspector-delete').click();
  await expect(page.locator('.message-item')).toHaveCount(2);
  await expect(phone.locator('.pc-row')).toHaveCount(2);

  // 上传本地 JPG 为图片消息
  const imageChooser = page.waitForEvent('filechooser');
  await page.getByTestId('add-image').click();
  (await imageChooser).setFiles(path.join(assets, 'demo-sunset.jpg'));
  await expect(page.locator('.message-item')).toHaveCount(3);
  const image = phone.locator('.pc-image img').last();
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(640);

  // 上传 GIF 作为动图消息，仍应渲染为真实 img
  const gifChooser = page.waitForEvent('filechooser');
  await page.getByTestId('add-gif').click();
  (await gifChooser).setFiles(path.join(fixtures, 'sample.gif'));
  await expect(page.locator('.message-item')).toHaveCount(4);
  await expect(phone.locator('.pc-image img')).toHaveCount(2);
  await expect(phone.locator('.pc-row').last().locator('.pc-image img')).toHaveAttribute('src', /^data:image\/gif;base64,/);

  // 删除剩余文字消息，列表与预览保持同步
  await page.locator('.message-item').first().click();
  for (let i = 0; i < 2; i += 1) {
    await page.getByTestId('inspector-delete').click();
  }
  await expect(page.locator('.message-item')).toHaveCount(2);
  await expect(phone.locator('.pc-row')).toHaveCount(2);
  await page.screenshot({ path: path.join(qaDir, 'e2e-02-media.png') });
  expect(errors).toEqual([]);
});

test('03 · 语音、红包、转账、时间分隔与位置卡片裁剪', async ({ page }) => {
  const errors = collectErrors(page);
  await openStudio(page);
  await page.getByTestId('new-project').click();
  await expect(page.locator('.message-item')).toHaveCount(0);
  const phone = page.getByTestId('phone-preview');

  // 语音
  await page.getByTestId('add-voice').click();
  await page.getByTestId('voice-duration-input').fill('12');
  await expect(phone.locator('.pc-row[data-kind="voice"] .pc-voice')).toContainText("12''");

  // 红包
  await page.getByTestId('add-redPacket').click();
  await page.getByTestId('redpacket-greeting-input').fill('新年快乐，红包拿来');
  await expect(phone.locator('.pc-row[data-kind="redPacket"]')).toContainText('新年快乐，红包拿来');

  // 转账：金额格式化为两位小数，备注实时可见
  await page.getByTestId('add-transfer').click();
  await page.getByTestId('transfer-amount-input').fill('1234.5');
  await page.getByTestId('transfer-note-input').fill('设计稿尾款');
  await expect(phone.locator('.pc-row[data-kind="transfer"] .pc-transfer-amount')).toHaveText('¥1234.50');
  await expect(phone.locator('.pc-row[data-kind="transfer"]')).toContainText('设计稿尾款');

  // 位置：名称/地址 + 本地地图截图 + 裁剪缩放 + 拖动图钉
  await page.getByTestId('add-location').click();
  await page.getByTestId('loc-name').fill('江边小馆（测试地点）');
  await page.getByTestId('loc-address').fill('滨江路 18 号 · 二楼露台');
  await page.getByTestId('loc-marker-label').fill('江边小馆 · 入口');
  const location = phone.locator('.pc-row[data-kind="location"]');
  await expect(location.locator('.pc-location-name')).toHaveText('江边小馆（测试地点）');
  await expect(location.locator('.pc-location-address')).toHaveText('滨江路 18 号 · 二楼露台');
  await expect(location.locator('.pc-schematic-map')).toBeAttached();

  // 上传地图后会先进入「裁剪与标记」弹窗，点应用后才写回卡片。
  await page.getByTestId('map-file-input').setInputFiles(path.join(assets, 'demo-sunset.jpg'));
  await expect(page.getByTestId('map-crop-modal')).toBeVisible();
  await page.getByTestId('apply-map-crop').click();
  await expect(page.getByTestId('map-crop-modal')).toHaveCount(0);
  await expect(page.getByTestId('location-editor')).toContainText('已使用本地地图截图');
  await expect(location.locator('.pc-map-content img')).toBeVisible();
  await expect.poll(() => location.locator('.pc-map-content img').evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(640);
  await expect(page.getByTestId('open-map-cropper')).toBeEnabled();

  await page.getByTestId('open-map-cropper').click();
  await expect(page.getByTestId('map-crop-modal')).toBeVisible();
  const cropZoom = page.getByTestId('crop-zoom');
  await cropZoom.focus();
  for (let i = 0; i < 10; i += 1) await page.keyboard.press('ArrowRight');
  const markerSlider = page.getByRole('slider', { name: '地图标记位置' });
  await markerSlider.focus();
  for (let i = 0; i < 3; i += 1) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await expect(markerSlider).toHaveAttribute('aria-valuenow', '56');
  await page.getByTestId('apply-map-crop').click();
  await expect(page.getByTestId('map-crop-modal')).toHaveCount(0);
  await expect(location.locator('.pc-map-content img')).toBeVisible();
  await expect.poll(async () => Number(await page.getByTestId('loc-marker-x').inputValue())).toBeGreaterThan(52);
  const zoomValue = Number(await page.getByTestId('loc-zoom').inputValue());
  expect(zoomValue).toBeGreaterThan(1.1);
  await expect(location.locator('.pc-map-marker')).toContainText('江边小馆 · 入口');
  const markerLeft = await location.locator('.pc-map-marker').evaluate((el) => (el as HTMLElement).style.left);
  expect(parseFloat(markerLeft)).toBeGreaterThan(52);

  // 再验证主面板的图钉水平滑杆可独立微调
  await page.getByTestId('loc-marker-y').fill('70');
  const markerTop = await location.locator('.pc-map-marker').evaluate((el) => (el as HTMLElement).style.top);
  expect(parseFloat(markerTop)).toBeCloseTo(70, 2);

  // 时间分隔线
  await page.getByTestId('add-time').click();
  await expect(phone.locator('.pc-time-row[data-kind="time"]')).toHaveCount(1);
  await expect(page.locator('.message-item').last()).toContainText('时间分隔');
  await page.screenshot({ path: path.join(qaDir, 'e2e-03-location.png') });
  expect(errors).toEqual([]);
});

test('04 · 状态栏手动设置、随机生成与聊天内容隔离', async ({ page }) => {
  const errors = collectErrors(page);
  await openStudio(page);
  const phone = page.getByTestId('phone-preview');

  // 先制造用户聊天内容：修改会话名、消息正文、插入一条新消息
  await page.getByTestId('tab-chat').click();
  await page.getByTestId('chat-title-input').fill('状态测试群（请勿覆盖）');
  await expect(phone.locator('.pc-nav-title')).toHaveText('状态测试群（请勿覆盖）');
  await page.getByTestId('tab-message').click();
  await page.locator('.message-item').first().click();
  await page.getByTestId('message-text-input').fill('这条消息不应被状态随机改变');
  await page.getByTestId('composer-sender').selectOption({ index: 0 });
  await page.getByTestId('add-text').click();
  await page.getByTestId('message-text-input').fill('新增消息也不应丢失');
  await expect(phone.locator('.pc-row')).toHaveCount(12);

  // 手动设置：时间 08:05、Wi-Fi 3 格信号、电池 95%、充电、静音
  await page.getByTestId('tab-status').click();
  await expect(page.getByTestId('status-inspector')).toBeVisible();
  await page.getByTestId('status-hour-input').fill('8');
  await page.getByTestId('status-minute-input').fill('5');
  await expect(phone.locator('.pc-status-clock')).toHaveText('08:05');
  await page.getByTestId('status-battery-input').fill('95');
  await expect(phone.getByTestId('phone-status')).toContainText('95');
  await page.getByTestId('status-network-wifi').click();
  await page.getByTestId('status-wifi-bars-3').click();
  await expect(phone.locator('.pc-network')).toHaveText('Wi-Fi');
  await page.getByTestId('status-charging').check({ force: true });
  await expect(phone.locator('.pc-battery')).toHaveAttribute('aria-label', /充电中/);
  await page.getByTestId('status-muted').uncheck({ force: true });
  await expect(phone.locator('.pc-mute')).toHaveCount(0);
  await expect(page.locator('.status-source-badge')).toHaveText('手动设置');
  await page.screenshot({ path: path.join(qaDir, 'e2e-04-status-wifi.png') });

  // 返回随机模式并连续生成；取值范围与来源标识正确，聊天内容始终不变
  for (let round = 0; round < 4; round += 1) {
    await page.getByTestId('status-random').click();
    await expect(page.locator('.status-source-badge')).toContainText('随机生成');
    const clock = (await phone.locator('.pc-status-clock').innerText()).trim();
    expect(clock).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/);
    const battery = parseInt((await phone.locator('.pc-battery-text').innerText()).replace(/[^0-9]/g, ''), 10);
    expect(battery).toBeGreaterThanOrEqual(1);
    expect(battery).toBeLessThanOrEqual(100);
    expect(['4G', '5G', 'Wi-Fi']).toContain((await phone.locator('.pc-network').innerText()).trim());
    await expect(phone.locator('.pc-nav-title')).toHaveText('状态测试群（请勿覆盖）');
    await expect(phone.locator('.pc-row')).toHaveCount(12);
    await expect(phone.locator('.pc-row').last()).toContainText('新增消息也不应丢失');
  }
  await page.getByTestId('tab-message').click();
  await page.locator('.message-item').first().click();
  await expect(page.getByTestId('message-text-input')).toHaveValue('这条消息不应被状态随机改变');
  await page.screenshot({ path: path.join(qaDir, 'e2e-04-status-random.png') });
  expect(errors).toEqual([]);
});

test('05 · 表情连续发送、贴纸导入与聊天成员增删', async ({ page }) => {
  const errors = collectErrors(page);
  await openStudio(page);
  const phone = page.getByTestId('phone-preview');
  const before = 11;

  // 从收藏面板连续发送 Unicode Emoji
  await page.getByTestId('tab-stickers').click();
  await expect(page.getByTestId('sticker-library')).toBeVisible();
  const favorites = page.getByTestId('favorite-emojis').locator('button.emoji-main');
  await expect(favorites).toHaveCount(6);
  await favorites.nth(0).click();
  await favorites.nth(1).click();
  await favorites.nth(2).click();
  await expect(page.locator('.message-item')).toHaveCount(before + 3);
  await expect(phone.locator('.pc-sticker-emoji')).toHaveCount(3);

  // 自定义 Emoji 收藏 → 出现在收藏栏 → 发送
  await page.getByTestId('emoji-input').fill('🦊');
  await page.getByRole('button', { name: '收藏', exact: true }).click();
  await expect(favorites).toHaveCount(7);
  // 收藏后输入框会清空，再次粘贴同一个 Emoji 并发送
  await page.getByTestId('emoji-input').fill('🦊');
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await expect(page.locator('.message-item')).toHaveCount(before + 4);
  await expect(phone.locator('.pc-sticker-emoji').last()).toHaveText('🦊');

  // 新分类与本地贴纸导入（v1.1 起表情库默认展示「原创表情」，导入管理在「我的素材」）
  await page.getByTestId('sticker-tab-mine').click();
  await page.getByRole('button', { name: /新分类/ }).click();
  await page.getByTestId('new-category-input').fill('我的收藏');
  await page.getByRole('button', { name: '确定', exact: true }).click();
  await expect(page.getByRole('tab', { name: /我的收藏/ })).toBeVisible();
  await page.getByTestId('sticker-file-input').setInputFiles(path.join(icons, 'icon.png'));
  // 新建分类后会自动切到该分类，因此只显示刚导入的这一张
  await expect(page.locator('.sticker-card')).toHaveCount(1);
  const imported = page.locator('.sticker-card').last();
  await expect(imported.locator('.sticker-pick img')).toBeVisible();
  const customBefore = await phone.locator('.pc-sticker-custom').count();
  await imported.locator('.sticker-pick').click();
  await expect(page.locator('.message-item')).toHaveCount(before + 5);
  await expect(phone.locator('.pc-sticker-custom')).toHaveCount(customBefore + 1);
  await page.screenshot({ path: path.join(qaDir, 'e2e-05-stickers.png') });

  // 添加聊天成员、设置头像、以其身份发消息，再删除该成员
  const countAfterStickers = before + 5;
  await page.getByRole('tab', { name: /聊天成员/ }).click();
  await expect(page.locator('.user-card')).toHaveCount(3);
  await page.getByTestId('add-user').click();
  const modal = page.getByTestId('user-editor-modal');
  await expect(modal).toBeVisible();
  await page.getByTestId('user-name-input').fill('新朋友阿青');
  await page.getByTestId('avatar-file-input').setInputFiles(path.join(assets, 'demo-sticker.png'));
  await page.getByTestId('save-user').click();
  await expect(modal).toHaveCount(0);
  await expect(page.locator('.user-card')).toHaveCount(4);
  await expect(page.locator('.user-card').last()).toContainText('新朋友阿青');

  await page.getByRole('tab', { name: /消息记录/ }).click();
  await page.getByTestId('composer-sender').selectOption({ label: '新朋友阿青' });
  await page.getByTestId('add-text').click();
  await page.getByTestId('message-text-input').fill('阿青来报到，头像是我自己选的。');
  const lastRow = phone.locator('.pc-row').last();
  await expect(lastRow).toContainText('阿青来报到，头像是我自己选的。');
  await expect(lastRow).toHaveClass(/other/);
  await expect(lastRow.locator('img.pc-avatar')).toBeVisible();
  await expect(page.locator('.message-item')).toHaveCount(countAfterStickers + 1);

  await page.getByRole('tab', { name: /聊天成员/ }).click();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: '删除成员 新朋友阿青', exact: true }).click();
  await expect(page.locator('.user-card')).toHaveCount(3);
  await page.getByRole('tab', { name: /消息记录/ }).click();
  await expect(page.getByTestId('messages-tab')).toBeVisible();
  await expect(page.locator('.message-item')).toHaveCount(countAfterStickers);
  await expect(phone.locator('.pc-row')).toHaveCount(countAfterStickers);
  expect(errors).toEqual([]);
});

test('06 · 项目保存/打开回读与 PNG 标准、长图高清导出', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  await openStudio(page);
  const phone = page.getByTestId('phone-preview');

  // 保存为本地 .wxchat 项目文件（浏览器环境回退为下载）
  const savedPath = path.join(qaDir, 'e2e-saved.wxchat');
  const saveDownload = page.waitForEvent('download');
  await page.getByTestId('save-project').click();
  const downloaded = await saveDownload;
  expect(downloaded.suggestedFilename()).toMatch(/\.wxchat$/i);
  await downloaded.saveAs(savedPath);
  const saved = JSON.parse(fs.readFileSync(savedPath, 'utf8')) as {
    schemaVersion: number;
    meta: { name: string };
    chat: { title: string };
    messages: unknown[];
    exportWidth: number;
  };
  expect(saved.schemaVersion).toBe(1);
  expect(saved.messages).toHaveLength(11);
  expect(saved.meta.name).toBe('示例 · 周末小聚');
  expect(saved.chat.title).toBe('周末小聚 🍲');
  expect(saved.exportWidth).toBe(780);

  // 修改标题制造未保存状态，再重新打开刚保存的项目，验证确认与回读
  await page.getByTestId('tab-chat').click();
  await page.getByTestId('chat-title-input').fill('临时修改，不保存');
  await expect(phone.locator('.pc-nav-title')).toHaveText('临时修改，不保存');
  await page.getByTestId('tab-message').click();
  page.once('dialog', (dialog) => dialog.accept());
  const openChooser = page.waitForEvent('filechooser');
  await page.getByTestId('open-project').click();
  (await openChooser).setFiles(savedPath);
  await expect(phone.locator('.pc-nav-title')).toHaveText('周末小聚 🍲');
  await expect(page.locator('.message-item')).toHaveCount(11);
  await expect(page.getByTestId('toast')).toContainText('已打开项目');

  // 导出弹窗：标准 PNG（390 px 宽）
  await page.getByTestId('open-export').click();
  const modal = page.getByTestId('export-modal');
  await expect(modal).toBeVisible();
  await page.getByTestId('export-preset-standard').click();
  const widthInput = page.getByTestId('export-width-input');
  await expect(widthInput).toHaveValue('390');
  await page.screenshot({ path: path.join(qaDir, 'e2e-06-export-modal.png') });

  // 非法宽度：明确报错、禁用导出、失焦恢复上次合法值
  await widthInput.fill('100');
  await expect(modal.locator('.inline-error')).toBeVisible();
  await expect(page.getByTestId('run-export')).toBeDisabled();
  await widthInput.blur();
  await expect(widthInput).toHaveValue('390');
  await expect(modal.locator('.inline-error')).toHaveCount(0);
  await expect(page.getByTestId('run-export')).toBeEnabled();

  const standardPath = path.join(qaDir, 'e2e-export-standard.png');
  const standardDownload = page.waitForEvent('download');
  await page.getByTestId('run-export').click();
  const stdDl = await standardDownload;
  expect(stdDl.suggestedFilename()).toBe('示例 · 周末小聚.png');
  await stdDl.saveAs(standardPath);
  const standard = readPng(standardPath);
  expect(standard.width).toBe(390);
  expect(standard.height).toBeGreaterThan(844);
  expect(standard.height).toBeLessThan(4000);
  expect(standard.bytes).toBeGreaterThan(30_000);
  await expect(page.getByTestId('export-result')).toBeVisible();
  await expect(page.getByTestId('export-result')).toContainText(`390 × ${standard.height}`);
  await expect.poll(() => page.getByTestId('export-result-image').evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(390);
  await page.screenshot({ path: path.join(qaDir, 'e2e-06-export-done.png') });

  // 再次导出：长聊天超清（1170 px 宽，高度等比放大）
  await page.getByTestId('export-again').click();
  await page.getByTestId('export-preset-long').click();
  await expect(widthInput).toHaveValue('1170');
  const longPath = path.join(qaDir, 'e2e-export-long.png');
  const longDownload = page.waitForEvent('download');
  await page.getByTestId('run-export').click();
  const longDl = await longDownload;
  await longDl.saveAs(longPath);
  const long = readPng(longPath);
  expect(long.width).toBe(1170);
  expect(Math.abs(long.height - standard.height * 3)).toBeLessThanOrEqual(3);
  expect(long.bytes).toBeGreaterThan(standard.bytes * 2);
  await expect(page.getByTestId('export-result')).toContainText(`1170 × ${long.height}`);
  expect(errors).toEqual([]);
});

test('07 · 真实电量条、预览“＋”聚焦输入框与自定义 Emoji 严格校验', async ({ page }) => {
  const errors = collectErrors(page);
  await openStudio(page);
  const phone = page.getByTestId('phone-preview');
  const batteryFill = phone.locator('.pc-battery-fill');
  const batteryOverlay = phone.locator('.pc-battery-fill-text');

  // 初始 68%：白字正好覆盖 68% 的电池区域，而不是固定宽度。
  expect(await batteryFill.evaluate((el: HTMLElement) => el.style.width)).toBe('68%');
  expect(await batteryOverlay.evaluate((el: HTMLElement) => el.style.clipPath)).toContain('32%');

  await page.getByTestId('tab-status').click();
  await page.getByTestId('status-battery-input').fill('20');
  await expect(phone.getByTestId('phone-status')).toContainText('20');
  expect(await batteryFill.evaluate((el: HTMLElement) => el.style.width)).toBe('20%');
  expect(await batteryOverlay.evaluate((el: HTMLElement) => el.style.clipPath)).toContain('80%');
  await page.getByTestId('status-charging').check({ force: true });
  await expect(phone.locator('.pc-battery')).toHaveAttribute('aria-label', /充电中/);
  expect(await batteryFill.evaluate((el: HTMLElement) => el.style.width)).toBe('20%');

  // 在非消息面板点击预览里的“＋”：切回消息面板并聚焦“添加文字”按钮。
  await phone.locator('.pc-input-btn').last().click();
  await expect(page.getByTestId('messages-tab')).toBeVisible();
  await expect(page.getByTestId('add-text')).toBeFocused();

  // 中文、数字、多个 Emoji 都不允许作为单个自定义表情。
  await page.getByTestId('tab-stickers').click();
  const favorites = page.getByTestId('favorite-emojis').locator('button.emoji-main');
  await expect(favorites).toHaveCount(6);
  for (const invalid of ['abc', '测试', '123', '😀😀']) {
    await page.getByTestId('emoji-input').fill(invalid);
    await page.getByRole('button', { name: '收藏', exact: true }).click();
    await expect(page.getByTestId('sticker-library').locator('.inline-error')).toContainText('一次只能输入一个有效的 Emoji');
    await expect(favorites).toHaveCount(6);
    await page.getByRole('button', { name: '发送', exact: true }).click();
    await expect(page.locator('.message-item')).toHaveCount(11);
  }

  // 复杂 ZWJ 家庭序列属于单个合法 Emoji，可以连续收藏和发送。
  const family = '👨‍👩‍👧‍👦';
  await page.getByTestId('emoji-input').fill(family);
  await page.getByRole('button', { name: '收藏', exact: true }).click();
  await expect(favorites).toHaveCount(7);
  await page.getByTestId('emoji-input').fill(family);
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await expect(page.locator('.message-item')).toHaveCount(12);
  await expect(phone.locator('.pc-sticker-emoji').last()).toHaveText(family);
  await page.screenshot({ path: path.join(qaDir, 'e2e-07-edge-ui.png') });
  expect(errors).toEqual([]);
});

test('08 · 成员头像慢读期间禁止保存，连续选择时旧请求不会覆盖新头像', async ({ page }) => {
  test.setTimeout(60_000);
  const errors = collectErrors(page);
  await page.addInitScript(() => {
    const original = Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer = function slowRead(this: Blob) {
      // 较大的头像读取更慢，故意让第一次选择晚于第二次完成。
      const delay = this.size > 20_000 ? 1400 : 250;
      return new Promise<ArrayBuffer>((resolve, reject) => {
        setTimeout(() => {
          original.call(this).then(resolve, reject);
        }, delay);
      });
    };
  });
  await openStudio(page);
  await page.getByRole('tab', { name: /聊天成员/ }).click();
  await page.getByTestId('add-user').click();
  const modal = page.getByTestId('user-editor-modal');
  await page.getByTestId('user-name-input').fill('头像慢读测试');

  await page.getByTestId('avatar-file-input').setInputFiles(path.join(icons, 'icon.png'));
  await expect(page.getByTestId('save-user')).toBeDisabled();
  await page.getByTestId('user-name-input').press('Enter');
  await expect(modal).toBeVisible();
  await expect(modal.locator('.inline-error')).toContainText('头像正在读取');

  // 第一张还在读取时改选第二张。第二张先读完并保存，第一张迟到后必须被丢弃。
  await page.getByTestId('avatar-file-input').setInputFiles(path.join(assets, 'demo-sticker.png'));
  await expect(page.getByTestId('save-user')).toBeEnabled();
  await page.getByTestId('save-user').click();
  await expect(modal).toHaveCount(0);
  await expect(page.locator('.user-card')).toHaveCount(4);
  const newCard = page.locator('.user-card').last();
  await expect(newCard).toContainText('头像慢读测试');
  const avatarImage = newCard.locator('img').first();
  await expect.poll(() => avatarImage.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(220);
  await page.waitForTimeout(1600);
  expect(await avatarImage.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(220);
  expect(await newCard.locator('img').first().getAttribute('src')).toContain('data:image/png;base64,');
  await page.screenshot({ path: path.join(qaDir, 'e2e-08-avatar-race.png') });
  expect(errors).toEqual([]);
});

test('09 · 贴纸导入中删除目标分类或切换项目：取消旧任务且新项目保持可保存', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = collectErrors(page);
  await page.addInitScript(() => {
    const original = Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer = function slowRead(this: Blob) {
      return new Promise<ArrayBuffer>((resolve, reject) => {
        setTimeout(() => {
          original.call(this).then(resolve, reject);
        }, 550);
      });
    };
  });
  await openStudio(page);
  await page.getByTestId('tab-stickers').click();
  await page.getByTestId('sticker-tab-mine').click();

  // A. 新建分类并在批量导入中删除它：读取结束后不得把贴纸写回已删除分类。
  await page.getByRole('button', { name: /新分类/ }).click();
  await page.getByTestId('new-category-input').fill('并发导入');
  await page.getByRole('button', { name: '确定', exact: true }).click();
  await expect(page.getByRole('tab', { name: /并发导入/ })).toBeVisible();
  await page.getByTestId('sticker-file-input').setInputFiles([path.join(icons, 'icon.png'), path.join(assets, 'demo-sticker.png')]);
  await expect(page.getByRole('button', { name: /导入中/ })).toBeDisabled();
  page.once('dialog', (dialog) => dialog.accept());
  await page.locator('.category-tools').getByRole('button', { name: '删除', exact: true }).click();
  await expect(page.getByRole('tab', { name: /并发导入/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /导入表情/ })).toBeEnabled();
  await expect(page.locator('.sticker-card')).toHaveCount(1);
  await expect(page.getByTestId('toast')).not.toContainText('已导入');

  const savedAfterDelete = page.waitForEvent('download');
  await page.getByTestId('save-project').click();
  const deleteDl = await savedAfterDelete;
  const deleteFile = path.join(qaDir, 'e2e-09-after-delete.wxchat');
  await deleteDl.saveAs(deleteFile);
  const afterDelete = JSON.parse(fs.readFileSync(deleteFile, 'utf8')) as {
    stickerCategories: { id: string }[];
    stickers: { categoryId: string }[];
  };
  const categoryIds = new Set(afterDelete.stickerCategories.map((c) => c.id));
  expect(afterDelete.stickers).toHaveLength(1);
  expect(afterDelete.stickers.every((s) => categoryIds.has(s.categoryId))).toBe(true);
  expect(afterDelete.stickerCategories.some((c) => c.name === '并发导入')).toBe(false);

  // B. 再次开始批量导入后立刻切到示例项目：旧项目的图片不得污染新项目。
  await page.getByRole('button', { name: /新分类/ }).click();
  await page.getByTestId('new-category-input').fill('切换前分类');
  await page.getByRole('button', { name: '确定', exact: true }).click();
  await page.getByTestId('sticker-file-input').setInputFiles([path.join(icons, 'icon.png'), path.join(assets, 'demo-sticker.png')]);
  await expect(page.getByRole('button', { name: /导入中/ })).toBeDisabled();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByTestId('load-demo').click();
  await expect(page.locator('.message-item')).toHaveCount(11);
  await expect(page.getByTestId('phone-preview').locator('.pc-row')).toHaveCount(11);
  await page.waitForTimeout(1500);
  await expect(page.locator('.message-item')).toHaveCount(11);
  await page.getByTestId('tab-stickers').click();
  await page.getByTestId('sticker-tab-mine').click();
  await expect(page.locator('.sticker-card')).toHaveCount(1);
  await page.screenshot({ path: path.join(qaDir, 'e2e-09-after-switch.png') });

  const savedAfterSwitch = page.waitForEvent('download');
  await page.getByTestId('save-project').click();
  const switchDl = await savedAfterSwitch;
  const switchFile = path.join(qaDir, 'e2e-09-after-switch.wxchat');
  await switchDl.saveAs(switchFile);
  const afterSwitch = JSON.parse(fs.readFileSync(switchFile, 'utf8')) as {
    messages: unknown[];
    stickerCategories: { id: string }[];
    stickers: { categoryId: string; name: string }[];
  };
  expect(afterSwitch.messages).toHaveLength(11);
  expect(afterSwitch.stickers).toHaveLength(1);
  expect(afterSwitch.stickers[0].name).toBe('收到！');
  expect(afterSwitch.stickers.every((s) => afterSwitch.stickerCategories.some((c) => c.id === s.categoryId))).toBe(true);
  expect(errors).toEqual([]);
});
