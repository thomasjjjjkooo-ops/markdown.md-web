export const TXT_CONVERSION_MODE = {
  SMART: 'smart',
  PLAIN: 'plain',
};

const MD_EXT_RE = /\.(md|markdown|mdown|mkd|mkdn)$/i;
const TXT_EXT_RE = /\.(txt|text)$/i;
const TRAILING_SENTENCE_PUNCT = new Set(['.', '。', ',', '，', ';', '；', '!', '！', '?', '？', ':', '：']);
const DIVIDER_CHARS = new Set(['-', '=', '_', '*', '—', '─', '━', '·']);

export function isMarkdownFilename(name) {
  return MD_EXT_RE.test(String(name || '').trim());
}

export function isTxtFilename(name) {
  return TXT_EXT_RE.test(String(name || '').trim());
}

/**
 * Normalizes a filename to a clean Markdown extension:
 * - "notes.txt" -> "notes.md"
 * - "report.v2.TXT" -> "report.v2.md"
 * - "readme.markdown" -> "readme.markdown"
 * - "draft" -> "draft.md"
 * - ".txt" / "" -> "Untitled.md"
 */
export function normalizeMarkdownFilename(rawName) {
  let clean = String(rawName || '')
    .trim()
    .replace(/[/\\:]+/g, '-');

  if (!clean) return 'Untitled.md';

  if (MD_EXT_RE.test(clean)) {
    const stem = clean.replace(MD_EXT_RE, '').trim();
    return stem ? clean : 'Untitled.md';
  }

  if (TXT_EXT_RE.test(clean)) {
    const stem = clean.replace(TXT_EXT_RE, '').trim();
    return stem ? `${stem}.md` : 'Untitled.md';
  }

  return `${clean}.md`;
}

/**
 * Decodes raw bytes from a .txt file with UTF-8 / UTF-16 BOM detection
 * and GB18030 / Big5 / Shift-JIS offline fallbacks.
 */
export function decodeTxtBuffer(bufferLike) {
  const bytes =
    bufferLike instanceof Uint8Array
      ? bufferLike
      : new Uint8Array(bufferLike || new ArrayBuffer(0));

  if (bytes.length === 0) {
    return { text: '', encodingName: 'UTF-8' };
  }

  // UTF-8 BOM
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return {
      text: new TextDecoder('utf-8').decode(bytes.subarray(3)),
      encodingName: 'UTF-8 (BOM)',
    };
  }

  // UTF-16 LE BOM
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return {
      text: new TextDecoder('utf-16le').decode(bytes.subarray(2)),
      encodingName: 'UTF-16 LE',
    };
  }

  // UTF-16 BE BOM
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return {
      text: new TextDecoder('utf-16be').decode(bytes.subarray(2)),
      encodingName: 'UTF-16 BE',
    };
  }

  // Strict UTF-8
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { text, encodingName: 'UTF-8' };
  } catch (_) {}

  // Offline legacy encodings (Chinese GB18030/GBK, Traditional Big5, Japanese Shift-JIS)
  const fallbacks = [
    ['gb18030', 'GB18030'],
    ['big5', 'Big5'],
    ['shift-jis', 'Shift-JIS'],
  ];
  for (const [label, displayName] of fallbacks) {
    try {
      const text = new TextDecoder(label, { fatal: true }).decode(bytes);
      return { text, encodingName: displayName };
    } catch (_) {}
  }

  return {
    text: new TextDecoder('utf-8').decode(bytes),
    encodingName: 'UTF-8',
  };
}

export async function readTxtFile(file) {
  const buf = await file.arrayBuffer();
  const decoded = decodeTxtBuffer(buf);
  return {
    name: file.name,
    suggestedMarkdownName: normalizeMarkdownFilename(file.name),
    ...decoded,
  };
}

