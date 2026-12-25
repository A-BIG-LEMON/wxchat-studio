# 第一阶段：参考项目审查与架构规划

> 审查日期：2026-12-24  
> 参考仓库：<https://github.com/zixiwangluo/wxdh>（`main` 最新提交 `0dca38630bd2a3645bfe59c05d14f98bae932f88`，2023-02-09）  
> 审查方式：GitHub 元数据 + 源码归档静态审查。归档位于 `reference/wxdh/`，仅作审查证据，不进入应用构建，不复制其代码或素材。  
> 本阶段没有安装依赖，也没有运行旧项目代码。

## 1. 结论摘要

1. `wxdh` 是一个 2022 年上传、2023 年停止更新的纯静态网页：Vue 2 + jQuery + ZUI 的预打包产物，没有构建配置、包清单、源码地图或测试。
2. 它已经能编辑文字、图片、语音、红包、转账、时间分隔线和用户，并用 `localStorage` 保存草稿；但**没有位置消息、独立表情库/收藏、状态栏随机生成、项目文件读写、完整长图导出 UI**，也不能重新编辑或排序已添加的消息。
3. 旧 UI 是桌面后台式网页 + 固定 1125×2436 的 iPhone X 风格画面，气泡色为 `#98e970`，和当前 iOS 微信及提供的 1280×2782 截图差距明显，不适合沿用。
4. **许可证与安全风险均不可接受，必须净室重写**：仓库没有 LICENSE 文件，README 自述“来自某源码采集站，非本人原创”；打包的 SF Pro 字体、微信图标/图片没有授权说明。`chat.bundle.js` 还会向 `https://api.weixinmoniqi.com/api/member/read` 发送令牌，并根据返回状态周期性注入经混淆的遮罩层。
5. 决定采用 **Tauri 2 + Rust + React/TypeScript/Vite + 共享 DOM 预览组件 + html-to-image 离线导出**。应用运行时只处理本地数据，不访问任何远端服务。

## 2. 仓库事实

### 2.1 目录与体量

审查时仓库共 **44 个文件、3,595,540 字节**（未计 `.git` 与字体/图片重复引用）：

```text
wxdh/
├─ README.md                     1,948 B
├─ index.html                   23,721 B   # 页面结构、Vue 模板、演示消息节点
├─ favicon.ico                   8,637 B
└─ static/app/
   ├─ css/                      # app.css 45 KB、zui.min.css 194 KB、jquery.range.css、wallet.css
   ├─ fonts/                    # SF Pro 三档 woff2 + zenicon
   ├─ images/                   # 21 个文件 + images/bar 9 个文件（约 2.1 MB）
   └─ js/
      ├─ chat.bundle.js         # 276,645 B，单行压缩，含应用逻辑
      └─ common.bundle.js       # 393,312 B，单行压缩，含 jQuery/ZUI 等
```

- 仓库元数据：370 stars / 157 forks / 2 open issues（审查时），主语言标为 CSS。
- 没有 `package.json`、lockfile、`vite/webpack` 配置、`*.map`、`LICENSE`、`COPYING`、测试或 CI。
- 最新提交只改了 README；应用主体最后一次实质更新停在 2023-01-06。
- 相对资源检查：`index.html` 引用的 `favicon.png` 不存在；代码引用的默认头像 `face-default.jpg`、模板中的 `10014.jpg` 也不存在。工程无法作为完整可复现项目直接构建。

### 2.2 许可证与第三方素材

| 对象 | 发现 | 处理 |
| --- | --- | --- |
| 仓库整体 | 无 LICENSE；README 明言源码来自采集站、非原创，且“禁止违法犯罪”，没有给出授权条款 | 不复制任何应用源码 |
| ZUI 1.9.2 | 内嵌许可注释：MIT；部分源自 Bootstrap 3（Apache-2.0） | 不引入 |
| jQuery 2.0.3 | 内嵌许可注释：MIT | 不引入 |
| SF Pro / zenicon 字体 | 打包在仓库，未附字体授权；SF Pro 是 Apple 字体 | 不复制；使用系统字体回退 |
| 微信相关图标、演示图 | 未附授权，来源不明 | 不复制；用自绘 SVG 重画通用控件 |
| 参考项目代码 | 无授权、已压缩混淆、含远端逻辑 | 只借鉴功能思路，净室实现 |

