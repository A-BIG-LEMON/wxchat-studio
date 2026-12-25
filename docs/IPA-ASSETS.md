# IPA 与参考工程中的原始视觉资产（V1.2.0）

本文件记录成品中使用的静态素材从哪来、经过了什么处理。源包仅在本机用于研究，不随成品再分发；程序不调用微信可执行代码，也不联网请求这些图片。

## 1. 红包 / 转账气泡（IPA `Assets.car`）

源：`D:\hui25\Downloads\com.tencent.xin_v8.0.81_und3fined.ipa` → `Payload/WeChat.app/Assets.car`（25,302,280 字节）。

`Assets.car` 是 Apple compiled asset catalog，内部渲染经过 LZFSE 压缩。本轮从二进制存储中定位了 `ChatRoom_Bubble_HB_*` 系列并解码为 8 张 RGBA PNG（每张 749×243，3× 渲染），原封不动放到 `public/wechat-native/finance/`。保留原始渐变、圆角、箭头与浅/深色版本，不再使用纯色 CSS 近似。

| 成品文件 | 对应 rendition | 用途 | SHA-256（解码后 PNG） |
| --- | --- | --- | --- |
| `HB_Receiver.png` | `ChatRoom_Bubble_HB_Receiver@3x` | 对方发来的待领取红包/待收款转账，浅色 | `16e4b385186a58f54593fd378cb29c538d70789b8a84fc0f2ad0156671d88191` |
| `HB_Receiver_Handled.png` | `ChatRoom_Bubble_HB_Receiver_Handled@3x` | 对方发来、已被处理的浅橙气泡 | `e51d4b8640fa32fbf0e867eceacf7b258b5ef9beeb94bab42071c0a22820bf24` |
| `HB_Receiver_Dark.png` | `ChatRoom_Bubble_HB_Receiver_Dark@3x` | 对方发来的待处理红包/转账，深色 | `1a9208e4be65342d1f57720ec4b3d1f55302c4fe2e3bfb23615919786b767b02` |
| `HB_Receiver_Handled_Dark.png` | `ChatRoom_Bubble_HB_Receiver_Handled_Dark@3x` | 对方发来的已处理，深色 | `c0c52ed1865b3d8ae8a78e23769f900e83e1bd9d20bf62fb3e017eee93e4b9ec` |
| `HB_Sender.png` | `ChatRoom_Bubble_HB_Sender@3x` | 自己发出的待处理红包/转账，浅色 | `935b31be8d3597ef646f614d1cdd7b705bae599fc0822438b679ef56018d0217` |
| `HB_Sender_Handled.png` | `ChatRoom_Bubble_HB_Sender_Handled@3x` | 自己发出的已处理浅橙气泡 | `7f803fa8cf57b731acfc222cb0ad6b4b2922aab34d6506b9ea5d54abddb4f12d` |
| `HB_Sender_Dark.png` | `ChatRoom_Bubble_HB_Sender_Dark@3x` | 自己发出的待处理，深色 | `0919a05bf05c4749a03f489249ed89275c26a456c20166217161ac74e0c8ba95` |
| `HB_Sender_Handled_Dark.png` | `ChatRoom_Bubble_HB_Sender_Handled_Dark@3x` | 自己发出的已处理，深色 | `7f9ba8365eab467405c7e8e1d48b139782075dcf13f7cc2fc6b61a642dea23cc` |

**接入方式**：`src/ui/PhoneScreen.tsx` 的 `FinanceAction` 始终输出 `.pc-finance-action` 容器（预览与导出树结构一致），交互时叠放可点区域。`src/ui/v11.css` 按有/无 `.is-handled` 和 `.me/.other` 选择上面四张浅色位图，`[data-theme="dark"]` 选四张深色。底图内容区域由原始资源 3× 尺寸决定，逻辑气泡为约 250×81。

**文字与交互为独立实现**：金额、说明、祝福语、状态均为 HTML 文本，由 `src/model/reducer.ts` 的 `message/action` 控制演出状态。只使用了下表这些装饰性气泡底图，没有从可执行二进制里拷代码。原厂还有 `HB_Mask` 等高光叠加层；当前气泡使用已含渐变的原始 Receiver/Sender/Handled 渲染，未叠加 Mask，因此和高版本真机可能仍有细微色差。

## 2. 输入栏切换图标（同 IPA `Assets.car`）

详见 [NATIVE-ICONS.md](NATIVE-ICONS.md)。三张图保持原尺寸与字节：

- `SwitchToVoice@3x.png`：468×468，键入状态下左侧灰色圆盘＋白色指向声波。
- `ToolViewKeyboard@3x.png`：105×105，语音状态下浅色主题的黑色键盘圆章。
- `ToolViewKeyboard_dark@3x.png`：105×105，深色主题白色变体。

## 3. iOS 经典表情（IPA `Payload/WeChat.app/Expression_*`）

