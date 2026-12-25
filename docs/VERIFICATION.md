# 微聊工坊 v2.0.0 · 验证与发布记录

- 日期：2026-12-25
- 平台：Windows x64（Windows 10/11，WebView2 Runtime）
- 版本：`2.0.0`，项目格式 `schemaVersion: 1`（向后兼容旧项目；缺失的新字段补默认值）
- 结论：模型与随机引擎单测、Rust 后端单测、浏览器交互验收、真实便携 EXE 端到端冒烟均通过；便携版与 NSIS 安装包已完成构建并写入校验值。

## 1. 本轮新增能力

| 模块 | 已落地内容 | 数据与导出 |
|---|---|---|
| iOS 深色模式 | 浅色 / 深色 / 跟随系统；状态栏、导航栏毛玻璃、聊天背景、左右气泡、时间胶囊、输入栏、引用条、位置卡片、红包/转账、表情面板同步适配；图片/头像/表情保持原色 | `appearance.theme`；预览、导出与重开共用同一组件 |
| 可调字体大小 | 85%–135%，滑杆、A−/A+、小/标准/大/特大/超大预设；正文 16px@100% → 19.2px@120% → 21.6px@135%；中文优先 PingFang SC，Windows 使用回退字体；容器/头像不强制拉伸 | `appearance.fontScale`；深色 + 120% 长图实测 780×2840 px，无横向溢出或文字裁切 |
| 状态栏显示开关 | 时间、静音、信号图标、网络文字、电池整体、电池图标、电量百分比独立控制；随机与手动状态更新不会重新开启已关闭的显示项 | `statusDisplay`；隐藏电池图标后百分比在浅/深色下均清晰可读 |
| 素材管理中心 | 头像池、昵称池、背景池；新建/改名/分类/性别/身份/启用/权重；单个与批量导入；搜索、大图预览、删除；本地备份/恢复 | 全部写入项目 `.wxchat` 的 `assetLibrary`；图片本地内嵌，不依赖网络 |
| 随机事件中心 | 多池权重、头像随机/昵称/身份/背景/状态栏；单项随机与一键随机；独立锁定；性别与身份筛选；最近使用排除；固定种子复现；历史收藏/恢复/删除；场景模板 | `randomState`；一键模板只建立人物与环境，不编造消息 |
| 随机聊天背景 | 内置微信/纯色/风景/城市/室内/可爱/暗色及自定义；背景池随机与锁定；裁剪式铺满、缩放 1–3×、位置 X/Y、透明度 0.05–1 | `appearance.backgroundZoom/backgroundX/backgroundY/backgroundOpacity`；预览与 PNG 同步 |
| 自定义导出范围 | 完整聊天或指定起止消息；颠倒起止自动按较早→较晚重排；空档提示；导出不裁消息，短范围保留完整手机画面 | `exportRange`；离屏导出 Stage 只包含所选消息；预览保持完整项目 |
| 工程化 | Rust + Tauri 架构与全部旧功能保留；版本升至 2.0.0；新增 v2.0 真实 EXE 冒烟脚本、浏览器验收脚本、单测和发布校验 | 最终 EXE 不依赖 Node、浏览器调试端口或外部服务器 |

## 2. 自动化测试结果

### 2.1 前端模型 / 随机引擎（Vitest）

```text
Test Files  3 passed (3)
     Tests  60 passed (60)
- src/model/model.test.ts       39 passed
- src/model/exportRange.test.ts 9 passed
- src/random/engine.test.ts     12 passed
```

覆盖：旧项目补默认字段、新字段校验与越界拒绝、素材池增删改/去重、锁定隔离、目标用户隔离、种子复现、最近使用轮转、历史上限/收藏/恢复、模板应用不改聊天消息、状态显示开关持久化、导出范围重排与边界。

### 2.2 Rust 后端（`cargo test --offline`）

```text
running 16 tests
test result: ok. 16 passed; 0 failed
```