### 2.3 旧项目实际功能

| 模块 | 现状 | 证据/限制 |
| --- | --- | --- |
| 对话用户 | 增删用户、改名、换头像、选“当前发送人”；第一个用户为“我” | 通过 `is_me` 标记自己；头像被 canvas 压成最长边 400px 的 JPEG data URL |
| 发送人切换 | 选中用户后添加消息，消息复制当时的 `is_me` | 没有独立、稳定的参与者模型；改发送人只能删除重建 |
| 文字/时间 | 添加文字气泡、居中时间提示 | 时间由多个下拉框拼字符串，存在空值和格式不严谨问题 |
| 图片 | 选择图片，canvas 压到最长边 1260px 后插入 | GIF 会被压成静态图；没有加载失败兜底；没有图片消息裁剪/替换 |
| 语音 | 1–60 秒，可选已读，气泡宽度随秒数增长 | 仅模拟样式 |
| 红包/转账 | 金额、备注、领取状态；有“领取”操作并追加系统提示/回执消息 | 无输入范围校验；依赖 DOM/Vue 索引操作 |
| 外观/状态栏 | 信号 1–4、Wi‑Fi/3G/4G/5G、Wi‑Fi 格数、时间、充电、电量、听筒模式 | 只能手动设置，无随机生成；电量为 0–100；老式图标贴图 |
| 标题/背景 | 标题、未读数、聊天背景上传/删除、语音/键盘模式切换 | 背景图不校验；换 webp/gif 等格式无保证 |
| 持久化 | `localStorage` 自动保存 `phone`、`wechat_setting`、`wechat_users`、`wechat_dialogs` | 只有单机浏览器草稿，无项目文件、打开/另存、版本迁移、容量处理 |
| 截图 | 有 `save()` 克隆节点后调用 html2canvas 的方法 | 当前页面没有对应导出按钮/弹窗容器，属于残留代码；不能导出完整长图 |
| 互动 | 删除单条消息、清空、领取红包/转账 | 无消息编辑、无上移/下移/拖拽排序、无撤销重做 |

**旧项目缺少的核心能力（按本次需求）：** 位置消息及地图裁剪/缩放/标记、独立表情库与分类/收藏/连续发送、状态栏随机与手动切换、消息属性编辑与排序、项目文件保存/读取、PNG/高清/长图/自定义宽度导出、失败处理与 Windows 桌面封装。

### 2.4 旧数据模型（从压缩代码还原）

```text
phone:    { single, wifi, wifi_single, time_hour, time_mini,
            battery_charge, battery_amount, ear, mode:{width,height,zoom} }
setting:  { title, message, background, voice, dialog_content, dialog_money,
            date_*, dialog_voice, dialog_voice_isread, dialog_repacket_remark, dialog_trans_remark }
users[]:  { id, name, image, is_me, selected }
dialogs[]:{ id, type, content|image, is_me, user_id, is_get, money, remark,
            trans_remark, time, isread, is_system }
type:     text | image | voice | notice | redpacket | transfer
```

问题：`is_me` 在用户和消息上重复保存；`trans_remark` 与 `remark` 语义混用；`notice.content` 走 `v-html`；ID 用毫秒时间戳，连续添加可能碰撞；所有状态散落在三个 localStorage 键里，无法整体版本化或移植。

### 2.5 运行时与安全审查（关键）

