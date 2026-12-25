import { describe, expect, it } from 'vitest';
import {
  createBlankProject,
  createDefaultLocation,
  createDemoProject,
  createMessage,
  createSticker,
  createStickerCategory,
} from './defaults';
import { boardReducer, isDirty, projectReducer } from './reducer';
import { randomStatus, randomStatusWithOptions, describeStatus } from './status';
import { createQuoteSnapshot, quoteSummary, supportsQuote } from './quotes';
import {
  LOGICAL_PHONE_HEIGHT,
  LOGICAL_PHONE_WIDTH,
  pngFileName,
  planPngExport,
  projectFileName,
  readPngDimensions,
} from './exportGeometry';
import {
  MAP_ASPECT,
  computeBaseCrop,
  formatMoney,
  initialUploadedLocation,
  panCrop,
  parseMoneyInput,
  zoomCrop,
  zoomFromCrop,
} from './locationMap';
import { parseProjectJson } from './validation';
import { projectBudgetError, projectSerializedBytes } from './files';
import {
  DEFAULT_CATEGORY_ID,
  LIMITS,
  MAX_EXPORT_WIDTH,
  MIN_EXPORT_WIDTH,
  isEmojiCharacter,
  type Board,
  type LocationData,
  type Message,
  type Project,
} from './types';

function boardOf(project: Project): Board {
  return { project, revision: 0, savedRevision: 0 };
}

function demo(): Project {
  return createDemoProject(new Date('2026-12-24T10:00:00.000Z'));
}

describe('status bar randomisation', () => {
  it('uses the full allowed minimum at rng = 0', () => {
    expect(randomStatus(() => 0)).toEqual({
      hour: 0,
      minute: 0,
      battery: 1,
      charging: true,
      network: '5g',
      signal: 2,
      wifiBars: 1,
      muted: true,
    });
  });

  it('uses the allowed maximum at rng ≈ 1', () => {
    expect(randomStatus(() => 0.999999999)).toEqual({
      hour: 23,
      minute: 59,
      battery: 100,
      charging: false,
      network: 'wifi',
      signal: 4,
      wifiBars: 3,
      muted: false,
    });
  });

  it('stays within sensible bounds for 300 random draws', () => {
    for (let i = 0; i < 300; i += 1) {
      const s = randomStatus();
      expect(s.hour).toBeGreaterThanOrEqual(0);
      expect(s.hour).toBeLessThanOrEqual(23);
      expect(s.minute).toBeGreaterThanOrEqual(0);
      expect(s.minute).toBeLessThanOrEqual(59);
      expect(s.battery).toBeGreaterThanOrEqual(1);
      expect(s.battery).toBeLessThanOrEqual(100);
      expect(['4g', '5g', 'wifi']).toContain(s.network);
      expect(s.signal).toBeGreaterThanOrEqual(1);
      expect(s.signal).toBeLessThanOrEqual(4);
      expect(s.wifiBars).toBeGreaterThanOrEqual(1);
      expect(s.wifiBars).toBeLessThanOrEqual(3);
      expect(Number.isInteger(s.hour) && Number.isInteger(s.minute) && Number.isInteger(s.battery)).toBe(true);
    }
  });

  it('never lets random status overwrite chat content or users', () => {
    const before = demo();
    const next = projectReducer(before, { type: 'status/random', status: randomStatus(() => 0.4) });
    expect(next.messages).toBe(before.messages);
    expect(next.users).toBe(before.users);
    expect(next.chat).toBe(before.chat);
    expect(next.appearance).toBe(before.appearance);
    expect(next.statusBar.source).toBe('random');
    expect(before.statusBar.source).toBe('manual');
  });

  it('manual edits mark source manual and preserve unrelated fields', () => {
    const before = demo();
    const next = projectReducer(before, { type: 'status/set', patch: { hour: 9, minute: 5, charging: true } });
    expect(next.statusBar).toMatchObject({ source: 'manual', hour: 9, minute: 5, charging: true, battery: before.statusBar.battery });
  });

  it('describes the status summarily', () => {
    expect(describeStatus(randomStatus(() => 0))).toBe('00:00 · 5G · 电量 1%（充电中）');
    expect(describeStatus(randomStatus(() => 0.999999999))).toBe('23:59 · Wi-Fi · 电量 100%');
  });
});

