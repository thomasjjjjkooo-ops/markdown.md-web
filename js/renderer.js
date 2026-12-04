import { frontMatterRange, openingFence, isClosingFence } from './markdown-utils.js';
import { resolveAppearanceTokens, sanitizeCustomCSS } from './themes.js';

export function escapeHTML(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function escapeHTMLAttr(str) {
  return escapeHTML(str).replace(/'/g, '&#39;');
}

export function safeResourceDestination(destination, allowImages = false) {
  const trimmed = String(destination || '').trim();
  if (!trimmed) return null;

  // Strip ASCII control chars and whitespace before checking scheme
  const normalized = trimmed.replace(/[\x00-\x20\x7f]+/g, '');
  const colonIdx = normalized.indexOf(':');
  if (colonIdx !== -1) {
    const beforeColon = normalized.slice(0, colonIdx);
    const isPathOrFragment =
      beforeColon.includes('/') || beforeColon.includes('?') || beforeColon.includes('#');
    if (!isPathOrFragment) {
      const scheme = beforeColon.toLowerCase();
      if (scheme === 'data') {
        if (!allowImages) return null;
        const lower = normalized.toLowerCase();
        const allowedDataPrefixes = [
          'data:image/png;',
          'data:image/jpeg;',
          'data:image/jpg;',
          'data:image/gif;',
          'data:image/webp;',
          'data:image/bmp;',
          'data:image/avif;',
        ];
        return allowedDataPrefixes.some((p) => lower.startsWith(p)) ? trimmed : null;
      }
      if (scheme === 'blob' && allowImages) {
        return trimmed;
      }
      const allowedSchemes = allowImages
        ? new Set(['https', 'http', 'file'])
        : new Set(['https', 'http', 'mailto', 'file']);
      return allowedSchemes.has(scheme) ? trimmed : null;
    }
  }
  return trimmed;
}

class TokenStore {
  constructor(prefix) {
    this.prefix = prefix;
    this.items = [];
  }
  store(html, isBlock = false) {
    const token = `${this.prefix}${this.items.length}ENDTOK`;
    this.items.push({ token, html, isBlock });
    return token;
  }
}

function isEscapedAt(str, index) {
  let backslashes = 0;
  let i = index - 1;
  while (i >= 0 && str[i] === '\\') {
    backslashes++;
    i--;
  }
  return backslashes % 2 === 1;
}

function protectCodeSegments(markdown) {
  const store = new TokenStore('MDCODEPROT');
  const lines = markdown.split('\n');
  const outLines = [];
  let activeFence = null;
  let fenceBuf = [];

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    if (activeFence) {
      fenceBuf.push(raw);
      if (isClosingFence(line, activeFence.char, activeFence.length)) {
        // Keep same number of newlines so source line numbers stay exact!
        const blockText = fenceBuf.join('\n');
        const tok = store.store(blockText, true);
        const padNewlines = '\n'.repeat(fenceBuf.length - 1);
        outLines.push(tok + padNewlines);
        activeFence = null;
        fenceBuf = [];
      }
    } else {
      const open = openingFence(line);
      if (open) {
        activeFence = open;
        fenceBuf = [raw];
      } else {
        // Protect inline code spans on this line
        const protectedLine = raw.replace(/(`+)([^\r\n]*?)\1/g, (m) => store.store(m, false));
        outLines.push(protectedLine);
      }
    }
  }
  if (activeFence && fenceBuf.length) {
    const tok = store.store(fenceBuf.join('\n'), true);
    outLines.push(tok + '\n'.repeat(fenceBuf.length - 1));
  }

  return {
    markdown: outLines.join('\n'),
    restore(text) {
      let result = text;
      for (let i = store.items.length - 1; i >= 0; i--) {
        const { token, html } = store.items[i];
        result = result.split(token).join(html);
      }
      return result;
    },
  };
}

function extractFootnoteDefinitions(markdown) {
  const lines = markdown.split('\n');
  const kept = [];
  const footnotes = new Map();
  let activeFence = null;
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;

    if (activeFence) {
      kept.push(raw);
      if (isClosingFence(line, activeFence.char, activeFence.length)) {
        activeFence = null;
      }
      i++;
      continue;
    }
    const open = openingFence(line);
    if (open) {
      activeFence = open;
      kept.push(raw);
      i++;
      continue;
    }

    const defMatch = /^[ ]{0,3}\[\^([^\]\n]+)\]:[ \t]?(.*)$/.exec(line);
    if (!defMatch) {
      kept.push(raw);
      i++;
      continue;
    }

    const label = defMatch[1];
    const contentLines = [defMatch[2]];
    // Keep empty placeholder line to preserve source line numbers for subsequent blocks
    kept.push('');
    i++;

    while (i < lines.length) {
      const nextRaw = lines[i];
      const nextLine = nextRaw.endsWith('\r') ? nextRaw.slice(0, -1) : nextRaw;
      if (nextLine.trim() === '') {
        contentLines.push('');
        kept.push('');
        i++;
      } else if (nextLine.startsWith('\t')) {
        contentLines.push(nextLine.slice(1));
        kept.push('');
        i++;
      } else if (nextLine.startsWith('    ')) {
        contentLines.push(nextLine.slice(4));
        kept.push('');
        i++;
      } else {
        break;
      }
    }

    if (!footnotes.has(label)) {
      footnotes.set(label, contentLines.join('\n').trim());
    }
  }

  return { markdown: kept.join('\n'), footnotes };
}

function wrapDisplayMath(tex) {
  const trimmed = tex.trim();
  if (!trimmed) return '';
  return `<div class="math math-display" data-tex="${escapeHTMLAttr(trimmed)}">${escapeHTML(trimmed)}</div>`;
}

function wrapInlineMath(tex) {
  return `<span class="math math-inline" data-tex="${escapeHTMLAttr(tex)}">${escapeHTML(tex)}</span>`;
}

function replaceDisplayMath(markdown, htmlStore) {
  // Multi-line $$...$$
  let res = markdown.replace(
    /(^|\r?\n)[ ]{0,3}\$\$[ \t]*\r?\n([\s\S]*?)\r?\n[ ]{0,3}\$\$[ \t]*(?=\r?\n|$)/g,
    (match, prefix, body) => {
      const html = wrapDisplayMath(body);
      if (!html) return prefix;
      const lineCount = match.split('\n').length - (prefix.includes('\n') ? 1 : 0);
      const token = htmlStore.store(html, true);
      return prefix + token + '\n'.repeat(Math.max(0, lineCount - 1));
    }
  );
  // Single-line $$...$$
  res = res.replace(
    /(^|\r?\n)[ ]{0,3}\$\$([^\r\n]+?)\$\$[ \t]*(?=\r?\n|$)/gm,
    (_match, prefix, body) => {
      const html = wrapDisplayMath(body);
      if (!html) return prefix;
      return prefix + htmlStore.store(html, true);
    }
  );
  return res;
}

function replaceInlineMath(markdown, htmlStore) {
  let result = '';
  let i = 0;
  const len = markdown.length;

  while (i < len) {
    const ch = markdown[i];
    if (ch !== '$' || isEscapedAt(markdown, i)) {
      result += ch;
      i++;
      continue;
    }

    const nextIdx = i + 1;
    if (nextIdx >= len || markdown[nextIdx] === '$' || /\s/.test(markdown[nextIdx])) {
      result += ch;
      i = nextIdx;
      continue;
    }

    let cursor = nextIdx;
    let matched = false;
    while (cursor < len) {
      const cur = markdown[cursor];
      if (cur === '\n' || cur === '\r') break;
      if (cur === '$' && !isEscapedAt(markdown, cursor)) {
        if (/\s/.test(markdown[cursor - 1])) break;
        const tex = markdown.slice(nextIdx, cursor);
        result += htmlStore.store(wrapInlineMath(tex), false);
        i = cursor + 1;
        matched = true;
        break;
      }
      cursor++;
    }

    if (!matched) {
      result += ch;
      i = nextIdx;
    }
  }
  return result;
}

function replaceWikiLinks(markdown, htmlStore) {
  return markdown.replace(/(?<!\!)\[\[([^\]\r\n|]+)(?:\|([^\]\r\n]+))?\]\]/g, (full, rawTarget, rawAlias) => {
    const target = rawTarget.trim();
    if (!target) return full;
    const display = rawAlias && rawAlias.trim() ? rawAlias.trim() : target;
    const encoded = encodeURIComponent(target);
    const html = `<a class="wikilink" href="wikilink://open?target=${encoded}" data-wikilink="${escapeHTMLAttr(target)}">${escapeHTML(display)}</a>`;
    return htmlStore.store(html, false);
  });
}

function replaceFootnoteRefs(markdown, footnotes, refOrder, refCounts, htmlStore) {
  return markdown.replace(/\[\^([^\]\n]+)\]/g, (full, label) => {
    if (!footnotes.has(label)) return full;
    let number = refOrder.indexOf(label) + 1;
    if (number === 0) {
      refOrder.push(label);
      number = refOrder.length;
    }
    const occurrence = (refCounts.get(label) || 0) + 1;
    refCounts.set(label, occurrence);
    const html = `<sup class="footnote-ref"><a href="#fn-${number}" id="fnref-${number}-${occurrence}" data-footnote-ref>${number}</a></sup>`;
    return htmlStore.store(html, false);
  });
}

function parseTableCells(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) trimmed = trimmed.slice(0, -1);
  const cells = [];
  let cur = '';
  let esc = false;
  for (const ch of trimmed) {
    if (esc) {
      cur += ch === '|' ? '|' : '\\' + ch;
      esc = false;
    } else if (ch === '\\') {
      esc = true;
    } else if (ch === '|') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (esc) cur += '\\';
  cells.push(cur.trim());
  return cells;
}

function parseTableDelimiter(line) {
  if (!line.includes('|') && !/^\s*:?-{1,}:?\s*$/.test(line)) return null;
  const cells = parseTableCells(line);
  if (!cells.length) return null;
  const aligns = [];
  for (const c of cells) {
    const t = c.trim();
    if (!/^:?-{1,}:?$/.test(t)) return null;
    const left = t.startsWith(':');
    const right = t.endsWith(':');
    if (left && right) aligns.push('center');
    else if (right) aligns.push('right');
    else if (left) aligns.push('left');
    else aligns.push(null);
  }
  return aligns;
}

function isHTMLBlockStart(line) {
  const trimmed = line.trim();
  if (!trimmed.startsWith('<')) return false;
  return /^<\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|pre|script|search|section|style|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(?:\s|\/?>|$)/i.test(
    trimmed
  ) || /^<!--/.test(trimmed);
}

function parseInline(text, ctx) {
  if (!text) return '';
  let out = '';
  let i = 0;
  const len = text.length;

  const findClosing = (start, delim) => {
    let idx = start;
    while (idx < len) {
      if (text[idx] === '\\') {
        idx += 2;
        continue;
      }
      if (text.startsWith(delim, idx)) {
        return idx;
      }
      idx++;
    }
    return -1;
  };

  while (i < len) {
    const ch = text[i];

    // Protected HTML token passthrough
    if (ch === 'M' && text.startsWith('MDHTMLTOK', i)) {
      const m = /^MDHTMLTOK\d+ENDTOK/.exec(text.slice(i));
      if (m) {
        out += m[0];
        i += m[0].length;
        continue;
      }
    }

    // Backslash escape
    if (ch === '\\' && i + 1 < len) {
      const next = text[i + 1];
      if (next === '\n') {
        out += '<br />\n';
        i += 2;
        continue;
      }
      if (/[\\`*_{}[\]()#+\-.!~|<>]/.test(next)) {
        out += escapeHTML(next);
        i += 2;
        continue;
      }
    }

    // Hard break (two or more spaces before newline) or soft break
    if (ch === '\n') {
      if (out.endsWith('  ')) {
        out = out.replace(/ +$/, '') + '<br />\n';
      } else {
        out += ctx.preserveSoftBreaks ? '<br />\n' : '\n';
      }
      i++;
      continue;
    }

    // Inline code span
    if (ch === '`') {
      let ticks = 0;
      while (i + ticks < len && text[i + ticks] === '`') ticks++;
      const fence = '`'.repeat(ticks);
      const closeIdx = text.indexOf(fence, i + ticks);
      if (closeIdx !== -1) {
        let code = text.slice(i + ticks, closeIdx);
        if (code.length >= 2 && code.startsWith(' ') && code.endsWith(' ') && code.trim().length > 0) {
          code = code.slice(1, -1);
        }
        out += `<code>${escapeHTML(code)}</code>`;
        i = closeIdx + ticks;
        continue;
      }
      out += fence;
      i += ticks;
      continue;
    }

    // Image ![alt](src "title")
    if (ch === '!' && text[i + 1] === '[') {
      const parsed = parseBracketLink(text, i + 1);
      if (parsed) {
        const rawSrc = parsed.url;
        const resolvedSrc = ctx.resolveImageSrc ? ctx.resolveImageSrc(rawSrc) : rawSrc;
        const safeSrc = safeResourceDestination(resolvedSrc, true);
        let tag = '<img';
        if (safeSrc) tag += ` src="${escapeHTMLAttr(safeSrc)}"`;
        if (parsed.title) tag += ` title="${escapeHTMLAttr(parsed.title)}"`;
        tag += ` alt="${escapeHTMLAttr(parsed.label)}" />`;
        out += tag;
        i = parsed.end;
        continue;
      }
    }

    // Link [label](url "title")
    if (ch === '[') {
      const parsed = parseBracketLink(text, i);
      if (parsed) {
        const safeHref = safeResourceDestination(parsed.url, false);
        let tag = '<a';
        if (safeHref) tag += ` href="${escapeHTMLAttr(safeHref)}"`;
        if (parsed.title) tag += ` title="${escapeHTMLAttr(parsed.title)}"`;
        tag += `>${parseInline(parsed.label, ctx)}</a>`;
        out += tag;
        i = parsed.end;
        continue;
      }
    }

    // Autolink <https://...> or inline HTML <tag>
    if (ch === '<') {
      const autoURL = /^<(https?:\/\/[^\s<>]+)>/i.exec(text.slice(i));
      if (autoURL) {
        const safe = safeResourceDestination(autoURL[1], false);
        out += safe
          ? `<a href="${escapeHTMLAttr(safe)}">${escapeHTML(autoURL[1])}</a>`
          : escapeHTML(autoURL[0]);
        i += autoURL[0].length;
        continue;
      }
      const autoMail = /^<([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})>/.exec(text.slice(i));
      if (autoMail) {
        out += `<a href="mailto:${escapeHTMLAttr(autoMail[1])}">${escapeHTML(autoMail[1])}</a>`;
        i += autoMail[0].length;
        continue;
      }
      const inlineHTML = /^<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s+[^<>]*)?\/?>|^<!--[\s\S]*?-->/.exec(text.slice(i));
      if (inlineHTML) {
        out += ctx.allowRawHTML ? inlineHTML[0] : escapeHTML(inlineHTML[0]);
        i += inlineHTML[0].length;
        continue;
      }
    }

    // Bare URL autolink
    if ((ch === 'h' || ch === 'H') && /^https?:\/\/[^\s<>"')]+/i.test(text.slice(i))) {
      const m = /^https?:\/\/[^\s<>"')]+/i.exec(text.slice(i));
      let url = m[0];
      while (/[.,;:!?]$/.test(url)) url = url.slice(0, -1);
      const safe = safeResourceDestination(url, false);
      out += safe ? `<a href="${escapeHTMLAttr(safe)}">${escapeHTML(url)}</a>` : escapeHTML(url);
      i += url.length;
      continue;
    }

    // Bold + Italic ***...***
    if (text.startsWith('***', i) && !/\s/.test(text[i + 3] || ' ')) {
      const end = findClosing(i + 3, '***');
      if (end !== -1 && end > i + 3) {
        out += `<strong><em>${parseInline(text.slice(i + 3, end), ctx)}</em></strong>`;
        i = end + 3;
        continue;
      }
    }

    // Bold **...** or __...__
    if ((text.startsWith('**', i) || text.startsWith('__', i)) && !/\s/.test(text[i + 2] || ' ')) {
      const delim = text.slice(i, i + 2);
      const end = findClosing(i + 2, delim);
      if (end !== -1 && end > i + 2 && !/\s/.test(text[end - 1])) {
        out += `<strong>${parseInline(text.slice(i + 2, end), ctx)}</strong>`;
        i = end + 2;
        continue;
      }
    }

    // Strikethrough ~~...~~
    if (text.startsWith('~~', i) && !/\s/.test(text[i + 2] || ' ')) {
      const end = findClosing(i + 2, '~~');
      if (end !== -1 && end > i + 2 && !/\s/.test(text[end - 1])) {
        out += `<del>${parseInline(text.slice(i + 2, end), ctx)}</del>`;
        i = end + 2;
        continue;
      }
    }

    // Italic *...* or _..._
    if ((ch === '*' || ch === '_') && text[i + 1] !== ch && !/\s/.test(text[i + 1] || ' ')) {
      // Avoid matching underscore inside words (snake_case)
      if (ch === '_' && i > 0 && /[\w]/.test(text[i - 1])) {
        out += '_';
        i++;
        continue;
      }
      const end = findClosing(i + 1, ch);
      if (
        end !== -1 &&
        end > i + 1 &&
        !/\s/.test(text[end - 1]) &&
        !(ch === '_' && end + 1 < len && /[\w]/.test(text[end + 1]))
      ) {
        out += `<em>${parseInline(text.slice(i + 1, end), ctx)}</em>`;
        i = end + 1;
        continue;
      }
    }

    out += escapeHTML(ch);
    i++;
  }

  return out;
}

function parseBracketLink(text, openBracketIdx) {
  let depth = 0;
  let i = openBracketIdx;
  const len = text.length;
  while (i < len) {
    if (text[i] === '\\') {
      i += 2;
      continue;
    }
    if (text[i] === '[') depth++;
    else if (text[i] === ']') {
      depth--;
      if (depth === 0) break;
    }
    i++;
  }
  if (depth !== 0 || text[i + 1] !== '(') return null;
  const label = text.slice(openBracketIdx + 1, i);
  let j = i + 2;
  let parenDepth = 1;
  while (j < len && parenDepth > 0) {
    if (text[j] === '\\') {
      j += 2;
      continue;
    }
    if (text[j] === '(') parenDepth++;
    else if (text[j] === ')') parenDepth--;
    j++;
  }
  if (parenDepth !== 0) return null;
  const inside = text.slice(i + 2, j - 1).trim();
  let url = inside;
  let title = '';

  const titleMatch = /^(<[^>]+>|[^\s]+)\s+(?:"([^"]*)"|'([^']*)')$/.exec(inside);
  if (titleMatch) {
    url = titleMatch[1];
    title = titleMatch[2] ?? titleMatch[3] ?? '';
  }
  if (url.startsWith('<') && url.endsWith('>')) {
    url = url.slice(1, -1);
  }
  return { label, url, title, end: j };
}

function parseBlocks(lines, startLineNum, ctx) {
  let html = '';
  let i = 0;
  const n = lines.length;

  const lineAttr = (offsetIdx) =>
    ctx.includeSourceLines ? ` data-source-line="${startLineNum + offsetIdx}"` : '';

  while (i < n) {
    const line = lines[i].replace(/\r$/, '');

    // Blank line
    if (line.trim() === '') {
      i++;
      continue;
    }

    // Fenced code block
    const fence = openingFence(line);
    if (fence) {
      const blockStart = i;
      const lang = fence.info.split(/\s+/)[0] || '';
      const codeLines = [];
      i++;
      while (i < n) {
        const cur = lines[i].replace(/\r$/, '');
        if (isClosingFence(cur, fence.char, fence.length)) {
          i++;
          break;
        }
        codeLines.push(cur);
        i++;
      }
      const codeContent = codeLines.join('\n') + (codeLines.length ? '\n' : '');
      const escaped = escapeHTML(codeContent);
      if (lang.toLowerCase() === 'mermaid') {
        html += `<pre class="mermaid"${lineAttr(blockStart)}>${escaped}</pre>\n`;
      } else if (lang) {
        html += `<pre${lineAttr(blockStart)}><code class="language-${escapeHTMLAttr(lang)}">${escaped}</code></pre>\n`;
      } else {
        html += `<pre${lineAttr(blockStart)}><code>${escaped}</code></pre>\n`;
      }
      continue;
    }

    // ATX Heading
    const headingMatch = /^[ ]{0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*#*[ \t]*$/.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = (headingMatch[2] || '').trim();
      html += `<h${level}${lineAttr(i)}>${parseInline(headingText, ctx)}</h${level}>\n`;
      i++;
      continue;
    }

    // Thematic break
    if (/^[ ]{0,3}(?:(\*[ \t]*){3,}|(-[ \t]*){3,}|(_[ \t]*){3,})$/.test(line)) {
      html += `<hr${lineAttr(i)} />\n`;
      i++;
      continue;
    }

    // Blockquote
    if (/^[ ]{0,3}>/.test(line)) {
      const blockStart = i;
      const quoteLines = [];
      while (i < n) {
        const cur = lines[i].replace(/\r$/, '');
        if (/^[ ]{0,3}>/.test(cur)) {
          quoteLines.push(cur.replace(/^[ ]{0,3}>[ ]?/, ''));
          i++;
        } else if (cur.trim() !== '' && quoteLines.length > 0 && quoteLines[quoteLines.length - 1].trim() !== '') {
          // Lazy continuation
          quoteLines.push(cur);
          i++;
        } else {
          break;
        }
      }
      html += `<blockquote${lineAttr(blockStart)}>\n${parseBlocks(quoteLines, startLineNum + blockStart, ctx)}</blockquote>\n`;
      continue;
    }

    // GFM Table (header + delimiter row)
    if (i + 1 < n && line.includes('|')) {
      const nextLine = lines[i + 1].replace(/\r$/, '');
      const alignments = parseTableDelimiter(nextLine);
      if (alignments) {
        const headerCells = parseTableCells(line);
        if (headerCells.length === alignments.length) {
          const blockStart = i;
          i += 2;
          const bodyRows = [];
          while (i < n) {
            const cur = lines[i].replace(/\r$/, '');
            if (!cur.trim() || !cur.includes('|')) break;
            bodyRows.push(parseTableCells(cur));
            i++;
          }
          html += `<table${lineAttr(blockStart)}>\n<thead>\n<tr>\n`;
          for (let c = 0; c < headerCells.length; c++) {
            const alignAttr = alignments[c] ? ` style="text-align: ${alignments[c]}"` : '';
            html += `<th${alignAttr}>${parseInline(headerCells[c], ctx)}</th>\n`;
          }
          html += `</tr>\n</thead>\n`;
          if (bodyRows.length) {
            html += `<tbody>\n`;
            for (const row of bodyRows) {
              html += `<tr>\n`;
              for (let c = 0; c < headerCells.length; c++) {
                const alignAttr = alignments[c] ? ` style="text-align: ${alignments[c]}"` : '';
                html += `<td${alignAttr}>${parseInline(row[c] || '', ctx)}</td>\n`;
              }
              html += `</tr>\n`;
            }
            html += `</tbody>\n`;
          }
          html += `</table>\n`;
          continue;
        }
      }
    }

    // Lists (unordered & ordered)
    const listMatch = /^([ ]{0,3})([-*+]|(\d{1,9})[.)])[ \t]+(.*)$/.exec(line);
    if (listMatch) {
      const listStart = i;
      const isOrdered = Boolean(listMatch[3]);
      const startNum = isOrdered ? parseInt(listMatch[3], 10) : 1;
      const tag = isOrdered ? 'ol' : 'ul';
      const startAttr = isOrdered && startNum !== 1 ? ` start="${startNum}"` : '';
      html += `<${tag}${startAttr}${lineAttr(listStart)}>\n`;

      while (i < n) {
        const cur = lines[i].replace(/\r$/, '');
        const itemRe = isOrdered
          ? /^([ ]{0,3})(\d{1,9})[.)][ \t]+(.*)$/
          : /^([ ]{0,3})[-*+][ \t]+(.*)$/;
        const im = itemRe.exec(cur);
        if (!im) break;

        const itemStart = i;
        const itemIndent = im[1].length + (isOrdered ? im[2].length + 2 : 2);
        let firstLineContent = isOrdered ? im[3] : im[2];
        let checkboxHTML = '';

        const taskMatch = /^\[([ xX])\](?:[ \t]+(.*)|$)/.exec(firstLineContent);
        if (!isOrdered && taskMatch) {
          const checked = taskMatch[1].toLowerCase() === 'x';
          checkboxHTML = `<input class="task-checkbox" type="checkbox" data-task-index="${ctx.taskIndex}"${checked ? ' checked' : ''} aria-label="Task item" /> `;
          ctx.taskIndex++;
          firstLineContent = taskMatch[2] || '';
        }

        const itemLines = [firstLineContent];
        i++;

        while (i < n) {
          const sub = lines[i].replace(/\r$/, '');
          if (sub.trim() === '') {
            // Look ahead to see if list continues with indented block or next item
            if (i + 1 < n && /^\s+/.test(lines[i + 1])) {
              itemLines.push('');
              i++;
              continue;
            }
            break;
          }
          const leadingSpaces = (sub.match(/^ */) || [''])[0].length;
          if (leadingSpaces >= Math.min(itemIndent, 2) || sub.startsWith('\t')) {
            const stripped = sub.startsWith('\t')
              ? sub.slice(1)
              : sub.slice(Math.min(leadingSpaces, itemIndent));
            itemLines.push(stripped);
            i++;
          } else {
            break;
          }
        }

        const hasNestedBlock =
          itemLines.length > 1 &&
          itemLines.some((l, idx) => idx > 0 && (/^([ ]{0,3})([-*+]|\d+[.)])[ \t]+/.test(l) || /^[ ]{0,3}(>|```|~~~)/.test(l) || l.trim() === ''));

        if (hasNestedBlock) {
          const innerHTML = parseBlocks(itemLines, startLineNum + itemStart, ctx);
          if (checkboxHTML) {
            const injected = innerHTML.replace(/^<p([^>]*)>/, `<p$1>${checkboxHTML}`);
            html += `<li${lineAttr(itemStart)}>${injected}</li>\n`;
          } else {
            html += `<li${lineAttr(itemStart)}>\n${innerHTML}</li>\n`;
          }
        } else {
          html += `<li${lineAttr(itemStart)}>${checkboxHTML}${parseInline(itemLines.join('\n'), ctx)}</li>\n`;
        }
      }

      html += `</${tag}>\n`;
      continue;
    }

    // Raw HTML block
    if (isHTMLBlockStart(line)) {
      const blockStart = i;
      const htmlLines = [line];
      i++;
      while (i < n && lines[i].trim() !== '') {
        htmlLines.push(lines[i].replace(/\r$/, ''));
        i++;
      }
      const rawBlock = htmlLines.join('\n') + '\n';
      html += ctx.allowRawHTML
        ? rawBlock
        : `<pre class="raw-html"${lineAttr(blockStart)}><code>${escapeHTML(rawBlock)}</code></pre>\n`;
      continue;
    }

    // Paragraph (also check Setext heading)
    const paraStart = i;
    const paraLines = [line];
    i++;
    while (i < n) {
      const cur = lines[i].replace(/\r$/, '');
      if (cur.trim() === '') break;
      if (
        paraLines.length === 1 &&
        /^[ ]{0,3}(=+|-+)[ \t]*$/.test(cur)
      ) {
        const level = cur.trim().startsWith('=') ? 1 : 2;
        html += `<h${level}${lineAttr(paraStart)}>${parseInline(paraLines[0].trim(), ctx)}</h${level}>\n`;
        i++;
        paraLines.length = 0;
        break;
      }
      if (
        openingFence(cur) ||
        /^[ ]{0,3}#{1,6}(?:[ \t]+|$)/.test(cur) ||
        /^[ ]{0,3}>/.test(cur) ||
        /^[ ]{0,3}(?:(\*[ \t]*){3,}|(-[ \t]*){3,}|(_[ \t]*){3,})$/.test(cur) ||
        /^[ ]{0,3}(?:[-*+]|\d{1,9}[.)])[ \t]+/.test(cur) ||
        isHTMLBlockStart(cur)
      ) {
        break;
      }
      if (i + 1 < n && cur.includes('|') && parseTableDelimiter(lines[i + 1].replace(/\r$/, ''))) {
        break;
      }
      paraLines.push(cur);
      i++;
    }

    if (paraLines.length) {
      html += `<p${lineAttr(paraStart)}>${parseInline(paraLines.join('\n'), ctx)}</p>\n`;
    }
  }

  return html;
}

function restoreHTMLTokens(renderedHTML, htmlTokens) {
  let result = renderedHTML;
  for (const { token, html, isBlock } of htmlTokens) {
    if (isBlock) {
      const re = new RegExp(`<p(?:\\s+data-source-line="(\\d+)")?>${token}</p>`, 'g');
      if (re.test(result)) {
        result = result.replace(re, (_m, line) =>
          line ? html.replace('<div ', `<div data-source-line="${line}" `) : html
        );
        continue;
      }
    }
    result = result.split(token).join(html);
  }
  return result;
}

export function renderMarkdown(markdown, options = {}) {
  const {
    preserveSoftBreaks = false,
    allowRawHTML = false,
    includeSourceLines = false,
    collectFootnotes = true,
    stripFrontMatter = true,
    resolveImageSrc = null,
  } = options;

  let source = String(markdown || '');
  let sourceLineOffset = 0;

  if (stripFrontMatter) {
    const fm = frontMatterRange(source);
    if (fm) {
      const stripped = source.slice(fm.start, fm.end);
      sourceLineOffset = (stripped.match(/\n/g) || []).length;
      source = source.slice(fm.end);
    }
  }

  const extracted = collectFootnotes
    ? extractFootnoteDefinitions(source)
    : { markdown: source, footnotes: new Map() };

  const protectedCode = protectCodeSegments(extracted.markdown);
  const htmlStore = new TokenStore('MDHTMLTOK');

  let transformed = replaceDisplayMath(protectedCode.markdown, htmlStore);
  transformed = replaceInlineMath(transformed, htmlStore);
  transformed = replaceWikiLinks(transformed, htmlStore);

  const refOrder = [];
  const refCounts = new Map();
  if (collectFootnotes && extracted.footnotes.size > 0) {
    transformed = replaceFootnoteRefs(
      transformed,
      extracted.footnotes,
      refOrder,
      refCounts,
      htmlStore
    );
  }

  transformed = protectedCode.restore(transformed);

  const ctx = {
    preserveSoftBreaks,
    allowRawHTML,
    includeSourceLines,
    resolveImageSrc,
    taskIndex: 0,
  };

  let output = parseBlocks(transformed.split('\n'), 1 + sourceLineOffset, ctx);
  output = restoreHTMLTokens(output, htmlStore.items);

  if (collectFootnotes && refOrder.length > 0) {
    let items = '';
    refOrder.forEach((label, idx) => {
      const bodyMd = extracted.footnotes.get(label);
      if (bodyMd == null) return;
      const num = idx + 1;
      const bodyHTML = renderMarkdown(bodyMd, {
        preserveSoftBreaks,
        allowRawHTML,
        includeSourceLines: false,
        collectFootnotes: false,
        stripFrontMatter: false,
        resolveImageSrc,
      });
      const count = refCounts.get(label) || 1;
      const backrefs = Array.from({ length: Math.max(count, 1) }, (_, occIdx) => {
        const occ = occIdx + 1;
        const sup = occ === 1 ? '' : `<sup>${occ}</sup>`;
        return `<a class="footnote-backref" href="#fnref-${num}-${occ}" aria-label="Back to reference">&#8617;</a>${sup}`;
      }).join(' ');
      items += `<li id="fn-${num}">\n${bodyHTML}<p class="footnote-backrefs">${backrefs}</p>\n</li>\n`;
    });

    if (items) {
      output += `<section class="footnotes" data-footnotes>\n<hr />\n<ol>\n${items}</ol>\n</section>\n`;
    }
  }

  return output;
}

export function buildExportHTMLDocument(markdown, settings, options = {}) {
  const { resolveImageSrc = null, title = 'Document' } = options;
  const tokens = resolveAppearanceTokens(settings);
  const body = renderMarkdown(markdown, {
    preserveSoftBreaks: settings.preservePreviewSoftBreaks,
    allowRawHTML: settings.allowRawHTML,
    includeSourceLines: false,
    resolveImageSrc,
  });

  const hljsTheme = tokens.previewIsDark ? 'github-dark.min.css' : 'github.min.css';
  const mermaidTheme = tokens.previewIsDark ? 'dark' : 'default';
  const presetCSS = (tokens.presetPreviewCSS || '').replace(/\.md-preview-body/g, 'body');
  const customCSS = sanitizeCustomCSS(tokens.customPreviewCSS || '');

  return `<!doctype html>
<html lang="${settings.appLanguage === 'en' ? 'en' : 'zh-Hans'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHTML(title)}</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.17.0/dist/katex.min.css" crossorigin="anonymous">
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.11.1/styles/${hljsTheme}" crossorigin="anonymous">
<script defer src="https://cdn.jsdelivr.net/npm/katex@0.17.0/dist/katex.min.js" crossorigin="anonymous"></script>
<script defer src="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.11.1/highlight.min.js" crossorigin="anonymous"></script>
<style>
:root {
  color-scheme: ${tokens.previewIsDark ? 'dark' : 'light'};
  --md-bg: ${tokens.previewBg};
  --md-text: ${tokens.previewText};
  --md-muted: ${tokens.previewMuted};
  --md-surface: ${tokens.previewSurface};
  --md-code-bg: ${tokens.previewCodeBg};
  --md-border: ${tokens.previewBorder};
  --md-link: ${tokens.previewLink};
  --md-font-body: ${tokens.previewFontCSS};
  --md-font-size: ${tokens.previewFontSize}px;
}
* { box-sizing: border-box; }
html { background: var(--md-bg); min-height: 100%; }
body {
  max-width: 980px;
  margin: 0 auto;
  padding: 28px 32px 64px;
  font-family: var(--md-font-body);
  font-size: var(--md-font-size);
  line-height: 1.72;
  color: var(--md-text);
  background: var(--md-bg);
  overflow-wrap: anywhere;
}
h1, h2, h3, h4, h5, h6 { line-height: 1.25; font-weight: 680; margin: 1.45em 0 .58em; }
h1, h2 { padding-bottom: .25em; border-bottom: 1px solid var(--md-border); }
h1 { font-size: 1.95em; } h2 { font-size: 1.52em; } h3 { font-size: 1.26em; }
p, ul, ol, blockquote, pre, table { margin: 0 0 1.08em; }
a { color: var(--md-link); text-decoration: none; }
a:hover { text-decoration: underline; }
a.wikilink { color: var(--md-link); border-bottom: 1px dashed var(--md-link); background: var(--md-surface); padding: .05em .34em; border-radius: 4px; }
code, pre { font-family: "SF Mono", Menlo, Monaco, Consolas, monospace; }
code { background: var(--md-code-bg); border-radius: 5px; padding: .12em .34em; font-size: .92em; }
pre { background: var(--md-surface); border: 1px solid var(--md-border); border-radius: 11px; padding: 14px 16px; overflow: auto; }
pre code { background: transparent; padding: 0; }
blockquote { border-left: 4px solid var(--md-border); color: var(--md-muted); padding: .2em 0 .2em 1em; margin-left: 0; }
hr { border: 0; border-top: 1px solid var(--md-border); margin: 1.7em 0; }
img { max-width: 100%; height: auto; border-radius: 9px; }
table { border-collapse: collapse; width: 100%; display: block; overflow-x: auto; }
th, td { padding: .66em .8em; border: 1px solid var(--md-border); text-align: left; vertical-align: top; }
th { background: var(--md-surface); font-weight: 650; }
.footnotes { color: var(--md-muted); font-size: .94em; }
.math-display { overflow-x: auto; padding: .5em 0; text-align: center; }
.math-inline { white-space: nowrap; }
.mermaid { color: var(--md-text); background: var(--md-surface); text-align: center; }
.raw-html::before { content: "Raw HTML"; display: block; color: var(--md-muted); font: 11px var(--md-font-body); margin-bottom: 8px; }
.task-checkbox { margin: 0 .42em 0 -1.35em; accent-color: var(--md-link); }
li:has(> .task-checkbox) { list-style: none; }
@media print {
  html, body { max-width: none; padding: 0; color: #111; background: #fff; }
  pre, th { background: #f6f8fa; border-color: #d0d7de; }
  code { background: #f3f4f6; color: #111; }
  td, th { border-color: #d0d7de; }
  blockquote { color: #57606a; border-left-color: #d0d7de; }
  a { color: #0969da; }
}
</style>
${presetCSS ? `<style id="theme-preset-css">\n${presetCSS}\n</style>` : ''}
${customCSS ? `<style id="custom-preview-css">\n${customCSS}\n</style>` : ''}
</head>
<body>
${body}
<script>
window.addEventListener('load', async () => {
  try {
    if (window.katex) {
      document.querySelectorAll('.math[data-tex]').forEach((el) => {
        katex.render(el.dataset.tex || '', el, { displayMode: el.classList.contains('math-display'), throwOnError: false, trust: false });
      });
    }
  } catch (_) {}
  try { if (window.hljs) hljs.highlightAll(); } catch (_) {}
  try {
    if (document.querySelector('.mermaid')) {
      const mod = await import('https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs');
      mod.default.initialize({ startOnLoad: false, securityLevel: 'strict', theme: '${mermaidTheme}' });
      await mod.default.run({ querySelector: '.mermaid', suppressErrors: true });
    }
  } catch (_) {}
});
</script>
</body>
</html>`;
}