1. `chat.bundle.js` 的 `mounted` 读取 localforage 的 `app`，若存在 `auth.token`，以 `Authorization: bearer …` 请求 `https://api.weixinmoniqi.com/api/member/read`；返回的 `vip/noMask` 决定是否显示遮罩。
2. `mounted` 调用 `___()`，其中 `__()` 在无 `noMask` 时把 `_()` 返回的大段混淆数据拼成 base64 背景图，并追加 `<style>` 与 `.s…` 遮罩节点；`___()` 用 `setInterval(…, 1000)` 每秒检查/重注一次。
3. 结论：旧项目有**远端会员校验 + 混淆的前端遮罩机制**，既可能依赖失效的第三方接口，也有供应链与不可审计风险。新项目不移植、不调用、不兼容这些逻辑。
4. 旧模板对时间提示使用 `v-html`；新项目所有用户文本均通过 React 文本节点输出，不使用 `dangerouslySetInnerHTML`，地图标记名称也只作文本渲染。
5. 旧 CSS 以 1125×2436 固定像素渲染，再整体 `scale()`；文字/边距跟真实 390pt 设备逻辑不一致，高清导出只是放大旧稿。

## 3. 参考截图拆解（新 UI 基线）

以第一张 1280×2782 截图为主，第二张 1080×2340 作为重复出现的控件细节补充：

- 画面比例约 0.46（现代全面屏 iPhone），因此新逻辑画布取 **390×844 CSS px**，导出按宽度等比缩放；不再沿用 1125×2436 的旧比例。
- 状态栏：左侧时间 + 静音铃铛图标；右侧信号格、`5G`/`4G`/Wi‑Fi、电池形状及百分比；深色图标、浅色背景、约 47px 高。
- 导航栏：左侧返回箭头 + 灰色圆形未读徽标（示例为 4），中间 17px 半粗标题，右侧 `…`；底部 0.5px 分隔线，约 44px 高。
- 聊天区：`#ededed` 背景；对方白色气泡、自己亮绿色气泡（采用接近参考的 `#95ec69`）；约 17px 正文、5px 圆角、小三角尾巴；头像约 40px 方形圆角；时间分隔居中、12px 灰色。
- 底部：语音按钮、白色圆角输入框（示例文案“可按住 转文字”）、表情按钮、加号按钮；最下方 Home Indicator。
- 支持的消息视觉：文字、图片/GIF、无气泡大表情、语音气泡、红包/转账卡片、位置卡片、时间分隔。

## 4. 可复用思路与必须重构的部分

### 保留的思想（只取思路，不复制实现）

1. “编辑数据 → 实时渲染”的单一数据驱动方式；新实现改成不可变状态 + 稳定 ID + 角色引用。
2. 导入图片前先缩放压缩再入项目，避免原图撑爆存储；新实现加上类型/大小/解码校验、GIF 保留、失败提示。
3. 草稿自动保存；新实现增加显式 `.wxchat` 项目文件、原子写入、结构校验和版本号。
4. 红包/转账的“未领取/已领取”状态和备注字段；保留为可选属性，但默认不自动追加系统消息，避免编辑器行为干扰用户内容。
5. 背景图、标题、未读数、输入栏语音/文字模式等外观配置；全部纳入同一项目模型与面板。

### 必须重写或替换

- 所有 HTML/CSS 模板、压缩 JS、jQuery/Vue2/ZUI、字体与图片素材、遮罩与远端请求。
- 状态管理：统一 `Project` 模型；消息只存 `senderId`，左右方向由发送人 `isMe` 推导。
- 数据持久化：`.wxchat` JSON 文件（带 `schemaVersion`）；Rust 侧负责文件对话框后的读写；localStorage 仅做自动恢复草稿。
- 导出：共享预览组件 + 独立离屏导出舞台整页捕获，预览与导出复用同一套 DOM 与 CSS。
- 桌面封装：Tauri 2 窗口、工具栏、原生保存/打开对话框、EXE/安装包。

## 5. 技术架构（定稿）