describe('project reducer and dirty tracking', () => {
  it('increments revision only on real changes', () => {
    const start = boardOf(demo());
    const added = boardReducer(start, { type: 'message/add', message: createMessage('text', 'm_new', 'u_me', '16:24', { text: '你好' }) });
    expect(added.revision).toBe(1);
    expect(added.savedRevision).toBe(0);
    expect(isDirty(added)).toBe(true);
    expect(boardReducer(added, { type: 'message/delete', id: 'does_not_exist' })).toBe(added);
    expect(boardReducer(added, { type: 'user/delete', id: 'u_me' })).toBe(added);
  });

  it('inserts a message after the anchor, updates without changing kind/id, reorders and duplicates', () => {
    const before = demo();
    const inserted = projectReducer(before, {
      type: 'message/add',
      afterId: 'm_demo_02',
      message: createMessage('text', 'm_mid', 'u_me', '16:00', { text: '插入' }),
    });
    expect(inserted.messages.map((m) => m.id).slice(1, 5)).toEqual(['m_demo_02', 'm_mid', 'm_demo_03', 'm_demo_04']);

    const updated = projectReducer(inserted, {
      type: 'message/update',
      id: 'm_mid',
      patch: { text: '改好了', id: 'hacked', kind: 'redPacket' },
    });
    const edited = updated.messages.find((m) => m.id === 'm_mid');
    expect(edited).toMatchObject({ id: 'm_mid', kind: 'text', text: '改好了' });
    expect(updated.messages.some((m) => m.id === 'hacked')).toBe(false);

    const moved = projectReducer(updated, { type: 'message/reorder', id: 'm_mid', toIndex: 0 });
    expect(moved.messages[0].id).toBe('m_mid');
    const clamped = projectReducer(moved, { type: 'message/reorder', id: 'm_mid', toIndex: 9999 });
    expect(clamped.messages.at(-1)?.id).toBe('m_mid');

    const doubled = projectReducer(clamped, { type: 'message/duplicate', id: 'm_mid', newId: 'm_copy' });
    const copy = doubled.messages.find((m) => m.id === 'm_copy');
    expect(copy).toMatchObject({ id: 'm_copy', kind: 'text', text: '改好了' });
    const originalIndex = doubled.messages.findIndex((m) => m.id === 'm_mid');
    expect(doubled.messages[originalIndex + 1].id).toBe('m_copy');
  });

  it('deletes a contact and their non-time messages, but never the owner or last contact', () => {
    let p = demo();
    const time = createMessage('time', 't_sep', 'u_me', '16:30', { text: '16:30' });
    p = projectReducer(p, { type: 'message/add', message: time });
    const deleted = projectReducer(p, { type: 'user/delete', id: 'u_man' });
    expect(deleted.users.map((u) => u.id)).toEqual(['u_me', 'u_cheng']);
    expect(deleted.messages.some((m) => m.id === 'm_demo_01')).toBe(false);
    expect(deleted.messages.some((m) => m.id === 't_sep')).toBe(true);
    expect(deleted.messages.some((m) => m.id === 'm_demo_07')).toBe(true);
    const again = projectReducer(deleted, { type: 'user/delete', id: 'u_cheng' });
    expect(again).toBe(deleted);
  });

  it('adds a member as non-owner and refuses duplicate ids or renaming immutable ownership', () => {
    const before = demo();
    const added = projectReducer(before, {
      type: 'user/add',
      user: { id: 'u_new', name: '小周', avatar: null, isMe: true },
    });
    expect(added.users.at(-1)).toMatchObject({ id: 'u_new', name: '小周', isMe: false });
    expect(projectReducer(added, { type: 'user/add', user: { id: 'u_new', name: '重复', avatar: null, isMe: false } })).toBe(added);
    const renamed = projectReducer(added, {
      type: 'user/update',
      id: 'u_me',
      patch: { name: '新名字', isMe: false } as never,
    });
    expect(renamed.users[0]).toMatchObject({ id: 'u_me', name: '新名字', isMe: true });
  });

  it('handles sticker categories, sticker favourites and emoji favourites', () => {
    let p = demo();
    const cat = createStickerCategory('旅行');
    p = projectReducer(p, { type: 'category/add', category: cat });
    expect(p.stickerCategories.some((c) => c.id === cat.id)).toBe(true);
    const sticker = createSticker('挥手', 'data:image/png;base64,AAAA', 'png', cat.id);
    p = projectReducer(p, { type: 'sticker/addBatch', stickers: [sticker] });
    expect(p.stickers).toHaveLength(2);
    p = projectReducer(p, { type: 'sticker/update', id: sticker.id, patch: { favorite: true, name: '挥手🙋', categoryId: 'missing' } });
    expect(p.stickers.find((s) => s.id === sticker.id)).toMatchObject({ favorite: true, name: '挥手🙋', categoryId: cat.id });
    p = projectReducer(p, { type: 'category/delete', id: cat.id });
    expect(p.stickers.find((s) => s.id === sticker.id)?.categoryId).toBe(DEFAULT_CATEGORY_ID);
    expect(projectReducer(p, { type: 'category/delete', id: DEFAULT_CATEGORY_ID })).toBe(p);
    const emoji = '🦊';
    const faved = projectReducer(p, { type: 'favoriteEmoji/toggle', emoji });
    expect(faved.favoriteEmojis).toContain(emoji);
    expect(projectReducer(faved, { type: 'favoriteEmoji/toggle', emoji }).favoriteEmojis).not.toContain(emoji);
  });

  it('clamps export width into the supported range', () => {
    const p = demo();
    expect(projectReducer(p, { type: 'exportWidth/set', width: 1 }).exportWidth).toBe(MIN_EXPORT_WIDTH);
    expect(projectReducer(p, { type: 'exportWidth/set', width: 999999 }).exportWidth).toBe(MAX_EXPORT_WIDTH);
    expect(projectReducer(p, { type: 'exportWidth/set', width: Number.NaN })).toBe(p);
  });

  it('save marks only the snapshot revision as saved', () => {
    let b = boardOf(demo());
    b = boardReducer(b, { type: 'chat/set', patch: { title: '新标题' } });
    const saved = boardReducer(b, { type: 'board/markSaved', revision: 1, savedAt: '2026-12-24T10:01:00.000Z', projectId: b.project.meta.id });
    expect(saved.savedRevision).toBe(1);
    expect(saved.revision).toBe(1);
    expect(isDirty(saved)).toBe(false);
    expect(saved.project.meta.updatedAt).toBe('2026-12-24T10:01:00.000Z');

    const changedAgain = boardReducer(saved, { type: 'chat/set', patch: { title: '又改' } });
    const stale = boardReducer(changedAgain, { type: 'board/markSaved', revision: 1, savedAt: '2026-12-24T10:02:00.000Z', projectId: 'another' });
    expect(stale).toBe(changedAgain);
    const late = boardReducer(changedAgain, { type: 'board/markSaved', revision: 1, savedAt: '2026-12-24T10:02:00.000Z', projectId: b.project.meta.id });
    expect(late.revision).toBe(2);
    expect(late.savedRevision).toBe(1);
    expect(isDirty(late)).toBe(true);

    const replaced = boardReducer(late, { type: 'board/replace', project: createBlankProject() });
    expect(replaced.revision).toBe(0);
    expect(isDirty(replaced)).toBe(false);
  });
});

