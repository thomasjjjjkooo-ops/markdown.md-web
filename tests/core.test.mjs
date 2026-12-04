import test from 'node:test';
import assert from 'node:assert/strict';

import { renderMarkdown, safeResourceDestination, buildExportHTMLDocument } from '../js/renderer.js';
import {
  extractOutline,
  computeStatistics,
  toggleTaskAt,
  parseFrontMatter,
  applyFrontMatter,
  extractWikiLinks,
  fuzzyScore,
  lineAndColumn,
} from '../js/markdown-utils.js';
import { findTableAt, formatTableAt, formatTableModel, nextAlignment } from '../js/table-utils.js';
import { sanitizeCustomCSS, DEFAULT_SETTINGS, THEME_PRESETS, isDarkHex } from '../js/themes.js';
import { parseGeminiSSELine, buildWritingPrompt } from '../js/gemini.js';
import {
  TXT_CONVERSION_MODE,
  normalizeMarkdownFilename,
  decodeTxtBuffer,
  convertTxtToMarkdown,
  isTxtFilename,
} from '../js/txt-converter.js';
import { WorkspaceStore } from '../js/workspace.js';

test('MarkdownRenderer: GFM tables, tasks, math, mermaid, footnotes, and wikilinks', () => {
  const md = `---
title: Demo
---

# Hello World

- [x] Done task
- [ ] Open task

Inline math $E=mc^2$ and link [[Architecture|Sys Arch]] with note[^1].

$$
a^2 + b^2 = c^2
$$

| Name | Score |
| :--- | ---: |
| Alice | 98 |

\`\`\`mermaid
graph LR
  A --> B
\`\`\`

[^1]: Footnote body text.
`;

  const html = renderMarkdown(md, { includeSourceLines: true });
  assert.match(html, /<h1 data-source-line="5">Hello World<\/h1>/);
  assert.match(html, /class="task-checkbox" type="checkbox" data-task-index="0" checked/);
  assert.match(html, /class="task-checkbox" type="checkbox" data-task-index="1"/);
  assert.match(html, /class="math math-inline" data-tex="E=mc\^2"/);
  assert.match(html, /class="math math-display" data-tex="a\^2 \+ b\^2 = c\^2"/);
  assert.match(html, /class="wikilink" href="wikilink:\/\/open\?target=Architecture" data-wikilink="Architecture">Sys Arch<\/a>/);
  assert.match(html, /<th style="text-align: right">Score<\/th>/);
  assert.match(html, /<pre class="mermaid" data-source-line="\d+">/);
  assert.match(html, /<section class="footnotes" data-footnotes>/);
  assert.match(html, /Footnote body text\./);
});

test('Security: dangerous URL schemes and raw HTML escaping', () => {
  assert.equal(safeResourceDestination('javascript:alert(1)', false), null);
  assert.equal(safeResourceDestination('java\tscript:alert(1)', false), null);
  assert.equal(safeResourceDestination('data:text/html,<script>alert(1)</script>', true), null);
  assert.equal(safeResourceDestination('data:image/png;base64,abc', true), 'data:image/png;base64,abc');
  assert.equal(safeResourceDestination('https://example.com', false), 'https://example.com');

  const rawMd = '<div><script>alert(1)</script></div>\n\n[bad](javascript:alert(1))';
  const safeHTML = renderMarkdown(rawMd, { allowRawHTML: false });
  assert.ok(!safeHTML.includes('<script>alert(1)</script>'));
  assert.ok(!safeHTML.includes('href="javascript:'));
  assert.match(safeHTML, /class="raw-html"/);

  const allowedHTML = renderMarkdown('<div>trusted</div>', { allowRawHTML: true });
  assert.match(allowedHTML, /<div>trusted<\/div>/);

  const css = sanitizeCustomCSS('body { color: red; } </style><script>alert(1)</script>');
  assert.ok(!css.toLowerCase().includes('</style'));
  assert.ok(!css.toLowerCase().includes('<script'));
});

