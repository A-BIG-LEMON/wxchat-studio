/**
 * 表情素材包注册表。
 *
 * 内置素材以独立文件夹 + manifest.json 的形式存放（位于项目根目录的独立素材库）：
 *   assets/emoji/packs/<pack-id>/manifest.json
 *   assets/emoji/packs/<pack-id>/<category>/<file>.svg
 *
 * 新增素材包只需要放入文件夹，manifest 会被 Vite 自动发现，不需要修改本文件，
 * 也不需要修改聊天数据模型或导出逻辑。每个条目最终都转换成普通的 `StickerAsset`
 * 或 `text` 消息，项目保存与导出依旧走统一的数据通路。
 */

interface RawManifest {
  id?: unknown;
  name?: unknown;
  version?: unknown;
  description?: unknown;
  categories?: unknown;
  items?: unknown;
}

interface RawCategory {
  id?: unknown;
  name?: unknown;
  icon?: unknown;
}

interface RawItem {
  id?: unknown;
  name?: unknown;
  categoryId?: unknown;
  keywords?: unknown;
  file?: unknown;
}

export interface EmojiCategory {
  /** 全应用唯一分类标识：`<packId>/<localCategoryId>` */
  id: string;
  packId: string;
  packName: string;
  name: string;
  /** 底部栏图标语义；支持 smile / lemon / heart / star / clock / folder */
  icon: string;
}

export interface EmojiAsset {
  /** 全应用唯一素材标识：`<packId>/<localCategoryId>/<localItemId>` */
  id: string;
  packId: string;
  name: string;
  keywords: string[];
  categoryId: string;
  url: string;
}

export interface EmojiPackSummary {
  id: string;
  name: string;
  version: string;
  description: string;
  count: number;
}

const text = (value: unknown, fallback = '') =>
  typeof value === 'string' && value.trim() ? value.trim() : fallback;

const manifestModules = import.meta.glob('../../assets/emoji/packs/*/manifest.json', {
  eager: true,
  import: 'default',
}) as Record<string, RawManifest>;

const urlModules = import.meta.glob('../../assets/emoji/packs/**/*.{svg,png,gif,webp,SVG,PNG,GIF,WEBP}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const categories: EmojiCategory[] = [];
const assets: EmojiAsset[] = [];
const packs: EmojiPackSummary[] = [];

for (const [manifestPath, raw] of Object.entries(manifestModules).sort(([a], [b]) => a.localeCompare(b))) {
  const manifest = (raw && typeof raw === 'object' ? raw : {}) as RawManifest;
  const packId = text(manifest.id);
  if (!packId || !Array.isArray(manifest.categories) || !Array.isArray(manifest.items)) continue;
  const packName = text(manifest.name, packId);
  const baseDir = manifestPath.slice(0, manifestPath.lastIndexOf('/'));
  const localCategories = manifest.categories as RawCategory[];
  const validCategories = new Map<string, EmojiCategory>();

  for (const rawCategory of localCategories) {
    const localId = text(rawCategory?.id);
    if (!localId || validCategories.has(localId)) continue;
    const category: EmojiCategory = {
      id: `${packId}/${localId}`,
      packId,
      packName,
      name: text(rawCategory.name, localId),
      icon: text(rawCategory.icon, 'folder'),
    };
    validCategories.set(localId, category);
    categories.push(category);
  }

  let count = 0;
  for (const rawItem of manifest.items as RawItem[]) {
    const localId = text(rawItem?.id);
    const localCategory = text(rawItem?.categoryId);
    const file = text(rawItem?.file);
    const category = validCategories.get(localCategory);
    if (!localId || !file || !category) continue;
    const url = urlModules[`${baseDir}/${file}`];
    if (!url) continue;
    assets.push({
      id: `${packId}/${localCategory}/${localId}`,
      packId,
      name: text(rawItem.name, localId),
      keywords: Array.isArray(rawItem.keywords)
        ? rawItem.keywords.filter((word): word is string => typeof word === 'string' && Boolean(word.trim()))
        : [],
      categoryId: category.id,
      url,
    });
    count += 1;
  }
  packs.push({
    id: packId,
    name: packName,
    version: text(manifest.version, '1.0.0'),
    description: text(manifest.description),
    count,
  });
}

export const BUILTIN_EMOJI_CATEGORIES: readonly EmojiCategory[] = categories;
export const BUILTIN_EMOJI_ASSETS: readonly EmojiAsset[] = assets;
export const BUILTIN_EMOJI_PACKS: readonly EmojiPackSummary[] = packs;

export const BUILTIN_EMOJI_BY_ID: ReadonlyMap<string, EmojiAsset> = new Map(
  assets.map((asset) => [asset.id, asset]),
);

export const BUILTIN_EMOJI_BY_CATEGORY: ReadonlyMap<string, readonly EmojiAsset[]> = new Map(
  categories.map((category) => [
    category.id,
    assets.filter((asset) => asset.categoryId === category.id),
  ]),
);

/** 搜索结果按名称、关键词与素材包名匹配；空查询返回全部。 */
export function searchBuiltinEmoji(query: string): EmojiAsset[] {
  const keyword = query.trim().toLowerCase();
  if (!keyword) return [...assets];
  return assets.filter((asset) => {
    const pack = packs.find((entry) => entry.id === asset.packId);
    return [asset.name, asset.id, ...(asset.keywords ?? []), pack?.name ?? '']
      .join(' ')
      .toLowerCase()
      .includes(keyword);
  });
}
