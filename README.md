# markdown.md Web

[markdown.md](https://github.com/thomasjjjjkooo-ops/markdown.md) 的现代浏览器 Web 版本 —— 零外部构建依赖，离线内置 KaTeX、Highlight.js 与 Mermaid，完整还原原生 macOS 版的写作、工作区与 AI 体验。

- **在线体验（GitHub Pages）**：https://thomasjjjjkooo-ops.github.io/markdown.md-web/
- **macOS 原生版仓库**：https://github.com/thomasjjjjkooo-ops/markdown.md

## 功能特性

- **双界面模式**：
  - **简洁模式**：紧凑工具栏、文档大纲侧栏、空白文档模板欢迎卡、专注模式
  - **功能模式**：磨砂背景、主页/插入/视图多标签功能区、多文件侧栏、多标签页与反向链接面板
- **高效编辑体验**：
  - 实时 Markdown 语法着色、自适应自动换行的精确行号槽、当前行高亮
  - 双栏拖拽分栏、双栏源行号同步滚动、选中内容联动高亮、打字机滚动
  - `⌘F` 查找与替换、自动延续无序/有序/任务列表、`Tab`/`Shift-Tab` 缩进、括号引号自动配对、智能 URL 粘贴
  - 图片粘贴与拖放（可选自动压缩至 1600px），自动保存至 `Assets/`
  - 输入 `[[` 触发工作区双向链接自动补全
- **完整渲染与安全**：
  - GFM 表格、交互式任务复选框（预览点击直接同步源码）、脚注与回链
  - 离线内置 KaTeX 数学公式、Highlight.js 代码高亮、Mermaid 流程图/时序图、图片点击灯箱放大
  - 默认安全转义原始 HTML，并过滤 `javascript:` 等危险 URL scheme（可在设置中按需开启原始 HTML）
- **多文件工作区**：
  - 内置浏览器 `localStorage` 持久化工作区，支持新建模板（空白/笔记/会议/文章/README）、重命名、删除、导入 `.md`
  - 支持通过浏览器 File System Access API 直接打开并读写本地文件夹
- **8 套主题预设与自定义 CSS**：
  - 暗夜默认、GitHub 浅色/暗色、暖纸护眼、报刊排版、Solarized 浅色/暗色、北欧极光 Nord
  - 支持编辑/预览独立配色、字体、字号以及实时自定义预览 CSS（导入/导出 `.css`）
- **进阶工具与导出**：
  - 命令面板 / 快速跳转（`⇧⌘P` / `⌘P`，支持 `#` 仅搜标题、`>` 仅搜命令）
  - 可视化表格编辑器与列宽自动对齐（`⌥⌘M`）
  - Front Matter YAML 表单（`⇧⌘,`）
  - Gemini AI 写作与配图助手（`⇧⌘G`，直连 Gemini Interactions API 流式写作与 Nano Banana 2.1 配图）
  - 导出 HTML、PDF 打印、复制渲染后的 HTML、下载 `.md`

## 本地运行

需要 Node.js 18+（无须 `npm install`）：

```bash
git clone https://github.com/thomasjjjjkooo-ops/markdown.md-web.git
cd markdown.md-web
npm start
```

打开浏览器访问 `http://127.0.0.1:4173`。

## 运行测试

```bash
npm test
```

## 常用快捷键

| 操作 | 快捷键 |
| --- | --- |
| 加粗 / 斜体 / 链接 | `⌘B` / `⌘I` / `⌘K` |
| 行内代码 / 任务列表 | `⇧⌘C` / `⇧⌘T` |
| 命令面板 / 快速跳转 | `⇧⌘P` / `⌘P` |
| Gemini AI 助手 | `⇧⌘G` |
| 可视化表格编辑 | `⌥⌘M` |
| 双栏 / 编辑 / 预览 | `⌥⌘1` / `⌥⌘2` / `⌥⌘3` |
| 导出 HTML / PDF / 复制 HTML | `⌥⌘E` / `⌥⌘P` / `⌥⌘C` |
| Front Matter / 设置 | `⇧⌘,` / `⌘,` |
| 查找与替换 / 保存 | `⌘F` / `⌘S` |