describe('export geometry and file names', () => {
  it('keeps iPhone aspect while scaling a long screen to the requested width', () => {
    const normal = planPngExport(LOGICAL_PHONE_HEIGHT, 1170);
    expect(normal).toEqual({ width: 1170, height: Math.round((LOGICAL_PHONE_HEIGHT * 1170) / LOGICAL_PHONE_WIDTH), logicalHeight: LOGICAL_PHONE_HEIGHT, pixelRatio: 3 });
    const long = planPngExport(3123.2, 1440);
    expect(long).toMatchObject({ width: 1440, logicalHeight: 3124, height: Math.round((3124 * 1440) / LOGICAL_PHONE_WIDTH) });
    expect(long.height / long.width).toBeCloseTo(long.logicalHeight / LOGICAL_PHONE_WIDTH, 3);
  });

  it('rejects invalid and oversized render plans before rasterising', () => {
    expect(() => planPngExport(800, 1170)).toThrow(/高度无效/);
    expect(() => planPngExport(844.5, MIN_EXPORT_WIDTH - 1)).toThrow(/整数/);
    expect(() => planPngExport(844, MAX_EXPORT_WIDTH + 1)).toThrow(/整数/);
    expect(() => planPngExport(90000, MAX_EXPORT_WIDTH)).toThrow(/超出安全上限/);
  });

  it('reads real PNG IHDR dimensions and rejects non-PNG bytes', () => {
    const png = new Uint8Array(24);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13], 0);
    png.set([0x49, 0x48, 0x44, 0x52], 12);
    const v = new DataView(png.buffer);
    v.setUint32(16, 1170);
    v.setUint32(20, 2532);
    expect(readPngDimensions(png)).toEqual({ width: 1170, height: 2532 });
    expect(() => readPngDimensions(new Uint8Array([1, 2, 3, 4]))).toThrow(/不完整/);
    const bad = new Uint8Array(png);
    bad[1] = 0;
    expect(() => readPngDimensions(bad)).toThrow(/不是有效的 PNG/);
  });

  it('sanitises file names for Windows', () => {
    expect(pngFileName('周末:小聚/方案?')).toBe('周末_小聚_方案_.png');
    expect(pngFileName('   ')).toBe('微信聊天.png');
    expect(projectFileName('a'.repeat(90))).toBe(`${'a'.repeat(60)}.wxchat`);
    expect(projectFileName('<>')).toBe('__.wxchat');
  });
});

