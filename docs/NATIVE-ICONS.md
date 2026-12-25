# 原生工具栏图标的还原记录

主界面的两个输入栏模式按钮不再描摹参考截图，而是直接使用 IPA 图标目录中的原始位图。

## 来源

- 授权样本：`com.tencent.xin_v8.0.81_und3fined.ipa`（样本保留在本机，不随应用分发）。
- 目录：`Payload/WeChat.app/Assets.car`。
- 解码：`@skytoup/car-wasm@0.1.2` 解析 catalog、解引用 `InternalReference` 并解码 Deepmap2 栅格；未改写样本。该解析器仅用于离线提取，不是应用的运行时依赖。
- 程序只加载下面三张独立的 PNG 资源，不加载或执行 IPA 中的二进制。

## 已还原资源

导出文件位于 `public/wechat-native/`。

| `Assets.car` rendition | 文件 | 像素 | 文件大小 | SHA-256 |
| --- | --- | --- | --- | --- |
| `asset-2368` · `SwitchToVoice@3x.png` | `SwitchToVoice@3x.png` | 468 × 468 RGBA | 27,295 B | `0b9b0fafb328ccacf82d56f037ac01e8c62cc39ee90ee5d683fdce76d20e5d71` |
| `asset-2643` · `ToolViewKeyboard@3x.png` | `ToolViewKeyboard@3x.png` | 105 × 105 RGBA | 2,729 B | `f0b26ec52ce5ac90590f589a3cb702c8ed24524cff185b357bbd9fb07594f756` |
| `asset-2645` · `ToolViewKeyboard_dark@3x.png` | `ToolViewKeyboard_dark@3x.png` | 105 × 105 RGBA | 2,766 B | `d83b046c1ce3e6293b1fe71c38376256ff09f4af85652e767c0f3328ab06f096` |

外观保持原样：

- `SwitchToVoice` 是原始的半透明深色圆底与不透明白色箭头/声波字形，未重新着色。因此输入文字时左侧显示该原始圆底图标。
- `ToolViewKeyboard` 与 `_dark` 是同一键盘轮廓的黑色、白色模板变体。浅色主题使用前者，深色主题切换为后者；渲染时等比例缩放，不描边、不重画。
- 屏内交互预览、状态面板切到深色的预览和离屏 PNG 导出走同一 `PhoneScreen` 组件，因此原生图标也出现在导出的聊天长图中。

## 回归

`scripts/v112-native-icons.mjs` 在 Microsoft Edge 生产构建上执行 17 项检查：资源可加载、natural size、当前主题下的显示变体、三张资源的实际 SHA-256，以及导出 PNG 底部输入栏保留原始圆底图标。连接到成品 WebView2 时执行前 15 项（桌面保存走原生对话框，不纳入自动导出）；新版打包 EXE 15/15 通过，且同一成品上的完整交互回归另为 41/41。视觉抽查位于 `artifacts/v112/native-icon-live/`，包含原始字节的导出长图位于 `artifacts/v111/export-chat.png`。