```text
┌──────────────────────── Tauri 2 桌面进程 ────────────────────────┐
│  Rust 后端（src-tauri）                                           │
│  ├─ 命令：read_project / write_project / write_png                │
│  ├─ 校验：大小、UTF-8、JSON、schemaVersion、PNG 签名               │
│  ├─ 原子写入：同目录临时文件 + 替换                                │
│  └─ 对话框：tauri-plugin-dialog（仅用户主动保存/打开时）            │
│                      ▲ invoke / 文件     │ IPC 返回                 │
│  ┌───────────────────┴──────────────────▼───────────────────────┐  │
│  │ WebView2 前端（src）                                          │  │
│  │ React + TypeScript                                            │  │
│  │  ├─ state/：Project 模型、校验/迁移、useReducer、自动草稿        │  │
│  │  ├─ components/：工具栏、参与者/消息列表、检查器、模态框          │  │
│  │  ├─ chat/：PhoneScreen 全套共享视觉组件                         │  │
│  │  └─ lib/：图片压缩、位置几何、随机状态、导出、Tauri 桥接          │  │
│  │ 预览：PhoneScreen（可滚动，390×844，设备框仅作编辑器装饰）         │  │
│  │ 导出：同组件离屏渲染完整高度 → html-to-image → PNG bytes → Rust    │  │
│  └───────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────┘
```

### 5.1 选型理由

| 决策 | 理由 |
| --- | --- |
| Tauri 2 + Rust | 产物小、内存占用低、系统 WebView2 渲染中文更稳；Rust 负责真实文件 IO/校验/原子写入，不强行用 Rust 写 UI |
| React + TypeScript + Vite | 复杂表单/排序/多模态属性编辑需要可维护状态视图；生态成熟、构建快；不引入 jQuery/Vue2 旧栈 |
| 预览与导出共用 React 组件和 CSS | 同一套 DOM 直接决定所见即所得；避免手写两套布局（DOM + Canvas 绘制）造成漂移 |
| html-to-image 离屏整页渲染 | 适配已选 WebView2（Chromium），支持 data URL 图片和系统字体；导出舞台没有滚动容器裁切、无设备框、无编辑器 UI |
| 单文件 `.wxchat` JSON（含素材 data URL） | 项目可直接拷贝迁移；素材在导入时压缩，避免外链/路径失效；便于测试和版本迁移 |
| 系统字体栈 + 自绘 SVG 图标 | 不夹带 Apple/微信版权字体与图标；不依赖联网资源；中文在 Windows 上由微软雅黑/等线回退保证显示 |
| 无运行时网络请求 | 所有处理本地；不接在线地图、CDN、遥测、账号后端；地图使用上传截图或内置自绘示意地图 |

### 5.2 统一数据模型（v1 计划）

```ts
type MessageType = 'text' | 'image' | 'sticker' | 'voice' | 'redPacket'
                 | 'transfer' | 'location' | 'time';

interface Project {
  schemaVersion: 1;
  meta: { id, name, createdAt, updatedAt };
  chat: { title, unreadCount, showUnread, inputMode, inputText };
  appearance: { background: string | null; showSimulationMark: boolean; markerText: string };
  statusBar: {
    hour, minute, battery, charging, signal, network: 'wifi'|'4g'|'5g',
    wifiBars, muted, source: 'manual'|'random'
  };
  users: Array<{ id; name; avatar: string|null; isMe: boolean }>;
  messages: Message[];
  stickerCategories: Array<{ id; name }>;
  stickers: Array<{ id; name; src; categoryId; favorite; width; height }>;
}

interface Message {
  id; type; senderId; sentAt; // 公共字段；senderId 必须指向存在的用户
  // 按 type 的可选字段：
  text?; src?; duration?; read?; amount?; note?; opened?;
  location?: { name; address; mapImage; mapLabel;
               crop:{zoom, offsetX, offsetY}; markerX; markerY };
}
```