describe('location crop, marker and money helpers', () => {
  it('computes a centred cover crop with the map-card aspect ratio', () => {
    const wide = computeBaseCrop(4);
    expect(wide.width).toBeCloseTo(MAP_ASPECT / 4, 8);
    expect(wide.height).toBe(1);
    expect(wide.x).toBeCloseTo((1 - wide.width) / 2, 8);
    expect(wide.y).toBe(0);
    const tall = computeBaseCrop(0.5);
    expect(tall.width).toBe(1);
    expect(tall.height).toBeCloseTo(0.5 / MAP_ASPECT, 8);
    expect(tall.y).toBeCloseTo((1 - tall.height) / 2, 8);
    expect(computeBaseCrop(Number.NaN).width).toBe(1);
  });

  it('zooms around the current centre and clamps zoom and pan', () => {
    const base = computeBaseCrop(4 / 3);
    const zoomed = zoomCrop(base, base, 2);
    expect(zoomed.zoom).toBe(2);
    expect(zoomed.crop.width).toBeCloseTo(base.width / 2, 8);
    expect(zoomed.crop.height).toBeCloseTo(base.height / 2, 8);
    expect(zoomed.crop.x + zoomed.crop.width / 2).toBeCloseTo(base.x + base.width / 2, 8);
    expect(zoomCrop(base, base, 0).zoom).toBe(1);
    expect(zoomCrop(base, base, 99).zoom).toBe(4);
    const panned = panCrop(zoomed.crop, 99, -99);
    expect(panned.x).toBe(0);
    expect(panned.y).toBeCloseTo(1 - panned.height, 8);
    expect(zoomFromCrop(base, zoomed.crop)).toBeCloseTo(2, 8);
  });

  it('resets map framing on upload while keeping the chosen image and label', () => {
    const loc: LocationData = {
      name: '江边', address: '滨江路', mapImage: 'data:image/png;base64,AAAA', crop: { x: 0.2, y: 0.2, width: 0.3, height: 0.3 },
      zoom: 2, markerX: 2, markerY: -1, markerLabel: '集合点',
    };
    const next = initialUploadedLocation(loc, 2);
    expect(next.mapImage).toBe(loc.mapImage);
    expect(next.zoom).toBe(1);
    expect(next.markerX).toBe(1);
    expect(next.markerY).toBe(0);
    expect(next.crop.height).toBe(1);
    expect(next.crop.width).toBeCloseTo(MAP_ASPECT / 2, 8);
  });

  it('parses money strictly and formats two decimals', () => {
    expect(parseMoneyInput('128.5')).toBe(128.5);
    expect(parseMoneyInput('0.01')).toBe(0.01);
    expect(parseMoneyInput('200000')).toBe(200000);
    for (const bad of ['', '0', '0.001', '-1', '12.345', '200000.01', '1e3', 'abc', '12,5']) {
      expect(parseMoneyInput(bad), bad).toBeNull();
    }
    expect(formatMoney(12.3)).toBe('12.30');
    expect(formatMoney(Number.NaN)).toBe('0.00');
  });
});

