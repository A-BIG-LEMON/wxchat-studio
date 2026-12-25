# 微聊工坊 · WxChat Studio v2.0.0

一款本地优先、面向 Windows x64 的 iOS 微信聊天界面模拟与聊天场景生成工具。用于短视频创作、影视剧情设计、聊天界面演示、随机人物/背景设定与娱乐内容制作。Rust + Tauri 2 负责桌面外壳与本地项目/PNG 文件读写，React + TypeScript 负责实时编辑与 iOS 风格渲染；预览与导出共用同一个 `.phone-screen` 组件。

> **创作素材声明**：本软件生成的是模拟聊天界面，不是真实微信聊天记录。模拟内容标识默认关闭，可在预览上方工具条开启、修改文案与位置；对外发布时建议开启并保留模拟标识，请勿用于冒充他人、诈骗或其他违法用途。内置表情来自本项目原创矢量素材及用户已获授权的本地资源；自行导入素材的合规责任由使用者承担。

## 直接运行

发布文件位于 [release](release)，日常使用 **v2.0.0**。`release/`、`dist/`、`artifacts/`、`node_modules/` 与 `.toolchain/` 是本机开发/发布产物，均已写入 `.gitignore`，不随 Git 提交。历史 v1.0/1.1 已移出工作目录归档，详见 [清理记录](docs/CLEANUP-2026-12-25.md)。

| 文件 | 用途 |
| --- | --- |
| `WxChat-Studio-2.0.0-Windows-x64-portable.zip` | 便携版。完整解压到任意可写目录（`wxchat-studio.exe` 与同目录 `WebView2Loader.dll` 必须放在一起），双击 `wxchat-studio.exe` 即可；无需安装、无需联网、无需管理员权限。 |
| `WxChat-Studio-2.0.0-x64-setup.exe` | 安装版（NSIS，当前用户安装）。按向导完成安装，可从开始菜单启动。 |

校验值见 `release/SHA256SUMS.txt`，完整测试记录见 [VERIFICATION.md](docs/VERIFICATION.md)。系统要求 Windows 10/11 x64 与 Microsoft Edge WebView2 Runtime（Windows 11 通常自带）；未做商业代码签名的独立作品，首次运行 SmartScreen 可能提示，请核对哈希。编辑数据与素材只保存在本机，软件不发起业务网络请求。

## v2.0.0 核心能力

### 1. iOS 微信界面 · 浅色 / 深色 / 跟随系统

- **iOS 深色模式**：手机预览支持「浅色 / 深色 / 跟随系统」。深色不只是切背景：状态栏文字与电池、导航栏毛玻璃、聊天底色、左右气泡、时间胶囊、输入栏、引用条、位置卡片文字与红包/转账卡片都会同步调整；图片、头像与表情保留原色。选择「跟随系统」时，桌面系统深色变化会实时作用于预览与导出源。
- **可调字体**：85%–135% 连续缩放，外加「小号 / 标准 / 大号 / 特大 / 超大」预设；正文、标题、时间、状态栏、输入栏等使用 `em` 相对字号，气泡内边距、圆角、最大宽度、时间胶囊与导航间距随正文同步缩放，中文字体和数字保持清晰。图像、头像与静态表情按自身比例显示，不被非等比拉伸。
- **实时应用**：外观切换与字体调整同时作用于主预览、离屏导出 Stage 与 PNG；随 `.wxchat` 项目保存并在重新打开后恢复。模拟标识可独立开关、改文案、选六个位置。
- **逐条头像**：同一发送者连续发多条消息，每条也独立显示头像，不合并；九类消息（文字、图片、GIF、表情、语音、红包、转账、位置、时间分隔线）各有独立布局。顶部状态栏/导航栏采用半透明毛玻璃视觉。预览支持整机滚动，长聊天导出成一张完整长图。

### 2. 微信表情与素材中心