覆盖：WXGF 头与帧解析、静态/动画样本解码、缓存复用、项目 JSON 读写与校验、PNG 输出等。日志：`artifacts/v20/cargo-test-final.log`。

### 2.3 浏览器交互验收（Edge + Playwright，开发服务独立端口）

| 验收 | 结果 | 关键证据 |
|---|---|---|
| 深色模式 + 字体缩放 | **50 / 50 通过** | 浅/深/跟随系统实时切换、系统主题变化同步导出、85%–135% 滑杆/预设/重置、135% 横向溢出 0 且文字气泡未裁切、深色 120% 导出与重开恢复、随机后保持深色和字体 |
| v2.0 素材与随机中心 | **通过** | 主界面入口可见未溢出；头像池新建 + 3 张本地 PNG 批量导入；按池名搜索；大图预览与删除；昵称换行/去重/全局重名拒绝；背景池创建与批量导入；备份 JSON 469,454 B；一键随机写入历史；收藏；头像锁定与昵称锁定独立；解锁后单项随机；Console / PageError / 失败请求均 0 |
| 自定义导出范围 | **22 / 22 通过** | 完整长图 780×2598 px；自定义第 3–5 条仅导出 3 条并保留原消息类型、短图 780×1688 px；重开导出保留自定义模式；起止颠倒自动重排为第 2–6 条且与短范围输出 SHA-256 不同；切回完整重导高度与初始一致 |
| 深色与字体专项（`scripts/qa/qa-dark.mjs`） | **ALL_PASS 50 checks** | 导出 PNG 签名有效、深色 780×2842 px、导出后状态不回退、保存/重开恢复 `theme:dark` 与 `fontScale:1.2` |

### 2.4 真实便携 EXE 端到端冒烟（最终重建版本）

命令：`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/smoke/smoke-release-v20.ps1`
对象：`release/WxChat-Studio-2.0.0-Windows-x64-portable/wxchat-studio.exe`
方式：启动真实 Tauri/WebView2 窗口，经 CDP 观察/操作；保存、打开项目与写入 PNG 使用应用真实的原生 Windows 对话框与 Rust 后端，不使用浏览器 IPC 假后端。

```text
RELEASE_V20_SMOKE_OK
startup.title     微聊工坊 · iOS 微信聊天模拟生成器
startup.badge     2.0
startup.messages  11
darkModeAndFont   theme dark / chatBackground rgb(17,17,17)
                  fontBefore 16px → fontAfter 19.2px / 特大 120%
statusDisplay     showBatteryIconAfterRandom false
exportPng.custom  780 × 1688, 192,742 bytes（深色 + 120%，第 3–5 条）
exportPng.full    780 × 2840, 453,196 bytes（深色 + 120% 长图）
save              438,187 bytes / schemaVersion 1 / theme dark / fontScale 1.2
                  batteryIconHidden true / exportRange messages 3–5
reopen            11 条消息；dark / font 120% / 隐藏电池图标 / 自定义范围全部恢复
v2Centers         素材中心与随机中心可见；种子 24681357 一键随机生成历史记录 1，
                  前后消息行数均为 11
runtimeErrors     []
failedResponses   []
```

原生对话框记录（`artifacts/v20/release-smoke/dialog-helper.log`）实际接收并完成 2 次目标「导出微信聊天 PNG」、1 次「保存微聊工坊项目」、1 次「打开微聊工坊项目」，目标请求全部 `requested=True`。

真实 EXE 证据文件（`artifacts/v20/release-smoke/`）：

- `smoke-result.json`：结构化结果；`wrapper.log` / `dialog-helper.log`：运行与原生对话框日志
- `release-smoke-v20.wxchat`：真实保存的项目文件（438 KB，含深色/字体/显示开关/范围/素材库）
- `release-smoke-v20-custom-export.png`：EXE 真实导出的深色 120% 自定义范围短图
- `release-smoke-v20-full-export.png`：EXE 真实导出的深色 120% 长图
- `02-dark-font-120.png`、`05-reopened-dark-120.png`、`07-random-in-exe.png` 等真实窗口截图