describe('project file validation', () => {
  it('round-trips the demo and a blank project without dropping fields', () => {
    const source = demo();
    const parsed = parseProjectJson(JSON.stringify(source));
    expect(parsed).toEqual(source);
    const blank = createBlankProject(new Date('2026-12-24T10:00:00.000Z'));
    expect(parseProjectJson(JSON.stringify(blank))).toEqual(blank);
  });

  it('rejects malformed JSON and unsupported schema versions clearly', () => {
    expect(() => parseProjectJson('{oops')).toThrow(/不是有效的 JSON/);
    const wrongVersion = { ...demo(), schemaVersion: 99 };
    expect(() => parseProjectJson(JSON.stringify(wrongVersion))).toThrow(/不支持的版本 99/);
  });

  it('rejects broken references, invalid image URLs and oversized text without partial output', () => {
    const brokenSender = demo();
    const first = brokenSender.messages[0];
    brokenSender.messages[0] = { ...first, senderId: 'nobody' } as Message;
    expect(() => parseProjectJson(JSON.stringify(brokenSender))).toThrow(/发送人不存在/);

    const badImage = demo();
    const img = badImage.messages.find((m) => m.kind === 'image');
    if (!img || img.kind !== 'image') throw new Error('demo image missing');
    img.image = 'javascript:alert(1)';
    expect(() => parseProjectJson(JSON.stringify(badImage))).toThrow(/仅支持内嵌/);

    const longText = demo();
    const text = longText.messages[0];
    longText.messages[0] = { ...text, text: '字'.repeat(LIMITS.maxMessageText + 1) } as Message;
    expect(() => parseProjectJson(JSON.stringify(longText))).toThrow(/messages\[0\]\.text/);

    const badWidth = { ...demo(), exportWidth: MIN_EXPORT_WIDTH - 1 };
    expect(() => parseProjectJson(JSON.stringify(badWidth))).toThrow(/exportWidth/);
  });

  it('accepts real emoji sequences and rejects plain text in emoji fields', () => {
    for (const emoji of ['🦊', '❤️', '☀️', '1️⃣', '👨‍👩‍👧‍👦', '👍🏽', '🇨🇳', '🫶', '🏴󠁧󠁢󠁳󠁣󠁴󠁿']) {
      expect(isEmojiCharacter(emoji), emoji).toBe(true);
    }
    for (const invalid of ['', 'abc', '123', '测试', '😀😀', ' ❤️', '❤️ ', 'a🦊', '©']) {
      expect(isEmojiCharacter(invalid), invalid).toBe(false);
    }

    const badMessage = demo();
    const sticker = createMessage('sticker', 'm_bad_emoji', badMessage.users[0].id, '16:24', { text: '😊' });
    if (sticker.kind !== 'sticker') throw new Error('sticker factory failed');
    sticker.content = 'abc';
    badMessage.messages.push(sticker);
    expect(() => parseProjectJson(JSON.stringify(badMessage))).toThrow(/应为单个有效的 Emoji 表情/);

    const badFavourite = demo();
    badFavourite.favoriteEmojis = ['123'];
    expect(() => parseProjectJson(JSON.stringify(badFavourite))).toThrow(/favoriteEmojis/);
  });
});