- **全量静态 WXGF PNG 已接入**：当前授权 APK 中的 150 条微信表情记录（148 张唯一 PNG，2 组重复素材保留并默认隐藏）全部可通过统一索引显示与发送；另有 105 张 iOS Expression 参考图与 1 个 `flower_song` 动画样本。运行所需静态 PNG 全部位于应用自己的 `public/wxgf/`（随生产构建写入 `dist/` 并内嵌进 EXE），索引在 `src/wxgf/`，原创矢量表情源在 `assets/emoji/`；不依赖已归档的独立表情库或外部素材目录。
- **微信风格表情选择器**：在手机输入栏旁打开 iOS 风格底部面板。支持分类、关键词搜索（中文名/英文名/ID/token）、全部/最近/收藏筛选、表情预览、单独发送、连续发送、插入文字消息的光标处与 `{{wxgf:ID:size}}` 混排；静态表情 64–240 px，文字内联 16–48 px，WXGF 属性页可调消息尺寸与静态/动画帧。
- **原创与自选表情**：保留 27 枚独立绘制的原创矢量表情、Unicode Emoji 插入/单独发送模式、用户本地贴纸导入（PNG/GIF/WebP）与分类收藏。最近使用和微信表情收藏随项目保存。
- **素材管理中心**：顶栏「素材」打开独立管理界面，集中管理「微信表情 / 头像池 / 昵称池 / 背景池」。头像池、昵称池、背景池均支持自建/重命名/删除、启用开关、权重、分类和批量导入；头像池可设置性别与身份，头像支持预览/搜索/删除与单图设为默认，昵称可增删改与批量导入，背景支持批量导入/预览/删除。wxgf 原始资源与用户自定义素材分开保存。
- **本地备份/恢复**：素材中心可将头像池/昵称池/背景池（含内嵌图片）导出为 `.json` 本地备份；恢复备份只替换素材库、不覆盖当前聊天内容与已有头像。所有图片内嵌保存，无需重新编译 EXE。

### 3. 随机人物、素材池与状态栏

- **头像池随机**：内置示例头像池（男性/女性/长辈/学生/商务等）。可选择多个头像池混合、按池权重抽取，可限定性别、身份；可排除最近使用、锁定头像。随机自己/对方/群成员头像时只修改指定聊天对象，不影响其他成员；也可按成员指定头像池。
- **昵称池随机**：内置多类示例昵称池，支持自建分类、批量导入、手动新增/修改/删除、多池混合、权重、排除已使用；头像、昵称、身份、聊天对象信息可一键随机。手动改过的昵称自动进入锁定保护，后续随机不会覆盖，直到用户解锁。
- **聊天背景池**：内置默认微信风格、纯色、风景、城市、室内、可爱、暗色等示例背景；支持自定义背景分类、批量导入/预览/删除、多池权重随机与背景锁定。右侧会话属性提供背景缩放、水平/垂直位置、透明度调节，保证气泡清晰；背景与气泡配色/头像/文字在预览与导出中一致。
- **状态栏完整控制**：手动设置 0–23 时/0–59 分、1–100 电量、充电、静音、4G/5G/Wi‑Fi、信号强度；保留常用组合、字段锁定与随机规则。新增独立显示开关：**电池整体、电池图标、电量百分比、信号图标、网络文字、时间**。随机只改数值，永不重新开启被关闭的显示项。
- **随机事件中心**：顶栏「随机」打开。支持逐项随机头像/昵称/身份/背景/状态栏与一键「随机所选项目」；每项独立启用与锁定，锁定的项目不参与单项或一键随机。随机种子 + 固定种子模式 + 素材库版本可复现相同结果；每次实际生成记录历史，支持收藏、恢复上一组合、删除与清空。历史中收藏的组合不会被 30 条上限自动淘汰。
- **聊天场景模板**：内置普通朋友、情侣、同学、同事、商务沟通、家庭群、室友、游戏好友等环境模板，支持另存自定义模板（最多 24 个）与删除；模板只随机初始环境/头像/昵称/背景/状态栏/成员数量，不编造任何聊天消息。

### 4. 聊天编辑、项目管理与导出

- **统一项目数据**：聊天用户与群成员、全套消息模型、引用快照、位置卡片（地图截图裁剪、缩放、图钉六向定位、自定义标记名）、状态栏与显隐、素材库（头像池/昵称池/背景池）、随机锁定/选中池/种子/历史/模板、深色模式与字体缩放、模拟标识、导出宽度与范围均写入 `.wxchat`（`schemaVersion: 1` 向后兼容，旧项目缺少的新字段自动补默认）。
- **项目管理**：新建、示例、保存（Ctrl+S）、另存为、打开；未保存提示、离开确认、错误提示不破坏当前数据。Rust 后端只暴露 `read_project`、`write_project`、`write_png` 三个命令，路径来自系统原生对话框；200 MB 项目总量双层限制；同目录临时文件 + 原子替换。
- **PNG 导出**：标准 390px、高清 780px、长聊天 1170px 三种预设与 320–2160px 任意整数宽度；自动测量完整聊天高度；只导出手机屏幕本身，无编辑器工具栏/外框/多余边框。导出前等待字体与所有图片加载完成。
- **自定义截图范围**：导出对话框新增「截图消息范围」——可选完整聊天记录长图，或指定起始/结束消息只导出其中一段。摘要实时显示「第 N–M 条，共 K 条」，起止颠倒自动按先后顺序；所选范围随项目保存，编辑区与主预览不被裁剪。导出仍为完整 iPhone 画面（状态栏+聊天+底部输入栏）；消息较短时保留手机屏幕最小高度。
- **出图诊断**：导出成功弹窗显示实际像素尺寸、缩放倍率、保存路径、内嵌原始 PNG 预览，可再次导出；PNG 后端校验签名、宽高与大小并原子写入。
- **深色与字体导出**：深色、字体缩放、背景自定义、逐条头像和表情均通过离屏 Stage 与导出 PNG 同步；例如 780px 宽 @ 120% 深色示例导出实测 780×2842 px，文字与控件无裁切。

