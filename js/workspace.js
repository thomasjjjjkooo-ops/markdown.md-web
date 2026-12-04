import { extractWikiLinks, normalizedLinkKey } from './markdown-utils.js';
import { APP_LANGUAGE } from './i18n.js';
import {
  TXT_CONVERSION_MODE,
  convertTxtToMarkdown,
  isMarkdownFilename,
  isTxtFilename,
  normalizeMarkdownFilename,
  readTxtFile,
} from './txt-converter.js';

const STORAGE_KEY_WORKSPACE = 'markdown_md_web_workspace_v1';
const STORAGE_KEY_ASSETS = 'markdown_md_web_assets_v1';
const MD_EXTENSIONS = new Set(['md', 'markdown', 'mdown', 'mkd', 'mkdn']);

function createWelcomeDocs() {
  const now = Date.now();
  return [
    {
      id: 'welcome-guide',
      name: 'Welcome.md',
      path: 'Welcome.md',
      content: `---
title: markdown.md Web
tags: markdown, writing, workspace
date: 2026-12-04
draft: false
---

# markdown.md Web

一款面向现代浏览器的原生风格 **Markdown 写作与工作区应用**，完整还原 macOS 原生版的核心体验。

> 提示：按 \`⇧⌘P\`（或 \`Ctrl+Shift+P\`）打开 **命令面板**，按 \`⌘,\` 打开 **设置** 切换 **简洁模式 / 功能模式** 与 8 套主题预设。

## 核心特性清单

- [x] 编辑、预览、双栏三种面板模式，支持拖拽分栏与双栏同步滚动
- [x] Markdown 语法着色、行号、当前行高亮、查找替换（\`⌘F\`）与打字机滚动
- [x] 自动延续列表与任务项、\`Tab / Shift-Tab\` 缩进、括号与引号自动配对
- [x] 交互式任务复选框（直接点击下方预览里的复选框即可同步修改源码）
- [x] 可视化表格编辑器（\`⌥⌘M\`）与一键表格列宽对齐
- [x] 双向链接 \`[[Architecture]]\` 与反向链接追踪，输入 \`[[\` 自动补全
- [ ] 试试在 **设置** 中切换 **暖纸护眼**、**Nord** 或 **功能模式**

## 数学公式（KaTeX）

行内公式示例：欧拉恒等式 $e^{i\\pi} + 1 = 0$，以及质能方程 $E = mc^2$。

块级公式示例：

$$
\\int_{-\\infty}^{\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}
$$

## 代码高亮与 Mermaid 图表

\`\`\`typescript
export function greet(name: string): string {
  return \`Hello, \${name}! Ready to write.\`;
}
\`\`\`

\`\`\`mermaid
flowchart LR
  A[Markdown 源码] --> B[实时渲染管线]
  B --> C[KaTeX 数学公式]
  B --> D[Highlight.js 代码高亮]
  B --> E[Mermaid 矢量图表]
  B --> F[HTML / PDF 导出]
\`\`\`

## GFM 表格与脚注

| 功能模块 | 快捷键 | 说明 |
| :--- | :---: | ---: |
| 加粗 / 斜体 / 链接 | \`⌘B\` / \`⌘I\` / \`⌘K\` | 常用行内格式 |
| 命令面板 / 快速跳转 | \`⇧⌘P\` / \`⌘P\` | 模糊搜索文件、标题与命令 |
| 可视化表格编辑 | \`⌥⌘M\` | 增删行列与对齐方式 |
| Gemini AI 助手 | \`⇧⌘G\` | 流式写作与配图生成[^gemini] |

查看关联文档：[[Architecture|系统架构说明]] · [[Meeting-Notes|会议纪要示例]]

[^gemini]: 在「Gemini AI 助手」或「设置」中填入 API Key 即可直接调用 Gemini Interactions API (v1)。
`,
      updatedAt: now,
    },
    {
      id: 'architecture-notes',
      name: 'Architecture.md',
      path: 'Architecture.md',
      content: `---
title: 系统架构说明
tags: architecture, web
date: 2026-12-04
draft: false
---

# 系统架构说明

本工作区文档用于演示 **双向链接（WikiLinks）** 与 **反向链接（Backlinks）** 功能。

返回主页：[[Welcome|回到欢迎指南]]

## 模块划分

1. **渲染管线** (\`renderer.js\`)：处理 Front Matter、脚注、KaTeX、Mermaid、WikiLinks 与 URL 安全过滤。
2. **编辑器引擎** (\`editor.js\`)：实时语法着色、行号槽、列表续写、括号配对与 \`[[\` 补全。
3. **主题系统** (\`themes.js\`)：内置 8 套预设主题与自定义预览 CSS。
4. **多文件工作区** (\`workspace.js\`)：支持浏览器持久化存储与 File System Access API 本地目录直连。
`,
      updatedAt: now - 60_000,
    },
    {
      id: 'meeting-notes',
      name: 'Meeting-Notes.md',
      path: 'Notes/Meeting-Notes.md',
      content: `# 会议记录

- 日期：2026-12-04
- 参与者：产品、设计与前端团队
- 参考文档：[[Welcome]]

## 议程

1. 评审 Web 版编辑器与原生 macOS 版的功能对齐情况
2. 确认 8 套预设主题及深浅模式对比度

## 决议

- 离线内置 KaTeX、Highlight.js 与 Mermaid，保证断网可用
- 同时支持浏览器工作区与本地文件夹读写

## 待办事项

- [x] 完成核心渲染引擎与单元测试
- [x] 实现可视化表格编辑器与 Front Matter 表单
- [ ] 添加更多写作模板
`,
      updatedAt: now - 120_000,
    },
  ];
}

