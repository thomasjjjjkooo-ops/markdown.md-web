const FRONT_MATTER_RE = /^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/;
const HEADING_RE = /^[ ]{0,3}(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/;
const TASK_ITEM_RE = /^([ \t]*[-*+][ \t]+)\[([ xX])\](?=[ \t]|$)/;
const FENCE_OPEN_RE = /^[ ]{0,3}(`{3,}|~{3,})(.*)$/;

export function frontMatterRange(markdown) {
  if (!markdown) return null;
  const m = FRONT_MATTER_RE.exec(markdown);
  if (!m) return null;
  return { start: 0, end: m[0].length, length: m[0].length };
}

export function openingFence(line) {
  const m = FENCE_OPEN_RE.exec(line);
  if (!m) return null;
  const fence = m[1];
  const info = m[2] || '';
  const char = fence[0];
  if (char === '`' && info.includes('`')) return null;
  return { char, length: fence.length, info: info.trim() };
}

export function isClosingFence(line, char, minLength) {
  const trimmedLeading = line.replace(/^ {0,3}/, '');
  let count = 0;
  while (count < trimmedLeading.length && trimmedLeading[count] === char) {
    count++;
  }
  if (count < minLength) return false;
  return /^[ \t]*$/.test(trimmedLeading.slice(count));
}

export function splitLinesWithOffsets(text) {
  const lines = [];
  let pos = 0;
  const len = text.length;
  while (pos < len) {
    const nl = text.indexOf('\n', pos);
    if (nl === -1) {
      lines.push({ start: pos, end: len, raw: text.slice(pos), text: text.slice(pos).replace(/\r$/, '') });
      break;
    }
    const raw = text.slice(pos, nl + 1);
    lines.push({ start: pos, end: nl + 1, raw, text: raw.replace(/\r?\n$/, '') });
    pos = nl + 1;
  }
  if (len === 0) {
    lines.push({ start: 0, end: 0, raw: '', text: '' });
  }
  return lines;
}

export function fencedCodeBlockRanges(markdown) {
  if (!markdown) return [];
  const fm = frontMatterRange(markdown);
  const startOffset = fm ? fm.end : 0;
  const lines = splitLinesWithOffsets(markdown);
  const ranges = [];
  let activeFence = null;
  let fenceStart = 0;

  for (const lineInfo of lines) {
    if (lineInfo.end <= startOffset) continue;
    if (activeFence) {
      if (isClosingFence(lineInfo.text, activeFence.char, activeFence.length)) {
        ranges.push({ start: fenceStart, end: lineInfo.end });
        activeFence = null;
      }
    } else {
      const opening = openingFence(lineInfo.text);
      if (opening) {
        activeFence = opening;
        fenceStart = lineInfo.start;
      }
    }
  }
  if (activeFence) {
    ranges.push({ start: fenceStart, end: markdown.length });
  }
  return ranges;
}

export function extractOutline(markdown) {
  if (!markdown) return [];
  const fm = frontMatterRange(markdown);
  const startOffset = fm ? fm.end : 0;
  const lines = splitLinesWithOffsets(markdown);
  const items = [];
  let activeFence = null;

  for (let i = 0; i < lines.length; i++) {
    const lineInfo = lines[i];
    if (lineInfo.end <= startOffset) continue;
    if (activeFence) {
      if (isClosingFence(lineInfo.text, activeFence.char, activeFence.length)) {
        activeFence = null;
      }
      continue;
    }
    const opening = openingFence(lineInfo.text);
    if (opening) {
      activeFence = opening;
      continue;
    }
    const m = HEADING_RE.exec(lineInfo.text);
    if (m) {
      const level = m[1].length;
      const title = m[2].trim();
      if (title) {
        items.push({
          id: `${lineInfo.start}-${level}-${title}`,
          level,
          title,
          line: i + 1,
          start: lineInfo.start,
          end: lineInfo.end,
        });
      }
    }
  }
  return items;
}

export function computeStatistics(markdown) {
  const text = String(markdown || '');
  let cjkCount = 0;
  let nonCJKWords = 0;
  let inNonCJKWord = false;

  for (const ch of text) {
    const cp = ch.codePointAt(0);
    const isCJK =
      (cp >= 0x3400 && cp <= 0x9fff) ||
      (cp >= 0xf900 && cp <= 0xfaff) ||
      (cp >= 0x20000 && cp <= 0x2ebef);
    if (isCJK) {
      cjkCount++;
      if (inNonCJKWord) {
        nonCJKWords++;
        inNonCJKWord = false;
      }
    } else if (/[\p{L}\p{N}]/u.test(ch)) {
      inNonCJKWord = true;
    } else if (inNonCJKWord) {
      nonCJKWords++;
      inNonCJKWord = false;
    }
  }
  if (inNonCJKWord) nonCJKWords++;

  const words = cjkCount + nonCJKWords;
  const lines = Math.max(text.split(/\r?\n/).length, 1);
  const readingMinutes = words === 0 ? 0 : Math.max(1, Math.ceil(words / 240));
  return {
    characters: text.length,
    words,
    lines,
    readingMinutes,
  };
}

export function lineAndColumn(text, location) {
  const safeLoc = Math.min(Math.max(location, 0), text.length);
  const prefix = text.slice(0, safeLoc);
  let line = 1;
  let lastBreak = -1;
  for (let i = 0; i < prefix.length; i++) {
    if (prefix[i] === '\n') {
      line++;
      lastBreak = i;
    }
  }
  const column = lastBreak === -1 ? safeLoc + 1 : safeLoc - lastBreak;
  return { line, column };
}

export function toggleTaskAt(index, markdown, checked) {
  if (index < 0 || !markdown) return markdown;
  const fm = frontMatterRange(markdown);
  const startOffset = fm ? fm.end : 0;
  const lines = splitLinesWithOffsets(markdown);
  let activeFence = null;
  let taskCounter = 0;

  for (const lineInfo of lines) {
    if (lineInfo.end <= startOffset) continue;
    if (activeFence) {
      if (isClosingFence(lineInfo.text, activeFence.char, activeFence.length)) {
        activeFence = null;
      }
      continue;
    }
    const opening = openingFence(lineInfo.text);
    if (opening) {
      activeFence = opening;
      continue;
    }
    const m = TASK_ITEM_RE.exec(lineInfo.text);
    if (m) {
      if (taskCounter === index) {
        const boxPos = lineInfo.start + m[1].length + 1;
        return markdown.slice(0, boxPos) + (checked ? 'x' : ' ') + markdown.slice(boxPos + 1);
      }
      taskCounter++;
    }
  }
  return markdown;
}

export function parseFrontMatter(markdown) {
  const range = frontMatterRange(markdown);
  const fields = { title: '', tags: '', date: '', draft: false, extra: '' };
  if (!range) return fields;
  const block = markdown.slice(range.start, range.end);
  const lines = block.split(/\r?\n/);
  if (lines[0]?.trim() === '---') lines.shift();
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  if (lines.length && lines[lines.length - 1].trim() === '---') lines.pop();

  const extras = [];
  for (const line of lines) {
    const colon = line.indexOf(':');
    if (colon === -1) {
      if (line.trim()) extras.push(line);
      continue;
    }
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    switch (key) {
      case 'title':
        fields.title = value;
        break;
      case 'tags':
        fields.tags = value;
        break;
      case 'date':
        fields.date = value;
        break;
      case 'draft':
        fields.draft = ['true', 'yes', '1'].includes(value.toLowerCase());
        break;
      default:
        extras.push(line);
    }
  }
  fields.extra = extras.join('\n');
  return fields;
}

export function applyFrontMatter(fields, markdown) {
  const lines = [
    '---',
    `title: ${fields.title || ''}`,
    `tags: ${fields.tags || ''}`,
    `date: ${fields.date || ''}`,
    `draft: ${fields.draft ? 'true' : 'false'}`,
  ];
  const extra = String(fields.extra || '').trim();
  if (extra) lines.push(extra);
  lines.push('---');
  const block = lines.join('\n');

  const range = frontMatterRange(markdown);
  if (!range) {
    const trimmedBody = String(markdown || '').replace(/^\r?\n+/, '');
    return trimmedBody ? `${block}\n\n${trimmedBody}` : `${block}\n`;
  }
  const existing = markdown.slice(range.start, range.end);
  const trailing = existing.endsWith('\r\n') ? '\r\n' : existing.endsWith('\n') ? '\n' : '';
  return block + trailing + markdown.slice(range.end);
}

export function plainTextFromMarkdown(markdown) {
  let text = String(markdown || '');
  text = text.replace(FRONT_MATTER_RE, '');
  const replacements = [
    [/^#{1,6}\s+/gm, ''],
    [/^\s{0,3}>\s?/gm, ''],
    [/^\s*[-*+]\s+(?:\[[ xX]\]\s+)?/gm, ''],
    [/^\s*\d+\.\s+/gm, ''],
    [/!\[([^\]]*)\]\([^)]+\)/g, '$1'],
    [/\[([^\]]+)\]\([^)]+\)/g, '$1'],
    [/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2'],
    [/\[\[([^\]]+)\]\]/g, '$1'],
    [/\*\*([^*]+)\*\*/g, '$1'],
    [/__([^_]+)__/g, '$1'],
    [/~~([^~]+)~~/g, '$1'],
    [/`([^`]+)`/g, '$1'],
    [/[*_]+/g, ''],
  ];
  for (const [re, rep] of replacements) {
    text = text.replace(re, rep);
  }
  return text;
}

export function normalizedLinkKey(raw) {
  let cleaned = String(raw || '').trim();
  const hashIdx = cleaned.indexOf('#');
  if (hashIdx !== -1) cleaned = cleaned.slice(0, hashIdx);
  cleaned = cleaned.replace(/\.(md|markdown|mdown|mkd|mkdn)$/i, '');
  return cleaned.toLowerCase();
}

export function extractWikiLinks(markdown) {
  if (!markdown) return [];
  const excluded = [...fencedCodeBlockRanges(markdown)];
  const fm = frontMatterRange(markdown);
  if (fm) excluded.push({ start: fm.start, end: fm.end });

  const inlineCodeRe = /`[^`\n]+`/g;
  let cm;
  while ((cm = inlineCodeRe.exec(markdown)) !== null) {
    excluded.push({ start: cm.index, end: cm.index + cm[0].length });
  }

  const isExcluded = (s, e) => excluded.some((r) => Math.max(r.start, s) < Math.min(r.end, e));
  const lines = splitLinesWithOffsets(markdown);
  const wikiRe = /(?<!\!)\[\[([^\]\r\n|]+)(?:\|([^\]\r\n]+))?\]\]/g;
  const results = [];
  let m;
  while ((m = wikiRe.exec(markdown)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    if (isExcluded(start, end)) continue;
    const target = m[1].trim();
    if (!target) continue;
    const alias = m[2]?.trim() || null;
    const lineIdx = lines.findIndex((l) => start >= l.start && start < l.end);
    const lineNum = lineIdx === -1 ? 1 : lineIdx + 1;
    const snippet = lineIdx === -1 ? m[0] : lines[lineIdx].text.trim();
    results.push({ target, alias, start, end, line: lineNum, lineSnippet: snippet });
  }
  return results;
}

export function fuzzyScore(rawQuery, rawCandidate) {
  const query = String(rawQuery || '').trim().toLowerCase();
  if (!query) return 1;
  const candidate = String(rawCandidate || '').toLowerCase();
  if (!candidate) return null;

  if (candidate === query) return 10000;
  if (candidate.startsWith(query)) return 5000 - candidate.length;
  const subIdx = candidate.indexOf(query);
  if (subIdx !== -1) return 2000 - subIdx * 5 - candidate.length;

  let score = 0;
  let consecutive = 0;
  let searchIdx = 0;
  for (const ch of query) {
    const found = candidate.indexOf(ch, searchIdx);
    if (found === -1) return null;
    if (found === searchIdx) {
      consecutive++;
      score += 15 * consecutive;
    } else {
      consecutive = 0;
      score += 5;
    }
    searchIdx = found + 1;
  }
  return Math.max(score - candidate.length, 1);
}

export function findNearestRange(candidate, text, preferredRatio = 0) {
  const trimmed = String(candidate || '').trim();
  if (!trimmed || !text) return null;
  const lowerText = text.toLowerCase();
  const lowerCand = trimmed.toLowerCase();
  const matches = [];
  let pos = 0;
  while (pos < lowerText.length) {
    const idx = lowerText.indexOf(lowerCand, pos);
    if (idx === -1) break;
    matches.push({ start: idx, end: idx + lowerCand.length });
    pos = idx + Math.max(lowerCand.length, 1);
  }
  if (!matches.length) return null;
  const target = text.length * Math.min(Math.max(preferredRatio, 0), 1);
  return matches.reduce((best, cur) =>
    Math.abs(cur.start - target) < Math.abs(best.start - target) ? cur : best
  );
}