### 2.5 视觉走查记录

- 深色模式：`#111111` 聊天底、对方 `#2c2c2c` 气泡、自己微信绿 `#3eb575`、时间胶囊改为深色半透明底 + 浅灰文字；电池图标隐藏时纯百分比使用浅色前景，避免深底黑字不可读。
- 120% / 135%：正文、标题、时间、输入栏、红包/转账、位置卡片文本随比例放大；气泡最大宽度保持 252px 并自动换行；头像、图片、表情内联尺寸按设计保留避免拉伸。
- 自定义范围：短范围产物保留状态栏、导航栏、输入栏与下方留白，呈现完整手机屏幕；长聊天导出自动增长至完整记录高度，无编辑器工具栏、外框或背景。

## 3. 发布产物（2026-12-25 最终重建）

| 产物 | 大小 | SHA-256 |
|---|---:|---|
| `release/WxChat-Studio-2.0.0-Windows-x64-portable/wxchat-studio.exe` | 17,382,400 B | `0eb1600dc2169eaa47959c5fed005f8aa649d574b22fd5f2e99d4552acc7ede9` |
| 同目录 `WebView2Loader.dll` | 160,880 B | `86545b66cdb0603bc26b626fb9ad610cb6e71f28d468f5ea66df23b03dda96d5` |
| `release/WxChat-Studio-2.0.0-Windows-x64-portable.zip` | 15,449,329 B | `5bd63ce5175e77b61987028e39d75bec2ca3af3b0dd411ac79975f4c2b381703` |
| `release/WxChat-Studio-2.0.0-x64-setup.exe`（NSIS） | 15,466,393 B | `d3aa2ce3e5ee21c9a4a291d3b2cfadd2964c9e060feee4b8aecd336c546592ec` |

- 最终版 `release/SHA256SUMS.txt` 仅保留 v2.0.0 的四项产物（便携 EXE、WebView2Loader.dll、便携 ZIP、NSIS 安装包），逐项重新计算通过，`SUMS_BAD=0`。旧版 1.0.0 / 1.1.0 的构建产物及旧校验清单已移至项目外归档，详见 [清理记录](CLEANUP-2026-12-25.md)。
- 便携包结构：`wxchat-studio.exe` + `WebView2Loader.dll`（另附校验文件），解压后双击 EXE 即可；无需 Node、无需联网、无需管理员权限。
- 安装包目标：Windows x64，当前用户安装；由 Tauri NSIS bundle 生成。便携 EXE 已进行完整端到端冒烟；安装包与便携版使用同一次最终编译产物，未做代码签名。
- 构建日志：`artifacts/v20/tauri-build-final2.log`（`Finished release profile ... in 2m 31s`，`Finished 1 bundle at ... 2.0.0_x64-setup.exe`）。

## 4. 复现测试

```powershell
# 单测
npm test

# 浏览器验收：qa-v20 / qa-dark 需先运行 npm run dev（5173）
node scripts/qa/qa-v20.mjs
node scripts/qa/qa-dark.mjs

# 自定义导出范围：需先运行 npm run preview（4190）
node scripts/qa/qa-range-export.mjs

# 真实便携 EXE 冒烟（使用 release 便携目录；测试会临时启动/结束该进程）
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/smoke/smoke-release-v20.ps1
```

## 5. 已知边界与注意

- **未做代码签名**：首次运行可能出现 SmartScreen 提示；核对校验值后再运行。
- **WebView2 Runtime**：Windows 10/11 通常已带或可自动获取；便携版要求本机已安装 Microsoft Edge WebView2 Runtime；NSIS 使用 Tauri `downloadBootstrapper`，缺少 Runtime 时需联网。
- **静态表情边界**：授权 APK 的 WXGF 资源实际为静态单帧 PNG；2.0 已全量接入可用静态表情。`flower_song` 仅作为非官方聊天表情的动态解码技术样本，不冒充官方动态聊天表情包。GIF 转换不是本轮目标。
- **模板不编造聊天**：随机模板/一键随机只建立头像、昵称、身份、背景与状态栏环境，不改动、生成或替换聊天消息。
- **保存格式向后兼容**：`schemaVersion` 仍为 1；旧项目打开时补默认深色字体、素材库、随机状态、显示开关与导出范围。新项目在旧版 1.x 中打开未保证识别全部新字段，升级前建议保留副本。
- **资源上限**：项目约 200 MB；素材池、昵称、历史等有各自上限，导入时会做格式、大小与校验防护；以界面错误提示为准。
- **网络**：素材备份/恢复、项目保存/打开、PNG 导出均在本地完成；无远端上传。