export class WorkspaceStore {
  constructor() {
    this.mode = 'virtual'; // 'virtual' | 'local'
    this.localRootHandle = null;
    this.localRootName = '';
    this.files = []; // { id, name, path, content, updatedAt, handle?, dirty? }
    this.openTabIds = [];
    this.recentIds = [];
    this.activeFileId = null;
    this.assets = {}; // relativePath -> dataURL
    this.listeners = new Set();

    this.loadVirtual();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    for (const fn of this.listeners) fn(this);
  }

  loadVirtual() {
    this.mode = 'virtual';
    this.localRootHandle = null;
    this.localRootName = '';

    try {
      const raw = localStorage.getItem(STORAGE_KEY_WORKSPACE);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.files) && parsed.files.length > 0) {
          this.files = parsed.files;
          this.openTabIds = (parsed.openTabIds || []).filter((id) =>
            this.files.some((f) => f.id === id)
          );
          this.recentIds = (parsed.recentIds || []).filter((id) =>
            this.files.some((f) => f.id === id)
          );
          this.activeFileId = this.files.some((f) => f.id === parsed.activeFileId)
            ? parsed.activeFileId
            : this.files[0].id;
        }
      }
    } catch (_) {}

    if (!this.files.length) {
      this.files = createWelcomeDocs();
      this.activeFileId = this.files[0].id;
      this.openTabIds = [this.files[0].id];
      this.recentIds = [this.files[0].id];
    }

    if (!this.openTabIds.includes(this.activeFileId)) {
      this.openTabIds.push(this.activeFileId);
    }

    try {
      const rawAssets = localStorage.getItem(STORAGE_KEY_ASSETS);
      if (rawAssets) {
        this.assets = JSON.parse(rawAssets) || {};
      }
    } catch (_) {
      this.assets = {};
    }
  }

  persistVirtual() {
    if (this.mode !== 'virtual') return true;
    try {
      const payload = {
        files: this.files.map(({ id, name, path, content, updatedAt }) => ({
          id,
          name,
          path,
          content,
          updatedAt,
        })),
        openTabIds: this.openTabIds,
        recentIds: this.recentIds,
        activeFileId: this.activeFileId,
      };
      localStorage.setItem(STORAGE_KEY_WORKSPACE, JSON.stringify(payload));
      this.lastPersistFailed = false;
      return true;
    } catch (_) {
      this.lastPersistFailed = true;
      return false;
    }
  }

  persistAssets() {
    try {
      localStorage.setItem(STORAGE_KEY_ASSETS, JSON.stringify(this.assets));
    } catch (_) {
      // localStorage quota exceeded; keep in memory for current session
    }
  }

  getActiveFile() {
    return this.files.find((f) => f.id === this.activeFileId) || this.files[0] || null;
  }

  getFileById(id) {
    return this.files.find((f) => f.id === id) || null;
  }

  selectFile(id) {
    const file = this.getFileById(id);
    if (!file) return null;
    this.activeFileId = file.id;
    if (!this.openTabIds.includes(file.id)) {
      this.openTabIds.push(file.id);
    }
    this.recentIds = [file.id, ...this.recentIds.filter((r) => r !== file.id)].slice(0, 12);
    this.persistVirtual();
    this.emit();
    return file;
  }

  closeTab(id) {
    this.openTabIds = this.openTabIds.filter((tId) => tId !== id);
    if (this.activeFileId === id) {
      if (this.openTabIds.length > 0) {
        this.activeFileId = this.openTabIds[this.openTabIds.length - 1];
      } else if (this.files.length > 0) {
        this.activeFileId = this.files[0].id;
        this.openTabIds = [this.activeFileId];
      } else {
        this.activeFileId = null;
      }
    }
    this.persistVirtual();
    this.emit();
  }

  updateActiveContent(newContent) {
    const active = this.getActiveFile();
    if (!active) return;
    if (active.content === newContent) return;
    active.content = newContent;
    active.updatedAt = Date.now();
    active.dirty = this.mode === 'local';
    if (this.mode === 'virtual') {
      this.persistVirtual();
    } else if (active.handle) {
      this.scheduleLocalSave(active);
    }
    this.emit();
  }

  scheduleLocalSave(file) {
    clearTimeout(file._saveTimer);
    file._saveTimer = setTimeout(() => {
      this.saveFileToDisk(file);
    }, 650);
  }

  async saveFileToDisk(file = this.getActiveFile()) {
    if (!file) return false;
    if (this.mode === 'virtual') {
      this.persistVirtual();
      return true;
    }
    if (!file.handle) return false;
    try {
      const writable = await file.handle.createWritable();
      await writable.write(file.content);
      await writable.close();
      file.dirty = false;
      this.emit();
      return true;
    } catch (err) {
      console.error('Failed to save file to disk:', err);
      return false;
    }
  }

  async createFile(name, content = '', folderPrefix = '') {
    const cleanName = normalizeMarkdownFilename(name);

    const prefix = folderPrefix ? folderPrefix.replace(/\/+$/, '') + '/' : '';
    let candidatePath = prefix + cleanName;
    let counter = 2;
    while (this.files.some((f) => f.path.toLowerCase() === candidatePath.toLowerCase())) {
      const stem = cleanName.replace(/\.[^.]+$/, '');
      const ext = cleanName.slice(stem.length);
      candidatePath = `${prefix}${stem} ${counter}${ext}`;
      counter++;
    }
    const finalName = candidatePath.split('/').pop();

    let handle = null;
    if (this.mode === 'local' && this.localRootHandle) {
      try {
        let dirHandle = this.localRootHandle;
        const parts = candidatePath.split('/');
        for (let i = 0; i < parts.length - 1; i++) {
          dirHandle = await dirHandle.getDirectoryHandle(parts[i], { create: true });
        }
        handle = await dirHandle.getFileHandle(finalName, { create: true });
        const writable = await handle.createWritable();
        await writable.write(content);
        await writable.close();
      } catch (err) {
        console.error('Failed to create local file:', err);
      }
    }

    const item = {
      id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: finalName,
      path: candidatePath,
      content,
      updatedAt: Date.now(),
      handle,
      dirty: false,
    };

    this.files.unshift(item);
    this.selectFile(item.id);
    return item;
  }

  async renameFile(id, newNameRaw) {
    const file = this.getFileById(id);
    if (!file) return { ok: false, error: 'notFound' };
    const rawTrimmed = String(newNameRaw || '').trim();
    if (!rawTrimmed || rawTrimmed.includes('/') || rawTrimmed.includes('\\')) {
      return { ok: false, error: 'invalidFilename' };
    }
    const newName = normalizeMarkdownFilename(rawTrimmed);
    const dir = file.path.includes('/') ? file.path.slice(0, file.path.lastIndexOf('/') + 1) : '';
    const newPath = dir + newName;
    if (
      this.files.some(
        (f) => f.id !== id && f.path.toLowerCase() === newPath.toLowerCase()
      )
    ) {
      return { ok: false, error: 'duplicateFilename' };
    }

    if (this.mode === 'local' && this.localRootHandle && file.handle) {
      try {
        let dirHandle = this.localRootHandle;
        const parts = file.path.split('/');
        for (let i = 0; i < parts.length - 1; i++) {
          dirHandle = await dirHandle.getDirectoryHandle(parts[i]);
        }
        const newHandle = await dirHandle.getFileHandle(newName, { create: true });
        const writable = await newHandle.createWritable();
        await writable.write(file.content);
        await writable.close();
        await dirHandle.removeEntry(file.name);
        file.handle = newHandle;
      } catch (err) {
        console.error('Rename failed on disk:', err);
      }
    }

    file.name = newName;
    file.path = newPath;
    file.updatedAt = Date.now();
    this.persistVirtual();
    this.emit();
    return { ok: true, file };
  }

  async deleteFile(id) {
    const file = this.getFileById(id);
    if (!file) return;

    if (this.mode === 'local' && this.localRootHandle && file.handle) {
      try {
        let dirHandle = this.localRootHandle;
        const parts = file.path.split('/');
        for (let i = 0; i < parts.length - 1; i++) {
          dirHandle = await dirHandle.getDirectoryHandle(parts[i]);
        }
        await dirHandle.removeEntry(file.name);
      } catch (err) {
        console.error('Delete failed on disk:', err);
      }
    }

    this.files = this.files.filter((f) => f.id !== id);
    this.openTabIds = this.openTabIds.filter((tId) => tId !== id);
    this.recentIds = this.recentIds.filter((rId) => rId !== id);

    if (this.files.length === 0) {
      await this.createFile('Untitled.md', '');
      return;
    }

    if (this.activeFileId === id) {
      this.activeFileId = this.openTabIds[this.openTabIds.length - 1] || this.files[0].id;
      if (!this.openTabIds.includes(this.activeFileId)) {
        this.openTabIds.push(this.activeFileId);
      }
    }
    this.persistVirtual();
    this.emit();
  }

  async importFileObjects(fileList, { txtConversionMode = TXT_CONVERSION_MODE.SMART } = {}) {
    const imported = [];
    for (const f of Array.from(fileList || [])) {
      if (isTxtFilename(f.name)) {
        const read = await readTxtFile(f);
        const markdown = convertTxtToMarkdown(read.text, txtConversionMode);
        const item = await this.createFile(read.suggestedMarkdownName, markdown);
        imported.push(item);
      } else if (isMarkdownFilename(f.name)) {
        const content = await f.text();
        const item = await this.createFile(f.name, content);
        imported.push(item);
      }
    }
    return imported;
  }

  async openLocalDirectory() {
    if (typeof window.showDirectoryPicker !== 'function') {
      return { supported: false };
    }
    const dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
    this.localRootHandle = dirHandle;
    this.localRootName = dirHandle.name;
    this.mode = 'local';
    await this.refreshLocalDirectory();
    return { supported: true, name: dirHandle.name, count: this.files.length };
  }

  async refreshLocalDirectory() {
    if (this.mode !== 'local' || !this.localRootHandle) return;
    const collected = [];
    const walk = async (handle, prefix = '') => {
      for await (const [name, entry] of handle.entries()) {
        if (name.startsWith('.') || name === 'node_modules') continue;
        const rel = prefix ? `${prefix}/${name}` : name;
        if (entry.kind === 'directory') {
          if (name === 'Assets') {
            await this.loadLocalAssetsDir(entry, rel);
          } else {
            await walk(entry, rel);
          }
        } else if (entry.kind === 'file') {
          const ext = (name.split('.').pop() || '').toLowerCase();
          if (MD_EXTENSIONS.has(ext)) {
            const fileObj = await entry.getFile();
            const content = await fileObj.text();
            collected.push({
              id: `local:${rel}`,
              name,
              path: rel,
              content,
              updatedAt: fileObj.lastModified,
              handle: entry,
              dirty: false,
            });
          }
        }
      }
    };
    await walk(this.localRootHandle);
    collected.sort((a, b) => a.path.localeCompare(b.path));
    this.files = collected;
    if (!this.files.length) {
      await this.createFile('Untitled.md', '# Untitled\n');
      return;
    }
    if (!this.files.some((f) => f.id === this.activeFileId)) {
      this.activeFileId = this.files[0].id;
    }
    this.openTabIds = [this.activeFileId];
    this.recentIds = [this.activeFileId];
    this.emit();
  }

  async loadLocalAssetsDir(dirHandle, prefix) {
    for await (const [name, entry] of dirHandle.entries()) {
      const rel = `${prefix}/${name}`;
      if (entry.kind === 'directory') {
        await this.loadLocalAssetsDir(entry, rel);
      } else if (entry.kind === 'file') {
        try {
          const fileObj = await entry.getFile();
          const url = URL.createObjectURL(fileObj);
          this.assets[rel] = url;
        } catch (_) {}
      }
    }
  }

  async saveImageAsset(blob, filename, folderPath = 'Assets') {
    const cleanFolder = folderPath.replace(/^\/+|\/+$/g, '') || 'Assets';
    const relativePath = `${cleanFolder}/${filename}`;

    if (this.mode === 'local' && this.localRootHandle) {
      try {
        let dirHandle = this.localRootHandle;
        for (const part of cleanFolder.split('/')) {
          dirHandle = await dirHandle.getDirectoryHandle(part, { create: true });
        }
        const fh = await dirHandle.getFileHandle(filename, { create: true });
        const writable = await fh.createWritable();
        await writable.write(blob);
        await writable.close();
      } catch (err) {
        console.error('Could not write image to local Assets dir:', err);
      }
    }

    const dataURL = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });

    this.assets[relativePath] = dataURL;
    if (this.mode === 'virtual') {
      this.persistAssets();
    }
    return { relativePath, dataURL };
  }

  resolveImageSrc(rawSrc) {
    if (!rawSrc) return rawSrc;
    const decoded = decodeURIComponent(rawSrc).replace(/^\.\//, '');
    if (this.assets[decoded]) return this.assets[decoded];
    if (this.assets[rawSrc]) return this.assets[rawSrc];
    return rawSrc;
  }

  getWorkspaceLinkTargets() {
    const seen = new Set();
    const targets = [];
    for (const f of this.files) {
      const stem = f.name.replace(/\.(md|markdown|mdown|mkd|mkdn)$/i, '');
      const relStem = f.path.replace(/\.(md|markdown|mdown|mkd|mkdn)$/i, '');
      if (stem && !seen.has(stem.toLowerCase())) {
        seen.add(stem.toLowerCase());
        targets.push(stem);
      }
      if (relStem && relStem !== stem && !seen.has(relStem.toLowerCase())) {
        seen.add(relStem.toLowerCase());
        targets.push(relStem);
      }
    }
    return targets.sort((a, b) => a.localeCompare(b));
  }

  resolveWikiLinkTarget(target) {
    const key = normalizedLinkKey(target);
    if (!key) return null;
    const exactRel = this.files.find((f) => normalizedLinkKey(f.path) === key);
    if (exactRel) return exactRel;
    return this.files.find((f) => normalizedLinkKey(f.name) === key) || null;
  }

  getBacklinksFor(fileId) {
    const targetFile = this.getFileById(fileId);
    if (!targetFile) return [];
    const targetNameKey = normalizedLinkKey(targetFile.name);
    const targetPathKey = normalizedLinkKey(targetFile.path);
    const results = [];

    for (const file of this.files) {
      if (file.id === targetFile.id) continue;
      const links = extractWikiLinks(file.content);
      for (const link of links) {
        const k = normalizedLinkKey(link.target);
        if (k === targetNameKey || k === targetPathKey) {
          results.push({
            id: `${file.id}-${link.start}`,
            sourceId: file.id,
            sourceName: file.name,
            sourcePath: file.path,
            line: link.line,
            start: link.start,
            end: link.end,
            lineSnippet: link.lineSnippet,
          });
        }
      }
    }
    return results;
  }
}

export function getNewDocumentDefaultText(lang = APP_LANGUAGE.CHINESE) {
  return lang === APP_LANGUAGE.ENGLISH
    ? '# Untitled\n\nStart writing markdown here.\n'
    : '# 未命名\n\n在这里开始写 Markdown。\n';
}
