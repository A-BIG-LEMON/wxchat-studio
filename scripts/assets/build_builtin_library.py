"""Build original, offline demo artwork for the v2.0 material library.

All drawings are generated here from primitives with Pillow (no third-party art).
The generated TS module embeds PNG data URLs so saved projects stay portable.
"""
from __future__ import annotations

import base64
import io
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "src" / "assets" / "library"
OUT.mkdir(parents=True, exist_ok=True)


def png_data(img: Image.Image, name: str) -> tuple[str, int, int, int]:
    path = OUT / f"{name}.png"
    img.save(path, "PNG", optimize=True)
    raw = path.read_bytes()
    b64 = base64.b64encode(raw).decode("ascii")
    return "data:image/png;base64," + b64, img.width, img.height, len(raw)


def vertical_gradient(size: tuple[int, int], top: tuple[int, int, int], bottom: tuple[int, int, int]) -> Image.Image:
    w, h = size
    strip = Image.new("RGB", (1, h))
    px = strip.load()
    for y in range(h):
        t = y / max(1, h - 1)
        px[0, y] = tuple(round(top[i] * (1 - t) + bottom[i] * t) for i in range(3))
    return strip.resize((w, h), Image.Resampling.BILINEAR).convert("RGBA")


def draw_avatar(skin: tuple[int, int, int], hair: tuple[int, int, int], bg: tuple[tuple[int, int, int], tuple[int, int, int]], *, style: str, accent: tuple[int, int, int], glasses: bool = False) -> Image.Image:
    S = 3
    W = 160
    img = vertical_gradient((W * S, W * S), bg[0], bg[1])
    d = ImageDraw.Draw(img, "RGBA")
    # soft decorative halo
    d.ellipse((24 * S, 12 * S, 136 * S, 124 * S), fill=(255, 255, 255, 34))
    d.ellipse((0, 116 * S, W * S, 196 * S), fill=accent + (54,))
    # body / shoulder
    d.rounded_rectangle((44 * S, 114 * S, 116 * S, 186 * S), radius=30 * S, fill=accent)
    d.rounded_rectangle((70 * S, 112 * S, 90 * S, 134 * S), radius=8 * S, fill=skin)
    # neck + hair behind
    hair_r = 40 * S
    if style in ("bun", "long", "twin"):
        d.ellipse((80 * S - hair_r, 42 * S, 80 * S + hair_r, 134 * S), fill=hair)
    if style == "bun":
        d.ellipse((62 * S, 12 * S, 98 * S, 48 * S), fill=hair)
        d.ellipse((68 * S, 18 * S, 94 * S, 42 * S), fill=tuple(min(255, c + 22) for c in hair))
    if style == "twin":
        for cx in (43, 117):
            d.ellipse(((cx - 18) * S, 66 * S, (cx + 18) * S, 114 * S), fill=hair)
    # face
    d.ellipse((42 * S, 32 * S, 118 * S, 118 * S), fill=skin)
    # ears
    for cx in (44, 116):
        d.ellipse(((cx - 7) * S, 72 * S, (cx + 7) * S, 92 * S), fill=skin)
    # fringe / hair
    if style in ("short", "side", "fringe"):
        d.pieslice((40 * S, 20 * S, 120 * S, 103 * S), 180, 360, fill=hair)
        d.ellipse((40 * S, 42 * S, 74 * S, 76 * S), fill=hair)
        if style == "side":
            d.ellipse((78 * S, 24 * S, 126 * S, 76 * S), fill=hair)
        if style == "fringe":
            d.ellipse((72 * S, 34 * S, 122 * S, 82 * S), fill=hair)
        if style == "short":
            d.ellipse((88 * S, 32 * S, 124 * S, 70 * S), fill=hair)
    elif style in ("bun", "long"):
        d.pieslice((40 * S, 20 * S, 120 * S, 102 * S), 180, 360, fill=hair)
        d.ellipse((42 * S, 40 * S, 62 * S, 82 * S), fill=hair)
        d.ellipse((98 * S, 40 * S, 118 * S, 82 * S), fill=hair)
        d.chord((44 * S, 20 * S, 116 * S, 76 * S), 184, 356, fill=hair)
    elif style == "twin":
        d.chord((42 * S, 20 * S, 118 * S, 96 * S), 180, 360, fill=hair)
        d.ellipse((40 * S, 50 * S, 59 * S, 88 * S), fill=hair)
        d.ellipse((101 * S, 50 * S, 120 * S, 88 * S), fill=hair)
    elif style == "elder":
        d.pieslice((40 * S, 22 * S, 120 * S, 94 * S), 180, 360, fill=hair)
        d.ellipse((90 * S, 38 * S, 122 * S, 74 * S), fill=hair)
    elif style == "curl":
        for (cx, cy, r) in [(52, 44, 20), (72, 32, 22), (94, 34, 22), (112, 48, 19), (42, 64, 13), (120, 66, 12)]:
            d.ellipse(((cx - r) * S, (cy - r) * S, (cx + r) * S, (cy + r) * S), fill=hair)
    # glowing cheeks
    for cx in (59, 101):
        d.ellipse(((cx - 7) * S, 85 * S, (cx + 7) * S, 93 * S), fill=(255, 118, 118, 72))
    # eyes
    ink = (49, 39, 38, 255)
    for cx in (64, 96):
        d.ellipse(((cx - 4) * S, 72 * S, (cx + 4) * S, 82 * S), fill=ink)
        d.ellipse(((cx - 2) * S, 74 * S, (cx + 1) * S, 77 * S), fill=(255, 255, 255, 235))
    # brows
    for cx in (63, 97):
        d.arc(((cx - 9) * S, 61 * S, (cx + 9) * S, 74 * S), 205, 335, fill=tuple(int(c * 0.7) for c in hair) + (255,), width=2 * S)
    # nose and smile
    d.arc((75 * S, 84 * S, 85 * S, 94 * S), 20, 160, fill=(165, 101, 85, 130), width=int(1.4 * S))
    mouth = (157, 67, 72, 255)
    if style in ("fringe", "twin", "long", "bun"):
        d.arc((68 * S, 88 * S, 92 * S, 105 * S), 10, 170, fill=mouth, width=int(2.4 * S))
        d.ellipse((72 * S, 93 * S, 88 * S, 102 * S), fill=mouth)
    else:
        d.arc((68 * S, 86 * S, 92 * S, 102 * S), 14, 166, fill=mouth, width=int(2.4 * S))
    if glasses:
        for cx in (64, 96):
            d.ellipse(((cx - 13) * S, 68 * S, (cx + 13) * S, 88 * S), outline=(45, 55, 70, 240), width=int(2 * S))
        d.line((77 * S, 78 * S, 83 * S, 78 * S), fill=(45, 55, 70, 240), width=int(2 * S))
    if style == "elder":
        # little grey bun and pearl earrings
        for cx in (44, 116):
            d.ellipse(((cx - 3) * S, 89 * S, (cx + 3) * S, 95 * S), fill=(255, 248, 232, 255))
    if style == "student":
        # scarf / sports collar already from accent
        d.line((70 * S, 116 * S, 90 * S, 130 * S), fill=(255, 255, 255, 145), width=int(2 * S))
    return img.resize((W, W), Image.Resampling.LANCZOS).convert("RGB")


