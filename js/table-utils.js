import { splitLinesWithOffsets } from './markdown-utils.js';
import { t, APP_LANGUAGE } from './i18n.js';

export const TABLE_ALIGNMENTS = ['left', 'center', 'right'];

export function nextAlignment(align) {
  const idx = TABLE_ALIGNMENTS.indexOf(align);
  return TABLE_ALIGNMENTS[(idx + 1) % TABLE_ALIGNMENTS.length];
}

export function displayWidth(str) {
  let width = 0;
  for (const ch of String(str || '')) {
    const v = ch.codePointAt(0);
    if (
      (v >= 0x1100 && v <= 0x115f) ||
      (v >= 0x2e80 && v <= 0xa4cf) ||
      (v >= 0xac00 && v <= 0xd7a3) ||
      (v >= 0xf900 && v <= 0xfaff) ||
      (v >= 0xfe10 && v <= 0xfe6f) ||
      (v >= 0xff00 && v <= 0xff60) ||
      (v >= 0x20000 && v <= 0x2fffd)
    ) {
      width += 2;
    } else {
      width += 1;
    }
  }
  return width;
}

function escapeCell(raw) {
  return String(raw || '')
    .replace(/\r?\n/g, ' ')
    .trim()
    .replace(/(?<!\\)\|/g, '\\|');
}

function separatorFor(alignment, width) {
  const dashes = Math.max(width, 3);
  if (alignment === 'center') return ':' + '-'.repeat(Math.max(dashes - 2, 1)) + ':';
  if (alignment === 'right') return '-'.repeat(Math.max(dashes - 1, 2)) + ':';
  return '-'.repeat(dashes);
}

export function createDefaultTable(lang = APP_LANGUAGE.CHINESE) {
  return {
    headers: [t('tableHeader', lang), t('tableContent', lang)],
    alignments: ['left', 'left'],
    rows: [
      [t('tableItem', lang), t('tableDescription', lang)],
      ['', ''],
    ],
  };
}

export function formatTableModel(model) {
  const cols = Math.max(model.headers.length, 1);
  const headers = Array.from({ length: cols }, (_, i) => escapeCell(model.headers[i] || ''));
  const alignments = Array.from({ length: cols }, (_, i) => model.alignments[i] || 'left');
  const rows = (model.rows || []).map((row) =>
    Array.from({ length: cols }, (_, i) => escapeCell(row[i] || ''))
  );

  const widths = headers.map((h) => Math.max(3, displayWidth(h)));
  for (const row of rows) {
    for (let c = 0; c < cols; c++) {
      widths[c] = Math.max(widths[c], displayWidth(row[c]));
    }
  }

  const formatRow = (cells) => {
    const padded = cells.map((cell, c) => {
      const pad = Math.max(0, widths[c] - displayWidth(cell));
      if (alignments[c] === 'right') return ' '.repeat(pad) + cell;
      if (alignments[c] === 'center') {
        const left = Math.floor(pad / 2);
        return ' '.repeat(left) + cell + ' '.repeat(pad - left);
      }
      return cell + ' '.repeat(pad);
    });
    return '| ' + padded.join(' | ') + ' |';
  };

  const headerLine = formatRow(headers);
  const sepLine = '| ' + alignments.map((a, c) => separatorFor(a, widths[c])).join(' | ') + ' |';
  const bodyLines = rows.map(formatRow);

  return [headerLine, sepLine, ...bodyLines].join('\n');
}

function isPotentialTableLine(line) {
  const trimmed = line.trim();
  return trimmed.length > 0 && trimmed.includes('|');
}

function parseRowCells(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) trimmed = trimmed.slice(0, -1);

  const cells = [];
  let current = '';
  let escaped = false;
  for (const ch of trimmed) {
    if (escaped) {
      if (ch === '|') current += '|';
      else current += '\\' + ch;
      escaped = false;
    } else if (ch === '\\') {
      escaped = true;
    } else if (ch === '|') {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (escaped) current += '\\';
  cells.push(current.trim());
  return cells;
}

function parseAlignmentRow(line) {
  const cells = parseRowCells(line);
  if (!cells.length) return null;
  const alignments = [];
  for (const rawCell of cells) {
    const cell = rawCell.trim();
    if (!/^:?-{1,}:?$/.test(cell)) return null;
    const starts = cell.startsWith(':');
    const ends = cell.endsWith(':');
    if (starts && ends) alignments.push('center');
    else if (ends) alignments.push('right');
    else alignments.push('left');
  }
  return alignments;
}

export function findTableAt(location, markdown) {
  if (!markdown) return null;
  const lines = splitLinesWithOffsets(markdown);
  const safeLoc = Math.min(Math.max(location, 0), Math.max(markdown.length - 1, 0));
  const targetIndex = lines.findIndex((l) => safeLoc >= l.start && safeLoc <= l.end);
  if (targetIndex === -1) return null;
  if (!isPotentialTableLine(lines[targetIndex].text)) return null;

  let start = targetIndex;
  while (start > 0 && isPotentialTableLine(lines[start - 1].text)) start--;
  let end = targetIndex;
  while (end + 1 < lines.length && isPotentialTableLine(lines[end + 1].text)) end++;

  if (end - start < 1) return null;
  const alignments = parseAlignmentRow(lines[start + 1].text);
  if (!alignments) return null;

  const headers = parseRowCells(lines[start].text);
  if (!headers.length || headers.length !== alignments.length) return null;

  const colCount = headers.length;
  const rows = [];
  for (let i = start + 2; i <= end; i++) {
    const cells = parseRowCells(lines[i].text);
    while (cells.length < colCount) cells.push('');
    rows.push(cells.slice(0, colCount));
  }

  const startOffset = lines[start].start;
  const lastLine = lines[end];
  const endOffset = lastLine.start + lastLine.text.length;

  return {
    start: startOffset,
    end: endOffset,
    model: { headers, alignments, rows },
  };
}

export function formatTableAt(location, markdown) {
  const located = findTableAt(location, markdown);
  if (!located) return null;
  const formatted = formatTableModel(located.model);
  const updatedMarkdown = markdown.slice(0, located.start) + formatted + markdown.slice(located.end);
  return {
    updatedMarkdown,
    start: located.start,
    end: located.start + formatted.length,
  };
}
