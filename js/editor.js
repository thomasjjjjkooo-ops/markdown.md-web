import {
  frontMatterRange,
  fencedCodeBlockRanges,
  lineAndColumn,
  splitLinesWithOffsets,
} from './markdown-utils.js';
import { escapeHTML } from './renderer.js';
import { t, APP_LANGUAGE } from './i18n.js';
import { IMAGE_FOLDER_MODE } from './themes.js';

const PAIRS = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'" };
const CLOSERS = new Set([')', ']', '}', '"', "'"]);

export function highlightMarkdownSource(text, activeLineNumber = 1, tempHighlight = null) {
  if (!text) return '\n';

  const fm = frontMatterRange(text);
  const fences = fencedCodeBlockRanges(text);
  const lines = splitLinesWithOffsets(text);

  const isInRange = (pos, range) => range && pos >= range.start && pos < range.end;
  const isInFences = (pos) => fences.some((r) => pos >= r.start && pos < r.end);

  const highlightInlineSyntax = (lineText) => {
    // Tokenize line carefully so HTML tags never clash with source characters
    const tokens = [];
    const addMatch = (re, cls) => {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(lineText)) !== null) {
        tokens.push({ start: m.index, end: m.index + m[0].length, cls });
      }
    };

    addMatch(/`[^`\n]+`/g, 'syn-code');
    addMatch(/(?<!\!)\[\[[^\]\r\n]+\]\]/g, 'syn-wikilink');
    addMatch(/!?\[[^\]]+\]\([^)]+\)/g, 'syn-link');
    addMatch(/\*\*[^*\n]+\*\*|__[^_\n]+__/g, 'syn-bold');
    addMatch(/~~[^~\n]+~~/g, 'syn-strike');
    addMatch(/(?<!\*)\*[^*\n]+\*(?!\*)/g, 'syn-italic');

    tokens.sort((a, b) => a.start - b.start || b.end - a.end);
    const chosen = [];
    let lastEnd = 0;
    for (const tok of tokens) {
      if (tok.start >= lastEnd) {
        chosen.push(tok);
        lastEnd = tok.end;
      }
    }

    let out = '';
    let cursor = 0;
    for (const tok of chosen) {
      if (tok.start > cursor) {
        out += escapeHTML(lineText.slice(cursor, tok.start));
      }
      out += `<span class="${tok.cls}">${escapeHTML(lineText.slice(tok.start, tok.end))}</span>`;
      cursor = tok.end;
    }
    if (cursor < lineText.length) {
      out += escapeHTML(lineText.slice(cursor));
    }
    return out;
  };

  let html = '';
  for (let i = 0; i < lines.length; i++) {
    const info = lines[i];
    const lineNum = i + 1;
    const isCurrent = lineNum === activeLineNumber;
    const isLinked =
      tempHighlight &&
      tempHighlight.end > tempHighlight.start &&
      Math.max(info.start, tempHighlight.start) < Math.min(info.end, tempHighlight.end);

    const classes = ['ed-line'];
    if (isCurrent) classes.push('ed-line-active');
    if (isLinked) classes.push('ed-line-linked');

    let inner = '';
    const lineText = info.text;

    if (fm && isInRange(info.start, fm)) {
      inner = `<span class="syn-frontmatter">${escapeHTML(lineText)}</span>`;
    } else if (isInFences(info.start)) {
      inner = `<span class="syn-fenced">${escapeHTML(lineText)}</span>`;
    } else if (/^[ ]{0,3}#{1,6}[ \t]+/.test(lineText)) {
      inner = `<span class="syn-heading">${escapeHTML(lineText)}</span>`;
    } else if (/^[ ]{0,3}>\s?/.test(lineText)) {
      inner = `<span class="syn-quote">${highlightInlineSyntax(lineText)}</span>`;
    } else {
      const taskMatch = /^(\s*[-*+]\s+\[[ xX]\])(.*)$/.exec(lineText);
      const listMatch = !taskMatch ? /^(\s*(?:[-*+]|\d+\.)\s+)(.*)$/.exec(lineText) : null;
      if (taskMatch) {
        inner = `<span class="syn-task">${escapeHTML(taskMatch[1])}</span>${highlightInlineSyntax(taskMatch[2])}`;
      } else if (listMatch) {
        inner = `<span class="syn-list">${escapeHTML(listMatch[1])}</span>${highlightInlineSyntax(listMatch[2])}`;
      } else {
        inner = highlightInlineSyntax(lineText);
      }
    }

    // Preserve empty line height with a zero-width space or newline
    html += `<div class="${classes.join(' ')}">${inner || '&nbsp;'}</div>`;
  }

  return html;
}

export class MarkdownEditorController {
  constructor(elements, callbacks = {}) {
    this.container = elements.container;
    this.gutterEl = elements.gutter;
    this.backdropEl = elements.backdrop;
    this.textarea = elements.textarea;
    this.wikiPopup = elements.wikiPopup;
    this.findBar = elements.findBar;

    this.callbacks = callbacks;
    this.settings = {};
    this.workspaceLinkTargets = [];
    this.documentName = 'Document';
    this.tempHighlightRange = null;
    this.suppressScrollSyncUntil = 0;
    this.isComposing = false;
    this.wikiState = { open: false, items: [], selectedIndex: 0, queryStart: 0, queryEnd: 0 };
    this.findState = { open: false, query: '', replaceText: '', matchCase: false, matches: [], activeIndex: -1 };
    this._activeLine = 1;
    this._lastLineCount = 0;

    this.bindEvents();
  }

  bindEvents() {
    const ta = this.textarea;

    ta.addEventListener('compositionstart', () => {
      this.isComposing = true;
    });
    ta.addEventListener('compositionend', () => {
      this.isComposing = false;
      this.syncVisuals();
      this.emitChange();
    });

    ta.addEventListener('input', () => {
      this.syncVisuals();
      this.emitChange();
      this.emitSelection();
      this.updateWikiCompletion();
      if (this.findState.open) this.refreshFindMatches();
      this.centerCaretIfTypewriter();
    });

    const onSelectEvent = () => {
      this.emitSelection();
      this.updateActiveLineHighlight();
      this.updateWikiCompletion();
      this.centerCaretIfTypewriter();
    };
    ta.addEventListener('keyup', onSelectEvent);
    ta.addEventListener('mouseup', onSelectEvent);
    ta.addEventListener('click', onSelectEvent);
    ta.addEventListener('select', onSelectEvent);

    ta.addEventListener('keydown', (e) => this.handleKeyDown(e));
    ta.addEventListener('paste', (e) => this.handlePaste(e));

    ta.addEventListener('dragover', (e) => {
      if (e.dataTransfer?.types?.includes('Files')) {
        e.preventDefault();
        this.container.classList.add('drag-over');
      }
    });
    ta.addEventListener('dragleave', () => {
      this.container.classList.remove('drag-over');
    });
    ta.addEventListener('drop', (e) => this.handleDrop(e));

    let scrollSyncFrame = null;
    ta.addEventListener(
      'scroll',
      () => {
        this.syncScrollPositions();
        if (Date.now() < this.suppressScrollSyncUntil) return;
        if (scrollSyncFrame) return;
        scrollSyncFrame = requestAnimationFrame(() => {
          scrollSyncFrame = null;
          if (Date.now() < this.suppressScrollSyncUntil) return;
          const visibleLine = this.computeTopVisibleLine();
          this.callbacks.onVisibleLineChange?.(visibleLine, this.getTotalLines());
        });
      },
      { passive: true }
    );

    // Resize observer keeps wrapped highlight lines aligned
    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => {
        this.syncGutterHeights();
        this.syncScrollPositions();
      });
      this._ro.observe(ta);
    }

    // Bind find bar controls if present
    if (this.findBar) {
      this.bindFindBarEvents();
    }
  }

  bindFindBarEvents() {
    const qInput = this.findBar.querySelector('[data-find-query]');
    const rInput = this.findBar.querySelector('[data-find-replace]');
    const caseBtn = this.findBar.querySelector('[data-find-case]');
    const prevBtn = this.findBar.querySelector('[data-find-prev]');
    const nextBtn = this.findBar.querySelector('[data-find-next]');
    const repBtn = this.findBar.querySelector('[data-find-do-replace]');
    const repAllBtn = this.findBar.querySelector('[data-find-do-replace-all]');
    const closeBtn = this.findBar.querySelector('[data-find-close]');

    qInput?.addEventListener('input', () => {
      this.findState.query = qInput.value;
      this.refreshFindMatches(true);
    });
    qInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.jumpFindMatch(e.shiftKey ? -1 : 1);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.closeFindBar();
      }
    });
    rInput?.addEventListener('input', () => {
      this.findState.replaceText = rInput.value;
    });
    rInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.closeFindBar();
      }
    });
    caseBtn?.addEventListener('click', () => {
      this.findState.matchCase = !this.findState.matchCase;
      caseBtn.classList.toggle('active', this.findState.matchCase);
      this.refreshFindMatches(true);
    });
    prevBtn?.addEventListener('click', () => this.jumpFindMatch(-1));
    nextBtn?.addEventListener('click', () => this.jumpFindMatch(1));
    repBtn?.addEventListener('click', () => this.replaceCurrentMatch());
    repAllBtn?.addEventListener('click', () => this.replaceAllMatches());
    closeBtn?.addEventListener('click', () => this.closeFindBar());
  }

  openFindBar() {
    if (!this.findBar) return;
    this.findState.open = true;
    this.findBar.hidden = false;
    const selected = this.getSelectedText();
    const qInput = this.findBar.querySelector('[data-find-query]');
    if (selected && !selected.includes('\n') && selected.length < 80) {
      this.findState.query = selected;
      if (qInput) qInput.value = selected;
    }
    this.refreshFindMatches(true);
    qInput?.focus();
    qInput?.select();
  }

  closeFindBar() {
    if (!this.findBar) return;
    this.findState.open = false;
    this.findBar.hidden = true;
    this.textarea.focus();
  }

  refreshFindMatches(jumpFirst = false) {
    const query = this.findState.query;
    const text = this.textarea.value;
    const matches = [];
    if (query) {
      const hay = this.findState.matchCase ? text : text.toLowerCase();
      const needle = this.findState.matchCase ? query : query.toLowerCase();
      let pos = 0;
      while (pos <= hay.length - needle.length) {
        const idx = hay.indexOf(needle, pos);
        if (idx === -1) break;
        matches.push({ start: idx, end: idx + needle.length });
        pos = idx + Math.max(needle.length, 1);
      }
    }
    this.findState.matches = matches;
    if (!matches.length) {
      this.findState.activeIndex = -1;
    } else if (jumpFirst) {
      const caret = this.textarea.selectionStart;
      const nextIdx = matches.findIndex((m) => m.start >= caret);
      this.findState.activeIndex = nextIdx === -1 ? 0 : nextIdx;
    } else if (this.findState.activeIndex >= matches.length) {
      this.findState.activeIndex = 0;
    }
    this.updateFindCountUI();
  }

  updateFindCountUI() {
    const countEl = this.findBar?.querySelector('[data-find-count]');
    if (!countEl) return;
    const lang = this.settings.appLanguage || APP_LANGUAGE.CHINESE;
    if (!this.findState.query) {
      countEl.textContent = '';
    } else if (!this.findState.matches.length) {
      countEl.textContent = t('noMatches', lang);
    } else {
      countEl.textContent = `${this.findState.activeIndex + 1} / ${this.findState.matches.length}`;
    }
  }

  jumpFindMatch(delta) {
    const matches = this.findState.matches;
    if (!matches.length) return;
    const len = matches.length;
    this.findState.activeIndex =
      this.findState.activeIndex === -1
        ? 0
        : (this.findState.activeIndex + delta + len) % len;
    const m = matches[this.findState.activeIndex];
    this.revealRange(m.start, m.end, false);
    this.updateFindCountUI();
  }

  replaceCurrentMatch() {
    const matches = this.findState.matches;
    if (!matches.length || this.findState.activeIndex < 0) return;
    const m = matches[this.findState.activeIndex];
    const rep = this.findState.replaceText || '';
    this.replaceRange(m.start, m.end, rep, m.start + rep.length, m.start + rep.length);
    this.refreshFindMatches(true);
    if (this.findState.matches.length) {
      const cur = this.findState.matches[this.findState.activeIndex];
      this.revealRange(cur.start, cur.end, false);
    }
  }

  replaceAllMatches() {
    const query = this.findState.query;
    if (!query || !this.findState.matches.length) return;
    const rep = this.findState.replaceText || '';
    const text = this.textarea.value;
    let out = '';
    let last = 0;
    for (const m of this.findState.matches) {
      out += text.slice(last, m.start) + rep;
      last = m.end;
    }
    out += text.slice(last);
    this.replaceRange(0, text.length, out, 0, 0);
    this.refreshFindMatches(false);
  }

  setValue(text, preserveSelection = true) {
    if (this.textarea.value === text) {
      this.syncVisuals();
      return;
    }
    const selStart = this.textarea.selectionStart;
    const selEnd = this.textarea.selectionEnd;
    this.textarea.value = text;
    if (preserveSelection) {
      const maxLen = text.length;
      this.textarea.setSelectionRange(
        Math.min(selStart, maxLen),
        Math.min(selEnd, maxLen)
      );
    } else {
      this.textarea.setSelectionRange(0, 0);
      this.textarea.scrollTop = 0;
    }
    this.syncVisuals();
    this.emitSelection();
  }

  getValue() {
    return this.textarea.value;
  }

  getSelection() {
    return {
      start: this.textarea.selectionStart,
      end: this.textarea.selectionEnd,
    };
  }

  getSelectedText() {
    return this.textarea.value.slice(this.textarea.selectionStart, this.textarea.selectionEnd);
  }

  updateConfig({ settings, workspaceLinkTargets, documentName }) {
    if (settings) this.settings = settings;
    if (workspaceLinkTargets) this.workspaceLinkTargets = workspaceLinkTargets;
    if (documentName != null) this.documentName = documentName;
    this.syncVisuals();
  }

  syncVisuals() {
    const text = this.textarea.value;
    const pos = lineAndColumn(text, this.textarea.selectionStart);
    this._activeLine = pos.line;
    this.backdropEl.innerHTML = highlightMarkdownSource(
      text,
      this._activeLine,
      this.tempHighlightRange
    );
    this.updateLineNumbers(text, this._activeLine);
    this.syncGutterHeights();
    this.syncScrollPositions();
  }

  syncGutterHeights() {
    const edLines = this.backdropEl.children;
    const gutterLines = this.gutterEl.children;
    const count = Math.min(edLines.length, gutterLines.length);
    if (count === 0) return;
    // Batch DOM reads before writes to avoid layout thrashing on large files
    const heights = new Array(count);
    for (let i = 0; i < count; i++) {
      heights[i] = edLines[i].offsetHeight;
    }
    for (let i = 0; i < count; i++) {
      const h = heights[i];
      if (h > 0) {
        const next = `${h}px`;
        if (gutterLines[i].style.height !== next) {
          gutterLines[i].style.height = next;
        }
      }
    }
  }

  updateActiveLineHighlight() {
    const pos = lineAndColumn(this.textarea.value, this.textarea.selectionStart);
    if (pos.line !== this._activeLine) {
      const prevLine = this._activeLine;
      this._activeLine = pos.line;
      const prevEd = this.backdropEl.children[prevLine - 1];
      const nextEd = this.backdropEl.children[pos.line - 1];
      if (prevEd) prevEd.classList.remove('ed-line-active');
      if (nextEd) nextEd.classList.add('ed-line-active');
      const prevGutter = this.gutterEl.children[prevLine - 1];
      const nextGutter = this.gutterEl.children[pos.line - 1];
      if (prevGutter) prevGutter.classList.remove('active');
      if (nextGutter) nextGutter.classList.add('active');
    }
  }

  updateLineNumbers(text, activeLine) {
    const lineCount = Math.max(text.split('\n').length, 1);
    if (lineCount !== this._lastLineCount || this.gutterEl.childElementCount !== lineCount) {
      let html = '';
      for (let i = 1; i <= lineCount; i++) {
        html += `<div class="gutter-line${i === activeLine ? ' active' : ''}">${i}</div>`;
      }
      this.gutterEl.innerHTML = html;
      this._lastLineCount = lineCount;
    } else {
      const prev = this.gutterEl.querySelector('.gutter-line.active');
      if (prev) prev.classList.remove('active');
      const next = this.gutterEl.children[activeLine - 1];
      if (next) next.classList.add('active');
    }
  }

  syncScrollPositions() {
    this.backdropEl.scrollTop = this.textarea.scrollTop;
    this.backdropEl.scrollLeft = this.textarea.scrollLeft;
    this.gutterEl.scrollTop = this.textarea.scrollTop;
  }

  getLineHeightPx() {
    const cs = getComputedStyle(this.textarea);
    const lh = parseFloat(cs.lineHeight);
    if (Number.isFinite(lh) && lh > 0) return lh;
    return (parseFloat(cs.fontSize) || 15) * 1.65;
  }

  getTotalLines() {
    return Math.max(this.backdropEl.children.length || this.textarea.value.split('\n').length, 1);
  }

  getLineMetrics(lineNumber) {
    const children = this.backdropEl.children;
    if (children.length > 0) {
      const idx = Math.min(Math.max(Math.floor(lineNumber) - 1, 0), children.length - 1);
      const el = children[idx];
      if (el && el.offsetHeight > 0) {
        return { top: el.offsetTop, height: el.offsetHeight };
      }
    }
    const lh = this.getLineHeightPx();
    const padTop = parseFloat(getComputedStyle(this.textarea).paddingTop) || 18;
    return { top: (Math.max(lineNumber, 1) - 1) * lh + padTop, height: lh };
  }

  getCaretMetrics(charIndex) {
    const text = this.textarea.value;
    const safeIdx = Math.min(Math.max(charIndex, 0), text.length);
    const pos = lineAndColumn(text, safeIdx);
    const lineMetrics = this.getLineMetrics(pos.line);
    const lh = this.getLineHeightPx();

    // Estimate visual row inside a soft-wrapped logical line
    const lineStart = text.lastIndexOf('\n', safeIdx - 1) + 1;
    const nextBreak = text.indexOf('\n', safeIdx);
    const lineEnd = nextBreak === -1 ? text.length : nextBreak;
    const lineLen = Math.max(lineEnd - lineStart, 1);
    const extraHeight = Math.max(0, lineMetrics.height - lh);
    const intraFrac = extraHeight > 1 ? Math.min(Math.max((safeIdx - lineStart) / lineLen, 0), 1) : 0;

    return {
      line: pos.line,
      top: lineMetrics.top + extraHeight * intraFrac,
      lineTop: lineMetrics.top,
      lineHeight: lineMetrics.height,
      rowHeight: lh,
    };
  }

  computeTopVisibleLine() {
    const ta = this.textarea;
    const children = this.backdropEl.children;
    const count = children.length;
    if (count === 0) {
      const lh = this.getLineHeightPx();
      const padTop = parseFloat(getComputedStyle(ta).paddingTop) || 18;
      return 1 + Math.max(0, ta.scrollTop - padTop + 10) / lh;
    }

    const maxScroll = Math.max(ta.scrollHeight - ta.clientHeight, 0);
    if (ta.scrollTop <= 1) return 1;
    if (maxScroll > 0 && ta.scrollTop >= maxScroll - 1) return count + 1;

    // Binary search over actual wrapped .ed-line offsetTop/offsetHeight (O(log N))
    const probeY = ta.scrollTop + 14;
    let lo = 0;
    let hi = count - 1;
    let matchIdx = 0;

    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const el = children[mid];
      const top = el.offsetTop;
      const bottom = top + Math.max(el.offsetHeight, 1);
      if (probeY < top) {
        hi = mid - 1;
      } else if (probeY >= bottom) {
        matchIdx = mid;
        lo = mid + 1;
      } else {
        matchIdx = mid;
        break;
      }
    }

    const el = children[matchIdx];
    const h = Math.max(el.offsetHeight, 1);
    const frac = Math.min(Math.max((probeY - el.offsetTop) / h, 0), 0.99);
    return matchIdx + 1 + frac;
  }

  scrollToLine(line) {
    if (!Number.isFinite(line) || line < 1) return;
    const ta = this.textarea;
    const maxScroll = Math.max(ta.scrollHeight - ta.clientHeight, 0);
    const totalLines = this.getTotalLines();

    let targetY;
    if (line <= 1.01) {
      targetY = 0;
    } else if (line >= totalLines + 0.95) {
      targetY = maxScroll;
    } else {
      const wholeLine = Math.min(Math.max(Math.floor(line), 1), totalLines);
      const frac = Math.min(Math.max(line - wholeLine, 0), 1);
      const metrics = this.getLineMetrics(wholeLine);
      targetY = Math.min(Math.max(metrics.top + metrics.height * frac - 14, 0), maxScroll);
    }

    this.suppressScrollSyncUntil = Date.now() + 260;
    ta.scrollTop = targetY;
    this.syncScrollPositions();
  }

  scrollToCaretPosition(charIndex, { anchorRatio = 0.35, syncPreview = true } = {}) {
    const ta = this.textarea;
    const maxScroll = Math.max(ta.scrollHeight - ta.clientHeight, 0);
    const caret = this.getCaretMetrics(charIndex);
    const ratio = this.settings.typewriterScrollingEnabled ? 0.5 : anchorRatio;
    const targetY = Math.min(
      Math.max(caret.top - ta.clientHeight * ratio + caret.rowHeight * 0.5, 0),
      maxScroll
    );

    this.suppressScrollSyncUntil = Date.now() + 280;
    ta.scrollTop = targetY;
    this.syncScrollPositions();

    // Re-assert on next frame in case the browser queued a native scroll after focus/execCommand
    requestAnimationFrame(() => {
      this.suppressScrollSyncUntil = Date.now() + 200;
      ta.scrollTop = targetY;
      this.syncScrollPositions();
      if (syncPreview) {
        this.callbacks.onVisibleLineChange?.(this.computeTopVisibleLine(), this.getTotalLines(), { force: true });
      }
    });

    if (syncPreview) {
      this.callbacks.onVisibleLineChange?.(this.computeTopVisibleLine(), this.getTotalLines(), { force: true });
    }
    return targetY;
  }

  revealRange(start, end = start, shouldFocus = true) {
    const len = this.textarea.value.length;
    const s = Math.min(Math.max(start, 0), len);
    const e = Math.min(Math.max(end, s), len);
    if (shouldFocus) this.textarea.focus({ preventScroll: true });
    this.textarea.setSelectionRange(s, e);
    this.syncVisuals();
    this.scrollToCaretPosition(s, { anchorRatio: 0.32, syncPreview: true });
    this.emitSelection();
  }

  centerCaretIfTypewriter() {
    if (!this.settings.typewriterScrollingEnabled) return;
    this.scrollToCaretPosition(this.textarea.selectionStart, { anchorRatio: 0.5, syncPreview: false });
  }

  setTemporaryHighlight(range) {
    this.tempHighlightRange = range;
    this.syncVisuals();
  }

  clearTemporaryHighlight() {
    if (!this.tempHighlightRange) return;
    this.tempHighlightRange = null;
    this.syncVisuals();
  }

  replaceRange(start, end, replacement, newSelStart, newSelEnd = newSelStart) {
    const ta = this.textarea;
    const prevScrollTop = ta.scrollTop;
    const beforeMetrics = this.getCaretMetrics(start);
    const viewTop = prevScrollTop + 20;
    const viewBottom = prevScrollTop + ta.clientHeight - 28;
    const wasOutOfView = beforeMetrics.top < viewTop || beforeMetrics.top + beforeMetrics.rowHeight > viewBottom;

    ta.focus({ preventScroll: true });
    ta.setSelectionRange(start, end);
    // Try execCommand('insertText') first to preserve native browser Undo/Redo stack!
    let inserted = false;
    try {
      inserted = document.execCommand('insertText', false, replacement);
    } catch (_) {
      inserted = false;
    }
    if (!inserted) {
      const val = ta.value;
      ta.value = val.slice(0, start) + replacement + val.slice(end);
    }
    ta.setSelectionRange(newSelStart, newSelEnd);
    this.syncVisuals();

    const afterMetrics = this.getCaretMetrics(newSelStart);
    const nowOutOfView =
      afterMetrics.top < prevScrollTop + 20 ||
      afterMetrics.top + afterMetrics.rowHeight > prevScrollTop + ta.clientHeight - 28;

    if (wasOutOfView || nowOutOfView || this.settings.typewriterScrollingEnabled) {
      this.scrollToCaretPosition(newSelStart, { anchorRatio: 0.35, syncPreview: true });
    } else {
      // Keep exact scroll position without unwanted browser jump after execCommand
      this.suppressScrollSyncUntil = Date.now() + 200;
      ta.scrollTop = prevScrollTop;
      this.syncScrollPositions();
      requestAnimationFrame(() => {
        ta.scrollTop = prevScrollTop;
        this.syncScrollPositions();
      });
    }

    this.emitChange();
    this.emitSelection();
  }

  emitChange() {
    this.callbacks.onTextChange?.(this.textarea.value);
  }

  emitSelection() {
    const start = this.textarea.selectionStart;
    const end = this.textarea.selectionEnd;
    const pos = lineAndColumn(this.textarea.value, start);
    this.callbacks.onSelectionChange?.({
      line: pos.line,
      column: pos.column,
      cursorLocation: start,
      selectedLength: end - start,
      start,
      end,
    });
  }

  handleKeyDown(e) {
    if (this.isComposing || e.isComposing) return;

    // WikiLink autocomplete navigation
    if (this.wikiState.open) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.moveWikiSelection(1);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        this.moveWikiSelection(-1);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        this.confirmWikiSelection();
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        this.closeWikiCompletion();
        return;
      }
    }

    if (e.metaKey || e.ctrlKey || e.altKey) return;

    // Tab / Shift-Tab indent & outdent
    if (e.key === 'Tab') {
      e.preventDefault();
      this.adjustIndent(e.shiftKey);
      return;
    }

    // Enter -> list auto-continuation
    if (e.key === 'Enter') {
      if (this.tryContinueList()) {
        e.preventDefault();
        return;
      }
    }

    // Auto-pair brackets & quotes + skip-over closer
    const ch = e.key;
    if (ch.length === 1) {
      const start = this.textarea.selectionStart;
      const end = this.textarea.selectionEnd;
      const val = this.textarea.value;

      if (CLOSERS.has(ch) && start === end && val[start] === ch) {
        e.preventDefault();
        this.textarea.setSelectionRange(start + 1, start + 1);
        this.emitSelection();
        return;
      }

      if (PAIRS[ch]) {
        // Avoid auto-pairing quotes right after alphanumeric characters (e.g. don't)
        if ((ch === "'" || ch === '"') && start === end && start > 0 && /[\p{L}\p{N}]/u.test(val[start - 1])) {
          return;
        }
        e.preventDefault();
        const selected = val.slice(start, end);
        const replacement = ch + selected + PAIRS[ch];
        this.replaceRange(start, end, replacement, start + 1, start + 1 + selected.length);
      }
    }
  }

  tryContinueList() {
    const start = this.textarea.selectionStart;
    const end = this.textarea.selectionEnd;
    if (start !== end) return false;
    const text = this.textarea.value;
    const lineStart = text.lastIndexOf('\n', start - 1) + 1;
    const nextBreak = text.indexOf('\n', start);
    const lineEnd = nextBreak === -1 ? text.length : nextBreak;
    const line = text.slice(lineStart, lineEnd);
    if (!line) return false;

    const patterns = [
      { type: 'task', re: /^(\s*[-*+]\s+\[[ xX]\]\s+)(.*)$/ },
      { type: 'bullet', re: /^(\s*[-*+]\s+)(.*)$/ },
      { type: 'ordered', re: /^(\s*)(\d+)\.\s+(.*)$/ },
    ];

    for (const p of patterns) {
      const m = p.re.exec(line);
      if (!m) continue;
      let prefix;
      let contentStartOffset;
      let content;
      if (p.type === 'ordered') {
        prefix = `${m[1]}${parseInt(m[2], 10) + 1}. `;
        contentStartOffset = m[1].length + m[2].length + 2;
        content = m[3];
      } else {
        prefix = p.type === 'task' ? m[1].replace(/\[[ xX]\]/, '[ ]') : m[1];
        contentStartOffset = m[1].length;
        content = m[2];
      }
      if (start < lineStart + contentStartOffset) return false;

      if (content.trim().length === 0) {
        // Empty list item -> remove list marker
        this.replaceRange(lineStart, lineEnd, '', lineStart, lineStart);
      } else {
        const insertion = `\n${prefix}`;
        this.replaceRange(start, end, insertion, start + insertion.length, start + insertion.length);
      }
      return true;
    }
    return false;
  }

  adjustIndent(outdent) {
    const text = this.textarea.value;
    const selStart = this.textarea.selectionStart;
    const selEnd = this.textarea.selectionEnd;
    const lineStart = text.lastIndexOf('\n', selStart - 1) + 1;
    const nextBreak = text.indexOf('\n', selEnd);
    const lineEnd = nextBreak === -1 ? text.length : nextBreak;
    const block = text.slice(lineStart, lineEnd);
    const lines = block.split('\n');

    const updated = lines
      .map((line) => {
        if (outdent) {
          if (line.startsWith('    ')) return line.slice(4);
          if (line.startsWith('\t')) return line.slice(1);
          if (line.startsWith('  ')) return line.slice(2);
          return line;
        }
        return line.length === 0 && lines.length > 1 ? line : '    ' + line;
      })
      .join('\n');

    this.replaceRange(lineStart, lineEnd, updated, lineStart, lineStart + updated.length);
  }

  async handlePaste(e) {
    const dt = e.clipboardData;
    if (!dt) return;

    // 1. Check for pasted images
    const imageItems = Array.from(dt.items || []).filter((item) => item.type.startsWith('image/'));
    if (imageItems.length > 0) {
      e.preventDefault();
      for (const item of imageItems) {
        const blob = item.getAsFile();
        if (blob) await this.insertImageBlob(blob);
      }
      return;
    }

    // 2. Smart URL paste over non-empty selection
    const start = this.textarea.selectionStart;
    const end = this.textarea.selectionEnd;
    if (end > start) {
      const pastedText = (dt.getData('text/plain') || '').trim();
      if (/^https?:\/\/\S+$/i.test(pastedText)) {
        e.preventDefault();
        const selected = this.textarea.value.slice(start, end);
        const md = `[${selected}](${pastedText})`;
        this.replaceRange(start, end, md, start + md.length, start + md.length);
      }
    }
  }

  async handleDrop(e) {
    this.container.classList.remove('drag-over');
    const files = Array.from(e.dataTransfer?.files || []);
    if (!files.length) return;

    const imageFiles = files.filter((f) => f.type.startsWith('image/'));
    const mdFiles = files.filter((f) => /\.(md|markdown|mdown|mkd|mkdn|txt|text)$/i.test(f.name));

    if (imageFiles.length > 0) {
      e.preventDefault();
      for (const img of imageFiles) {
        await this.insertImageBlob(img);
      }
    } else if (mdFiles.length > 0) {
      e.preventDefault();
      this.callbacks.onDropMarkdownFiles?.(mdFiles);
    }
  }

  async insertImageBlob(blob) {
    if (!this.callbacks.onSaveImageAsset) return;
    let finalBlob = blob;
    let ext = (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg');

    if (this.settings.compressPastedImages) {
      const compressed = await compressImageBlob(blob, 1600, 0.82);
      if (compressed) {
        finalBlob = compressed.blob;
        ext = compressed.ext;
      }
    }

    const folder =
      this.settings.imageAssetFolderMode === IMAGE_FOLDER_MODE.PER_DOCUMENT && this.documentName
        ? `Assets/${this.documentName.replace(/[/:\\]/g, '-')}`
        : 'Assets';
    const stem = `image-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const filename = `${stem}.${ext}`;

    const saved = await this.callbacks.onSaveImageAsset(finalBlob, filename, folder);
    if (!saved) return;

    const snippet = `![${stem}](${encodeURI(saved.relativePath)})`;
    const start = this.textarea.selectionStart;
    const end = this.textarea.selectionEnd;
    this.replaceRange(start, end, snippet, start + snippet.length, start + snippet.length);
  }

  applyFormatting(actionId) {
    const lang = this.settings.appLanguage || APP_LANGUAGE.CHINESE;
    switch (actionId) {
      case 'heading1':
        this.applyHeading(1);
        break;
      case 'heading2':
        this.applyHeading(2);
        break;
      case 'heading3':
        this.applyHeading(3);
        break;
      case 'bold':
        this.wrapSelection('**', '**', t('placeholderText', lang));
        break;
      case 'italic':
        this.wrapSelection('*', '*', t('placeholderText', lang));
        break;
      case 'strikethrough':
        this.wrapSelection('~~', '~~', t('placeholderText', lang));
        break;
      case 'inlineCode':
        this.wrapSelection('`', '`', 'code');
        break;
      case 'link':
        this.applyLink(lang);
        break;
      case 'quote':
        this.applyLinePrefix('> ');
        break;
      case 'unorderedList':
        this.applyLinePrefix('- ');
        break;
      case 'orderedList':
        this.applyOrderedList();
        break;
      case 'taskList':
        this.applyLinePrefix('- [ ] ');
        break;
      case 'codeBlock':
        this.applyCodeBlock();
        break;
      case 'table':
        this.insertBlock(
          `| ${t('tableHeader', lang)} | ${t('tableContent', lang)} |\n| --- | --- |\n| ${t('tableItem', lang)} | ${t('tableDescription', lang)} |`
        );
        break;
      case 'divider':
        this.insertBlock('---');
        break;
    }
  }

  wrapSelection(prefix, suffix, placeholder) {
    const start = this.textarea.selectionStart;
    const end = this.textarea.selectionEnd;
    const val = this.textarea.value;
    const selected = val.slice(start, end);

    // Toggle off if already wrapped
    if (
      start >= prefix.length &&
      val.slice(start - prefix.length, start) === prefix &&
      val.slice(end, end + suffix.length) === suffix
    ) {
      this.replaceRange(
        start - prefix.length,
        end + suffix.length,
        selected,
        start - prefix.length,
        start - prefix.length + selected.length
      );
      return;
    }

    const inner = selected || placeholder;
    const replacement = prefix + inner + suffix;
    this.replaceRange(
      start,
      end,
      replacement,
      start + prefix.length,
      start + prefix.length + inner.length
    );
  }

  applyHeading(level) {
    const text = this.textarea.value;
    const selStart = this.textarea.selectionStart;
    const selEnd = this.textarea.selectionEnd;
    const lineStart = text.lastIndexOf('\n', selStart - 1) + 1;
    const nextBreak = text.indexOf('\n', selEnd);
    const lineEnd = nextBreak === -1 ? text.length : nextBreak;
    const line = text.slice(lineStart, lineEnd);
    const prefix = '#'.repeat(level) + ' ';
    const stripped = line.replace(/^#{1,6}\s+/, '');
    const replacement = line.startsWith(prefix) ? stripped : prefix + stripped;
    this.replaceRange(lineStart, lineEnd, replacement, lineStart + replacement.length);
  }

  applyLinePrefix(prefix) {
    const text = this.textarea.value;
    const selStart = this.textarea.selectionStart;
    const selEnd = this.textarea.selectionEnd;
    const lineStart = text.lastIndexOf('\n', selStart - 1) + 1;
    const nextBreak = text.indexOf('\n', selEnd);
    const lineEnd = nextBreak === -1 ? text.length : nextBreak;
    const lines = text.slice(lineStart, lineEnd).split('\n');
    const allHave = lines.every((l) => l.startsWith(prefix));
    const replacement = lines
      .map((l) => (allHave ? l.slice(prefix.length) : prefix + l))
      .join('\n');
    this.replaceRange(lineStart, lineEnd, replacement, lineStart, lineStart + replacement.length);
  }

  applyOrderedList() {
    const text = this.textarea.value;
    const selStart = this.textarea.selectionStart;
    const selEnd = this.textarea.selectionEnd;
    const lineStart = text.lastIndexOf('\n', selStart - 1) + 1;
    const nextBreak = text.indexOf('\n', selEnd);
    const lineEnd = nextBreak === -1 ? text.length : nextBreak;
    const lines = text.slice(lineStart, lineEnd).split('\n');
    const replacement = lines
      .map((l, idx) => `${idx + 1}. ${l.replace(/^\d+\.\s+/, '')}`)
      .join('\n');
    this.replaceRange(lineStart, lineEnd, replacement, lineStart, lineStart + replacement.length);
  }

  applyLink(lang) {
    const start = this.textarea.selectionStart;
    const end = this.textarea.selectionEnd;
    const selected = this.textarea.value.slice(start, end) || t('linkText', lang);
    const urlPlaceholder = 'https://';
    const replacement = `[${selected}](${urlPlaceholder})`;
    const urlStart = start + selected.length + 3;
    this.replaceRange(start, end, replacement, urlStart, urlStart + urlPlaceholder.length);
  }

  applyCodeBlock() {
    const start = this.textarea.selectionStart;
    const end = this.textarea.selectionEnd;
    const selected = this.textarea.value.slice(start, end);
    const block = selected ? `\`\`\`\n${selected}\n\`\`\`` : `\`\`\`\n\n\`\`\``;
    const caret = start + 4;
    this.replaceRange(start, end, block, caret, caret + selected.length);
  }

  insertBlock(block) {
    const start = this.textarea.selectionStart;
    const end = this.textarea.selectionEnd;
    const val = this.textarea.value;
    const needLead = start > 0 && !val.slice(0, start).endsWith('\n\n');
    const needTrail = end < val.length && !val.slice(end).startsWith('\n\n');
    const snippet = `${needLead ? '\n\n' : ''}${block}${needTrail ? '\n\n' : ''}`;
    this.replaceRange(start, end, snippet, start + snippet.length);
  }

  // --- WikiLink [[...]] Autocomplete ---

  updateWikiCompletion() {
    if (!this.wikiPopup || !this.workspaceLinkTargets.length) {
      this.closeWikiCompletion();
      return;
    }
    const start = this.textarea.selectionStart;
    const end = this.textarea.selectionEnd;
    if (start !== end || start < 2) {
      this.closeWikiCompletion();
      return;
    }
    const text = this.textarea.value;
    const lineStart = text.lastIndexOf('\n', start - 1) + 1;
    const prefix = text.slice(lineStart, start);
    const openIdx = prefix.lastIndexOf('[[');
    if (openIdx === -1) {
      this.closeWikiCompletion();
      return;
    }
    const afterOpen = prefix.slice(openIdx + 2);
    if (afterOpen.includes(']]') || afterOpen.includes('|') || afterOpen.includes('\n')) {
      this.closeWikiCompletion();
      return;
    }

    const q = afterOpen.toLowerCase();
    const matches = this.workspaceLinkTargets
      .filter((tName) => !q || tName.toLowerCase().includes(q))
      .slice(0, 8);
    if (!matches.length) {
      this.closeWikiCompletion();
      return;
    }

    this.wikiState = {
      open: true,
      items: matches,
      selectedIndex: 0,
      queryStart: lineStart + openIdx + 2,
      queryEnd: start,
    };
    this.renderWikiPopup();
  }

  renderWikiPopup() {
    if (!this.wikiPopup || !this.wikiState.open) return;
    const pos = lineAndColumn(this.textarea.value, this.textarea.selectionStart);
    const lh = this.getLineHeightPx();
    const padTop = parseFloat(getComputedStyle(this.textarea).paddingTop) || 18;
    const top = Math.max(
      12,
      Math.min(
        this.container.clientHeight - 160,
        (pos.line) * lh + padTop - this.textarea.scrollTop + 6
      )
    );
    this.wikiPopup.style.top = `${top}px`;
    this.wikiPopup.style.left = `56px`;
    this.wikiPopup.hidden = false;

    this.wikiPopup.innerHTML = this.wikiState.items
      .map(
        (item, idx) =>
          `<button type="button" class="wiki-item${idx === this.wikiState.selectedIndex ? ' selected' : ''}" data-wiki-idx="${idx}">[[${escapeHTML(item)}]]</button>`
      )
      .join('');

    this.wikiPopup.querySelectorAll('[data-wiki-idx]').forEach((btn) => {
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        this.wikiState.selectedIndex = Number(btn.dataset.wikiIdx);
        this.confirmWikiSelection();
      });
    });
  }

  moveWikiSelection(delta) {
    const len = this.wikiState.items.length;
    if (!len) return;
    this.wikiState.selectedIndex = (this.wikiState.selectedIndex + delta + len) % len;
    this.renderWikiPopup();
  }

  confirmWikiSelection() {
    if (!this.wikiState.open) return;
    const target = this.wikiState.items[this.wikiState.selectedIndex];
    if (!target) return;
    const val = this.textarea.value;
    const hasCloser = val.slice(this.wikiState.queryEnd, this.wikiState.queryEnd + 2) === ']]';
    const replacement = hasCloser ? target : `${target}]]`;
    const newCaret = this.wikiState.queryStart + target.length + 2;
    this.replaceRange(this.wikiState.queryStart, this.wikiState.queryEnd, replacement, newCaret);
    this.closeWikiCompletion();
  }

  closeWikiCompletion() {
    this.wikiState.open = false;
    if (this.wikiPopup) this.wikiPopup.hidden = true;
  }
}

async function compressImageBlob(blob, maxWidth = 1600, quality = 0.82) {
  try {
    const bitmap = await createImageBitmap(blob);
    let { width, height } = bitmap;
    if (width > maxWidth) {
      height = Math.max(1, Math.round((height * maxWidth) / width));
      width = maxWidth;
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0, width, height);
    const outBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    bitmap.close?.();
    if (!outBlob) return null;
    return { blob: outBlob, ext: 'jpg' };
  } catch (_) {
    return null;
  }
}