- IPA 顶层含 `Expression_1@2x.png` 至 `Expression_105@2x.png`，是 iOS 微信的经典黄色系统表情图，不是旧版「原创 SVG」也不是 Unicode 布局图。
- 工程 `public/wxgf/ios/ios-001.png … ios-105.png` 早已由原包规范化成 RGBA PNG，V1.1.1 直接作为微信表情板的图源。
- 本轮逐张解码对比：101 张 RGBA 像素与 IPA 原渲染完全一致；另外 4 张（索引 39、70、92、104）原始索引 PNG 在 Pillow 中触发 `broken data stream`，只能依赖工程已有的规范化版本，无法在 Pillow 下完成逐像素声明。规格、文件数与来源均保留在 `src/wxgf/catalog.json`。
- 输入时是**小号行内图**；模型仍以 `stickerId`/WXGF 表情消息或内联标记保存，不冒充 Unicode。

## 4. 状态栏信号 / Wi-Fi（用户指定参考工程）

源：用户提供的 `https://github.com/zixiwangluo/wxdh`（下载快照在 `artifacts/v120/reference-wxdh/wxdh-main`），路径 `static/app/images/bar/`。这是老的网页聊天生成界面，并非微信官方包；它恰好保留了原版 iOS 状态栏位图。

从该目录原样复制 7 张到 `public/wechat-native/status/`：

| 文件 | 原尺寸 | 说明 |
| --- | --- | --- |
| `ios-single-1-dark.png` … `ios-single-4-dark.png` | 54×36 | 四格，已点亮为纯黑，未点亮为灰 `rgb(190,190,190)` |
| `ios-wifi-1-dark.png` … `ios-wifi-3-dark.png` | 63×45 | 三档弧线，同样保留黑/灰层次 |

界面浅色主题直接使用，深色主题 `filter: invert(1)`。该老工程没有动态电量素材（只有空壳与充电闪电两张静态图），也没有合适的静音铃铛或模型矩阵，因此**电池填充/百分比、铃铛、动态岛**仍是本程序自绘，不能列为 IPA/参考包原图。

## 5. 已移除或未冒充的素材

- 旧表情面板的 27 个自绘 SVG「原创表情」、尺寸滑杆、搜索大弹层和素材管理入口不再出现在日常手机面板；它们不是 iOS 原版，不继续占据主界面。
- 「高级」里仍保留 WXGF 静态/动画样本与自选素材工具，供需要特殊玩法时使用；这不代表微信底栏原生面板。
- 地图：仍是随包离线的示意绘制与本地地点数据，不含腾讯地图瓦片或实时定位；蓝河、建筑、路网是模拟画面。
- 所有金额/领取状态仅为剧情演出，无真实支付能力。

## 6. 普通文字 / 语音气泡（V1.2.0，IPA `Assets.car`）

普通气泡不再用 CSS 圆角和三角形重画。源 renditions 属于内部引用资源，本机 car-wasm 解码器解析引用、定位到打包图集后，按原字节解码为独立 RGBA PNG；以下是 `artifacts/v120/native-pack/native-crops/` 对应输出的原样副本。每张带箭头的完整文字气泡为 **171×120 @3×**，成品中的哈希与各自原始解码件一致。

| 成品（`public/wechat-native/bubbles/`） | IPA rendition | 用途 / 主色 | SHA-256 |
| --- | --- | --- | --- |
| `bubble-receiver-white.png` | `asset-695`, `ChatRoom_Bubble_Text_Receiver_White@3x` | 接收文字气泡，纯白（255,255,255），浅色 | `e5f08d558d19a1e10797607a07cd319a3a967c1d407af09862498cd18343cac3` |
| `bubble-receiver-hl.png` | `asset-699`, `ChatRoom_Bubble_Text_Receiver_White_HL@3x` | 接收气泡按下态，（230,230,230） | `8255d4a8359a4bc8b931db3e3f43670025c480819bd5775e08542e8a90360204` |
| `bubble-receiver-dark.png` | `asset-697`, `ChatRoom_Bubble_Text_Receiver_Dark@3x` | 接收气泡，深色模式（44,44,44） | `d5508c1392d6b901d7132cf22bd808befa2571f49dd2e78cc33fd71ee59fbc39` |
| `bubble-sender-green.png` | `asset-703`, `ChatRoom_Bubble_Text_Sender_Green@3x` | 发出文字气泡，经典绿（149,236,105） | `18699f757fb3a7e45edf21dce41cd4111104defe20ea19256f2f956e16f7940a` |
| `bubble-sender-hl.png` | `asset-707`, `ChatRoom_Bubble_Text_Sender_Green_HL@3x` | 发出气泡按下态，（134,212,94） | `fe57c39f35df625f2b9773a08d61d3ae5c137f5eec6ab93a39ebbcbbb894105c` |
| `bubble-sender-dark.png` | `asset-705`, `ChatRoom_Bubble_Text_Sender_Green_Dark@3x` | 发出气泡，深色模式（40,181,97） | `bc227c6ae79c95b8587225f1b96d3dc4b88b850b8a428988b65a238d02c7a048` |
| `bubble-sender-hl-dark.png` | `asset-709`, `ChatRoom_Bubble_Text_Sender_Green_HL_Dark@3x` | 发出气泡深色按下态，（35,163,87） | `d2924a0267b0f6e3e6f565759cd0261e05dca9c10d6815a25847653379c8ccd1` |