- 所有交互只修改 `Project`；左右气泡、头像、消息数由 reducer/selector 派生。
- 删除参与者：若仍被消息引用，必须先要求重新指派或同步删除；实现时优先阻止误删并给出选择。
- 至少保留一名 `isMe` 用户，不能删除自己或降为零；删除发送人时处理其消息。
- 位置地图：保存原图 + 裁剪参数（固定卡片比例、`zoom`、`offsetX/Y`、标记归一化坐标、地图标签），预览、检查器、导出随时重新计算，永远可继续编辑。
- 每次载入进行结构校验与默认值合并；拒绝未知版本并清晰报错，不静默丢字段。

### 5.3 交互与界面

```text
┌─────────────────────────────────────────────────────────────────────┐
│ 顶栏：微聊工坊 | 项目名/保存状态 | 新建 打开 保存 另存 | 状态栏 随机状态 导出 PNG │
├──────────────┬─────────────────────────────────────┬────────────────┤
│ 左栏 292px    │ 中间舞台（浅灰点阵）                 │ 右栏 328px      │
│ 参与者        │ 自动适配缩放的 iPhone 外框            │ 选中消息属性     │
│  + 添加用户   │ 里面是 390×844 实时 PhoneScreen      │ 发送人/时间/内容  │
│ 消息列表      │ 消息区内部可滚动                     │ 类型专属编辑     │
│  + 添加消息   │ 顶部标注“实时预览 390×844”           │ 位置地图裁剪器    │
│ 缩略类型/头像  │                                     │ 上移下移/复制/删除│
└──────────────┴─────────────────────────────────────┴────────────────┘
```

- 添加消息：左栏“添加消息”打开模态框，先选类型再填写内容；添加后自动选中并在右栏继续编辑。
- 删除/清空/新建/覆盖打开等破坏性操作都必须有自定义确认框；轻提示（toast）用于成功/失败。
- 状态栏：顶栏打开独立模态面板；手动修改即切回手动；顶部/面板“随机生成”只改 `statusBar`，`source` 记为 random，永不触碰聊天内容。随机范围：小时 0–23、分钟 0–59、电量 1–100、信号 1–4、网络从 Wi-Fi/4G/5G 中抽取，Wi‑Fi 格数 1–3。
- 表情：独立选择面板（Unicode 分类 / 我的表情 / 收藏）；点 Unicode 即发送一条文字emoji，点自定义图即发送无气泡表情且面板保持打开，支持连发；管理面板可新建/重命名/删除分类、批量导入 PNG/GIF/WebP、移除、收藏。
- 图片/GIF：支持选择、预览、替换；GIF 在界面中保留动画，静态 PNG 导出捕获当前帧（产品说明中注明）。
- 导出面板：范围“完整长图 / 当前屏幕”；宽度预设 390（普通）、780（2×）、1179（高清 3×）及 390–2160 自定义；实时计算输出像素与上限提示；导出前等待图片与字体就绪，失败给出具体原因。
- 省略号菜单等不参与导出的控件不放进 PhoneScreen；PhoneScreen 中每个控件均有数据含义，不放置假按钮。

### 5.4 导出策略

1. 用 React `createRoot` 在离屏挂载一个 `PhoneScreen` 实例（同组件、同 CSS，`exportMode` 仅去掉设备圆角/阴影并取消内部滚动）。
2. 完整长图模式：消息区自然撑高，`overflow: visible`，总高度 = 状态栏 47 + 导航 44 + 完整消息流 + 输入区 84；画面宽恒为 390 CSS px。
3. 当前屏幕模式：固定 390×844，消息区按预览当前 `scrollTop` 平移并裁剪，顶部/底部固定区位置与预览一致。
4. 等待 `document.fonts.ready` 与所有 `<img>` 解码完成；超时或失败给出可读错误，不用占位图冒充成功。
5. `html-to-image.toBlob(node, { pixelRatio: width / 390, backgroundColor: '#ededed' })`；检查像素尺寸上限（单边 ≤ 30000px，建议 ≤ 24000px）后，把 PNG bytes 交 Rust 校验签名并原子写入用户选择的位置。
6. 自动化验收：导出文件必须为标准 PNG、宽等于所选宽度、长图高度等于完整内容高度、截图内无编辑器按钮/边框、中文字体与图片可见；另做 780px 与 1179px 两种分辨率对照。