function parseFenceDelimiter(line) {
  const trimmed = line.trim();
  const m = trimmed.match(/^(`{3,}|~{3,})/);
  if (!m) return null;
  return { char: m[1][0], length: m[1].length };
}

function setextUnderlineLevel(line) {
  const trimmed = line.trim();
  if (trimmed.length < 3) return null;
  if (/^=+$/.test(trimmed)) return 1;
  if (/^-+$/.test(trimmed)) return 2;
  return null;
}

function isStandaloneDivider(trimmed) {
  if (trimmed.length < 4) return false;
  const first = trimmed[0];
  if (!DIVIDER_CHARS.has(first)) return false;
  for (const ch of trimmed) {
    if (ch !== first && ch !== ' ') return false;
  }
  return true;
}

function isMarkdownSpecialLine(trimmed) {
  if (trimmed.startsWith('#') || trimmed.startsWith('>') || trimmed.startsWith('|')) return true;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return true;
  if (/^(?:[-*+]|\d+\.)\s+/.test(trimmed)) return true;
  return false;
}

function isTitleCandidate(trimmed, maxLength = 60) {
  if (!trimmed || trimmed.length > maxLength) return false;
  if (isMarkdownSpecialLine(trimmed)) return false;
  if (TRAILING_SENTENCE_PUNCT.has(trimmed[trimmed.length - 1])) return false;
  return true;
}

function detectHeadingLevel(trimmed, prevIsBlank, nextIsBlank) {
  if (trimmed.length > 64) return null;
  if (TRAILING_SENTENCE_PUNCT.has(trimmed[trimmed.length - 1])) return null;

  if (/^第[一二三四五六七八九十百千万零两0-9]+[章卷部篇](?:$|[\s　：:\-].*)/.test(trimmed)) {
    return 2;
  }
  if (/^第[一二三四五六七八九十百千万零两0-9]+[节回讲课](?:$|[\s　：:\-].*)/.test(trimmed)) {
    return 3;
  }
  if ((prevIsBlank || nextIsBlank) && trimmed.length <= 48 && /^[一二三四五六七八九十]+[、．.]\s*\S.*/.test(trimmed)) {
    return 2;
  }
  if (/^\d+\.\d+\.\d+\s+\S.*/.test(trimmed)) {
    return 4;
  }
  if (/^\d+\.\d+\s+\S.*/.test(trimmed)) {
    return 3;
  }
  return null;
}

function convertTaskLine(rawLine) {
  const unchecked = rawLine.match(/^([ \t]*)(?:[-*+•·▪●○◦‣⁃]\s*)?(?:\[\s?\]|☐|□)\s+(.+)$/);
  if (unchecked) return `${unchecked[1]}- [ ] ${unchecked[2]}`;
  const checked = rawLine.match(/^([ \t]*)(?:[-*+•·▪●○◦‣⁃]\s*)?(?:\[[xX✓✔]\]|☑|✅|■)\s+(.+)$/);
  if (checked) return `${checked[1]}- [x] ${checked[2]}`;
  return null;
}

function convertUnicodeBulletLine(rawLine) {
  const m = rawLine.match(/^([ \t]*)[•·▪▫●○◦‣⁃※➤➢▸▹►]\s*(.+)$/);
  if (!m) return null;
  const body = m[2].trim();
  return body ? `${m[1]}- ${body}` : null;
}

function convertOrderedListLine(rawLine) {
  const patterns = [
    /^([ \t]*)(\d+)\)\s+(.+)$/,
    /^([ \t]*)(\d+)[）、．]\s*(.+)$/,
    /^([ \t]*)[(（](\d+)[)）]\s*(.+)$/,
  ];
  for (const re of patterns) {
    const m = rawLine.match(re);
    if (m) {
      const body = m[3].trim();
      if (body) return `${m[1]}${m[2]}. ${body}`;
    }
  }
  return null;
}

function trimTrailingSpacesPreservingHardBreak(line) {
  if (line.endsWith('  ')) {
    return line.replace(/[ \t]+$/, '') + '  ';
  }
  return line.replace(/[ \t]+$/, '');
}

function autolinkBareURLs(line) {
  if (!line.includes('http://') && !line.includes('https://')) return line;
  const parts = line.split('`');
  const urlRe = /https?:\/\/[^\s<>()\[\]"`'，。；：！？、）]+/g;

  for (let i = 0; i < parts.length; i += 2) {
    const seg = parts[i];
    parts[i] = seg.replace(urlRe, (match, offset) => {
      if (offset > 0) {
        const prev = seg[offset - 1];
        if (prev === '(' || prev === '<' || prev === '"' || prev === "'") {
          return match;
        }
      }
      let url = match;
      let trailing = '';
      while (url.length > 0 && /[.,;:!?]/.test(url[url.length - 1])) {
        trailing = url[url.length - 1] + trailing;
        url = url.slice(0, -1);
      }
      return url ? `<${url}>${trailing}` : match;
    });
  }
  return parts.join('`');
}

function appendBlockLine(output, line, needsSurroundingBlank = true) {
  if (needsSurroundingBlank && output.length > 0 && output[output.length - 1].trim() !== '') {
    output.push('');
  }
  output.push(line);
  if (needsSurroundingBlank) {
    output.push('');
  }
}

export function convertTxtToMarkdown(rawText, mode = TXT_CONVERSION_MODE.SMART) {
  let normalized = String(rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  if (normalized.startsWith('\uFEFF')) {
    normalized = normalized.slice(1);
  }

  if (!normalized) return '';

  if (mode === TXT_CONVERSION_MODE.PLAIN) {
    return normalized.endsWith('\n') ? normalized : `${normalized}\n`;
  }

  const lines = normalized.split('\n');
  const output = [];
  let inCodeFence = false;
  let activeFenceChar = '`';
  let activeFenceLength = 0;
  let seenFirstContentLine = false;
  let hasH1 = false;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];

    const fence = parseFenceDelimiter(rawLine);
    if (fence) {
      if (!inCodeFence) {
        inCodeFence = true;
        activeFenceChar = fence.char;
        activeFenceLength = fence.length;
      } else if (fence.char === activeFenceChar && fence.length >= activeFenceLength) {
        inCodeFence = false;
      }
      output.push(rawLine);
      seenFirstContentLine = true;
      continue;
    }

    if (inCodeFence) {
      output.push(rawLine);
      continue;
    }

    const trimmed = rawLine.trim();
    if (!trimmed) {
      output.push('');
      continue;
    }

    if (i + 1 < lines.length && isTitleCandidate(trimmed, 60)) {
      const setextLevel = setextUnderlineLevel(lines[i + 1]);
      if (setextLevel) {
        appendBlockLine(output, `${'#'.repeat(setextLevel)} ${trimmed}`, true);
        if (setextLevel === 1) hasH1 = true;
        seenFirstContentLine = true;
        i += 1;
        continue;
      }
    }

    if (isStandaloneDivider(trimmed)) {
      appendBlockLine(output, '---', true);
      seenFirstContentLine = true;
      continue;
    }

    if (/^#{1,6}\s+\S/.test(trimmed)) {
      if (trimmed.startsWith('# ')) hasH1 = true;
      appendBlockLine(output, trimmed, true);
      seenFirstContentLine = true;
      continue;
    }

    if (trimmed.startsWith('|') && trimmed.length > 2) {
      output.push(trimmed);
      seenFirstContentLine = true;
      continue;
    }

    const fullwidthQuote = rawLine.match(/^([ \t]*)＞\s?(.*)$/);
    if (fullwidthQuote) {
      output.push(autolinkBareURLs(`${fullwidthQuote[1]}> ${fullwidthQuote[2]}`));
      seenFirstContentLine = true;
      continue;
    }

    if (trimmed.startsWith('>')) {
      output.push(autolinkBareURLs(rawLine));
      seenFirstContentLine = true;
      continue;
    }

    const taskLine = convertTaskLine(rawLine);
    if (taskLine) {
      output.push(autolinkBareURLs(taskLine));
      seenFirstContentLine = true;
      continue;
    }

    const bulletLine = convertUnicodeBulletLine(rawLine);
    if (bulletLine) {
      output.push(autolinkBareURLs(bulletLine));
      seenFirstContentLine = true;
      continue;
    }

    const orderedLine = convertOrderedListLine(rawLine);
    if (orderedLine) {
      output.push(autolinkBareURLs(orderedLine));
      seenFirstContentLine = true;
      continue;
    }

    if (/^[ \t]*(?:[-*+]|\d+\.)\s+/.test(rawLine)) {
      output.push(autolinkBareURLs(rawLine));
      seenFirstContentLine = true;
      continue;
    }

    const prevIsBlank = i === 0 || lines[i - 1].trim() === '';
    const nextIsBlank = i + 1 >= lines.length || lines[i + 1].trim() === '';

    if (!seenFirstContentLine && !hasH1 && nextIsBlank && isTitleCandidate(trimmed, 60)) {
      appendBlockLine(output, `# ${trimmed}`, true);
      hasH1 = true;
      seenFirstContentLine = true;
      continue;
    }

    const headingLevel = detectHeadingLevel(trimmed, prevIsBlank, nextIsBlank);
    if (headingLevel) {
      appendBlockLine(output, `${'#'.repeat(headingLevel)} ${trimmed}`, true);
      seenFirstContentLine = true;
      continue;
    }

    output.push(autolinkBareURLs(trimTrailingSpacesPreservingHardBreak(rawLine)));
    seenFirstContentLine = true;
  }

  const collapsed = [];
  let blankRun = 0;
  for (const line of output) {
    if (line.trim() === '') {
      blankRun += 1;
      if (blankRun <= 1 && collapsed.length > 0) {
        collapsed.push('');
      }
    } else {
      blankRun = 0;
      collapsed.push(line);
    }
  }

  while (collapsed.length > 0 && collapsed[collapsed.length - 1] === '') {
    collapsed.pop();
  }

  return collapsed.length > 0 ? `${collapsed.join('\n')}\n` : '';
}