语音波形也用原生位图，均为 **72×72 @3×**，在界面按 24×24 逻辑像素显示：`voice-receiver.png`（asset-715）、`voice-receiver-dark.png`（asset-717）、`voice-sender.png`（asset-739）。接收方浅色为带 Alpha 的黑色、深色为白色；发出方沿用原包的黑色单色模板。语音时长、宽度、以及播放状态的表现仍是本程序自己的界面行为，没有执行 IPA 内代码。

**9-slice 派生切片**：`scripts/v120-native-bubble-slices.py` 仅做无重绘的裁切，放在 `/bubbles/slices/`。171 px 纹理中气泡本体占 156 px，箭头占 15 px：左侧接收纹理本体为 `[15..171)`，右侧发出纹理本体为 `[0..156)`。本体的四角/横边由 `border-image-slice: 15 fill` 拉伸；箭头独立为固定 5×40 CSS 像素，避免长消息把弯箭头拉长。PNG 导出时箭头必须保留真实节点，不能依赖伪元素位图；`Bubble` 已经这样输出。按下高亮只在可编辑的实时预览触发，不会污染导出。

以上是原包中与标准聊天相符的 Green 系列；包内另有 `_New` 绿色（asset-711/713）与部分 `Voice_Sender_*Playing*` 模板，本版没有用它们替换标准态。

## 7. 导航栏与输入栏的官方色彩（V1.2.0，IPA `Assets.car`）

以下均为原包 color rendition 的 sRGB 分量，存放在 `artifacts/v120/native-colors.json`；不是从参考截图吸取的颜色。CSS 中只负责材质的表现，PNG 导出和实时预览同一份规则。

| rendition | 浅色 RGBA | 深色 RGBA | 应用位置 |
| --- | --- | --- | --- |
| `TopNavigationBar_DefaultBG` | 0.929, 0.929, 0.929, 0.941 | 0.071, 0.071, 0.071, 0.898 | 状态栏＋导航栏磨砂底 |
| `TopNavigationBar_Title_FG` / `LeftSide_FG` / `RightSide_FG` | 0, 0, 0, 0.898 | 1, 1, 1, 0.8 | 标题、返回、更多及未读数字 |
| `Toolbar_BG` | 0.965, 0.965, 0.965, 0.82 | 0.137, 0.137, 0.137, 0.929 | 底部输入栏磨砂底 |
| `Toolbar_Chat_FG` | 0, 0, 0, 0.898 | 1, 1, 1, 0.8 | 语音/键盘、笑脸、加号 |
| `Toolbar_Chat_Input_BG` | 1, 1, 1, 1 | 0.098, 0.098, 0.098, 1 | 输入框内部 |
| `Toolbar_Separator` | 0, 0, 0, 0.102 | 1, 1, 1, 0.102 | 输入栏上沿细分隔；导航线同用此分隔等级 |

磨砂高斯半径并非颜色资产可提供的数据，沿用自制 backdrop blur；静态导出时显示叠在标准背景上的等效解析色。官方包没有给出的圆角、间距和光学校准仍属于本程序的独立视觉实现。

## 8. 仍未声称原样提取的部分

气泡内部的文字排版、时间条、头像位置、滚动和编辑交互为 React/CSS；头像为程序内置素材。状态栏的动态电量、静音铃铛、灵动岛为自绘，地图为离线示意，不能把这些列作微信官方原件。表情面板的网格、最近/切换按钮也是独立实现，图片来自原包。输入栏右侧笑脸与圆形加号见下一节，使用授权 APK 的原始矢量，不是手描。

## 9. 输入栏右侧原始矢量（V1.2.1，辅助来源：授权 APK）

iOS 的 `Assets.car` 通过内部符号绘制工具栏笑脸和加号，没有可直接导出的同名 PNG；此前这两个符号是工程自制描边。V1.2.1 改为直接使用同一授权 Android 安装包解码出的原始 MMUI 矢量路径，不重画、不拟合：

| 成品组件（`src/ui/icons.tsx`） | APK 原始资源 | 原始规格 |
| --- | --- | --- |
| `SmileyIcon` | `res/drawable/smile_regular.xml` | 24dp 方形画布，viewport 24×24，单个复合路径 |
| `PlusCircleIcon` | `res/drawable/plus_circle_regular.xml` | 24dp 方形画布，viewport 24×24，圆环与加号复合路径 |

只把 Android 的 `fillType="evenOdd"` 转为 React SVG 的 `fillRule="evenodd"`，并将原本的纯黑填充绑定到界面 `currentColor` 以继承官方工具栏浅/深色；路径数据保持原样。它们填补的是 iOS 资源中未以位图暴露的两个符号；语音圆钮、键盘、文字/语音气泡、金额气泡、状态信号/Wi-Fi 和表情图仍各自来自前述原文资源，不以此节替代或改写来源说明。