test('Outline, statistics, line/column, and task toggling', () => {
  const md = `---
title: Test
---

# One

\`\`\`md
# Not a heading
- [ ] Not a task
\`\`\`

## Two

- [ ] First real task
- [x] Second real task
`;

  const outline = extractOutline(md);
  assert.equal(outline.length, 2);
  assert.equal(outline[0].title, 'One');
  assert.equal(outline[1].title, 'Two');

  const toggled = toggleTaskAt(0, md, true);
  assert.match(toggled, /- \[x\] First real task/);
  assert.match(toggled, /- \[ \] Not a task/);

  const stats = computeStatistics('你好世界 Hello World');
  assert.equal(stats.words, 6); // 4 CJK chars + 2 English words
  assert.equal(stats.readingMinutes, 1);

  assert.deepEqual(lineAndColumn('abc\ndef', 5), { line: 2, column: 2 });
});

test('Front Matter round-trip & WikiLinks extraction', () => {
  const md = '# Body\n\nSee [[Note A]] and `[[Ignored]]`.\n';
  const withFM = applyFrontMatter(
    { title: 'My Doc', tags: 'a, b', date: '2026-12-04', draft: true, extra: 'author: Lee' },
    md
  );
  const parsed = parseFrontMatter(withFM);
  assert.equal(parsed.title, 'My Doc');
  assert.equal(parsed.tags, 'a, b');
  assert.equal(parsed.draft, true);
  assert.equal(parsed.extra, 'author: Lee');

  const links = extractWikiLinks(withFM);
  assert.equal(links.length, 1);
  assert.equal(links[0].target, 'Note A');
});

test('Table utilities: locate, format with CJK width, and cycle alignments', () => {
  const md = `Intro\n\n| 名称 | Score |\n|---|---:|\n| 测试 | 100 |\n\nOutro`;
  const loc = md.indexOf('测试');
  const located = findTableAt(loc, md);
  assert.ok(located);
  assert.deepEqual(located.model.headers, ['名称', 'Score']);
  assert.deepEqual(located.model.alignments, ['left', 'right']);

  const formatted = formatTableAt(loc, md);
  assert.ok(formatted);
  assert.match(formatted.updatedMarkdown, /\| 名称 \| Score \|/);
  assert.match(formatted.updatedMarkdown, /\| ---- \| ----: \|/);

  assert.equal(nextAlignment('left'), 'center');
  assert.equal(nextAlignment('center'), 'right');
  assert.equal(nextAlignment('right'), 'left');

  const custom = formatTableModel({
    headers: ['A', 'B'],
    alignments: ['center', 'right'],
    rows: [['1', '2']],
  });
  assert.match(custom, /\| :-: \| --: \|/);
});

test('Themes, fuzzy search, export HTML, and Gemini SSE parser', () => {
  assert.equal(THEME_PRESETS.length, 8);
  assert.equal(isDarkHex('#141414'), true);
  assert.equal(isDarkHex('#FFFFFF'), false);

  assert.ok(fuzzyScore('cmd', 'Command Palette') > 0);
  assert.equal(fuzzyScore('xyz', 'Command Palette'), null);

  const exportDoc = buildExportHTMLDocument('# Exported', DEFAULT_SETTINGS, { title: 'Test' });
  assert.match(exportDoc, /<!doctype html>/i);
  assert.match(exportDoc, /<h1>Exported<\/h1>/);

  assert.deepEqual(
    parseGeminiSSELine('data: {"event_type":"interaction.created","interaction":{"id":"int_123"}}'),
    { type: 'created', interactionID: 'int_123' }
  );
  assert.deepEqual(
    parseGeminiSSELine('data: {"event_type":"step.delta","delta":{"type":"text","text":"Hi"}}'),
    { type: 'textDelta', text: 'Hi' }
  );
  assert.deepEqual(parseGeminiSSELine('data: [DONE]'), { type: 'done' });

  const prompt = buildWritingPrompt({
    instruction: 'Polish',
    selectedText: 'hello',
    documentText: '# Title\nhello',
    isFollowUp: false,
  });
  assert.match(prompt, /<selection>\nhello\n<\/selection>/);
});