describe('reducer invariants and size helpers', () => {
  it('moves stickers with unknown categories to the fallback and drops duplicate ids', () => {
    const base = createBlankProject(new Date('2026-12-24T10:00:00.000Z'));
    const onlyCustom = { ...base, stickerCategories: [{ id: 'cat_only', name: '自建' }] };
    const orphan = createSticker('孤儿', 'data:image/png;base64,AAAA', 'png', 'deleted_category');
    const valid = createSticker('有效', 'data:image/png;base64,AAAA', 'png', 'cat_only');
    const next = projectReducer(onlyCustom, {
      type: 'sticker/addBatch',
      stickers: [orphan, valid, { ...orphan }],
    });
    expect(next.stickers).toHaveLength(2);
    expect(next.stickers.every((s) => s.categoryId === 'cat_only')).toBe(true);
    expect(() => parseProjectJson(JSON.stringify(next))).not.toThrow();
    expect(projectReducer(onlyCustom, { type: 'favoriteEmoji/toggle', emoji: 'abc' })).toBe(onlyCustom);
  });

  it('measures serialized project growth against the 200 MB budget', () => {
    const base = createBlankProject(new Date('2026-12-24T10:00:00.000Z'));
    const withImage = {
      ...base,
      messages: [createMessage('image', 'm_big', base.users[0].id, '16:24', {
        image: `data:image/png;base64,${'A'.repeat(300_000)}`,
      })],
    };
    expect(projectSerializedBytes(withImage)).toBeGreaterThan(projectSerializedBytes(base) + 300_000);
    expect(projectBudgetError(LIMITS.maxProjectBytes + 1)).toMatch(/200\.00 MB/);
    expect(projectBudgetError(LIMITS.maxProjectBytes + 1)).toMatch(/请先删除/);
  });
});

