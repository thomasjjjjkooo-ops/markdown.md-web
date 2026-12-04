import {
  APP_LANGUAGE,
  DOCUMENT_TEMPLATES,
  FORMATTING_ACTIONS,
  t,
} from './i18n.js';
import {
  DEFAULT_SETTINGS,
  INTERFACE_STYLE,
  PANE_MODE,
  THEME_PRESETS,
  resolveAppearanceTokens,
  IMAGE_FOLDER_MODE,
} from './themes.js';
import {
  computeStatistics,
  extractOutline,
  findNearestRange,
  plainTextFromMarkdown,
  toggleTaskAt,
} from './markdown-utils.js';
import { formatTableAt } from './table-utils.js';
import { buildExportHTMLDocument, escapeHTML } from './renderer.js';
import { WorkspaceStore } from './workspace.js';
import { MarkdownEditorController } from './editor.js';
import { MarkdownPreviewController } from './preview.js';
import {
  openCommandPalette,
  openFrontMatterModal,
  openGeminiAssistantModal,
  openSettingsModal,
  openTableEditorModal,
  openTxtImportModal,
} from './modals.js';
import { isTxtFilename, readTxtFile } from './txt-converter.js';

const STORAGE_KEY_SETTINGS = 'markdown_md_web_settings_v1';