## 快速使用

1. 启动默认打开「示例 · 周末小聚」；顶栏项目名可改，或点「新建」从空白开始。
2. 左侧点消息类型添加消息，选择发送人、内容、时间、顺序；中间直接预览，右侧「消息」页精确编辑。
3. 右侧「会话」页顶部可选择浅色/深色/跟随系统与字体大小；也可用预览上方快捷条切换深色与 A−/A+。状态栏、背景、头像/昵称与随机锁定都保存在当前项目。
4. 顶栏「素材」管理头像池/昵称池/背景池并备份恢复；「随机」选择参与随机的项目、目标人物、头像池、权重、种子，一键生成可复现的场景；「模板」只生成环境、不自动写聊天内容。
5. 点击输入栏表情按钮或右侧「表情」页使用微信/原创/Emoji/自选表情；点击预览中的消息可选中并从右侧编辑，右键可引用/复制/删除。
6. 点击「导出 PNG」选择尺寸、完整或自定义消息范围、动态样本帧，然后查看结果并保存；项目修改后按 Ctrl+S 保存 `.wxchat`，下次用「打开」继续。

## 项目结构

```text
wxchat-studio/
├── README.md                       项目说明、运行/开发/打包指南
├── .gitignore                      排除依赖、构建缓存、测试产物、发布包与本地工具链
├── package.json / package-lock.json
├── index.html / vite.config.ts / vitest.config.ts / playwright.config.ts / tsconfig.json
├── src/
│   ├── App.tsx                    总状态、项目文件操作、离屏导出、模态编排
│   ├── desktop.ts                 Tauri 命令与系统原生对话框桥接
│   ├── model/
│   │   ├── types.ts / defaults.ts / validation.ts / reducer.ts
│   │   ├── status.ts / quotes.ts / files.ts / locationMap.ts / builtinArt.ts
│   │   ├── exportGeometry.ts / exportImage.ts / exportRange.ts
│   │   └── *.test.ts              模型、随机引擎、导出范围单测
│   ├── random/
│   │   ├── engine.ts              种子 PRNG、权重、锁定/显隐、历史、模板、头像昵称联动
│   │   └── engine.test.ts
│   ├── wxgf/
│   │   ├── catalog.json           256 项统一静态表情索引（来源/哈希/尺寸/分类）
│   │   ├── registry.ts            搜索、尺寸与内联解析
│   │   └── WxgfEmoji.tsx          静态 PNG / 技术动画样本渲染
│   ├── ui/
│   │   ├── PhoneScreen.tsx / phone.css    iOS 微信屏（浅/深色、字体缩放、预览导出共用）
│   │   ├── EmojiPickerOverlay.tsx         手机内底部表情面板（含 WXGF 网格/搜索/收藏）
│   │   ├── StickerLibrary.tsx / LocationEditor.tsx
│   │   ├── LeftPanel.tsx / RightPanel.tsx
│   │   ├── MaterialsCenter.tsx            头像池/昵称池/背景池/备份恢复
│   │   ├── RandomCenter.tsx               随机事件中心/模板/历史/种子/权重
│   │   ├── ExportModal.tsx                导出宽度、消息范围、结果预览
│   │   └── Modal.tsx / notifier.ts / icons.tsx
│   ├── assets/                    内置头像/背景 PNG、演示素材与程序生成源
│   └── emoji/                     原创 SVG 表情注册表与 Unicode 数据
├── assets/emoji/packs/lemon-original/  原创矢量表情源（27 枚 SVG + manifest，构建时打包）
├── public/                        运行时静态资源（Vite 原样复制到 dist）
│   ├── wxgf/                      APK 静态 PNG、iOS Expression 参考 PNG、技术动画样本帧
│   └── favicon.svg / ...
├── src-tauri/
│   ├── src/{lib,main,project,export,wxgf}.rs  Rust 后端、PNG 校验、WXGF 解码模块
│   ├── src/bin/wxgf-tool.rs       WXGF 离线解析/解码 CLI（开发工具）
│   ├── tests/fixtures/            WXGF 解析与解码测试夹具
│   ├── Cargo.toml / Cargo.lock / build.rs / tauri.conf.json
│   ├── capabilities/default.json  最小权限配置
│   └── icons/                     应用图标（由 scripts/assets/make-icon.ps1 生成）
├── tests/                         Playwright 旧版端到端回归与 fixtures
├── scripts/
│   ├── assets/                    素材/图标生成器（原始表情、内置插画、演示素材）
│   ├── qa/                        v2.0 浏览器验收：主流程、深色字体、自定义导出范围
│   └── smoke/                     真实便携 EXE 冒烟与原生保存/打开对话框助手
├── docs/
│   ├── PHASE-1-REVIEW.md          参考仓库审查与架构方案（历史文档）
│   ├── VERIFICATION.md            2.0 自动化、真实 EXE、安装包与发布哈希记录
│   └── CLEANUP-2026-12-25.md      清理范围、归档位置、保留项与回归记录
├── artifacts/v20/                 最终验收截图、导出样张与日志（本机，可重新生成）
├── dist/                          前端生产构建输出（本机，由 npm run build 生成）
├── release/                       v2.0.0 便携目录/zip、NSIS 安装包、SHA256SUMS.txt（本机）
├── .toolchain/                    本机局部 Rust/GNU 工具链与 crate 缓存（仅供开发，不提交）
└── node_modules/                  npm 开发依赖（不提交）
```