describe('v1.1 quoted replies, marker placement and status presets', () => {
  it('supports quoting every sent message kind but never a time separator', () => {
    expect(supportsQuote('time')).toBe(false);
    for (const kind of ['text', 'image', 'sticker', 'voice', 'redPacket', 'transfer', 'location'] as const) {
      expect(supportsQuote(kind)).toBe(true);
    }
  });

  it('freezes a quote snapshot so later edits or deletion of the original cannot change it', () => {
    const project = demo();
    const original = project.messages.find((m): m is Extract<Message, { kind: 'text' }> => m.kind === 'text')!;
    const quote = createQuoteSnapshot(original, '林小满');
    const reply = createMessage('text', 'm_quote_reply', project.users.find((u) => u.isMe)!.id, '16:24', {
      text: '好呀，茶我来请！',
    });
    if (reply.kind !== 'text') throw new Error('factory failed');
    reply.quote = { ...quote };
    expect(quoteSummary(reply.quote)).toBe(`林小满：${original.text}`);

    let next = projectReducer(project, { type: 'message/add', message: reply });
    next = projectReducer(next, { type: 'message/update', id: original.id, patch: { text: '被改写的内容' } });
    const stillThere = next.messages.find((m) => m.id === 'm_quote_reply');
    expect(stillThere?.kind === 'text' ? stillThere.quote?.text : null).toBe(original.text);
    next = projectReducer(next, { type: 'message/delete', id: original.id });
    expect(next.messages.find((m) => m.id === 'm_quote_reply')?.kind).toBe('text');
    expect(() => parseProjectJson(JSON.stringify(next))).not.toThrow();
  });

  it('snapshots every type with a useful summary, including sticker thumbnails', () => {
    const base = demo();
    const sender = '林小满';
    const voice = createMessage('voice', 'm_v', base.users[0].id, '16:24', { duration: 6 });
    const rp = createMessage('redPacket', 'm_r', base.users[0].id, '16:24', { greeting: '周末开心' });
    const tf = createMessage('transfer', 'm_t', base.users[0].id, '16:24', { amount: 128.5, note: '聚餐 AA' });
    const loc = createMessage('location', 'm_l', base.users[0].id, '16:24', { location: createDefaultLocation() });
    expect(createQuoteSnapshot(voice, sender)).toMatchObject({ kind: 'voice', text: "[语音] 6''" });
    expect(createQuoteSnapshot(rp, sender)).toMatchObject({ kind: 'redPacket', text: '[微信红包] 周末开心' });
    expect(createQuoteSnapshot(tf, sender)).toMatchObject({ kind: 'transfer', text: '[微信转账] ¥128.50 聚餐 AA' });
    expect(createQuoteSnapshot(loc, sender)).toMatchObject({ kind: 'location', text: '[位置] 江畔晚风观景台' });
    const custom = createMessage('sticker', 'm_s', base.users[0].id, '16:24', { text: '收到' });
    if (custom.kind !== 'sticker') throw new Error('sticker factory failed');
    custom.source = 'custom';
    custom.content = 'data:image/png;base64,AAAA';
    custom.name = '收到';
    const quoted = createQuoteSnapshot(custom, sender);
    expect(quoted).toMatchObject({ kind: 'sticker', text: '收到', thumbnail: 'data:image/png;base64,AAAA' });
    expect(quoted.messageId).toBe('m_s');
    const emoji = createMessage('sticker', 'm_e', base.users[0].id, '16:24', { text: '😊' });
    expect(createQuoteSnapshot(emoji, sender)).toMatchObject({ kind: 'emoji', text: '😊' });
  });

  it('rejects a tampered quote in project files', () => {
    const project = demo();
    const reply = createMessage('text', 'm_q', project.users[0].id, '16:24', { text: '回复' });
    if (reply.kind !== 'text') throw new Error('factory failed');
    reply.quote = { messageId: 'x', senderName: '林小满', kind: 'text', text: '原话' };
    project.messages.push(reply);
    expect(() => parseProjectJson(JSON.stringify(project))).not.toThrow();
    reply.quote.messageId = '';
    expect(() => parseProjectJson(JSON.stringify(project))).toThrow(/quote\.messageId/);
  });

  it('moves the default marker into the preview toolbar and defaults to bottom-center', () => {
    const base = createBlankProject(new Date('2026-12-24T10:00:00.000Z'));
    expect(base.appearance.markerPosition).toBe('bottom-center');
    expect(base.appearance.markerText).toBe('模拟内容 · 仅供创作');
    expect(base.appearance.showSimulationMark).toBe(false);
    const moved = projectReducer(base, { type: 'appearance/set', patch: { markerPosition: 'top-left', showSimulationMark: true } });
    expect(moved.appearance).toMatchObject({ markerPosition: 'top-left', showSimulationMark: true });
    moved.appearance.markerPosition = 'bottom-right';
    expect(() => parseProjectJson(JSON.stringify(moved))).not.toThrow();
    moved.appearance.markerPosition = 'middle' as never;
    expect(() => parseProjectJson(JSON.stringify(moved))).toThrow(/appearance\.markerPosition/);
  });

  it('keeps the location default at a 2× crop centred on the map', () => {
    const location = createDefaultLocation();
    expect(location.zoom).toBe(2);
    expect(location.crop).toEqual({ x: 0.25, y: 0.25, width: 0.5, height: 0.5 });
    expect(location.markerX).toBeCloseTo(0.5);
  });

  it('respects status random rules and locks, including the battery/charging group', () => {
    const status = { ...randomStatus(() => 0.5), charging: false, muted: false };
    const locks = { time: true, battery: true, signal: false, network: false };
    const rules = { time: true, battery: true, charging: true, network: true, signal: true, muted: true };
    const change = randomStatusWithOptions(status, locks, rules, () => 0)!;
    expect(change.hour).toBeUndefined();
    expect(change.minute).toBeUndefined();
    expect(change.battery).toBeUndefined();
    expect(change.charging).toBeUndefined();
    expect(change.network).toBe('5g');
    expect(change.signal).toBe(1);
    expect(change.muted).toBe(true);
    expect(
      randomStatusWithOptions(status, { time: true, battery: true, signal: true, network: true }, {
        time: false, battery: false, charging: false, network: false, signal: false, muted: false,
      }, () => 0.5),
    ).toBeNull();
  });

  it('applies, renames and deletes status presets without touching messages or users', () => {
    const before = demo();
    const preset = {
      id: 'preset_1',
      name: '深夜低电量',
      status: { ...randomStatus(() => 0), hour: 23, minute: 48, battery: 6, charging: false, muted: true, network: '4g' as const },
      createdAt: '2026-12-24T10:00:00.000Z',
    };
    let next = projectReducer(before, { type: 'status/preset/save', preset });
    expect(next.statusPresets).toHaveLength(1);
    expect(next.messages).toBe(before.messages);
    next = projectReducer(next, { type: 'status/preset/apply', id: 'preset_1' });
    expect(next.statusBar).toMatchObject({ hour: 23, minute: 48, battery: 6, source: 'manual' });
    next = projectReducer(next, { type: 'status/preset/rename', id: 'preset_1', name: '深夜' });
    expect(next.statusPresets[0].name).toBe('深夜');
    next = projectReducer(next, { type: 'status/preset/delete', id: 'preset_1' });
    expect(next.statusPresets).toHaveLength(0);
    expect(next.messages).toHaveLength(before.messages.length);
    expect(() => parseProjectJson(JSON.stringify({ ...baseWithPreset(before, preset) }))).not.toThrow();
  });
});