### 5.5 文件、草稿与异常

- 项目文件：推荐扩展名 `.wxchat`，内容为带版本 JSON；Rust `write_project` 用 `tempfile::NamedTempFile::persist` 原子替换，`read_project` 校验 ≤200MB、UTF-8、JSON 对象、`schemaVersion` 为 1。
- 导出 PNG：前端 base64 → Rust 解码、校验 PNG 8 字节签名和大小 → 原子写入。路径仅来自系统对话框或用户已选路径。
- 本地草稿：500ms 防抖写入 `localStorage["wxchat-studio:draft:v1"]`；超过配额或异常时提示改用项目保存；启动时恢复草稿并提示。明确保存/打开后记录 `filePath` 供“保存”使用。
- 所有模态框支持 `Esc` 关闭（破坏性确认除外）、焦点可见、按钮有 `type`/`aria-label`；键盘 Delete 不直接删消息，避免误触。
- 浏览器开发模式提供降级实现（下载/文件选择回退），仅用于测试与开发；正式 EXE 通过 Rust 落盘。

### 5.6 计划目录结构

```text
wxchat-studio/
├─ README.md                    # 使用、构建、限制、合规说明
├─ docs/
│  ├─ PHASE-1-REVIEW.md        # 本文件
│  └─ PHASE-RESULTS.md         # 各阶段实测结果与已知问题
├─ reference/wxdh/              # 仅审查用，不参与构建，.gitignore 排除
├─ src/
│  ├─ main.tsx / App.tsx
│  ├─ styles/                   # app.css（编辑器）、phone.css（共享聊天画面）、print 导出变量
│  ├─ state/                    # model.ts、validation.ts、reducer.ts、editorStore.tsx、persistence.ts
│  ├─ components/               # TopBar、Sidebar、Stage、Inspector、各类 modal
│  ├─ chat/                     # PhoneScreen、StatusBar、NavBar、MessageList、LocationCard、InputBar...
│  ├─ lib/                      # status.ts、locationMap.ts、image.ts、exportImage.ts、tauri.ts、emoji.ts、files.ts
│  └─ tests/                    # Vitest 纯逻辑测试 + fixtures
├─ tests/e2e/                   # Playwright（系统 Edge，不下载浏览器）
├─ src-tauri/
│  ├─ Cargo.toml / build.rs / tauri.conf.json
│  ├─ capabilities/default.json
│  ├─ icons/                    # 自绘应用图标及其生成物
│  └─ src/                      # main.rs、lib.rs、project.rs、export.rs
├─ scripts/                     # 图标/便携包等辅助脚本
├─ package.json / package-lock.json
├─ tsconfig.json / vite.config.ts / vitest.config.ts / playwright.config.ts
└─ artifacts/                   # 最终便携版 zip、安装包（构建产物）
```

## 6. 本机环境与依赖安装计划（待授权）

审查结果：

| 项 | 状态 |
| --- | --- |
| Node.js / npm | 可用：v24.21.0 / 11.19.0，npm 官方源 HTTPS 200 |
| WebView2 Runtime | 已安装：159.0.4402.78 |
| 磁盘 | C: 57.8 GB、D: 98.6 GB、E: 1108.5 GB 可用 |
| Rust / Cargo / rustup | 未安装 |
| Visual Studio / MSVC Build Tools | 未安装 |
| Git / pnpm / NSIS / CMake | 未安装（项目不依赖 Git 或 pnpm） |