参考仓库只读审查快照与已废弃的独立表情库已移至外部归档，不参与应用构建或运行。授权 IPA/APK 源文件不随本项目分发，仅保留解码得到的静态参考资源；本项目未复制旧仓库 UI 或业务源码，许可审查见 [PHASE-1-REVIEW.md](docs/PHASE-1-REVIEW.md)。

## 开发

环境：Node.js 20+、npm、Rust stable（本机 1.100.1）、Tauri 2 Windows 构建依赖、WebView2 Runtime。素材/图标生成脚本另需 Python 3.10+ 与 Pillow（仅开发者按需运行，不影响应用运行）。

```powershell
cd wxchat-studio
npm install
npm run dev            # Vite：http://127.0.0.1:1420
npm run tauri dev      # Tauri 桌面开发
npm run build          # TypeScript 检查 + Vite 生产构建
npm test               # Vitest 数据模型/随机引擎/导出范围
npm run test:e2e       # Playwright 旧版端到端回归（需先启动 npm run dev）
npm run tauri build    # 发行构建：EXE 与 NSIS 安装包
```

> 本机构建环境为 GNU Rust 工具链；工程绝对路径含中文时 `windres` 会失败，开发机通过 `.toolchain/` 的 `windres` 包装器与 `subst X:` ASCII 映射解决。该限制不影响用户运行发布成品；使用 MSVC 工具链在 ASCII 路径可直接标准构建。
>
> 本机打包流程：`subst X: <项目绝对路径>` 后，把 `RUSTUP_HOME` / `CARGO_HOME` 指向 `X:\.toolchain\{rustup,cargo}`，将 `X:\.toolchain\tools`、`X:\.toolchain\msys64\mingw64\bin`、`X:\.toolchain\cargo\bin` 加入 `PATH`，设置 `RUSTFLAGS='-C linker=rust-lld'`、`RC='X:\.toolchain\tools\rcwrap.exe'`、`RC_REAL='X:\.toolchain\msys64\mingw64\bin\windres.exe'`，最后在 `X:\` 执行 `npx tauri build`。工具链目录体积较大且不纳入 Git。

### 验收脚本

所有命令从项目根目录执行，浏览器验收使用本机已安装的 Microsoft Edge（Playwright `channel: 'msedge'`），截图写入 `artifacts/v20/`。

```powershell
# 1) 主流程 / 深色与字体（Vite 开发服务）
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
# 另开终端：
$env:QA_URL='http://127.0.0.1:5173'; node scripts/qa/qa-v20.mjs
$env:QA_URL='http://127.0.0.1:5173'; node scripts/qa/qa-dark.mjs

