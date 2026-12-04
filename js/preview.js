import { renderMarkdown } from './renderer.js';
import { plainTextFromMarkdown } from './markdown-utils.js';
import { resolveAppearanceTokens, scopeCustomCSSForLivePreview } from './themes.js';

export class MarkdownPreviewController {
  constructor(elements, callbacks = {}) {
    this.scroller = elements.scroller;
    this.bodyEl = elements.body;
    this.hljsLinkEl = elements.hljsLink;
    this.presetStyleEl = elements.presetStyle;
    this.customStyleEl = elements.customStyle;
    this.lightboxRoot = elements.lightboxRoot;

    this.callbacks = callbacks;
    this.plainText = '';
    this.totalLines = 1;
    this.suppressScrollSyncUntil = 0;
    this._renderTimer = null;
    this._mermaidRenderSeq = 0;
    this._selectionTimer = null;
    this._lastMarkdown = null;
    this._lastSettingsKey = null;
    this._pendingSyncLineGetter = null;

    this.bindEvents();
  }

  bindEvents() {
    // Task checkboxes toggle
    this.bodyEl.addEventListener('change', (e) => {
      const cb = e.target.closest('.task-checkbox');
      if (!cb) return;
      const idx = Number(cb.dataset.taskIndex);
      if (Number.isFinite(idx)) {
        this.callbacks.onTaskToggle?.(idx, cb.checked);
      }
    });

    // Click handler for WikiLinks, fragment links, external links, and Image Lightbox
    this.bodyEl.addEventListener('click', (e) => {
      const link = e.target.closest('a');
      if (link) {
        if (link.classList.contains('wikilink') || link.dataset.wikilink) {
          e.preventDefault();
          const target = link.dataset.wikilink;
          if (target) this.callbacks.onWikiLinkClick?.(target);
          return;
        }
        const href = link.getAttribute('href') || '';
        if (href.startsWith('#')) {
          e.preventDefault();
          const targetEl = this.bodyEl.querySelector(CSS.escape ? `#${CSS.escape(href.slice(1))}` : href);
          targetEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
        if (/^https?:\/\//i.test(href) || /^mailto:/i.test(href)) {
          e.preventDefault();
          window.open(href, '_blank', 'noopener,noreferrer');
          return;
        }
      }

      const img = e.target.closest('img');
      if (img) {
        e.preventDefault();
        this.openLightbox(img);
      }
    });

    // Bidirectional scroll sync
    let scrollFrame = null;
    this.scroller.addEventListener(
      'scroll',
      () => {
        if (Date.now() < this.suppressScrollSyncUntil) return;
        if (scrollFrame) return;
        scrollFrame = requestAnimationFrame(() => {
          scrollFrame = null;
          if (Date.now() < this.suppressScrollSyncUntil) return;
          const line = this.computeTopSourceLine(this.totalLines);
          if (line != null) this.callbacks.onScrollLineChange?.(line);
        });
      },
      { passive: true }
    );

    // Linked selection from preview -> editor
    document.addEventListener('selectionchange', () => {
      clearTimeout(this._selectionTimer);
      this._selectionTimer = setTimeout(() => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || !sel.rangeCount) return;
        const range = sel.getRangeAt(0);
        if (!this.bodyEl.contains(range.commonAncestorContainer)) return;
        const text = sel.toString().trim();
        if (!text) return;
        const rect = range.getBoundingClientRect();
        const scrollerRect = this.scroller.getBoundingClientRect();
        const scrollOffset = rect.top - scrollerRect.top + this.scroller.scrollTop;
        const ratio = Math.max(0, Math.min(1, scrollOffset / Math.max(this.scroller.scrollHeight, 1)));
        this.callbacks.onSelectionChange?.({ text, ratio });
      }, 90);
    });
  }

  setTotalLines(totalLines) {
    if (Number.isFinite(totalLines) && totalLines >= 1) {
      this.totalLines = Math.floor(totalLines);
    }
  }

  resetScroll() {
    this.suppressScrollSyncUntil = Date.now() + 260;
    this.scroller.scrollTop = 0;
  }

  update(markdown, settings, options = {}) {
    const { resolveImageSrc = null, immediate = false, totalLines = null, getSyncLine = null } = options;
    if (Number.isFinite(totalLines) && totalLines >= 1) {
      this.totalLines = Math.floor(totalLines);
    }
    if (getSyncLine) {
      this._pendingSyncLineGetter = getSyncLine;
    }
    const tokens = resolveAppearanceTokens(settings);
    this.applyAppearance(tokens);

    const settingsKey = JSON.stringify([
      settings.preservePreviewSoftBreaks,
      settings.allowRawHTML,
      tokens.previewIsDark,
    ]);

    if (!immediate && markdown === this._lastMarkdown && settingsKey === this._lastSettingsKey) {
      return;
    }

    this._lastMarkdown = markdown;
    this._lastSettingsKey = settingsKey;
    this.plainText = plainTextFromMarkdown(markdown);

    clearTimeout(this._renderTimer);
    const run = () => this.renderNow(markdown, settings, tokens, resolveImageSrc);
    if (immediate) {
      run();
    } else {
      this._renderTimer = setTimeout(run, 110);
    }
  }

  applyAppearance(tokens) {
    const s = this.scroller.style;
    s.setProperty('--md-bg', tokens.previewBg);
    s.setProperty('--md-text', tokens.previewText);
    s.setProperty('--md-muted', tokens.previewMuted);
    s.setProperty('--md-surface', tokens.previewSurface);
    s.setProperty('--md-code-bg', tokens.previewCodeBg);
    s.setProperty('--md-border', tokens.previewBorder);
    s.setProperty('--md-link', tokens.previewLink);
    s.setProperty('--md-font-body', tokens.previewFontCSS);
    s.setProperty('--md-font-size', `${tokens.previewFontSize}px`);
    this.scroller.dataset.colorScheme = tokens.previewIsDark ? 'dark' : 'light';

    if (this.hljsLinkEl) {
      const targetHref = tokens.previewIsDark
        ? './vendor/highlight/github-dark.min.css'
        : './vendor/highlight/github.min.css';
      if (this.hljsLinkEl.getAttribute('href') !== targetHref) {
        this.hljsLinkEl.setAttribute('href', targetHref);
      }
    }

    if (this.presetStyleEl) {
      this.presetStyleEl.textContent = tokens.presetPreviewCSS || '';
    }
    if (this.customStyleEl) {
      this.customStyleEl.textContent = scopeCustomCSSForLivePreview(tokens.customPreviewCSS || '');
    }
  }

  async renderNow(markdown, settings, tokens, resolveImageSrc) {
    const html = renderMarkdown(markdown, {
      preserveSoftBreaks: settings.preservePreviewSoftBreaks,
      allowRawHTML: settings.allowRawHTML,
      includeSourceLines: true,
      resolveImageSrc,
    });

    this.bodyEl.innerHTML = html;

    // 1. KaTeX Math
    if (window.katex) {
      this.bodyEl.querySelectorAll('.math[data-tex]').forEach((el) => {
        try {
          window.katex.render(el.dataset.tex || '', el, {
            displayMode: el.classList.contains('math-display'),
            throwOnError: false,
            trust: false,
          });
        } catch (_) {}
      });
    }

    // 2. Highlight.js Code Blocks
    if (window.hljs) {
      this.bodyEl.querySelectorAll('pre code').forEach((block) => {
        if (block.closest('.mermaid') || block.closest('.raw-html')) return;
        try {
          window.hljs.highlightElement(block);
        } catch (_) {}
      });
    }

    // 3. Mermaid Diagrams
    const mermaidNodes = Array.from(this.bodyEl.querySelectorAll('pre.mermaid'));
    if (mermaidNodes.length && window.mermaid) {
      const seq = ++this._mermaidRenderSeq;
      try {
        window.mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: tokens.previewIsDark ? 'dark' : 'default',
        });
        for (let i = 0; i < mermaidNodes.length; i++) {
          if (seq !== this._mermaidRenderSeq) break;
          const node = mermaidNodes[i];
          const source = node.textContent || '';
          const id = `mermaid-svg-${seq}-${i}`;
          try {
            const { svg } = await window.mermaid.render(id, source);
            if (seq === this._mermaidRenderSeq) {
              node.innerHTML = svg;
              node.classList.add('mermaid-rendered');
            }
          } catch (_) {
            node.classList.add('render-warning');
          }
        }
      } catch (_) {}
    }

    // Re-align preview to editor's active visible line if an edit triggered this render
    const syncGetter = this._pendingSyncLineGetter;
    this._pendingSyncLineGetter = null;
    if (syncGetter) {
      const targetLine = syncGetter();
      if (Number.isFinite(targetLine)) {
        this.syncToSourceLine(targetLine, this.totalLines);
      }
    }
  }

  collectSourceAnchors(totalLines = this.totalLines) {
    const scrollerRect = this.scroller.getBoundingClientRect();
    const scrollTop = this.scroller.scrollTop;
    const raw = Array.from(this.bodyEl.querySelectorAll('[data-source-line]'))
      .map((el) => ({
        line: Number(el.dataset.sourceLine || 0),
        top: el.getBoundingClientRect().top - scrollerRect.top + scrollTop,
      }))
      .filter((a) => a.line > 0 && Number.isFinite(a.top))
      .sort((a, b) => a.line - b.line || a.top - b.top);

    // Deduplicate same source line (e.g. <ul> and its first <li>) and enforce monotonic top
    const anchors = [];
    for (const item of raw) {
      const last = anchors[anchors.length - 1];
      if (last && last.line === item.line) continue;
      const monoTop = last ? Math.max(item.top, last.top) : Math.max(item.top, 0);
      anchors.push({ line: item.line, top: monoTop });
    }

    const effectiveTotal = Math.max(
      Number(totalLines) || 1,
      anchors.length ? anchors[anchors.length - 1].line : 1
    );
    const totalHeight = Math.max(this.scroller.scrollHeight, 1);

    if (!anchors.length || anchors[0].line > 1) {
      anchors.unshift({ line: 1, top: 0 });
    }
    anchors.push({ line: effectiveTotal + 1, top: totalHeight });
    return anchors;
  }

  syncToSourceLine(targetLine, totalLines = this.totalLines) {
    if (Number.isFinite(totalLines) && totalLines >= 1) {
      this.totalLines = Math.floor(totalLines);
    }
    const line = Number(targetLine || 1);
    const maxScroll = Math.max(this.scroller.scrollHeight - this.scroller.clientHeight, 0);
    this.suppressScrollSyncUntil = Date.now() + 260;

    if (line <= 1.01) {
      this.scroller.scrollTop = 0;
      return;
    }
    if (line >= this.totalLines + 0.95) {
      this.scroller.scrollTop = maxScroll;
      return;
    }

    const anchors = this.collectSourceAnchors(this.totalLines);
    if (anchors.length < 2) return;

    let prev = anchors[0];
    let next = anchors[anchors.length - 1];
    for (let i = 0; i < anchors.length; i++) {
      if (anchors[i].line <= line) {
        prev = anchors[i];
      } else {
        next = anchors[i];
        break;
      }
    }

    let targetY = prev.top;
    if (next && next.line > prev.line) {
      const frac = Math.min(Math.max((line - prev.line) / (next.line - prev.line), 0), 1);
      targetY = prev.top + (next.top - prev.top) * frac;
    }
    this.scroller.scrollTop = Math.max(0, Math.min(targetY - 14, maxScroll));
  }

  computeTopSourceLine(totalLines = this.totalLines) {
    const maxScroll = Math.max(this.scroller.scrollHeight - this.scroller.clientHeight, 0);
    if (this.scroller.scrollTop <= 1) return 1;
    if (maxScroll > 0 && this.scroller.scrollTop >= maxScroll - 1) return this.totalLines + 1;

    const anchors = this.collectSourceAnchors(totalLines);
    if (anchors.length < 2) return null;

    const currentY = this.scroller.scrollTop + 14;
    let prev = anchors[0];
    let next = anchors[anchors.length - 1];
    for (let i = 0; i < anchors.length; i++) {
      if (anchors[i].top <= currentY) {
        prev = anchors[i];
      } else {
        next = anchors[i];
        break;
      }
    }
    let line = prev.line;
    if (next && next.top > prev.top) {
      const frac = Math.max(0, Math.min(1, (currentY - prev.top) / (next.top - prev.top)));
      line = prev.line + (next.line - prev.line) * frac;
    }
    return line;
  }

  highlightLinkedText(text, ratio = 0) {
    this.clearLinkedHighlight();
    const query = String(text || '').trim();
    if (!query) return;

    const lowerQuery = query.toLowerCase();
    const scrollerRect = this.scroller.getBoundingClientRect();
    const scrollHeight = Math.max(this.scroller.scrollHeight, 1);
    const matches = [];

    const walker = document.createTreeWalker(this.bodyEl, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.parentElement) return NodeFilter.FILTER_REJECT;
        if (['SCRIPT', 'STYLE'].includes(node.parentElement.tagName)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    while (walker.nextNode()) {
      const val = walker.currentNode.nodeValue || '';
      const lowerVal = val.toLowerCase();
      let start = lowerVal.indexOf(lowerQuery);
      while (start !== -1) {
        const rect = walker.currentNode.parentElement.getBoundingClientRect();
        const yRatio = Math.max(
          0,
          Math.min(1, (rect.top - scrollerRect.top + this.scroller.scrollTop) / scrollHeight)
        );
        matches.push({ node: walker.currentNode, start, distance: Math.abs(yRatio - ratio) });
        start = lowerVal.indexOf(lowerQuery, start + 1);
      }
    }

    matches.sort((a, b) => a.distance - b.distance);
    if (matches.length && window.CSS && CSS.highlights && typeof Highlight !== 'undefined') {
      const best = matches[0];
      try {
        const range = new Range();
        range.setStart(best.node, best.start);
        range.setEnd(best.node, Math.min(best.start + query.length, best.node.nodeValue.length));
        CSS.highlights.set('linked-selection', new Highlight(range));
        best.node.parentElement.scrollIntoView({ block: 'center', behavior: 'smooth' });
        return;
      } catch (_) {}
    }

    const blocks = Array.from(
      this.bodyEl.querySelectorAll('p,li,h1,h2,h3,h4,h5,h6,blockquote,pre,td,th')
    );
    const matchedBlock = blocks.find((b) =>
      (b.textContent || '').toLowerCase().includes(lowerQuery)
    );
    if (matchedBlock) {
      matchedBlock.classList.add('linked-highlight');
      matchedBlock.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }

  clearLinkedHighlight() {
    if (window.CSS && CSS.highlights) {
      CSS.highlights.delete('linked-selection');
    }
    this.bodyEl.querySelectorAll('.linked-highlight').forEach((n) => n.classList.remove('linked-highlight'));
  }

  openLightbox(img) {
    if (!this.lightboxRoot) return;
    this.lightboxRoot.innerHTML = '';
    const overlay = document.createElement('div');
    overlay.className = 'md-lightbox';

    const closeBtn = document.createElement('button');
    closeBtn.className = 'md-lightbox-close';
    closeBtn.type = 'button';
    closeBtn.textContent = '×';
    closeBtn.setAttribute('aria-label', 'Close');

    const previewImg = document.createElement('img');
    previewImg.className = 'md-lightbox-img';
    previewImg.src = img.currentSrc || img.src;
    previewImg.alt = img.alt || '';
    previewImg.addEventListener('click', (ev) => {
      ev.stopPropagation();
      previewImg.classList.toggle('zoomed');
    });

    const caption = document.createElement('div');
    caption.className = 'md-lightbox-caption';
    const dims =
      img.naturalWidth && img.naturalHeight
        ? ` (${img.naturalWidth} × ${img.naturalHeight})`
        : '';
    caption.textContent = (img.alt || img.title || 'Image') + dims;

    const close = () => {
      this.lightboxRoot.innerHTML = '';
      document.removeEventListener('keydown', onEsc);
    };
    const onEsc = (ev) => {
      if (ev.key === 'Escape') close();
    };
    closeBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      close();
    });
    overlay.addEventListener('click', close);
    document.addEventListener('keydown', onEsc);

    overlay.append(closeBtn, previewImg, caption);
    this.lightboxRoot.appendChild(overlay);
  }
}