// Clean inline SVGs matching macOS SF Symbols feel
const ICONS = {
  sidebar: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="2.5" y="3.5" width="15" height="13" rx="2.2"/><line x1="7.5" y1="3.5" x2="7.5" y2="16.5"/></svg>`,
  bold: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 4h4.5a3 3 0 0 1 0 6H6V4zm0 6h5.5a3 3 0 0 1 0 6H6v-6z"/></svg>`,
  italic: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8"><line x1="12" y1="4" x2="8" y2="16"/><line x1="9" y1="4" x2="14" y2="4"/><line x1="6" y1="16" x2="11" y2="16"/></svg>`,
  strike: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><line x1="3" y1="10" x2="17" y2="10"/><path d="M13.5 6.5c0-1.5-1.5-2.5-3.5-2.5S6.5 5 6.5 6.5c0 1.3 1 2 2.5 2.4m4.5 4.6c0 1.5-1.5 2.5-3.5 2.5S6.5 15 6.5 13.5"/></svg>`,
  code: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><polyline points="7 6 3 10 7 14"/><polyline points="13 6 17 10 13 14"/></svg>`,
  link: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M8.5 11.5l3-3m-5 4.5a3 3 0 0 1 0-4.2l2-2a3 3 0 0 1 4.2 0m-1.4 8.2a3 3 0 0 0 4.2 0l2-2a3 3 0 0 0-4.2-4.2"/></svg>`,
  quote: `<svg viewBox="0 0 20 20" fill="currentColor"><path d="M4.5 6.5h4v4.2c0 2.1-1.3 3.6-3.4 4.1l-.6-1.4c1.3-.4 2-1.2 2.1-2.4H4.5V6.5zm7 0h4v4.2c0 2.1-1.3 3.6-3.4 4.1l-.6-1.4c1.3-.4 2-1.2 2.1-2.4h-2.1V6.5z"/></svg>`,
  bullet: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="4.5" cy="5.5" r="1.2" fill="currentColor"/><circle cx="4.5" cy="10" r="1.2" fill="currentColor"/><circle cx="4.5" cy="14.5" r="1.2" fill="currentColor"/><line x1="8" y1="5.5" x2="16.5" y2="5.5"/><line x1="8" y1="10" x2="16.5" y2="10"/><line x1="8" y1="14.5" x2="16.5" y2="14.5"/></svg>`,
  number: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><line x1="8.5" y1="5.5" x2="16.5" y2="5.5"/><line x1="8.5" y1="10" x2="16.5" y2="10"/><line x1="8.5" y1="14.5" x2="16.5" y2="14.5"/><path d="M4 4.5h1v3M3.5 11.5h2.5M3.5 15.5h2.5"/></svg>`,
  task: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="4" width="5" height="5" rx="1"/><polyline points="4.2 6.5 5.2 7.5 7 5.5"/><line x1="10.5" y1="6.5" x2="17" y2="6.5"/><rect x="3" y="11" width="5" height="5" rx="1"/><line x1="10.5" y1="13.5" x2="17" y2="13.5"/></svg>`,
  table: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2.5" y="3.5" width="15" height="13" rx="2"/><line x1="2.5" y1="8" x2="17.5" y2="8"/><line x1="2.5" y1="12.5" x2="17.5" y2="12.5"/><line x1="8" y1="3.5" x2="8" y2="16.5"/><line x1="13" y1="3.5" x2="13" y2="16.5"/></svg>`,
  codeBlock: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="2.5" y="3.5" width="15" height="13" rx="2"/><polyline points="7.5 8 5.5 10 7.5 12"/><polyline points="12.5 8 14.5 10 12.5 12"/><line x1="10.7" y1="7.5" x2="9.3" y2="12.5"/></svg>`,
  divider: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><line x1="3" y1="10" x2="17" y2="10"/></svg>`,
  sync: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M7 4v12m0-12L4.5 6.5M7 4l2.5 2.5M13 16V4m0 12l-2.5-2.5M13 16l2.5-2.5"/></svg>`,
  palette: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M10 3a7 7 0 1 0 0 14c1.2 0 1.8-.8 1.8-1.6 0-.5-.2-.9-.5-1.2-.3-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6H14a3 3 0 0 0 3-3A5.5 5.5 0 0 0 10 3z"/><circle cx="7" cy="8.5" r="1" fill="currentColor"/><circle cx="10" cy="6.5" r="1" fill="currentColor"/><circle cx="13" cy="8.5" r="1" fill="currentColor"/></svg>`,
  focus: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><polyline points="4 8 4 4 8 4"/><polyline points="16 12 16 16 12 16"/><line x1="4" y1="4" x2="8.5" y2="8.5"/><line x1="16" y1="16" x2="11.5" y2="11.5"/></svg>`,
  export: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M10 3v9m0-9L6.5 6.5M10 3l3.5 3.5"/><path d="M4 12v3a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 16 15v-3"/></svg>`,
  settings: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="10" r="2.7"/><path d="M10 2.5v2m0 11v2M2.5 10h2m11 0h2m-12.3-5.3 1.4 1.4m7.8 7.8 1.4 1.4m0-10.6-1.4 1.4m-7.8 7.8-1.4 1.4"/></svg>`,
  command: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M7 7h6v6H7V7zm0 0V5a2 2 0 1 0-2 2h2zm6 0h2a2 2 0 1 0-2-2v2zm0 6v2a2 2 0 1 0 2-2h-2zm-6 0H5a2 2 0 1 0 2 2v-2z"/></svg>`,
  sparkle: `<svg viewBox="0 0 20 20" fill="currentColor"><path d="M10 2l1.8 5.2L17 9l-5.2 1.8L10 16l-1.8-5.2L3 9l5.2-1.8L10 2zm5.5 11l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2z"/></svg>`,
  frontMatter: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3.5" width="14" height="13" rx="2"/><line x1="6" y1="7" x2="14" y2="7"/><line x1="6" y1="10" x2="11" y2="10"/><line x1="6" y1="13" x2="14" y2="13"/></svg>`,
  split: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2.5" y="3.5" width="15" height="13" rx="2"/><line x1="10" y1="3.5" x2="10" y2="16.5"/></svg>`,
  edit: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M13.8 3.6l2.6 2.6-8.4 8.4-3.3.7.7-3.3 8.4-8.4z"/></svg>`,
  eye: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2.5 10s3-5 7.5-5 7.5 5 7.5 5-3 5-7.5 5-7.5-5-7.5-5z"/><circle cx="10" cy="10" r="2"/></svg>`,
  workspace: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2.5 5.5A1.5 1.5 0 0 1 4 4h4l1.5 2H16a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 16 16H4a1.5 1.5 0 0 1-1.5-1.5v-9z"/></svg>`,
  importTxt: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.55"><path d="M5.5 3h6l3.5 3.5V16a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 4 16V4.5A1.5 1.5 0 0 1 5.5 3z"/><path d="M11.5 3v3.5H15"/><path d="M10 14.2V9.5m0 0-2 2m2-2 2 2"/></svg>`,
  search: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="9" cy="9" r="5.2"/><line x1="13" y1="13" x2="17" y2="17"/></svg>`,
};

class MarkdownWebApp {
  constructor() {
    this.settings = this.loadSettings();
    this.workspace = new WorkspaceStore();
    this.ribbonTab = 'home';
    this.fileFilter = '';
    this.showsWorkspaceSidebar = true;
    this.isFocusMode = false;
    this.paneModeBeforeFocus = PANE_MODE.SPLIT;
    this.welcomeDismissed = false;
    this.editorStatus = { line: 1, column: 1, cursorLocation: 0, selectedLength: 0, start: 0, end: 0 };

    this.els = {
      app: document.getElementById('app'),
      simpleToolbar: document.getElementById('simple-toolbar'),
      functionalRibbon: document.getElementById('functional-ribbon'),
      outlineSidebar: document.getElementById('outline-sidebar'),
      workspaceSidebar: document.getElementById('workspace-sidebar'),
      tabBar: document.getElementById('tab-bar'),
      splitContainer: document.getElementById('split-container'),
      editorPane: document.getElementById('editor-pane'),
      editorGutter: document.getElementById('editor-gutter'),
      editorBackdrop: document.getElementById('editor-backdrop'),
      editorTextarea: document.getElementById('editor-textarea'),
      wikiPopup: document.getElementById('wiki-popup'),
      findBar: document.getElementById('find-bar'),
      splitDivider: document.getElementById('split-divider'),
      previewPane: document.getElementById('preview-pane'),
      previewBody: document.getElementById('preview-body'),
      hljsLink: document.getElementById('hljs-theme-link'),
      presetStyle: document.getElementById('theme-preset-style'),
      customStyle: document.getElementById('custom-preview-style'),
      welcomeOverlay: document.getElementById('welcome-overlay'),
      exitFocusBtn: document.getElementById('exit-focus-btn'),
      statusBar: document.getElementById('status-bar'),
      modalRoot: document.getElementById('modal-root'),
      popoverRoot: document.getElementById('popover-root'),
      lightboxRoot: document.getElementById('lightbox-root'),
      toastRoot: document.getElementById('toast-root'),
      hiddenFileInput: document.getElementById('hidden-md-file-input'),
      hiddenTxtFileInput: document.getElementById('hidden-txt-file-input'),
    };

    this.editor = new MarkdownEditorController(
      {
        container: this.els.editorPane,
        gutter: this.els.editorGutter,
        backdrop: this.els.editorBackdrop,
        textarea: this.els.editorTextarea,
        wikiPopup: this.els.wikiPopup,
        findBar: this.els.findBar,
      },
      {
        onTextChange: (newText) => this.handleEditorTextChange(newText),
        onSelectionChange: (status) => this.handleEditorSelectionChange(status),
        onVisibleLineChange: (line, totalLines) => {
          if (this.settings.scrollSyncEnabled && this.settings.editorPaneMode === PANE_MODE.SPLIT) {
            this.preview.syncToSourceLine(line, totalLines);
          }
        },
        onSaveImageAsset: async (blob, filename, folder) => {
          const saved = await this.workspace.saveImageAsset(blob, filename, folder);
          this.showToast(t('toastImageInserted', this.lang));
          return saved;
        },
        onDropMarkdownFiles: async (files) => {
          await this.handleIncomingFiles(files);
        },
      }
    );

    this.preview = new MarkdownPreviewController(
      {
        scroller: this.els.previewPane,
        body: this.els.previewBody,
        hljsLink: this.els.hljsLink,
        presetStyle: this.els.presetStyle,
        customStyle: this.els.customStyle,
        lightboxRoot: this.els.lightboxRoot,
      },
      {
        onTaskToggle: (index, checked) => {
          const current = this.editor.getValue();
          const updated = toggleTaskAt(index, current, checked);
          if (updated !== current) {
            this.editor.setValue(updated, true);
            this.handleEditorTextChange(updated);
          }
        },
        onScrollLineChange: (line) => {
          if (this.settings.scrollSyncEnabled && this.settings.editorPaneMode === PANE_MODE.SPLIT) {
            this.editor.scrollToLine(line);
          }
        },
        onWikiLinkClick: (target) => this.handleWikiLinkClick(target),
        onSelectionChange: ({ text, ratio }) => {
          if (!this.settings.linkedSelectionHighlightEnabled) return;
          const match = findNearestRange(text, this.editor.getValue(), ratio);
          if (match) this.editor.setTemporaryHighlight(match);
        },
      }
    );

    this.initSplitDivider();
    this.initGlobalShortcuts();
    this.initHiddenFileImport();
    this.workspace.subscribe(() => {
      this.editor.updateConfig({
        workspaceLinkTargets: this.workspace.getWorkspaceLinkTargets(),
        documentName: this.activeDocStem(),
      });
      this.renderWorkspaceSidebar();
      this.renderTabBar();
    });

    this.applyAppearanceAndLayout();
    this.loadActiveDocumentIntoEditor(true);
    this.renderAllChrome();

    // Ensure vendor scripts (deferred) enhance initial preview once window finishes loading
    window.addEventListener('load', () => {
      this.updatePreview(true);
    });
  }

  get lang() {
    return this.settings.appLanguage || APP_LANGUAGE.CHINESE;
  }

  activeDocStem() {
    const file = this.workspace.getActiveFile();
    return file ? file.name.replace(/\.[^.]+$/, '') : 'Document';
  }

  loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_SETTINGS);
      if (raw) {
        return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
      }
    } catch (_) {}
    return { ...DEFAULT_SETTINGS };
  }

  updateSettings(patch) {
    this.settings = { ...this.settings, ...patch };
    try {
      localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(this.settings));
    } catch (_) {}
    this.applyAppearanceAndLayout();
    this.renderAllChrome();
    this.updatePreview(true);
  }

  resetSettings() {
    const keepLang = this.settings.appLanguage;
    this.settings = { ...DEFAULT_SETTINGS, appLanguage: keepLang };
    try {
      localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(this.settings));
    } catch (_) {}
    this.applyAppearanceAndLayout();
    this.renderAllChrome();
    this.updatePreview(true);
  }

  applyAppearanceAndLayout() {
    const tokens = resolveAppearanceTokens(this.settings);
    const app = this.els.app;
    const isDarkUI = tokens.previewIsDark;

    document.documentElement.lang = this.lang === 'en' ? 'en' : 'zh-Hans';
    app.dataset.uiTheme = isDarkUI ? 'dark' : 'light';
    app.dataset.interfaceStyle = this.settings.interfaceStyle;

    app.style.setProperty('--editor-bg', tokens.editorBg);
    app.style.setProperty('--editor-text', tokens.editorText);
    app.style.setProperty('--editor-muted', tokens.editorMuted);
    app.style.setProperty('--editor-font', tokens.editorFontCSS);
    app.style.setProperty('--editor-size', `${tokens.editorFontSize}px`);
    app.style.setProperty('--func-transparency', String(this.settings.workspaceBackgroundTransparency ?? 0.6));

    // Pane mode & split width
    const paneMode = this.isFocusMode ? PANE_MODE.EDITOR : this.settings.editorPaneMode;
    this.els.splitContainer.dataset.paneMode = paneMode;
    const ratio = Math.min(Math.max(Number(this.settings.splitRatio) || 0.5, 0.22), 0.78);
    this.els.editorPane.style.flexBasis = `${(ratio * 100).toFixed(2)}%`;

    // Visibility of Simple vs Functional Chrome
    const isFunctional = this.settings.interfaceStyle === INTERFACE_STYLE.FUNCTIONAL;
    this.els.simpleToolbar.hidden = this.isFocusMode || isFunctional;
    this.els.functionalRibbon.hidden = this.isFocusMode || !isFunctional;
    this.els.outlineSidebar.hidden = this.isFocusMode || isFunctional || !this.settings.showsOutline;
    this.els.workspaceSidebar.hidden = this.isFocusMode || !isFunctional || !this.showsWorkspaceSidebar;
    this.els.tabBar.hidden = this.isFocusMode || !isFunctional || this.workspace.openTabIds.length === 0;
    this.els.statusBar.hidden = this.isFocusMode;
    this.els.exitFocusBtn.hidden = !this.isFocusMode;
    this.els.exitFocusBtn.textContent = `✕ ${t('exitFocus', this.lang)}`;

    this.editor.updateConfig({
      settings: this.settings,
      workspaceLinkTargets: this.workspace.getWorkspaceLinkTargets(),
      documentName: this.activeDocStem(),
    });
  }

  loadActiveDocumentIntoEditor(immediatePreview = false) {
    const active = this.workspace.getActiveFile();
    const text = active ? active.content : '';
    this.welcomeDismissed = text.trim().length > 0;
    this.editor.setValue(text, false);
    this.preview.resetScroll();
    this.updatePreview(immediatePreview);
    this.renderOutlineSidebar();
    this.renderWorkspaceSidebar();
    this.renderTabBar();
    this.renderStatusBar();
    this.renderWelcomeCard();
    document.title = active ? `${active.name} — markdown.md` : 'markdown.md — Web';
  }

  handleEditorTextChange(newText) {
    this.workspace.updateActiveContent(newText);
    if (newText.trim().length > 0) this.welcomeDismissed = true;
    this.updatePreview(false, { syncAfterRender: true });
    this.renderOutlineSidebar();
    this.renderStatusBar();
    this.renderWelcomeCard();
    if (this.settings.interfaceStyle === INTERFACE_STYLE.FUNCTIONAL) {
      this.renderWorkspaceSidebar();
    }
  }

  handleEditorSelectionChange(status) {
    this.editorStatus = status;
    this.renderStatusBar();

    if (!this.settings.linkedSelectionHighlightEnabled) {
      this.preview.clearLinkedHighlight();
      return;
    }

    if (status.selectedLength > 0) {
      this.editor.clearTemporaryHighlight();
      const raw = this.editor.getValue();
      const selected = plainTextFromMarkdown(raw.slice(status.start, status.end)).trim();
      const ratio = status.start / Math.max(raw.length, 1);
      if (selected) this.preview.highlightLinkedText(selected, ratio);
      else this.preview.clearLinkedHighlight();
    } else {
      this.preview.clearLinkedHighlight();
    }
  }

  updatePreview(immediate = false, { syncAfterRender = false } = {}) {
    const shouldSync =
      syncAfterRender &&
      this.settings.scrollSyncEnabled &&
      this.settings.editorPaneMode === PANE_MODE.SPLIT;
    this.preview.update(this.editor.getValue(), this.settings, {
      resolveImageSrc: (src) => this.workspace.resolveImageSrc(src),
      immediate,
      totalLines: this.editor.getTotalLines(),
      getSyncLine: shouldSync ? () => this.editor.computeTopVisibleLine() : null,
    });
  }

  async handleWikiLinkClick(target) {
    const existing = this.workspace.resolveWikiLinkTarget(target);
    if (existing) {
      this.workspace.selectFile(existing.id);
      this.loadActiveDocumentIntoEditor(true);
      return;
    }
    const cleanName = target.split('#')[0].trim();
    if (!cleanName) return;
    const created = await this.workspace.createFile(cleanName, `# ${cleanName}\n\n`);
    this.loadActiveDocumentIntoEditor(true);
    this.showToast(t('toastWikiCreated', this.lang, created.name));
  }

  // =========================================================================
  // Chrome Rendering
  // =========================================================================

  renderAllChrome() {
    this.renderSimpleToolbar();
    this.renderFunctionalRibbon();
    this.renderOutlineSidebar();
    this.renderWorkspaceSidebar();
    this.renderTabBar();
    this.renderStatusBar();
    this.renderWelcomeCard();
    this.updateFindBarLabels();
  }

  updateFindBarLabels() {
    const qInp = this.els.findBar.querySelector('[data-find-query]');
    const rInp = this.els.findBar.querySelector('[data-find-replace]');
    const repBtn = this.els.findBar.querySelector('[data-find-do-replace]');
    const repAll = this.els.findBar.querySelector('[data-find-do-replace-all]');
    if (qInp) qInp.placeholder = t('findPlaceholder', this.lang);
    if (rInp) rInp.placeholder = t('replacePlaceholder', this.lang);
    if (repBtn) repBtn.textContent = t('replace', this.lang);
    if (repAll) repAll.textContent = t('replaceAll', this.lang);
  }

  renderSimpleToolbar() {
    const lang = this.lang;
    const el = this.els.simpleToolbar;
    el.innerHTML = `
      <span class="tb-brand">
        <img src="./favicon.png" alt="" />
        <span>markdown.md</span>
      </span>
      <button type="button" class="tb-btn${this.settings.showsOutline ? ' active' : ''}" data-act="toggle-outline" title="${escapeHTML(t('outline', lang))}">${ICONS.sidebar}</button>
      <span class="tb-sep"></span>
      <button type="button" class="tb-btn" data-fmt="bold" title="${escapeHTML(t('bold', lang))} (⌘B)">${ICONS.bold}</button>
      <button type="button" class="tb-btn" data-fmt="italic" title="${escapeHTML(t('italic', lang))} (⌘I)">${ICONS.italic}</button>
      <button type="button" class="tb-btn" data-fmt="link" title="${escapeHTML(t('link', lang))} (⌘K)">${ICONS.link}</button>
      <button type="button" class="tb-btn" data-fmt="inlineCode" title="${escapeHTML(t('inlineCode', lang))} (⇧⌘C)">${ICONS.code}</button>
      <button type="button" class="tb-btn" data-fmt="taskList" title="${escapeHTML(t('taskList', lang))} (⇧⌘T)">${ICONS.task}</button>
      <button type="button" class="tb-btn" data-act="table-editor" title="${escapeHTML(t('visualTableEditor', lang))} (⌥⌘M)">${ICONS.table}</button>
      <button type="button" class="tb-btn" data-act="find" title="Find & Replace (⌘F)">${ICONS.search}</button>
      <span class="tb-sep"></span>
      <button type="button" class="tb-btn" data-act="command-palette" title="${escapeHTML(t('commands', lang))} (⇧⌘P)">${ICONS.command}<span>${escapeHTML(t('commands', lang))}</span></button>
      <button type="button" class="tb-btn" data-act="import-txt" title="${escapeHTML(t('importTxtAction', lang))} (⌥⌘I)">${ICONS.importTxt}<span>${escapeHTML(t('importTxt', lang))}</span></button>
      <button type="button" class="tb-btn tb-btn-gemini" data-act="gemini" title="${escapeHTML(t('geminiTitle', lang))} (⇧⌘G)">${ICONS.sparkle}<span>Gemini</span></button>

      <div class="spacer"></div>

      <button type="button" class="tb-btn tb-btn-mode tb-btn-keep-label" data-act="switch-functional" title="${escapeHTML(t('functionalMode', lang))}">${ICONS.workspace}<span>${escapeHTML(t('functionalMode', lang))}</span></button>
      <button type="button" class="tb-btn${this.settings.scrollSyncEnabled ? ' active' : ''}" data-act="toggle-scroll-sync" title="${escapeHTML(t('syncScrolling', lang))}">${ICONS.sync}</button>
      <button type="button" class="tb-btn" data-act="theme-menu" title="${escapeHTML(t('theme', lang))}">${ICONS.palette}</button>
      <button type="button" class="tb-btn" data-act="focus-mode" title="${escapeHTML(t('focusMode', lang))}">${ICONS.focus}</button>
      <button type="button" class="tb-btn" data-act="front-matter" title="Front Matter (⇧⌘,)">${ICONS.frontMatter}</button>
      <button type="button" class="tb-btn tb-btn-keep-label" data-act="export-menu" title="${escapeHTML(t('export', lang))}">${ICONS.export}<span>${escapeHTML(t('export', lang))}</span></button>
      <button type="button" class="tb-btn" data-act="settings" title="${escapeHTML(t('settings', lang))} (⌘,)">${ICONS.settings}</button>

      <div class="segmented" role="group" aria-label="Pane mode">
        <button type="button" data-pane="${PANE_MODE.SPLIT}" class="${this.settings.editorPaneMode === PANE_MODE.SPLIT ? 'active' : ''}" title="${escapeHTML(t('split', lang))} (⌥⌘1)">${escapeHTML(t('split', lang))}</button>
        <button type="button" data-pane="${PANE_MODE.EDITOR}" class="${this.settings.editorPaneMode === PANE_MODE.EDITOR ? 'active' : ''}" title="${escapeHTML(t('editor', lang))} (⌥⌘2)">${escapeHTML(t('editor', lang))}</button>
        <button type="button" data-pane="${PANE_MODE.PREVIEW}" class="${this.settings.editorPaneMode === PANE_MODE.PREVIEW ? 'active' : ''}" title="${escapeHTML(t('preview', lang))} (⌥⌘3)">${escapeHTML(t('preview', lang))}</button>
      </div>
    `;

    el.querySelectorAll('[data-fmt]').forEach((b) =>
      b.addEventListener('click', () => this.editor.applyFormatting(b.dataset.fmt))
    );
    el.querySelectorAll('[data-pane]').forEach((b) =>
      b.addEventListener('click', () => this.updateSettings({ editorPaneMode: b.dataset.pane }))
    );
    el.querySelector('[data-act="toggle-outline"]')?.addEventListener('click', () =>
      this.updateSettings({ showsOutline: !this.settings.showsOutline })
    );
    el.querySelector('[data-act="table-editor"]')?.addEventListener('click', () => this.openTableEditor());
    el.querySelector('[data-act="toggle-ws-sidebar"]')?.addEventListener('click', () => {
      this.showsWorkspaceSidebar = !this.showsWorkspaceSidebar;
      this.applyAppearanceAndLayout();
      this.renderFunctionalRibbon();
    });
    el.querySelector('[data-act="find"]')?.addEventListener('click', () => this.editor.openFindBar());
    el.querySelector('[data-act="command-palette"]')?.addEventListener('click', () => this.openPalette('commands'));
    el.querySelector('[data-act="import-txt"]')?.addEventListener('click', () => this.triggerTxtImport());
    el.querySelector('[data-act="gemini"]')?.addEventListener('click', () => this.openGemini());
    el.querySelector('[data-act="switch-functional"]')?.addEventListener('click', () =>
      this.updateSettings({ interfaceStyle: INTERFACE_STYLE.FUNCTIONAL })
    );
    el.querySelector('[data-act="toggle-scroll-sync"]')?.addEventListener('click', () =>
      this.updateSettings({ scrollSyncEnabled: !this.settings.scrollSyncEnabled })
    );
    el.querySelector('[data-act="theme-menu"]')?.addEventListener('click', (e) =>
      this.showThemeMenu(e.currentTarget)
    );
    el.querySelector('[data-act="focus-mode"]')?.addEventListener('click', () => this.enterFocusMode());
    el.querySelector('[data-act="front-matter"]')?.addEventListener('click', () => this.openFrontMatter());
    el.querySelectorAll('[data-act="export-menu"]').forEach((b) =>
      b.addEventListener('click', (e) => this.showExportMenu(e.currentTarget))
    );
    el.querySelector('[data-act="settings"]')?.addEventListener('click', () => this.openSettings());
  }

  renderFunctionalRibbon() {
    const lang = this.lang;
    const el = this.els.functionalRibbon;
    const fmtBtn = (id, iconHTML) => `
      <button type="button" class="ribbon-btn" data-fmt="${id}" title="${escapeHTML(t(id, lang))}">
        <span class="ribbon-btn-icon">${iconHTML}</span>
        <span class="ribbon-btn-label">${escapeHTML(t(id, lang))}</span>
      </button>
    `;

    let groupsHTML = '';
    if (this.ribbonTab === 'home') {
      groupsHTML = `
        <div class="ribbon-group">
          <div class="ribbon-group-btns">
            ${fmtBtn('heading1', 'H1')}
            ${fmtBtn('heading2', 'H2')}
            ${fmtBtn('heading3', 'H3')}
          </div>
          <div class="ribbon-group-title">${escapeHTML(t('headings', lang))}</div>
        </div>
        <div class="ribbon-group">
          <div class="ribbon-group-btns">
            ${fmtBtn('bold', ICONS.bold)}
            ${fmtBtn('italic', ICONS.italic)}
            ${fmtBtn('strikethrough', ICONS.strike)}
            ${fmtBtn('inlineCode', ICONS.code)}
          </div>
          <div class="ribbon-group-title">${escapeHTML(t('text', lang))}</div>
        </div>
        <div class="ribbon-group">
          <div class="ribbon-group-btns">
            ${fmtBtn('quote', ICONS.quote)}
            ${fmtBtn('unorderedList', ICONS.bullet)}
            ${fmtBtn('orderedList', ICONS.number)}
            ${fmtBtn('taskList', ICONS.task)}
          </div>
          <div class="ribbon-group-title">${escapeHTML(t('paragraph', lang))}</div>
        </div>
      `;
    } else if (this.ribbonTab === 'insert') {
      groupsHTML = `
        <div class="ribbon-group">
          <div class="ribbon-group-btns">${fmtBtn('link', ICONS.link)}</div>
          <div class="ribbon-group-title">${escapeHTML(t('link', lang))}</div>
        </div>
        <div class="ribbon-group">
          <div class="ribbon-group-btns">
            ${fmtBtn('inlineCode', ICONS.code)}
            ${fmtBtn('codeBlock', ICONS.codeBlock)}
          </div>
          <div class="ribbon-group-title">${escapeHTML(t('code', lang))}</div>
        </div>
        <div class="ribbon-group">
          <div class="ribbon-group-btns">
            ${fmtBtn('table', ICONS.table)}
            ${fmtBtn('divider', ICONS.divider)}
          </div>
          <div class="ribbon-group-title">${escapeHTML(t('structure', lang))}</div>
        </div>
        <div class="ribbon-group">
          <div class="ribbon-group-btns">
            <button type="button" class="ribbon-btn" data-act="table-editor">
              <span class="ribbon-btn-icon">${ICONS.table}</span>
              <span class="ribbon-btn-label">${escapeHTML(t('tableUI', lang))}</span>
            </button>
            <button type="button" class="ribbon-btn" data-act="format-table">
              <span class="ribbon-btn-icon">≡</span>
              <span class="ribbon-btn-label">${escapeHTML(t('formatTable', lang))}</span>
            </button>
            <button type="button" class="ribbon-btn" data-act="front-matter">
              <span class="ribbon-btn-icon">${ICONS.frontMatter}</span>
              <span class="ribbon-btn-label">YAML</span>
            </button>
          </div>
          <div class="ribbon-group-title">${escapeHTML(t('tableTools', lang))}</div>
        </div>
      `;
    } else {
      groupsHTML = `
        <div class="ribbon-group">
          <div class="ribbon-group-btns">
            <button type="button" class="ribbon-btn${this.settings.preservePreviewSoftBreaks ? ' active' : ''}" data-toggle="preservePreviewSoftBreaks">
              <span class="ribbon-btn-icon">↵</span>
              <span class="ribbon-btn-label">${escapeHTML(t('keepLineBreaks', lang))}</span>
            </button>
            <button type="button" class="ribbon-btn${this.settings.linkedSelectionHighlightEnabled ? ' active' : ''}" data-toggle="linkedSelectionHighlightEnabled">
              <span class="ribbon-btn-icon">✦</span>
              <span class="ribbon-btn-label">${escapeHTML(t('linkedHighlight', lang))}</span>
            </button>
            <button type="button" class="ribbon-btn${this.settings.scrollSyncEnabled ? ' active' : ''}" data-toggle="scrollSyncEnabled">
              <span class="ribbon-btn-icon">${ICONS.sync}</span>
              <span class="ribbon-btn-label">${escapeHTML(t('scrollSync', lang))}</span>
            </button>
            <button type="button" class="ribbon-btn${this.settings.typewriterScrollingEnabled ? ' active' : ''}" data-toggle="typewriterScrollingEnabled">
              <span class="ribbon-btn-icon">⌖</span>
              <span class="ribbon-btn-label">${escapeHTML(t('typewriterScroll', lang))}</span>
            </button>
          </div>
          <div class="ribbon-group-title">${escapeHTML(t('preview', lang))}</div>
        </div>
        <div class="ribbon-group">
          <div class="ribbon-group-btns">
            <button type="button" class="ribbon-btn" data-act="switch-simple">
              <span class="ribbon-btn-icon">${ICONS.split}</span>
              <span class="ribbon-btn-label">${escapeHTML(t('simpleMode', lang))}</span>
            </button>
            <button type="button" class="ribbon-btn" data-act="theme-menu">
              <span class="ribbon-btn-icon">${ICONS.palette}</span>
              <span class="ribbon-btn-label">${escapeHTML(t('theme', lang))}</span>
            </button>
            <button type="button" class="ribbon-btn" data-act="export-menu">
              <span class="ribbon-btn-icon">${ICONS.export}</span>
              <span class="ribbon-btn-label">${escapeHTML(t('export', lang))}</span>
            </button>
            <button type="button" class="ribbon-btn" data-act="settings">
              <span class="ribbon-btn-icon">${ICONS.settings}</span>
              <span class="ribbon-btn-label">${escapeHTML(t('settings', lang))}</span>
            </button>
          </div>
          <div class="ribbon-group-title">${escapeHTML(t('interface', lang))}</div>
        </div>
      `;
    }

    el.innerHTML = `
      <div class="ribbon-top-row">
        <span class="tb-brand">
          <img src="./favicon.png" alt="" />
          <span>markdown.md</span>
        </span>
        <button type="button" class="tb-btn${this.showsWorkspaceSidebar ? ' active' : ''}" data-act="toggle-ws-sidebar" title="${escapeHTML(t('documents', lang))}">${ICONS.sidebar}</button>
        <div class="segmented">
          <button type="button" data-rtab="home" class="${this.ribbonTab === 'home' ? 'active' : ''}">${escapeHTML(t('home', lang))}</button>
          <button type="button" data-rtab="insert" class="${this.ribbonTab === 'insert' ? 'active' : ''}">${escapeHTML(t('insert', lang))}</button>
          <button type="button" data-rtab="view" class="${this.ribbonTab === 'view' ? 'active' : ''}">${escapeHTML(t('view', lang))}</button>
        </div>
        <div class="spacer"></div>
        <button type="button" class="tb-btn" data-act="find" title="Find & Replace (⌘F)">${ICONS.search}</button>
        <button type="button" class="tb-btn" data-act="command-palette" title="${escapeHTML(t('commands', lang))} (⇧⌘P)">${ICONS.command}<span>${escapeHTML(t('commands', lang))}</span></button>
        <button type="button" class="tb-btn" data-act="import-txt" title="${escapeHTML(t('importTxtAction', lang))} (⌥⌘I)">${ICONS.importTxt}<span>${escapeHTML(t('importTxt', lang))}</span></button>
        <button type="button" class="tb-btn tb-btn-gemini" data-act="gemini" title="${escapeHTML(t('geminiTitle', lang))} (⇧⌘G)">${ICONS.sparkle}<span>Gemini AI</span></button>
        <button type="button" class="tb-btn tb-btn-keep-label" data-act="export-menu" title="${escapeHTML(t('export', lang))} (⌥⌘E)">${ICONS.export}<span>${escapeHTML(t('export', lang))}</span></button>
        <div class="segmented" role="group" aria-label="Pane mode">
          <button type="button" data-pane="${PANE_MODE.SPLIT}" class="${this.settings.editorPaneMode === PANE_MODE.SPLIT ? 'active' : ''}" title="${escapeHTML(t('split', lang))}" aria-label="${escapeHTML(t('split', lang))}">${ICONS.split}</button>
          <button type="button" data-pane="${PANE_MODE.EDITOR}" class="${this.settings.editorPaneMode === PANE_MODE.EDITOR ? 'active' : ''}" title="${escapeHTML(t('editor', lang))}" aria-label="${escapeHTML(t('editor', lang))}">${ICONS.edit}</button>
          <button type="button" data-pane="${PANE_MODE.PREVIEW}" class="${this.settings.editorPaneMode === PANE_MODE.PREVIEW ? 'active' : ''}" title="${escapeHTML(t('preview', lang))}" aria-label="${escapeHTML(t('preview', lang))}">${ICONS.eye}</button>
        </div>
        <button type="button" class="tb-btn tb-btn-mode tb-btn-keep-label" data-act="switch-simple" title="${escapeHTML(t('simpleMode', lang))}">${ICONS.split}<span>${escapeHTML(t('simpleMode', lang))}</span></button>
        <button type="button" class="tb-btn" data-act="settings" title="${escapeHTML(t('settings', lang))} (⌘,)">${ICONS.settings}</button>
      </div>
      <div class="ribbon-groups">${groupsHTML}</div>
    `;

    el.querySelectorAll('[data-rtab]').forEach((b) =>
      b.addEventListener('click', () => {
        this.ribbonTab = b.dataset.rtab;
        this.renderFunctionalRibbon();
      })
    );
    el.querySelectorAll('[data-fmt]').forEach((b) =>
      b.addEventListener('click', () => this.editor.applyFormatting(b.dataset.fmt))
    );
    el.querySelectorAll('[data-toggle]').forEach((b) =>
      b.addEventListener('click', () =>
        this.updateSettings({ [b.dataset.toggle]: !this.settings[b.dataset.toggle] })
      )
    );
    el.querySelectorAll('[data-pane]').forEach((b) =>
      b.addEventListener('click', () => this.updateSettings({ editorPaneMode: b.dataset.pane }))
    );
    el.querySelector('[data-act="toggle-ws-sidebar"]')?.addEventListener('click', () => {
      this.showsWorkspaceSidebar = !this.showsWorkspaceSidebar;
      this.applyAppearanceAndLayout();
      this.renderFunctionalRibbon();
    });
    el.querySelector('[data-act="find"]')?.addEventListener('click', () => this.editor.openFindBar());
    el.querySelector('[data-act="command-palette"]')?.addEventListener('click', () => this.openPalette('commands'));
    el.querySelector('[data-act="import-txt"]')?.addEventListener('click', () => this.triggerTxtImport());
    el.querySelector('[data-act="gemini"]')?.addEventListener('click', () => this.openGemini());
    el.querySelector('[data-act="table-editor"]')?.addEventListener('click', () => this.openTableEditor());
    el.querySelector('[data-act="format-table"]')?.addEventListener('click', () => this.formatCurrentTable());
    el.querySelector('[data-act="front-matter"]')?.addEventListener('click', () => this.openFrontMatter());
    el.querySelectorAll('[data-act="switch-simple"]').forEach((b) =>
      b.addEventListener('click', () =>
        this.updateSettings({ interfaceStyle: INTERFACE_STYLE.SIMPLE })
      )
    );
    el.querySelector('[data-act="theme-menu"]')?.addEventListener('click', (e) =>
      this.showThemeMenu(e.currentTarget)
    );
    el.querySelectorAll('[data-act="export-menu"]').forEach((b) =>
      b.addEventListener('click', (e) => this.showExportMenu(e.currentTarget))
    );
    el.querySelectorAll('[data-act="settings"]').forEach((b) =>
      b.addEventListener('click', () => this.openSettings())
    );
  }

  renderOutlineSidebar() {
    const lang = this.lang;
    const items = extractOutline(this.editor.getValue());
    this.els.outlineSidebar.innerHTML = `
      <div class="sidebar-section-header">
        <span>${escapeHTML(t('outline', lang))}</span>
        <span>${items.length}</span>
      </div>
      <div class="outline-list">
        ${
          items.length === 0
            ? `<div class="outline-empty">${escapeHTML(t('noOutline', lang))}</div>`
            : items
                .map(
                  (it) =>
                    `<button type="button" class="outline-item" data-start="${it.start}" data-end="${it.end}" style="padding-left:${8 + (it.level - 1) * 12}px">${escapeHTML(it.title)}</button>`
                )
                .join('')
        }
      </div>
    `;

    this.els.outlineSidebar.querySelectorAll('.outline-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.settings.editorPaneMode === PANE_MODE.PREVIEW) {
          this.updateSettings({ editorPaneMode: PANE_MODE.SPLIT });
        }
        this.editor.revealRange(Number(btn.dataset.start), Number(btn.dataset.start));
      });
    });
  }

  renderWorkspaceSidebar() {
    const lang = this.lang;
    const el = this.els.workspaceSidebar;
    const filter = this.fileFilter.trim().toLowerCase();
    const visibleFiles = this.workspace.files.filter(
      (f) => !filter || f.name.toLowerCase().includes(filter) || f.path.toLowerCase().includes(filter)
    );
    const active = this.workspace.getActiveFile();
    const outline = extractOutline(this.editor.getValue());
    const backlinks = active ? this.workspace.getBacklinksFor(active.id) : [];

    const sourceLabel =
      this.workspace.mode === 'local'
        ? `📁 ${this.workspace.localRootName}`
        : `☁ ${t('virtualWorkspace', lang)}`;

    el.innerHTML = `
      <div class="ws-header">
        <div class="ws-title-row">
          <span class="ws-source-pill" title="${escapeHTML(sourceLabel)}">${escapeHTML(sourceLabel)}</span>
          <div class="ws-actions">
            <button type="button" class="btn-xs" data-ws-new title="${escapeHTML(t('newMarkdownDocument', lang))}">＋</button>
            <button type="button" class="btn-xs" data-ws-folder title="${escapeHTML(t('chooseFolder', lang))}">📁</button>
            <button type="button" class="btn-xs" data-ws-import title="${escapeHTML(t('importFiles', lang))}">⇪</button>
          </div>
        </div>
        <input type="text" class="ws-filter" data-ws-filter placeholder="${escapeHTML(t('filterFiles', lang))}" value="${escapeHTML(this.fileFilter)}" />
      </div>

      <div class="ws-scroll">
        <div class="sidebar-section-header" style="padding:4px 4px 6px">
          <span>${escapeHTML(t('documents', lang))}</span>
          <span>${visibleFiles.length}</span>
        </div>
        ${visibleFiles
          .map(
            (f) => `
          <div class="ws-file-row${active && f.id === active.id ? ' active' : ''}" data-file-id="${escapeHTML(f.id)}">
            <div class="ws-file-meta">
              <span class="ws-file-name">${escapeHTML(f.name)}</span>
              ${f.path !== f.name ? `<span class="ws-file-path">${escapeHTML(f.path)}</span>` : ''}
            </div>
            <div class="ws-file-actions">
              <button type="button" class="ws-file-action" data-rename="${escapeHTML(f.id)}" title="${escapeHTML(t('rename', lang))}">✎</button>
              <button type="button" class="ws-file-action" data-delete="${escapeHTML(f.id)}" title="${escapeHTML(t('delete', lang))}">✕</button>
            </div>
          </div>
        `
          )
          .join('')}
      </div>

      <div class="ws-subpanel">
        <div class="sidebar-section-header">
          <span>${escapeHTML(t('outline', lang))}</span>
          <span>${outline.length}</span>
        </div>
        <div class="outline-list" style="padding-bottom:8px">
          ${
            outline.length === 0
              ? `<div class="outline-empty">${escapeHTML(t('noOutline', lang))}</div>`
              : outline
                  .map(
                    (it) =>
                      `<button type="button" class="outline-item" data-ws-jump="${it.start}" style="padding-left:${8 + (it.level - 1) * 10}px">${escapeHTML(it.title)}</button>`
                  )
                  .join('')
          }
        </div>
      </div>

      <div class="ws-subpanel">
        <div class="sidebar-section-header">
          <span>${escapeHTML(t('backlinks', lang))}</span>
          <span>${backlinks.length}</span>
        </div>
        <div class="outline-list" style="padding-bottom:8px">
          ${
            backlinks.length === 0
              ? `<div class="outline-empty">${escapeHTML(t('noBacklinks', lang))}</div>`
              : backlinks
                  .map(
                    (bl) => `
                  <button type="button" class="backlink-item" data-bl-file="${escapeHTML(bl.sourceId)}" data-bl-start="${bl.start}" data-bl-end="${bl.end}">
                    <span class="backlink-title">${escapeHTML(bl.sourceName)} :${bl.line}</span>
                    <span class="backlink-snippet">${escapeHTML(bl.lineSnippet)}</span>
                  </button>`
                  )
                  .join('')
          }
        </div>
      </div>
    `;

    el.querySelector('[data-ws-filter]')?.addEventListener('input', (e) => {
      this.fileFilter = e.target.value;
      const caret = e.target.selectionStart;
      this.renderWorkspaceSidebar();
      const nextInp = el.querySelector('[data-ws-filter]');
      if (nextInp) {
        nextInp.focus();
        nextInp.setSelectionRange(caret, caret);
      }
    });

    el.querySelector('[data-ws-new]')?.addEventListener('click', (e) =>
      this.showNewDocumentMenu(e.currentTarget)
    );
    el.querySelector('[data-ws-import]')?.addEventListener('click', () =>
      this.els.hiddenFileInput.click()
    );
    el.querySelector('[data-ws-folder]')?.addEventListener('click', async () => {
      try {
        const res = await this.workspace.openLocalDirectory();
        if (!res.supported) {
          this.showToast(t('toastFolderUnsupported', this.lang));
        } else {
          this.loadActiveDocumentIntoEditor(true);
          this.showToast(t('toastFolderOpened', this.lang, res.name, res.count));
        }
      } catch (err) {
        if (err?.name !== 'AbortError') console.error(err);
      }
    });

    el.querySelectorAll('[data-file-id]').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        this.workspace.selectFile(row.dataset.fileId);
        this.loadActiveDocumentIntoEditor(true);
      });
    });

    el.querySelectorAll('[data-rename]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const file = this.workspace.getFileById(btn.dataset.rename);
        if (!file) return;
        const proposed = window.prompt(t('renamePrompt', this.lang), file.name);
        if (!proposed || proposed === file.name) return;
        const res = await this.workspace.renameFile(file.id, proposed);
        if (!res.ok) this.showToast(t(res.error, this.lang));
        else document.title = `${res.file.name} — markdown.md`;
      });
    });

    el.querySelectorAll('[data-delete]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const file = this.workspace.getFileById(btn.dataset.delete);
        if (!file) return;
        if (!window.confirm(t('deleteConfirm', this.lang, file.name))) return;
        await this.workspace.deleteFile(file.id);
        this.loadActiveDocumentIntoEditor(true);
      });
    });

    el.querySelectorAll('[data-ws-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.settings.editorPaneMode === PANE_MODE.PREVIEW) {
          this.updateSettings({ editorPaneMode: PANE_MODE.SPLIT });
        }
        this.editor.revealRange(Number(btn.dataset.wsJump));
      });
    });

    el.querySelectorAll('[data-bl-file]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fid = btn.dataset.blFile;
        const start = Number(btn.dataset.blStart);
        const end = Number(btn.dataset.blEnd);
        if (this.workspace.activeFileId !== fid) {
          this.workspace.selectFile(fid);
          this.loadActiveDocumentIntoEditor(true);
        }
        if (this.settings.editorPaneMode === PANE_MODE.PREVIEW) {
          this.updateSettings({ editorPaneMode: PANE_MODE.SPLIT });
        }
        this.editor.revealRange(start, end);
      });
    });
  }

  renderTabBar() {
    const el = this.els.tabBar;
    const activeId = this.workspace.activeFileId;
    el.innerHTML = this.workspace.openTabIds
      .map((id) => {
        const file = this.workspace.getFileById(id);
        if (!file) return '';
        return `
          <div class="tab-item${id === activeId ? ' active' : ''}" data-tab-id="${escapeHTML(id)}" role="tab" aria-selected="${id === activeId}">
            ${file.dirty ? '<span class="tab-dirty-dot"></span>' : ''}
            <span class="tab-name">${escapeHTML(file.name)}</span>
            <button type="button" class="tab-close" data-tab-close="${escapeHTML(id)}" aria-label="Close">×</button>
          </div>
        `;
      })
      .join('');

    el.querySelectorAll('[data-tab-id]').forEach((tab) => {
      tab.addEventListener('click', (e) => {
        if (e.target.closest('[data-tab-close]')) return;
        this.workspace.selectFile(tab.dataset.tabId);
        this.loadActiveDocumentIntoEditor(true);
      });
    });
    el.querySelectorAll('[data-tab-close]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.workspace.closeTab(btn.dataset.tabClose);
        this.loadActiveDocumentIntoEditor(true);
      });
    });
  }

  renderStatusBar() {
    const lang = this.lang;
    const stats = computeStatistics(this.editor.getValue());
    const st = this.editorStatus;
    const activeFile = this.workspace.getActiveFile();
    const preset = THEME_PRESETS.find((p) => p.id === this.settings.themePresetID);
    const presetName = preset ? preset.title[lang === 'en' ? 'en' : 'zh-Hans'] : '';

    const isFunctional = this.settings.interfaceStyle === INTERFACE_STYLE.FUNCTIONAL;

    this.els.statusBar.innerHTML = `
      <span>${escapeHTML(t('statusPosition', lang, st.line, st.column))}</span>
      ${st.selectedLength > 0 ? `<span>${escapeHTML(t('statusSelected', lang, st.selectedLength))}</span>` : ''}
      <span>· ${escapeHTML(activeFile?.name || t('untitledDocument', lang))}</span>
      <span class="spacer"></span>
      <button type="button" class="status-pill-btn" data-st-mode>${escapeHTML(isFunctional ? t('functionalMode', lang) : t('simpleMode', lang))}</button>
      <button type="button" class="status-pill-btn" data-st-theme>${escapeHTML(presetName)}</button>
      <button type="button" class="status-pill-btn" data-st-lang>${lang === 'en' ? 'EN' : '中文'}</button>
      <span>${escapeHTML(t('statusStats', lang, stats.words, stats.characters, stats.readingMinutes))}</span>
    `;

    this.els.statusBar.querySelector('[data-st-mode]')?.addEventListener('click', () =>
      this.updateSettings({
        interfaceStyle: isFunctional ? INTERFACE_STYLE.SIMPLE : INTERFACE_STYLE.FUNCTIONAL,
      })
    );

    this.els.statusBar.querySelector('[data-st-theme]')?.addEventListener('click', (e) =>
      this.showThemeMenu(e.currentTarget)
    );
    this.els.statusBar.querySelector('[data-st-lang]')?.addEventListener('click', () =>
      this.updateSettings({
        appLanguage: this.lang === APP_LANGUAGE.ENGLISH ? APP_LANGUAGE.CHINESE : APP_LANGUAGE.ENGLISH,
      })
    );
  }

  renderWelcomeCard() {
    const isEmpty = this.editor.getValue().trim().length === 0;
    const show =
      !this.welcomeDismissed &&
      isEmpty &&
      this.settings.interfaceStyle === INTERFACE_STYLE.SIMPLE &&
      !this.isFocusMode;

    this.els.welcomeOverlay.hidden = !show;
    if (!show) return;

    const lang = this.lang;
    const templates = DOCUMENT_TEMPLATES.filter((tpl) => tpl.id !== 'blank');
    this.els.welcomeOverlay.innerHTML = `
      <div class="welcome-card">
        <div class="welcome-icon">✦</div>
        <h2>${escapeHTML(t('startWriting', lang))}</h2>
        <p>${escapeHTML(t('welcomeSubtitle', lang))}</p>
        <div class="welcome-templates">
          ${templates
            .map(
              (tpl) =>
                `<button type="button" class="btn" data-tpl="${tpl.id}">${escapeHTML(tpl.title(lang))}</button>`
            )
            .join('')}
        </div>
        <div class="welcome-footer-actions">
          <button type="button" class="btn" data-welcome-import-txt>${escapeHTML(t('importTxtAction', lang))}</button>
          <button type="button" class="btn-link" data-dismiss-welcome>${escapeHTML(t('blankDocument', lang))}</button>
        </div>
      </div>
    `;

    this.els.welcomeOverlay.querySelectorAll('[data-tpl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tpl = DOCUMENT_TEMPLATES.find((x) => x.id === btn.dataset.tpl);
        if (!tpl) return;
        this.welcomeDismissed = true;
        const content = tpl.content(lang);
        this.editor.setValue(content, false);
        this.handleEditorTextChange(content);
        this.els.editorTextarea.focus();
      });
    });

    this.els.welcomeOverlay.querySelector('[data-welcome-import-txt]')?.addEventListener('click', () => {
      this.triggerTxtImport();
    });

    this.els.welcomeOverlay.querySelector('[data-dismiss-welcome]')?.addEventListener('click', () => {
      this.welcomeDismissed = true;
      this.renderWelcomeCard();
      this.els.editorTextarea.focus();
    });
  }

  // =========================================================================
  // Popover Menus
  // =========================================================================

  openPopoverMenu(anchorEl, items) {
    this.els.popoverRoot.innerHTML = '';
    const menu = document.createElement('div');
    menu.className = 'popover-menu';

    items.forEach((item) => {
      if (item.divider) {
        const d = document.createElement('div');
        d.className = 'popover-divider';
        menu.appendChild(d);
        return;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `popover-item${item.selected ? ' selected' : ''}`;
      btn.innerHTML = `<span>${escapeHTML(item.label)}</span>${item.shortcut ? `<kbd class="kbd-chip">${escapeHTML(item.shortcut)}</kbd>` : ''}`;
      btn.addEventListener('click', () => {
        close();
        item.action();
      });
      menu.appendChild(btn);
    });

    this.els.popoverRoot.appendChild(menu);

    const rect = anchorEl.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    let left = rect.left;
    let top = rect.bottom + 6;
    if (left + menuRect.width > window.innerWidth - 10) {
      left = Math.max(10, window.innerWidth - menuRect.width - 10);
    }
    if (top + menuRect.height > window.innerHeight - 10) {
      top = Math.max(10, rect.top - menuRect.height - 6);
    }
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;

    const close = () => {
      this.els.popoverRoot.innerHTML = '';
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
    const onOutside = (e) => {
      if (!menu.contains(e.target) && !anchorEl.contains(e.target)) close();
    };
    const onEsc = (e) => {
      if (e.key === 'Escape') close();
    };
    setTimeout(() => {
      document.addEventListener('mousedown', onOutside);
      document.addEventListener('keydown', onEsc);
    }, 0);
  }

  showThemeMenu(anchor) {
    const isEn = this.lang === APP_LANGUAGE.ENGLISH;
    this.openPopoverMenu(
      anchor,
      THEME_PRESETS.map((p) => ({
        label: p.title[isEn ? 'en' : 'zh-Hans'],
        selected: this.settings.themePresetID === p.id,
        action: () =>
          this.updateSettings({
            themePresetID: p.id,
            editorBackgroundHex: p.editorBackgroundHex,
            previewBackgroundHex: p.previewBackgroundHex,
            editorFontIdentifier: p.editorFontIdentifier,
            previewFontIdentifier: p.previewFontIdentifier,
          }),
      }))
    );
  }

  showExportMenu(anchor) {
    const lang = this.lang;
    this.openPopoverMenu(anchor, [
      { label: t('exportHTML', lang), shortcut: '⌥⌘E', action: () => this.exportHTML() },
      { label: t('exportPDF', lang), shortcut: '⌥⌘P', action: () => this.exportPDFPrint() },
      { label: t('copyHTML', lang), shortcut: '⌥⌘C', action: () => this.copyRenderedHTML() },
      { divider: true },
      { label: t('exportMD', lang), action: () => this.downloadMarkdown() },
    ]);
  }

  showNewDocumentMenu(anchor) {
    const lang = this.lang;
    this.openPopoverMenu(anchor, [
      ...DOCUMENT_TEMPLATES.map((tpl) => ({
        label: tpl.title(lang),
        action: async () => {
          const baseName = tpl.id === 'readme' ? 'README.md' : `${tpl.title(lang)}.md`;
          await this.workspace.createFile(baseName, tpl.content(lang));
          this.loadActiveDocumentIntoEditor(true);
        },
      })),
      { divider: true },
      {
        label: t('importTxtAction', lang),
        shortcut: '⌥⌘I',
        action: () => this.triggerTxtImport(),
      },
    ]);
  }

  // =========================================================================
  // Modals & Feature Actions
  // =========================================================================

  openPalette(mode = 'commands') {
    const lang = this.lang;
    const isEn = lang === APP_LANGUAGE.ENGLISH;
    const items = [];

    for (const f of this.workspace.files) {
      items.push({
        id: `file-${f.id}`,
        title: f.name,
        subtitle: f.path,
        category: 'file',
        glyph: '📄',
        keywords: f.path,
        action: () => {
          this.workspace.selectFile(f.id);
          this.loadActiveDocumentIntoEditor(true);
        },
      });
    }

    for (const h of extractOutline(this.editor.getValue())) {
      items.push({
        id: `heading-${h.id}`,
        title: `${'#'.repeat(h.level)} ${h.title}`,
        subtitle: isEn ? 'Jump to heading' : '跳转到标题',
        category: 'heading',
        glyph: '#',
        keywords: h.title,
        action: () => {
          if (this.settings.editorPaneMode === PANE_MODE.PREVIEW) {
            this.updateSettings({ editorPaneMode: PANE_MODE.SPLIT });
          }
          this.editor.revealRange(h.start);
        },
      });
    }

    items.push(
      {
        id: 'file-import-txt',
        title: t('importTxtAction', lang),
        subtitle: isEn
          ? 'Convert a plain text (.txt) file offline and open as Markdown'
          : '纯离线将 .txt 转换为 Markdown 文档并打开',
        category: 'file',
        glyph: '⇪',
        shortcut: '⌥⌘I',
        keywords: 'txt text import convert markdown 文本 导入 转换',
        action: () => this.triggerTxtImport(),
      },
      {
        id: 'ai-assistant',
        title: t('geminiTitle', lang),
        subtitle: isEn ? 'Write, polish, translate, diagrams & illustrations' : '流式写作、润色、翻译、生成 Mermaid 与配图',
        category: 'ai',
        glyph: '✦',
        shortcut: '⇧⌘G',
        keywords: 'gemini ai assistant write polish translate 写作 助手 润色 翻译',
        action: () => this.openGemini('write'),
      },
      {
        id: 'ai-polish',
        title: isEn ? 'Gemini: Polish Text' : 'Gemini：润色优化文本',
        category: 'ai',
        glyph: '✦',
        keywords: 'gemini polish 润色 改写',
        action: () => this.openGemini('write', 'polish'),
      },
      {
        id: 'ai-summarize',
        title: isEn ? 'Gemini: Summarize' : 'Gemini：生成摘要',
        category: 'ai',
        glyph: '✦',
        keywords: 'gemini summarize tldr 摘要 总结',
        action: () => this.openGemini('write', 'summarize'),
      },
      {
        id: 'ai-translate',
        title: isEn ? 'Gemini: Translate (EN ↔ 中文)' : 'Gemini：中英互译',
        category: 'ai',
        glyph: '🌐',
        keywords: 'gemini translate 翻译 中英',
        action: () => this.openGemini('write', 'translate'),
      },
      {
        id: 'ai-mermaid',
        title: isEn ? 'Gemini: Generate Mermaid Diagram' : 'Gemini：生成 Mermaid 图表',
        category: 'ai',
        glyph: '◈',
        keywords: 'gemini mermaid diagram flowchart 图表 流程图',
        action: () => this.openGemini('write', 'mermaidDiagram'),
      },
      {
        id: 'ai-illustrate',
        title: isEn ? 'Gemini: Generate Illustration (Nano Banana 2.1)' : 'Gemini：AI 生成文档配图 (Nano Banana 2.1)',
        category: 'ai',
        glyph: '🖼',
        keywords: 'gemini image illustration nano banana 配图 插画 生图',
        action: () => this.openGemini('illustrate'),
      },
      {
        id: 'table-visual',
        title: t('visualTableEditor', lang),
        category: 'table',
        glyph: '▦',
        shortcut: '⌥⌘M',
        keywords: 'table grid edit 表格 编辑',
        action: () => this.openTableEditor(),
      },
      {
        id: 'table-format',
        title: t('formatTable', lang),
        category: 'table',
        glyph: '≡',
        keywords: 'format align table 格式化 表格 对齐',
        action: () => this.formatCurrentTable(),
      }
    );

    for (const act of FORMATTING_ACTIONS) {
      items.push({
        id: `fmt-${act.id}`,
        title: t(act.key, lang),
        subtitle: isEn ? 'Markdown formatting' : 'Markdown 格式操作',
        category: 'format',
        glyph: '¶',
        shortcut: act.shortcut || null,
        keywords: `${act.id} ${t(act.key, 'en')} ${t(act.key, 'zh-Hans')}`,
        action: () => this.editor.applyFormatting(act.id),
      });
    }

    for (const pMode of [PANE_MODE.SPLIT, PANE_MODE.EDITOR, PANE_MODE.PREVIEW]) {
      items.push({
        id: `pane-${pMode}`,
        title: t(pMode, lang),
        subtitle: isEn ? 'Switch pane mode' : '切换编辑/预览布局',
        category: 'view',
        glyph: '◫',
        keywords: `pane view split editor preview ${pMode} 布局 面板`,
        action: () => this.updateSettings({ editorPaneMode: pMode }),
      });
    }

    items.push({
      id: 'view-toggle-mode',
      title:
        this.settings.interfaceStyle === INTERFACE_STYLE.SIMPLE
          ? t('functionalMode', lang)
          : t('simpleMode', lang),
      subtitle: isEn ? 'Switch interface style' : '切换简洁模式 / 功能模式',
      category: 'view',
      glyph: '◧',
      keywords: 'simple functional workspace mode 简洁 功能 工作区',
      action: () =>
        this.updateSettings({
          interfaceStyle:
            this.settings.interfaceStyle === INTERFACE_STYLE.SIMPLE
              ? INTERFACE_STYLE.FUNCTIONAL
              : INTERFACE_STYLE.SIMPLE,
        }),
    });

    for (const preset of THEME_PRESETS) {
      items.push({
        id: `theme-${preset.id}`,
        title: `${isEn ? 'Theme: ' : '切换主题：'}${preset.title[isEn ? 'en' : 'zh-Hans']}`,
        subtitle: preset.subtitle[isEn ? 'en' : 'zh-Hans'],
        category: 'view',
        glyph: '◐',
        keywords: `theme preset ${preset.id} ${preset.title.en} ${preset.title['zh-Hans']} 主题 配色`,
        action: () =>
          this.updateSettings({
            themePresetID: preset.id,
            editorBackgroundHex: preset.editorBackgroundHex,
            previewBackgroundHex: preset.previewBackgroundHex,
            editorFontIdentifier: preset.editorFontIdentifier,
            previewFontIdentifier: preset.previewFontIdentifier,
          }),
      });
    }

    items.push(
      {
        id: 'view-frontmatter',
        title: 'Front Matter',
        subtitle: isEn ? 'Edit YAML document metadata' : '编辑文档 YAML 元数据',
        category: 'format',
        glyph: '▤',
        shortcut: '⇧⌘,',
        keywords: 'front matter yaml metadata 元数据',
        action: () => this.openFrontMatter(),
      },
      {
        id: 'view-settings',
        title: t('settings', lang),
        category: 'view',
        glyph: '⚙',
        shortcut: '⌘,',
        keywords: 'settings preferences 设置 偏好',
        action: () => this.openSettings(),
      },
      {
        id: 'export-html',
        title: t('exportHTML', lang),
        category: 'export',
        glyph: '↗',
        shortcut: '⌥⌘E',
        keywords: 'export html 导出',
        action: () => this.exportHTML(),
      },
      {
        id: 'export-pdf',
        title: t('exportPDF', lang),
        category: 'export',
        glyph: '↗',
        shortcut: '⌥⌘P',
        keywords: 'export pdf print 导出 打印',
        action: () => this.exportPDFPrint(),
      },
      {
        id: 'export-copy-html',
        title: t('copyHTML', lang),
        category: 'export',
        glyph: '⎘',
        shortcut: '⌥⌘C',
        keywords: 'copy html 复制',
        action: () => this.copyRenderedHTML(),
      }
    );

    openCommandPalette({ root: this.els.modalRoot, mode, items, lang });
  }

  openFrontMatter() {
    openFrontMatterModal({
      root: this.els.modalRoot,
      markdown: this.editor.getValue(),
      lang: this.lang,
      onApply: (updated) => {
        this.editor.setValue(updated, true);
        this.handleEditorTextChange(updated);
      },
    });
  }

  openTableEditor() {
    openTableEditorModal({
      root: this.els.modalRoot,
      markdown: this.editor.getValue(),
      cursorLocation: this.editorStatus.cursorLocation,
      lang: this.lang,
      onApply: (updated, selStart, selEnd) => {
        this.editor.setValue(updated, true);
        this.handleEditorTextChange(updated);
        this.editor.revealRange(selStart, selEnd);
      },
    });
  }

  formatCurrentTable() {
    const res = formatTableAt(this.editorStatus.cursorLocation, this.editor.getValue());
    if (!res) {
      this.showToast(t('toastNoTableAtCursor', this.lang));
      return;
    }
    this.editor.setValue(res.updatedMarkdown, true);
    this.handleEditorTextChange(res.updatedMarkdown);
    this.editor.revealRange(res.start, res.end);
    this.showToast(t('toastFormattedTable', this.lang));
  }

  openSettings() {
    openSettingsModal({
      root: this.els.modalRoot,
      settings: this.settings,
      onUpdateSettings: (patch) => this.updateSettings(patch),
      onResetDefaults: () => this.resetSettings(),
    });
  }

  openGemini(initialTab = 'write', initialAction = null) {
    openGeminiAssistantModal({
      root: this.els.modalRoot,
      markdown: this.editor.getValue(),
      selection: this.editor.getSelection(),
      settings: this.settings,
      initialTab,
      initialAction,
      onUpdateSettings: (patch) => this.updateSettings(patch),
      onApplyText: (updated, start, end) => {
        this.editor.setValue(updated, true);
        this.handleEditorTextChange(updated);
        if (this.settings.editorPaneMode === PANE_MODE.PREVIEW) {
          this.updateSettings({ editorPaneMode: PANE_MODE.SPLIT });
        }
        this.editor.revealRange(start, end);
      },
      onSaveAndInsertImage: async (generatedImage) => {
        const folder =
          this.settings.imageAssetFolderMode === IMAGE_FOLDER_MODE.PER_DOCUMENT
            ? `Assets/${this.activeDocStem().replace(/[/:\\]/g, '-')}`
            : 'Assets';
        const stem = `gemini-${Date.now()}`;
        const saved = await this.workspace.saveImageAsset(
          generatedImage.blob,
          `${stem}.${generatedImage.ext}`,
          folder
        );
        const md = `\n\n![${stem}](${encodeURI(saved.relativePath)})\n\n`;
        const sel = this.editor.getSelection();
        this.editor.replaceRange(sel.end, sel.end, md, sel.end + md.length);
        this.showToast(t('toastImageInserted', this.lang));
      },
    });
  }

  enterFocusMode() {
    this.paneModeBeforeFocus = this.settings.editorPaneMode;
    this.isFocusMode = true;
    this.applyAppearanceAndLayout();
    this.els.editorTextarea.focus();
  }

  exitFocusMode() {
    this.isFocusMode = false;
    this.settings.editorPaneMode = this.paneModeBeforeFocus;
    this.applyAppearanceAndLayout();
    this.renderAllChrome();
  }

  // =========================================================================
  // Export & Copy
  // =========================================================================

  exportHTML() {
    const html = buildExportHTMLDocument(this.editor.getValue(), this.settings, {
      resolveImageSrc: (src) => this.workspace.resolveImageSrc(src),
      title: this.activeDocStem(),
    });
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${this.activeDocStem()}.html`;
    a.click();
    URL.revokeObjectURL(url);
    this.showToast(t('toastExportedHTML', this.lang));
  }

  exportPDFPrint() {
    this.updatePreview(true);
    setTimeout(() => window.print(), 120);
  }

  async copyRenderedHTML() {
    const html = buildExportHTMLDocument(this.editor.getValue(), this.settings, {
      resolveImageSrc: (src) => this.workspace.resolveImageSrc(src),
      title: this.activeDocStem(),
    });
    try {
      if (window.ClipboardItem && navigator.clipboard?.write) {
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': new Blob([html], { type: 'text/html' }),
            'text/plain': new Blob([html], { type: 'text/plain' }),
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(html);
      }
      this.showToast(t('toastCopiedHTML', this.lang));
    } catch (_) {}
  }

  downloadMarkdown() {
    const active = this.workspace.getActiveFile();
    const filename = active?.name || 'Document.md';
    const blob = new Blob([this.editor.getValue()], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    this.showToast(t('toastExportedMD', this.lang));
  }

  // =========================================================================
  // Split Divider, File Input, Global Shortcuts & Toasts
  // =========================================================================

  initSplitDivider() {
    const divider = this.els.splitDivider;
    const container = this.els.splitContainer;

    const onPointerDown = (e) => {
      e.preventDefault();
      divider.classList.add('dragging');
      const rect = container.getBoundingClientRect();

      const onMove = (ev) => {
        const x = ev.clientX - rect.left;
        const ratio = Math.min(Math.max(x / Math.max(rect.width, 1), 0.22), 0.78);
        this.settings.splitRatio = ratio;
        this.els.editorPane.style.flexBasis = `${(ratio * 100).toFixed(2)}%`;
      };

      const onUp = () => {
        divider.classList.remove('dragging');
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        try {
          localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(this.settings));
        } catch (_) {}
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    };

    divider.addEventListener('pointerdown', onPointerDown);
    this.els.exitFocusBtn.addEventListener('click', () => this.exitFocusMode());
  }

  initHiddenFileImport() {
    this.els.hiddenFileInput.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (files.length) {
        await this.handleIncomingFiles(files);
      }
    });

    this.els.hiddenTxtFileInput?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (files.length) {
        await this.handleIncomingFiles(files);
      }
    });
  }

  triggerTxtImport() {
    this.els.hiddenTxtFileInput?.click();
  }

  async handleIncomingFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    if (files.length === 1 && isTxtFilename(files[0].name)) {
      const fileInfo = await readTxtFile(files[0]);
      openTxtImportModal({
        root: this.els.modalRoot,
        fileInfo,
        workspaceMode: this.workspace.mode,
        localRootName: this.workspace.localRootName,
        lang: this.lang,
        onRepick: () => this.triggerTxtImport(),
        onConfirm: async ({ filename, markdown, alsoDownload }) => {
          const created = await this.workspace.createFile(filename, markdown);
          this.loadActiveDocumentIntoEditor(true);
          this.renderAllChrome();
          if (alsoDownload) {
            this.downloadMarkdownContent(created.name, markdown);
          }
          if (this.workspace.lastPersistFailed) {
            this.showToast(t('toastStorageQuotaWarn', this.lang));
          } else {
            this.showToast(t('toastTxtConverted', this.lang, created.name));
          }
        },
      });
      return;
    }

    const imported = await this.workspace.importFileObjects(files);
    if (imported.length) {
      this.loadActiveDocumentIntoEditor(true);
      this.renderAllChrome();
      if (this.workspace.lastPersistFailed) {
        this.showToast(t('toastStorageQuotaWarn', this.lang));
      } else if (files.some((f) => isTxtFilename(f.name))) {
        this.showToast(t('toastTxtConverted', this.lang, imported[imported.length - 1].name));
      }
    }
  }

  downloadMarkdownContent(filename, content) {
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'Document.md';
    a.click();
    URL.revokeObjectURL(url);
  }

  initGlobalShortcuts() {
    document.addEventListener('keydown', (e) => {
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (e.key === 'Escape' && this.isFocusMode && !this.els.modalRoot.innerHTML) {
        this.exitFocusMode();
        return;
      }

      if (!mod) return;

      // ⇧⌘P Command Palette / ⌘P Quick Open
      if (key === 'p' && e.shiftKey && !e.altKey) {
        e.preventDefault();
        this.openPalette('commands');
        return;
      }
      if (key === 'p' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        this.openPalette('quickOpen');
        return;
      }
      // ⇧⌘G Gemini AI
      if (key === 'g' && e.shiftKey && !e.altKey) {
        e.preventDefault();
        this.openGemini();
        return;
      }
      // ⌥⌘M Visual Table Editor
      if (key === 'm' && e.altKey) {
        e.preventDefault();
        this.openTableEditor();
        return;
      }
      // ⇧⌘, Front Matter / ⌘, Settings
      if (e.key === ',' || e.key === '<') {
        e.preventDefault();
        if (e.shiftKey) this.openFrontMatter();
        else this.openSettings();
        return;
      }
      // ⌘S Save
      if (key === 's' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        this.workspace.saveFileToDisk().then(() => this.showToast(t('toastSaved', this.lang)));
        return;
      }
      // ⌘F Find & Replace
      if (key === 'f' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        this.editor.openFindBar();
        return;
      }
      // ⌥⌘1 / 2 / 3 Pane Mode
      if (e.altKey && (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3')) {
        e.preventDefault();
        const mode =
          e.code === 'Digit1' ? PANE_MODE.SPLIT : e.code === 'Digit2' ? PANE_MODE.EDITOR : PANE_MODE.PREVIEW;
        this.updateSettings({ editorPaneMode: mode });
        return;
      }
      // ⌥⌘I Import TXT to Markdown
      if (e.altKey && key === 'i') {
        e.preventDefault();
        this.triggerTxtImport();
        return;
      }
      // ⌥⌘E Export HTML / ⌥⌘P Export PDF / ⌥⌘C Copy HTML
      if (e.altKey && key === 'e') {
        e.preventDefault();
        this.exportHTML();
        return;
      }
      if (e.altKey && key === 'p') {
        e.preventDefault();
        this.exportPDFPrint();
        return;
      }
      if (e.altKey && key === 'c') {
        e.preventDefault();
        this.copyRenderedHTML();
        return;
      }

      // Formatting shortcuts when editor is active (and no modal open)
      if (this.els.modalRoot.innerHTML) return;
      if (key === 'b' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        this.editor.applyFormatting('bold');
      } else if (key === 'i' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        this.editor.applyFormatting('italic');
      } else if (key === 'k' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        this.editor.applyFormatting('link');
      } else if (key === 'c' && e.shiftKey && !e.altKey) {
        e.preventDefault();
        this.editor.applyFormatting('inlineCode');
      } else if (key === 't' && e.shiftKey && !e.altKey) {
        e.preventDefault();
        this.editor.applyFormatting('taskList');
      }
    });
  }

  showToast(message) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    this.els.toastRoot.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 2400);
  }
}

window.markdownWebApp = new MarkdownWebApp();