# 2) 自定义导出范围（生产预览服务 4190）
npm run preview -- --host 127.0.0.1 --port 4190 --strictPort
# 另开终端：
node scripts/qa/qa-range-export.mjs

# 3) 最终便携 EXE 真实端到端冒烟（原生保存/打开/导出对话框，CDP 9223）
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/smoke/smoke-release-v20.ps1
```

真实 EXE 冒烟脚本会为测试进程设置独立的 WebView2 用户数据目录，并在结束时清理临时对话框目录；因此即使你已打开安装版，也不会共用它的浏览器配置或杀掉你的窗口。测试不会读取或改写你的项目数据。

素材生成器集中在 `scripts/assets/`：`python scripts/assets/build_builtin_library.py`（内置头像/背景）、`node scripts/assets/make-emoji-pack.mjs`（原创 SVG 表情）、`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/assets/make-demo-assets.ps1`（演示插画）、`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/assets/make-icon.ps1`（应用图标）。旧版 WXGF 同步脚本依赖已归档的外部表情库，现仅保留在外部归档，不属于本仓库。

## 测试与验收

v2.0.0 最终验收见 [docs/VERIFICATION.md](docs/VERIFICATION.md)。自动化覆盖：

- TypeScript `tsc --noEmit` 零错误；Vite 生产构建成功。
- Vitest：**60 / 60**（模型/校验/状态/随机引擎/导出范围等，包含旧测试）。
- Rust `cargo test --lib`：**16 / 16**（项目原子读写、PNG 写入校验、WXGF 解析与 FFmpeg 动态样本解码）。
- 浏览器验收（Edge/Playwright）：深色与字体 **50 项**、v2 素材/随机/显示开关主流程、自定义导出范围 **22 项**均通过；旧版回归状态见验证记录。
- 对最终重建的便携 EXE 已执行真实端到端冒烟：深色预览与 120% 字体、隐藏电池图标后的百分比、深色 120% 长图与自定义范围 PNG 导出、保存并重开 `.wxchat` 后全部状态恢复、素材中心与随机中心可见且无运行时错误；NSIS 安装包同批构建并通过哈希校验，未单独运行安装器。

## 已知边界与取舍

- 面向 Windows x64；不提供移动端或 macOS 安装包。
- **静态 WXGF 资源**：授权 APK 中实际随包分发的 150 条记录均为静态单帧 WXGF/PNG，没有 GIF/动态帧；因此 2.0 以静态微信表情全量接入为主，不提供 GIF 转换或“官方动态表情包”。`flower_song` 是唯一保留的非聊天动态技术样本，仅供兼容/指定帧导出，不冒充官方聊天表情。
- iOS IPA 的 Expression 图片仅作视觉参考并存入项目内索引，不绕过加密/DRM/访问控制；未逆向导出的微信二进制或加密资源。
- 模板只生成环境，不自动生成任何聊天文本；内置头像/背景为程序生成的原创示例素材，用户批量导入的素材保存在项目内。
- 不接入在线地图 API，位置卡片用内置示意地图或用户本地地图截图；所有裁剪/缩放/标记均为本地计算。
- 项目总量 200 MB，前端导入即校验并在后端复核；大图按原字节内嵌保存，追求画质不二次压缩。素材单张上限见导入提示。
- 随机种子保证「相同种子 + 相同素材库版本 + 相同选项」可复现，不承诺跨版本或用户修改素材池后结果不变；随机抽取用于创作，不作密码学安全随机源。
- 单窗口、单项目编辑；没有云同步、多人协作、在线素材库或插件市场。首次分发建议购买代码签名证书签名 EXE/安装包。

## 版本记录

- **v2.0.0 · 2026-12-25**：新增 iOS 深色模式（浅色/深色/跟随系统）、85%–135% 字体缩放与预设；新增素材管理中心（头像池/昵称池/背景池/批量导入/搜索/备份恢复）、随机事件中心（多池权重、头像/昵称/身份/背景/状态栏单项与一键随机、独立锁定、种子复现、历史收藏恢复、场景模板）、状态栏六项显示开关、自定义 PNG 导出消息范围；升级至 Tauri 2 发布包并保留全部既有功能。同日完成项目清理、开发脚本归类与文档整理，详见 [清理记录](docs/CLEANUP-2026-12-25.md)。
- **v1.1.0 · 2026-12-24**：逐条头像与间距、原创表情/引用回复/状态栏预设与锁定/位置图钉/模拟标识开关、打包升级。
- **v1.0.0 · 2026-12-24**：首个可运行 Windows 版本。
