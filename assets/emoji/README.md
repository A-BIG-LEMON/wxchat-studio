# 表情素材库

本目录存放微聊工坊的表情素材包。内置的 `lemon-original` 表情包全部由
`scripts/make-emoji-pack.mjs` 生成，属于本项目原创的 SVG 图形（MIT），
不包含任何微信专有表情、抓取素材或第三方未授权图片。

## 目录结构

```text
packs/<包 id>/
  manifest.json
  faces/smile.svg
  ...
```

## 新增一个素材包

1. 在 `packs/` 下新建文件夹，例如 `packs/my-studio/`。
2. 放入 SVG / PNG / GIF / WebP 文件，并编写 `manifest.json`：

```json
{
  "id": "my-studio",
  "name": "我的工作室表情",
  "version": "1.0.0",
  "description": "可选的简介",
  "categories": [
    { "id": "faces", "name": "笑脸", "icon": "smile" }
  ],
  "items": [
    {
      "id": "hello",
      "name": "你好",
      "categoryId": "faces",
      "keywords": ["打招呼", "你好"],
      "file": "faces/hello.svg"
    }
  ]
}
```

3. 重新构建前端。`src/emoji/registry.ts` 会自动发现新的 manifest 与图片素材，
   分类和贴纸会出现在聊天输入框的表情浮层里；不需要改数据模型或导出代码。

`icon` 可选择 `smile`、`lemon`、`heart`、`star`、`folder` 等语义。构建时缺文件
或缺少必填字段的条目会被安全跳过，不影响已有素材。

## 项目里导入的贴纸

用户通过界面导入的 PNG / GIF / WebP 贴纸属于项目数据，保存在项目文件的附件中，
与内置素材包相互独立；它同样可以在表情浮层中选择并连续发送。