## 6. 旧版本记录

2026-12-25 清理时，v1.0.0 / v1.1.0 的便携目录、ZIP、安装包及旧校验清单已移至项目外归档 `E:\deepseek-harness_archive\2026-12-25-wxchat-cleanup\legacy-release`，不在当前项目目录或 Git 中；v2.0.0 的最终发布文件仍完整保留在本地 `release/`。v1.3 的 WXGF 解析、静态 PNG 全量接入与 iOS 风格选择器等能力均已合并进 v2.0.0 最终应用；独立表情库、参考仓库快照与旧工具已归档，不再作为交付物或运行依赖。

## 7. 2026-12-25 清理后回归

清理与结构整理的详细范围、归档位置、保留清单见 [CLEANUP-2026-12-25.md](CLEANUP-2026-12-25.md)。清理后项目从原位置直接运行，不恢复任何已归档目录；以下为实际回归记录：

清理移走了独立表情库、旧版发布包、旧脚本、参考快照、测试缓存与构建 target；随后在不恢复任何归档目录的前提下，从整理后的脚本新路径重新执行：

| 回归项 | 结果 | 记录 |
|---|---|---|
| 移动后的脚本语法 | JS 5 个脚本 `node --check` 通过；Python 脚本 `py_compile` 通过（随后删除生成的 `__pycache__`） | 本机终端退出码 0 |
| 前端模型与随机引擎 | **60 / 60 通过**（3 个测试文件） | `artifacts/v20/cleanup-vitest.log` |
| TypeScript + Vite 生产构建 | 通过，`vite build` 用时 1.22s；仅有既有单 chunk >500 kB 的体积提示，不影响运行 | `artifacts/v20/cleanup-build.log` |
| 主流程 / 素材 / 随机浏览器验收 | 通过，Console、PageError、失败请求与未预期 toast 均为 0 | `artifacts/v20/cleanup-qa-v20.log` |
| 深色与字体专项 | **50 / 50 通过** | `artifacts/v20/cleanup-qa-dark.log` |
| 自定义导出范围 | **22 / 22 通过**，Console / PageError 为 0 | `artifacts/v20/cleanup-qa-range.log` |
| 最终便携 EXE 真实冒烟 | `EXE_SMOKE_EXIT=0`；独立 WebView2 配置，Rust 命令真实写项目与 PNG；运行错误 0、失败响应 0 | `artifacts/v20/cleanup-exe-smoke.log`、`artifacts/v20/release-smoke/smoke-result.json` |

清理后 EXE 冒烟实测：加载 11 条消息，切换深色并调到 120%（正文 19.2px），隐藏电池图标后执行随机仍保持隐藏，导出 780×1688 深色自定义短图（192,742 B）与 780×2840 深色长图（453,196 B），保存项目 438,187 B，重开恢复主题、字体、显示开关、自定义导出范围与 5 个素材池；素材中心与随机中心可用，随机前后聊天消息均为 11 条。测试启动的进程全部退出，临时 WebView2 配置和临时对话框目录已自动清理；未结束用户自行启动的安装版进程。

说明：Rust 源码在清理中未修改，最终 EXE 哈希未变化；Rust 单元测试 16/16 的最近一次执行记录见表 2.2，清理后未重新生成已删除的 Cargo target。清理后通过真实 EXE 的 Rust 命令（项目读写、PNG 写入、保存/重开）再次验证了运行链路。