为继续第二至第五阶段，需要一次性安装/下载开发依赖：

1. 在 **项目内 `.toolchain/`** 放便携 Rust 工具链（rustup + stable GNU 目标 `x86_64-pc-windows-gnu`，自带 MinGW 链接器），不改系统 PATH、不需要管理员权限；构建命令临时设置 `CARGO_HOME`/`RUSTUP_HOME`。如果 GNU 链接 Tauri/WebView2 失败，再另行请求安装 MSVC Build Tools。
2. 在工作区执行 `npm install`，安装 React、Vite、TypeScript、Vitest、Playwright（仅用系统 Edge）、`html-to-image`、Tauri JS API/CLI 及 `@tauri-apps/plugin-dialog` 到 `node_modules/`。
3. 首次 `tauri build` 时允许 Tauri CLI 下载其官方 NSIS/WiX 打包工具到用户缓存；用于生成安装包。

这些步骤不触碰 `E:\.dsh\`，不修改系统级环境变量，不上传项目数据。**在得到该独立授权前不会执行安装。**

## 7. 分阶段验收清单（后续执行）

| 阶段 | 交付 | 自动化/人工验证 |
| --- | --- | --- |
| 二：基础框架 | Tauri 2 工程、Rust 命令、编辑器三栏、iOS 微信共享 PhoneScreen、统一模型、实时预览 | `tsc`/Vite 构建、Vitest reducer/model、Rust 单测、浏览器截图对照参考图 |
| 三：核心功能 | 参与者/消息全类型编辑、位置裁剪卡片、表情库、状态栏手动/随机 | reducer/随机边界/地图几何单测 + Playwright 全流程操作 + 导出后目视检查 |
| 四：导出与项目 | PNG/高清/长图/当前屏/自定义宽度、`.wxchat` 保存打开、草稿恢复、错误路径 | 导出 PNG 尺寸与像素检查、截图目视、保存/重开 roundtrip、非法文件/过大/缺图失败提示、Rust 原子写测试 |
| 五：测试与交付 | Windows x64 release EXE、便携 zip、安装包、README/限制 | release 编译、真实 EXE 启动 + 界面/保存/导出冒烟、回归测试、哈希与交付清单 |

### 已知风险与对策

- **无 MSVC**：优先 GNU 自包含工具链；若 WebView2 静态库/GNU 链接不兼容，停下来请求安装 MSVC Build Tools。
- **系统字体差异**：Windows 没有 SF Pro/PingFang，采用 Segoe UI/微软雅黑回退；不复制 Apple 字体。导出的文字度量可能和真机有几像素差异，但中文字体保证完整显示。
- **长图 WebView 画布上限**：前端按宽度/完整高度预估并阻断超限导出，给出缩减宽度/消息数提示；测试覆盖超限路径。
- **大项目 IPC/localStorage 容量**：素材导入就压缩并限制单文件大小；localStorage 超限只提示不崩溃；项目文件走 Rust 无 localStorage 限制。
- **版权/合规**：不内置微信官方表情/图标/字体，不接在线地图；自绘通用图标 + 用户自供素材；默认开启“模拟内容 · 仅供创作”标识并允许关闭。
- **GIF 导出为静态帧**：预览保留动画；PNG 天然只有一帧，在 README 和界面中明确说明。

## 8. 本阶段验证记录

- [x] 核对仓库目录、提交时间、文件数、体量与缺失资源。
- [x] 静态读取 README、index 模板、CSS 关键尺寸/配色和压缩 JS 的核心方法/默认数据。
- [x] 确认无 LICENSE、字体与图片授权不明；确认远端会员接口与周期性遮罩注入。
- [x] 确认本机 Node/WebView2/磁盘可用，Rust/MSVC/NSIS 缺失。
- [x] 归档静态审查副本（不运行）并写入架构、目录、数据模型、导出与测试方案。
- [ ] 安装开发依赖（待用户授权）。