def draw_background(name: str, palette: tuple[tuple[int, int, int], tuple[int, int, int]], shapes: list[tuple[str, tuple[int, ...], tuple[int, ...]]] ) -> Image.Image:
    W, H = 390, 844
    img = vertical_gradient((W, H), palette[0], palette[1])
    # Create decorative overlays at 2x for soft edges.
    layer = Image.new("RGBA", (W * 2, H * 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer, "RGBA")
    for kind, color, coords in shapes:
        if kind == "ellipse":
            d.ellipse([c * 2 for c in coords], fill=color)
        elif kind == "rect":
            d.rounded_rectangle([c * 2 for c in coords], radius=48, fill=color)
        elif kind == "line":
            d.line([c * 2 for c in coords], fill=color, width=4)
        elif kind == "polygon":
            pts = [(coords[i] * 2, coords[i + 1] * 2) for i in range(0, len(coords), 2)]
            d.polygon(pts, fill=color)
    layer = layer.resize((W, H), Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(0.6))
    img.alpha_composite(layer)
    # Subtle grain keeps large gradients from banding on phone screens.
    return img.convert("RGB")


avatars = [
    ("avatar_man_chen", ("男", "晨光 · 白衬衫", 180, 180, 170), ("m", "male", "学生", "白衬衫"), draw_avatar((247, 207, 177), (54, 45, 44), ((174, 219, 236), (99, 166, 204)), style="side", accent=(244, 249, 255))),
    ("avatar_man_zhou", ("男", "周予安 · 藏青", 180, 190, 190), ("m", "male", "青年", "藏青夹克"), draw_avatar((244, 201, 168), (57, 44, 38), ((206, 222, 190), (124, 166, 139)), style="short", accent=(52, 83, 112))),
    ("avatar_man_lin", ("男", "林深 · 眼镜", 180, 180, 180), ("m", "male", "商务", "金丝眼镜"), draw_avatar((248, 212, 183), (42, 36, 34), ((208, 206, 225), (117, 119, 172)), style="side", accent=(73, 87, 108), glasses=True)),
    ("avatar_man_gu", ("男", "顾言 · 卷发", 170, 175, 180), ("m", "male", "长辈", "灰白卷发"), draw_avatar((244, 205, 174), (120, 116, 112), ((223, 222, 195), (153, 170, 133)), style="curl", accent=(117, 148, 131), glasses=True)),
    ("avatar_woman_man", ("女", "林小满 · 元气", 170, 180, 170), ("f", "female", "青年", "橘色发带"), draw_avatar((250, 213, 188), (73, 48, 41), ((255, 222, 203), (238, 164, 161)), style="bun", accent=(255, 244, 230))),
    ("avatar_woman_su", ("女", "苏晚 · 晚风", 180, 170, 190), ("f", "female", "学生", "校园发夹"), draw_avatar((250, 216, 193), (55, 44, 46), ((221, 212, 246), (151, 148, 216)), style="twin", accent=(255, 255, 255))),
    ("avatar_woman_xia", ("女", "夏栀 · 长发", 165, 180, 180), ("f", "female", "青年", "温柔长裙"), draw_avatar((247, 206, 180), (92, 61, 43), ((191, 232, 220), (109, 186, 173)), style="long", accent=(247, 236, 219))),
    ("avatar_woman_tang", ("女", "唐梨 · 知性", 175, 175, 190), ("f", "female", "商务", "干练西装"), draw_avatar((246, 208, 184), (58, 45, 43), ((229, 213, 196), (191, 155, 135)), style="bun", accent=(106, 69, 73), glasses=True)),
    ("avatar_elder_wang", ("长", "王阿姨 · 碎花", 165, 170, 170), ("e", "neutral", "长辈", "花围巾"), draw_avatar((244, 205, 178), (107, 100, 96), ((234, 220, 199), (199, 163, 139)), style="bun", accent=(187, 116, 119), glasses=True)),
    ("avatar_elder_li", ("长", "李叔叔 · 茶友", 170, 165, 155), ("e", "neutral", "长辈", "茶色开衫"), draw_avatar((239, 194, 158), (85, 75, 69), ((216, 222, 197), (142, 158, 134)), style="elder", accent=(141, 103, 73))),
    ("avatar_student_ze", ("学", "阿泽 · 运动", 160, 175, 175), ("s", "neutral", "同学", "蓝白校服"), draw_avatar((245, 205, 172), (45, 40, 39), ((166, 210, 232), (83, 142, 180)), style="fringe", accent=(248, 248, 250))),
    ("avatar_student_yu", ("学", "晓雨 · 学姐", 170, 180, 170), ("s", "neutral", "同学", "薄荷领结"), draw_avatar((250, 214, 191), (66, 48, 40), ((192, 224, 202), (102, 164, 139)), style="long", accent=(250, 246, 239))),
]

nickname_pools = [
    ("nick_men", "男性昵称", "男性", ["陆野", "顾言", "周予安", "江屿", "陈默", "沈星河"]),
    ("nick_women", "女性昵称", "女性", ["苏晚", "林小满", "夏栀", "沈知夏", "唐梨", "顾清欢"]),
    ("nick_elders", "长辈昵称", "长辈", ["王阿姨", "李叔叔", "张奶奶", "老陈", "刘爷爷"]),
    ("nick_business", "商务昵称", "商务", ["陈总", "林经理", "周总监", "顾合伙人", "许主管"]),
    ("nick_student", "学生昵称", "学生", ["同桌阿泽", "班长晓雨", "学委小陆", "体委小凯", "转学生小夏"]),
    ("nick_net", "网络昵称", "网络", ["熬夜冠军", "奶茶续命中", "今天也要早睡", "柠檬不酸", "一只小团子", "星期五见"]),
    ("nick_english", "英文昵称", "英文", ["Mia", "Leo", "Ethan", "Chloe", "Ryan", "Grace"]),
]

backgrounds = [
    ("bg_wechat_mist", "默认微信 · 雾白", ("bg_wechat", "默认微信", "浅灰", 1), draw_background("bg_wechat_mist", ((245, 246, 245), (226, 229, 229)), [("ellipse", (255, 255, 255, 85), (-50, 80, 180, 310)), ("ellipse", (255, 255, 255, 67), (220, 420, 520, 720))])),
    ("bg_scenery_warm", "风景 · 橘子落日", ("bg_scenery", "风景", "暖色", 2), draw_background("bg_scenery_warm", ((255, 211, 170), (245, 170, 158)), [("ellipse", (255, 247, 220, 220), (112, 160, 278, 326)), ("ellipse", (255, 236, 192, 80), (56, 104, 334, 382)), ("polygon", (159, 123, 167, 75), (0, 610, 120, 520, 230, 592, 390, 480, 390, 844, 0, 844)), ("polygon", (105, 97, 139, 115), (0, 700, 96, 602, 212, 670, 310, 590, 390, 660, 390, 844, 0, 844)), ("rect", (255, 255, 255, 40), (64, 730, 326, 738))])),
    ("bg_scenery_mist", "风景 · 远山薄雾", ("bg_scenery", "风景", "清新", 3), draw_background("bg_scenery_mist", ((203, 230, 234), (129, 183, 184)), [("ellipse", (255, 255, 244, 170), (250, 88, 344, 182)), ("ellipse", (255, 255, 255, 58), (-80, 120, 200, 300)), ("polygon", (111, 158, 159, 190), (0, 520, 100, 420, 210, 505, 325, 390, 390, 470, 390, 844, 0, 844)), ("polygon", (51, 121, 123, 225), (0, 620, 130, 532, 222, 592, 324, 510, 390, 560, 390, 844, 0, 844)), ("ellipse", (232, 250, 247, 75), (-50, 688, 440, 820))])),
    ("bg_city_neon", "城市 · 雨夜霓虹", ("bg_city", "城市", "夜色", 4), draw_background("bg_city_neon", ((30, 33, 69), (79, 43, 101)), [("rect", (29, 35, 74, 230), (22, 300, 112, 620)), ("rect", (48, 53, 93, 220), (128, 200, 214, 600)), ("rect", (36, 40, 76, 230), (230, 330, 320, 640)), ("rect", (42, 45, 86, 230), (332, 260, 414, 670)), ("ellipse", (255, 142, 190, 50), (-50, -20, 220, 260)), ("ellipse", (127, 220, 255, 48), (180, 70, 430, 320)), ("rect", (255, 193, 130, 60), (0, 690, 390, 705)), ("rect", (163, 143, 255, 48), (0, 754, 390, 767))])),
    ("bg_city_street", "城市 · 清晨电车", ("bg_city", "城市", "清晨", 5), draw_background("bg_city_street", ((207, 227, 244), (155, 190, 220)), [("ellipse", (255, 250, 221, 190), (46, 88, 134, 176)), ("rect", (147, 131, 122, 145), (10, 300, 110, 600)), ("rect", (124, 146, 182, 152), (132, 340, 230, 620)), ("rect", (101, 123, 147, 146), (260, 270, 360, 590)), ("rect", (77, 101, 130, 160), (0, 612, 390, 632)), ("rect", (255, 255, 255, 65), (0, 654, 390, 660)), ("ellipse", (255, 255, 255, 70), (20, 0, 130, 70))])),
    ("bg_cute_peach", "可爱 · 水蜜桃", ("bg_cute", "可爱", "软萌", 6), draw_background("bg_cute_peach", ((255, 233, 228), (252, 202, 206)), [("ellipse", (255, 255, 255, 110), (24, 90, 142, 206)), ("ellipse", (255, 255, 255, 90), (270, 160, 366, 250)), ("ellipse", (255, 195, 158, 115), (246, 500, 390, 665)), ("ellipse", (255, 255, 255, 65), (-30, 570, 140, 670)), ("ellipse", (255, 196, 128, 68), (118, 652, 176, 710))])),
    ("bg_cute_mint", "可爱 · 薄荷汽水", ("bg_cute", "可爱", "清新", 7), draw_background("bg_cute_mint", ((224, 248, 235), (166, 224, 216)), [("ellipse", (255, 255, 255, 80), (22, 70, 140, 190)), ("ellipse", (255, 255, 255, 66), (278, 220, 370, 310)), ("ellipse", (179, 234, 219, 122), (260, 490, 390, 630)), ("ellipse", (180, 224, 183, 88), (-30, 600, 110, 700)), ("ellipse", (255, 255, 255, 76), (110, 690, 170, 750))])),
    ("bg_dark_slate", "暗色 · 静谧墨灰", ("bg_dark", "暗色", "深色", 8), draw_background("bg_dark_slate", ((49, 56, 69), (29, 33, 47)), [("ellipse", (112, 146, 182, 44), (-80, 40, 200, 320)), ("ellipse", (117, 101, 167, 34), (210, 410, 470, 690)), ("ellipse", (255, 255, 255, 18), (260, 140, 330, 210))])),
]

background_pool_defs = {
    "bg_wechat": ("默认微信", "默认微信", 50),
    "bg_scenery": ("风景", "风景", 40),
    "bg_city": ("城市夜色", "城市", 35),
    "bg_cute": ("可爱风格", "可爱", 30),
    "bg_dark": ("暗色背景", "暗色", 25),
}

pool_members = {"m": [], "f": [], "e": [], "s": []}
avatar_meta = {}
for name, meta, (pool, gender, identity, tag), img in avatars:
    data, w, h, b = png_data(img, name)
    item_id = "av_" + name.removeprefix("avatar_")
    pool_members[pool].append({
        "id": item_id, "name": meta[1], "dataUrl": data, "format": "png", "width": w, "height": h, "bytes": b, "builtin": True,
    })
    avatar_meta[item_id] = {"pool": pool, "identity": identity, "tag": tag}

nickname_pools_out = []
for pid, name, category, names in nickname_pools:
    nickname_pools_out.append({
        "id": pid, "name": name, "category": category, "enabled": True, "weight": 50,
        "items": [{"id": f"{pid}_{i+1}", "value": v} for i, v in enumerate(names)],
    })

background_items = {k: [] for k in background_pool_defs}
for name, label, (pool, category, tag, _n), img in backgrounds:
    data, w, h, b = png_data(img, name)
    background_items[pool].append({
        "id": "bg_" + name.removeprefix("bg_"), "name": label, "dataUrl": data, "format": "png", "width": w, "height": h, "bytes": b, "builtin": True,
    })

avatar_pools_out = [
    {"id": "pool_men", "name": "男性头像", "category": "男性", "gender": "male", "identity": "青年", "enabled": True, "weight": 50, "items": pool_members["m"]},
    {"id": "pool_women", "name": "女性头像", "category": "女性", "gender": "female", "identity": "青年", "enabled": True, "weight": 50, "items": pool_members["f"]},
    {"id": "pool_elders", "name": "长辈头像", "category": "长辈", "gender": "neutral", "identity": "长辈", "enabled": True, "weight": 30, "items": pool_members["e"]},
    {"id": "pool_students", "name": "学生头像", "category": "学生", "gender": "neutral", "identity": "同学", "enabled": True, "weight": 40, "items": pool_members["s"]},
]
# Business pool draws from two male + one female portrait already generated by
# reference; each image is embedded separately as a plain item in that pool too.
business_refs = ["av_man_lin", "av_woman_tang"]
business_items = []
for ref in business_refs:
    src = next(i for p in avatar_pools_out for i in p["items"] if i["id"] == ref)
    business_items.append(dict(src, id=ref + "_biz", name=src["name"].split(" · ")[0] + " · 商务"))
avatar_pools_out.append({"id": "pool_business", "name": "商务人士", "category": "商务", "gender": "neutral", "identity": "商务", "enabled": True, "weight": 30, "items": business_items})

background_pools_out = []
for pid, items in background_items.items():
    name, category, weight = background_pool_defs[pid]
    background_pools_out.append({"id": pid, "name": name, "category": category, "enabled": True, "weight": weight, "items": items})

library = {"version": 1, "avatarPools": avatar_pools_out, "nicknamePools": nickname_pools_out, "backgroundPools": background_pools_out}


def ts_json(value, indent=0):
    # json.dumps with ensure_ascii=False produces valid TS object syntax here.
    import json
    return json.dumps(value, ensure_ascii=False, indent=2)


module = '''/* AUTO-GENERATED by scripts/assets/build_builtin_library.py — original demo art, offline & embedded. */
import type { AssetLibrary } from '../model/types';

export const BUILTIN_LIBRARY: AssetLibrary = ''' + ts_json(library) + ''';

export function cloneBuiltinLibrary(): AssetLibrary {
  return JSON.parse(JSON.stringify(BUILTIN_LIBRARY)) as AssetLibrary;
}
'''
(ROOT / "src" / "assets" / "builtinLibrary.ts").write_text(module, encoding="utf-8")
print("avatar pools", len(avatar_pools_out), "items", sum(len(p['items']) for p in avatar_pools_out))
print("nickname pools", len(nickname_pools_out), "items", sum(len(p['items']) for p in nickname_pools_out))
print("background pools", len(background_pools_out), "items", sum(len(p['items']) for p in background_pools_out))
print("module bytes", (ROOT / "src" / "assets" / "builtinLibrary.ts").stat().st_size)
for p in avatar_pools_out + background_pools_out:
    print(p['id'], len(p['items']), sum(i['bytes'] for i in p['items']))