test('MarkdownRenderer: exact data-source-line after front matter, fenced code blocks, and display math', () => {
  const lines = [
    '---',                 // 1
    'title: Sync Test',    // 2
    '---',                 // 3
    '',                    // 4
    '# Heading 1',         // 5
    '',                    // 6
    '```js',               // 7
    'const a = 1;',        // 8
    'const b = 2;',        // 9
    'const c = 3;',        // 10
    '```',                 // 11
    '',                    // 12
    '## After Code',       // 13
    '',                    // 14
    '$$',                  // 15
    'x = 1',               // 16
    'y = 2',               // 17
    '$$',                  // 18
    '',                    // 19
    '### After Math',      // 20
  ];
  const html = renderMarkdown(lines.join('\n'), { includeSourceLines: true });
  assert.match(html, /<h1 data-source-line="5">Heading 1<\/h1>/);
  assert.match(html, /<pre data-source-line="7">/);
  assert.match(html, /<h2 data-source-line="13">After Code<\/h2>/);
  assert.match(html, /<div data-source-line="15" class="math math-display"/);
  assert.match(html, /<h3 data-source-line="20">After Math<\/h3>/);
});

test('TXT converter: filename suffix upgrade, encoding decoding, and offline smart/plain conversion', () => {
  assert.equal(normalizeMarkdownFilename('notes.txt'), 'notes.md');
  assert.equal(normalizeMarkdownFilename('report.v2.TXT'), 'report.v2.md');
  assert.equal(normalizeMarkdownFilename('memo.text'), 'memo.md');
  assert.equal(normalizeMarkdownFilename('Guide.markdown'), 'Guide.markdown');
  assert.equal(normalizeMarkdownFilename('draft'), 'draft.md');
  assert.equal(normalizeMarkdownFilename('.txt'), 'Untitled.md');
  assert.equal(normalizeMarkdownFilename('   '), 'Untitled.md');
  assert.equal(isTxtFilename('hello.TXT'), true);
  assert.equal(isTxtFilename('hello.md'), false);

  // UTF-8 BOM decoding
  const bomBytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('你好世界')]);
  const decodedBom = decodeTxtBuffer(bomBytes);
  assert.equal(decodedBom.text, '你好世界');
  assert.equal(decodedBom.encodingName, 'UTF-8 (BOM)');

  // GB18030 bytes for "中文" (0xD6 0xD0 0xCE 0xC4)
  const gbBytes = new Uint8Array([0xd6, 0xd0, 0xce, 0xc4]);
  const decodedGb = decodeTxtBuffer(gbBytes);
  assert.equal(decodedGb.text, '中文');
  assert.equal(decodedGb.encodingName, 'GB18030');

  const sample = [
    '项目周报',
    '',
    '第一章 背景说明',
    '1.1 核心进展',
    '• 完成离线转换器',
    '1）支持中文编码',
    '☐ 补充单元测试',
    '✅ 验证双端构建',
    '＞ 这是一段引用',
    '访问 https://example.com/docs，以及代码 `https://ignore.me`。',
    '--------',
    '```',
    '• 保持代码块内原样',
    '```',
  ].join('\r\n');

  const smart = convertTxtToMarkdown(sample, TXT_CONVERSION_MODE.SMART);
  assert.match(smart, /^# 项目周报\n/);
  assert.match(smart, /## 第一章 背景说明/);
  assert.match(smart, /### 1\.1 核心进展/);
  assert.match(smart, /- 完成离线转换器/);
  assert.match(smart, /1\. 支持中文编码/);
  assert.match(smart, /- \[ \] 补充单元测试/);
  assert.match(smart, /- \[x\] 验证双端构建/);
  assert.match(smart, /> 这是一段引用/);
  assert.match(smart, /<https:\/\/example\.com\/docs>，以及代码 `https:\/\/ignore\.me`。/);
  assert.match(smart, /\n---\n/);
  assert.match(smart, /• 保持代码块内原样/);

  const plain = convertTxtToMarkdown('第一行\r\n第二行', TXT_CONVERSION_MODE.PLAIN);
  assert.equal(plain, '第一行\n第二行\n');
});

test('WorkspaceStore: upgrades .txt suffixes cleanly on create and rename (no .txt.md)', async () => {
  const ws = new WorkspaceStore();
  const created = await ws.createFile('notes.txt', '# Notes\n');
  assert.equal(created.name, 'notes.md');
  assert.equal(created.path, 'notes.md');

  const dup = await ws.createFile('notes.TXT', '# Notes 2\n');
  assert.equal(dup.name, 'notes 2.md');

  const renamed = await ws.renameFile(dup.id, 'meeting.txt');
  assert.equal(renamed.ok, true);
  assert.equal(renamed.file.name, 'meeting.md');
  assert.equal(renamed.file.path, 'meeting.md');
});