function baseWithPreset(project: Project, preset: Project['statusPresets'][number]): Project {
  return { ...project, statusPresets: [preset] };
}

describe('iOS dark mode and Dynamic Type controls', () => {
  it('defaults to light appearance at 100% and persists theme + font scale', () => {
    const base = createBlankProject(new Date('2026-12-25T09:00:00.000Z'));
    expect(base.appearance.theme).toBe('light');
    expect(base.appearance.fontScale).toBe(1);
    const edited = projectReducer(base, { type: 'appearance/set', patch: { theme: 'dark', fontScale: 1.2 } });
    expect(edited.appearance).toMatchObject({ theme: 'dark', fontScale: 1.2, showSimulationMark: false });
    expect(edited.messages).toBe(base.messages);
    expect(edited.users).toBe(base.users);
    const reopened = parseProjectJson(JSON.stringify(edited));
    expect(reopened.appearance.theme).toBe('dark');
    expect(reopened.appearance.fontScale).toBe(1.2);
  });

  it('upgrades older projects without theme or fontScale to the light original look', () => {
    const old = JSON.parse(JSON.stringify(createDemoProject(new Date('2026-12-25T09:00:00.000Z')))) as {
      appearance: Record<string, unknown>;
    };
    delete old.appearance.theme;
    delete old.appearance.fontScale;
    const loaded = parseProjectJson(JSON.stringify(old));
    expect(loaded.appearance.theme).toBe('light');
    expect(loaded.appearance.fontScale).toBe(1);
  });

  it('accepts system mode and preset boundaries but rejects invalid values', () => {
    const base = createDemoProject();
    for (const scale of [0.85, 0.9, 1.1, 1.2, 1.3, 1.35]) {
      const next = projectReducer(base, { type: 'appearance/set', patch: { theme: 'system', fontScale: scale } });
      expect(parseProjectJson(JSON.stringify(next)).appearance).toMatchObject({ theme: 'system', fontScale: scale });
    }
    const badTheme = JSON.parse(JSON.stringify(base));
    badTheme.appearance.theme = 'amoled';
    expect(() => parseProjectJson(JSON.stringify(badTheme))).toThrow(/appearance\.theme/);
    const tooLarge = JSON.parse(JSON.stringify(base));
    tooLarge.appearance.fontScale = 1.8;
    expect(() => parseProjectJson(JSON.stringify(tooLarge))).toThrow(/appearance\.fontScale/);
    const tooSmall = JSON.parse(JSON.stringify(base));
    tooSmall.appearance.fontScale = 0.5;
    expect(() => parseProjectJson(JSON.stringify(tooSmall))).toThrow(/appearance\.fontScale/);
  });

  it('keeps theme and font settings independent from status randomisation and marker toggles', () => {
    const base = projectReducer(createDemoProject(), {
      type: 'appearance/set',
      patch: { theme: 'dark', fontScale: 1.3, showSimulationMark: true },
    });
    const next = projectReducer(base, { type: 'status/set', patch: { ...randomStatus(() => 0.37), charging: true, muted: false } });
    expect(next.appearance).toMatchObject({ theme: 'dark', fontScale: 1.3, showSimulationMark: true });
    const marked = projectReducer(next, { type: 'appearance/set', patch: { showSimulationMark: false } });
    expect(marked.appearance).toMatchObject({ theme: 'dark', fontScale: 1.3, showSimulationMark: false });
  });
});
