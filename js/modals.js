import { APP_LANGUAGE, t } from './i18n.js';
import {
  THEME_PRESETS,
  FONT_CHOICES,
  INTERFACE_STYLE,
  IMAGE_FOLDER_MODE,
  sampleCustomCSS,
  DEFAULT_SETTINGS,
  isDarkHex,
} from './themes.js';
import {
  fuzzyScore,
  parseFrontMatter,
  applyFrontMatter,
  computeStatistics,
} from './markdown-utils.js';
import {
  createDefaultTable,
  findTableAt,
  formatTableModel,
  nextAlignment,
} from './table-utils.js';
import { escapeHTML } from './renderer.js';
import {
  TXT_CONVERSION_MODE,
  convertTxtToMarkdown,
  normalizeMarkdownFilename,
} from './txt-converter.js';
import {
  GEMINI_TEXT_MODELS,
  GEMINI_IMAGE_MODELS,
  GEMINI_WRITING_ACTIONS,
  loadGeminiApiKey,
  saveGeminiApiKey,
  buildWritingPrompt,
  suggestIllustrationPrompt,
  streamGeminiInteraction,
  generateGeminiImage,
} from './gemini.js';

function createModalBackdrop(root, id, onClose) {
  root.innerHTML = '';
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.id = id;

  const onEsc = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  };
  const close = () => {
    document.removeEventListener('keydown', onEsc);
    root.innerHTML = '';
    onClose?.();
  };

  backdrop.addEventListener('mousedown', (e) => {
    if (e.target === backdrop) close();
  });
  document.addEventListener('keydown', onEsc);
  root.appendChild(backdrop);
  return { backdrop, close };
}

// =========================================================================
// 1. Command Palette & Quick Open
// =========================================================================

const CATEGORY_LABELS = {
  file: { 'zh-Hans': '文件', en: 'File' },
  heading: { 'zh-Hans': '大纲', en: 'Outline' },
  ai: { 'zh-Hans': 'Gemini AI', en: 'Gemini AI' },
  format: { 'zh-Hans': '格式', en: 'Format' },
  table: { 'zh-Hans': '表格', en: 'Table' },
  view: { 'zh-Hans': '视图', en: 'View' },
  export: { 'zh-Hans': '导出', en: 'Export' },
};

export function openCommandPalette({ root, mode = 'commands', items = [], lang = APP_LANGUAGE.CHINESE }) {
  const { backdrop, close } = createModalBackdrop(root, 'command-palette-modal');
  backdrop.classList.add('modal-top');

  const panel = document.createElement('div');
  panel.className = 'palette-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.innerHTML = `
    <div class="palette-header">
      <span class="palette-icon">${mode === 'quickOpen' ? '⌕' : '⌘'}</span>
      <input type="text" class="palette-input" placeholder="${escapeHTML(
        mode === 'quickOpen' ? t('quickOpenPlaceholder', lang) : t('commandPalettePlaceholder', lang)
      )}" autocomplete="off" spellcheck="false" />
      <kbd class="kbd-chip">ESC</kbd>
    </div>
    <div class="palette-list"></div>
    <div class="palette-footer">
      <span>${escapeHTML(t('commandPaletteTip', lang))}</span>
      <span class="mono">↑↓ · ⏎</span>
    </div>
  `;
  backdrop.appendChild(panel);

  const input = panel.querySelector('.palette-input');
  const listEl = panel.querySelector('.palette-list');
  let selectedIdx = 0;
  let currentMatches = [];

  const computeMatches = () => {
    const raw = input.value.trim();
    let scoped = items;
    let q = raw;
    if (raw.startsWith('#')) {
      scoped = items.filter((it) => it.category === 'heading');
      q = raw.slice(1).trim();
    } else if (raw.startsWith('>')) {
      scoped = items.filter((it) => it.category !== 'file' && it.category !== 'heading');
      q = raw.slice(1).trim();
    } else if (mode === 'quickOpen') {
      scoped = items.filter((it) => it.category === 'file' || it.category === 'heading');
    }

    if (!q) return scoped.slice(0, 40);
    return scoped
      .map((item) => {
        const titleScore = fuzzyScore(q, item.title) || 0;
        const combined = fuzzyScore(q, `${item.title} ${item.subtitle || ''} ${item.keywords || ''}`) || 0;
        const score = Math.max(titleScore * 2, combined);
        return score > 0 ? { item, score } : null;
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score)
      .slice(0, 40)
      .map((x) => x.item);
  };

  const execute = (item) => {
    close();
    requestAnimationFrame(() => item.action?.());
  };

  const renderList = () => {
    currentMatches = computeMatches();
    if (selectedIdx >= currentMatches.length) selectedIdx = 0;
    if (!currentMatches.length) {
      listEl.innerHTML = `<div class="palette-empty">${escapeHTML(t('commandPaletteEmpty', lang))}</div>`;
      return;
    }

    listEl.innerHTML = currentMatches
      .map((item, idx) => {
        const catLabel = CATEGORY_LABELS[item.category]?.[lang === 'en' ? 'en' : 'zh-Hans'] || item.category;
        return `
          <button type="button" class="palette-item${idx === selectedIdx ? ' selected' : ''}" data-idx="${idx}">
            <span class="palette-item-glyph">${escapeHTML(item.glyph || '•')}</span>
            <span class="palette-item-body">
              <span class="palette-item-title">${escapeHTML(item.title)}</span>
              ${item.subtitle ? `<span class="palette-item-sub">${escapeHTML(item.subtitle)}</span>` : ''}
            </span>
            <span class="palette-cat">${escapeHTML(catLabel)}</span>
            ${item.shortcut ? `<kbd class="kbd-chip">${escapeHTML(item.shortcut)}</kbd>` : ''}
          </button>
        `;
      })
      .join('');

    listEl.querySelectorAll('.palette-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = currentMatches[Number(btn.dataset.idx)];
        if (item) execute(item);
      });
      btn.addEventListener('mouseenter', () => {
        selectedIdx = Number(btn.dataset.idx);
        listEl.querySelectorAll('.palette-item').forEach((el, i) => {
          el.classList.toggle('selected', i === selectedIdx);
        });
      });
    });

    const activeBtn = listEl.querySelector('.palette-item.selected');
    activeBtn?.scrollIntoView({ block: 'nearest' });
  };

  input.addEventListener('input', () => {
    selectedIdx = 0;
    renderList();
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (currentMatches.length) {
        selectedIdx = (selectedIdx + 1) % currentMatches.length;
        renderList();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (currentMatches.length) {
        selectedIdx = (selectedIdx - 1 + currentMatches.length) % currentMatches.length;
        renderList();
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (currentMatches[selectedIdx]) execute(currentMatches[selectedIdx]);
    }
  });

  renderList();
  input.focus();
}

// =========================================================================
// 2. Front Matter Editor Modal
// =========================================================================

export function openFrontMatterModal({ root, markdown, lang, onApply }) {
  const { backdrop, close } = createModalBackdrop(root, 'frontmatter-modal');
  const fields = parseFrontMatter(markdown);
  if (!fields.date) fields.date = new Date().toISOString().slice(0, 10);

  const modal = document.createElement('div');
  modal.className = 'modal-dialog modal-sm';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.innerHTML = `
    <div class="modal-header">
      <h2>Front Matter</h2>
      <button type="button" class="icon-btn" data-close aria-label="Close">×</button>
    </div>
    <div class="modal-body form-grid">
      <label class="form-row">
        <span>${escapeHTML(t('fmTitle', lang))}</span>
        <input type="text" data-fm="title" value="${escapeHTML(fields.title)}" />
      </label>
      <label class="form-row">
        <span>${escapeHTML(t('fmTags', lang))}</span>
        <input type="text" data-fm="tags" value="${escapeHTML(fields.tags)}" placeholder="tag1, tag2" />
      </label>
      <label class="form-row">
        <span>${escapeHTML(t('fmDate', lang))}</span>
        <input type="text" data-fm="date" value="${escapeHTML(fields.date)}" />
      </label>
      <label class="form-row form-row-check">
        <span>${escapeHTML(t('fmDraft', lang))}</span>
        <input type="checkbox" data-fm="draft" ${fields.draft ? 'checked' : ''} />
      </label>
      <label class="form-row form-row-col">
        <span>${escapeHTML(t('fmExtra', lang))}</span>
        <textarea data-fm="extra" rows="4" class="mono">${escapeHTML(fields.extra)}</textarea>
      </label>
    </div>
    <div class="modal-footer">
      <button type="button" class="btn" data-close>${escapeHTML(t('cancel', lang))}</button>
      <button type="button" class="btn btn-primary" data-apply>${escapeHTML(t('apply', lang))}</button>
    </div>
  `;
  backdrop.appendChild(modal);

  modal.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
  modal.querySelector('[data-apply]').addEventListener('click', () => {
    const nextFields = {
      title: modal.querySelector('[data-fm="title"]').value,
      tags: modal.querySelector('[data-fm="tags"]').value,
      date: modal.querySelector('[data-fm="date"]').value,
      draft: modal.querySelector('[data-fm="draft"]').checked,
      extra: modal.querySelector('[data-fm="extra"]').value,
    };
    const updated = applyFrontMatter(nextFields, markdown);
    onApply(updated);
    close();
  });

  modal.querySelector('[data-fm="title"]').focus();
}

// =========================================================================
// 3. Visual Markdown Table Editor Modal
// =========================================================================

export function openTableEditorModal({ root, markdown, cursorLocation, lang, onApply }) {
  const { backdrop, close } = createModalBackdrop(root, 'table-editor-modal');
  const located = findTableAt(cursorLocation, markdown);
  const model = located
    ? {
        headers: [...located.model.headers],
        alignments: [...located.model.alignments],
        rows: located.model.rows.map((r) => [...r]),
      }
    : createDefaultTable(lang);

  const modal = document.createElement('div');
  modal.className = 'modal-dialog modal-lg';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.innerHTML = `
    <div class="modal-header">
      <h2>${escapeHTML(located ? t('editTableTitle', lang) : t('insertTableTitle', lang))}</h2>
      <div class="modal-header-actions">
        <button type="button" class="btn btn-sm" data-add-col>+ ${escapeHTML(t('addColumn', lang))}</button>
        <button type="button" class="btn btn-sm" data-add-row>+ ${escapeHTML(t('addRow', lang))}</button>
        <button type="button" class="icon-btn" data-close aria-label="Close">×</button>
      </div>
    </div>
    <div class="modal-body table-editor-scroll">
      <div class="table-grid-host"></div>
    </div>
    <div class="modal-footer">
      <span class="muted-note" data-table-summary></span>
      <div class="spacer"></div>
      <button type="button" class="btn" data-close>${escapeHTML(t('cancel', lang))}</button>
      <button type="button" class="btn btn-primary" data-apply>${escapeHTML(t('apply', lang))}</button>
    </div>
  `;
  backdrop.appendChild(modal);

  const gridHost = modal.querySelector('.table-grid-host');
  const summaryEl = modal.querySelector('[data-table-summary]');

  const alignGlyph = (a) => (a === 'center' ? '⫶' : a === 'right' ? '⇥' : '⇤');

  const renderGrid = () => {
    const cols = model.headers.length;
    summaryEl.textContent = t('tableSummary', lang, cols, model.rows.length);

    let html = `<table class="table-editor-table"><thead><tr><th class="row-num-col">#</th>`;
    for (let c = 0; c < cols; c++) {
      html += `
        <th>
          <div class="col-controls">
            <button type="button" class="btn-xs" data-align-col="${c}" title="${escapeHTML(t('toggleAlignment', lang))}">${alignGlyph(model.alignments[c])} ${model.alignments[c]}</button>
            ${cols > 1 ? `<button type="button" class="btn-xs btn-danger-ghost" data-del-col="${c}" title="${escapeHTML(t('deleteColumn', lang))}">×</button>` : ''}
          </div>
          <input type="text" class="table-cell-input table-header-input" data-header="${c}" placeholder="${escapeHTML(t('headerPlaceholder', lang))}" value="${escapeHTML(model.headers[c])}" />
        </th>
      `;
    }
    html += `<th class="row-action-col"></th></tr></thead><tbody>`;

    model.rows.forEach((row, rIdx) => {
      html += `<tr><td class="row-num-col">${rIdx + 1}</td>`;
      for (let c = 0; c < cols; c++) {
        html += `<td><input type="text" class="table-cell-input" data-row="${rIdx}" data-col="${c}" value="${escapeHTML(row[c] || '')}" /></td>`;
      }
      html += `<td class="row-action-col"><button type="button" class="btn-xs btn-danger-ghost" data-del-row="${rIdx}" title="${escapeHTML(t('deleteRow', lang))}">✕</button></td></tr>`;
    });

    html += `</tbody></table>`;
    gridHost.innerHTML = html;

    gridHost.querySelectorAll('[data-align-col]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = Number(btn.dataset.alignCol);
        model.alignments[c] = nextAlignment(model.alignments[c]);
        renderGrid();
      });
    });
    gridHost.querySelectorAll('[data-del-col]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = Number(btn.dataset.delCol);
        if (model.headers.length <= 1) return;
        model.headers.splice(c, 1);
        model.alignments.splice(c, 1);
        model.rows.forEach((r) => r.splice(c, 1));
        renderGrid();
      });
    });
    gridHost.querySelectorAll('[data-del-row]').forEach((btn) => {
      btn.addEventListener('click', () => {
        model.rows.splice(Number(btn.dataset.delRow), 1);
        renderGrid();
      });
    });
    gridHost.querySelectorAll('[data-header]').forEach((inp) => {
      inp.addEventListener('input', () => {
        model.headers[Number(inp.dataset.header)] = inp.value;
      });
    });
    gridHost.querySelectorAll('[data-row]').forEach((inp) => {
      inp.addEventListener('input', () => {
        model.rows[Number(inp.dataset.row)][Number(inp.dataset.col)] = inp.value;
      });
    });
  };

  modal.querySelector('[data-add-col]').addEventListener('click', () => {
    model.headers.push(t('columnLabel', lang, model.headers.length + 1));
    model.alignments.push('left');
    model.rows.forEach((r) => r.push(''));
    renderGrid();
  });

  modal.querySelector('[data-add-row]').addEventListener('click', () => {
    model.rows.push(Array(model.headers.length).fill(''));
    renderGrid();
  });

  modal.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
  modal.querySelector('[data-apply]').addEventListener('click', () => {
    const formatted = formatTableModel(model);
    if (located) {
      const updated = markdown.slice(0, located.start) + formatted + markdown.slice(located.end);
      onApply(updated, located.start, located.start + formatted.length);
    } else {
      const safeLoc = Math.min(Math.max(cursorLocation, 0), markdown.length);
      const lead = safeLoc > 0 && !markdown.slice(0, safeLoc).endsWith('\n\n') ? '\n\n' : '';
      const trail = safeLoc < markdown.length && !markdown.slice(safeLoc).startsWith('\n\n') ? '\n\n' : '';
      const snippet = `${lead}${formatted}${trail}`;
      const updated = markdown.slice(0, safeLoc) + snippet + markdown.slice(safeLoc);
      onApply(updated, safeLoc + lead.length, safeLoc + lead.length + formatted.length);
    }
    close();
  });

  renderGrid();
}

// =========================================================================
// 4. Settings Modal (Full Parity with macOS SettingsView)
// =========================================================================

export function openSettingsModal({ root, settings, onUpdateSettings, onResetDefaults }) {
  const { backdrop, close } = createModalBackdrop(root, 'settings-modal');
  let cur = { ...settings };

  const modal = document.createElement('div');
  modal.className = 'modal-dialog modal-settings';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  backdrop.appendChild(modal);

  const render = () => {
    const lang = cur.appLanguage || APP_LANGUAGE.CHINESE;
    const isEn = lang === APP_LANGUAGE.ENGLISH;
    const keyConfigured = Boolean(loadGeminiApiKey());

    const fontOptions = (selectedId) =>
      FONT_CHOICES.map((f) => {
        const label = f.labelKey ? t(f.labelKey, lang) : f.label;
        return `<option value="${escapeHTML(f.id)}"${f.id === selectedId ? ' selected' : ''}>${escapeHTML(label)}</option>`;
      }).join('');

    const presetCards = THEME_PRESETS.map((p) => {
      const isSelected =
        cur.themePresetID === p.id &&
        cur.previewBackgroundHex.toLowerCase() === p.previewBackgroundHex.toLowerCase();
      const accent = p.previewLinkHex || (isDarkHex(p.previewBackgroundHex) ? '#7DC2FF' : '#0D66D9');
      return `
        <button type="button" class="preset-card${isSelected ? ' selected' : ''}" data-preset="${p.id}">
          <span class="preset-swatch">
            <span style="background:${p.editorBackgroundHex}"></span>
            <span style="background:${p.previewBackgroundHex}">
              <i class="preset-dot" style="background:${accent}"></i>
            </span>
          </span>
          <span class="preset-info">
            <strong>${escapeHTML(p.title[isEn ? 'en' : 'zh-Hans'])}</strong>
            <small>${escapeHTML(p.subtitle[isEn ? 'en' : 'zh-Hans'])}</small>
          </span>
        </button>
      `;
    }).join('');

    modal.innerHTML = `
      <div class="modal-header">
        <h2>${escapeHTML(t('settings', lang))}</h2>
        <button type="button" class="icon-btn" data-close aria-label="Close">×</button>
      </div>
      <div class="modal-body settings-scroll">
        <section class="settings-card">
          <h3>${escapeHTML(t('interfaceStyle', lang))}</h3>
          <div class="settings-row">
            <span>${escapeHTML(t('appLanguage', lang))}</span>
            <div class="segmented" data-seg="appLanguage">
              <button type="button" data-val="zh-Hans" class="${lang === 'zh-Hans' ? 'active' : ''}">${escapeHTML(t('chinese', lang))}</button>
              <button type="button" data-val="en" class="${lang === 'en' ? 'active' : ''}">${escapeHTML(t('english', lang))}</button>
            </div>
          </div>
          <div class="settings-row">
            <span>${escapeHTML(t('interfaceStyle', lang))}</span>
            <div class="segmented" data-seg="interfaceStyle">
              <button type="button" data-val="${INTERFACE_STYLE.SIMPLE}" class="${cur.interfaceStyle === INTERFACE_STYLE.SIMPLE ? 'active' : ''}">${escapeHTML(t('simpleMode', lang))}</button>
              <button type="button" data-val="${INTERFACE_STYLE.FUNCTIONAL}" class="${cur.interfaceStyle === INTERFACE_STYLE.FUNCTIONAL ? 'active' : ''}">${escapeHTML(t('functionalMode', lang))}</button>
            </div>
          </div>
          <label class="settings-toggle">
            <input type="checkbox" data-check="linkedSelectionHighlightEnabled" ${cur.linkedSelectionHighlightEnabled ? 'checked' : ''} />
            <span>${escapeHTML(t('linkedSelectionHighlight', lang))}</span>
          </label>
          <p class="settings-note">${escapeHTML(t('interfaceStyleNote', lang))}</p>
        </section>

        <section class="settings-card">
          <h3>${escapeHTML(t('themePresets', lang))}</h3>
          <div class="preset-grid">${presetCards}</div>
          <p class="settings-note">${escapeHTML(t('themePresetsNote', lang))}</p>
        </section>

        <section class="settings-card">
          <h3>${escapeHTML(t('editorArea', lang))}</h3>
          <div class="settings-row">
            <span>${escapeHTML(t('backgroundColor', lang))}</span>
            <div class="color-picker-wrap">
              <input type="color" data-val-input="editorBackgroundHex" value="${escapeHTML(cur.editorBackgroundHex)}" />
              <span class="mono">${escapeHTML(cur.editorBackgroundHex)}</span>
            </div>
          </div>
          <div class="settings-row">
            <span>${escapeHTML(t('font', lang))}</span>
            <select data-select="editorFontIdentifier">${fontOptions(cur.editorFontIdentifier)}</select>
          </div>
          <div class="settings-row">
            <span>${escapeHTML(t('fontSize', lang))}</span>
            <div class="range-wrap">
              <input type="range" min="11" max="30" step="1" data-range="editorFontSize" value="${cur.editorFontSize}" />
              <span class="mono" data-range-label="editorFontSize">${cur.editorFontSize} px</span>
            </div>
          </div>
        </section>

        <section class="settings-card">
          <h3>${escapeHTML(t('previewArea', lang))}</h3>
          <div class="settings-row">
            <span>${escapeHTML(t('backgroundColor', lang))}</span>
            <div class="color-picker-wrap">
              <input type="color" data-val-input="previewBackgroundHex" value="${escapeHTML(cur.previewBackgroundHex)}" />
              <span class="mono">${escapeHTML(cur.previewBackgroundHex)}</span>
            </div>
          </div>
          <div class="settings-row">
            <span>${escapeHTML(t('font', lang))}</span>
            <select data-select="previewFontIdentifier">${fontOptions(cur.previewFontIdentifier)}</select>
          </div>
          <div class="settings-row">
            <span>${escapeHTML(t('fontSize', lang))}</span>
            <div class="range-wrap">
              <input type="range" min="11" max="32" step="1" data-range="previewFontSize" value="${cur.previewFontSize}" />
              <span class="mono" data-range-label="previewFontSize">${cur.previewFontSize} px</span>
            </div>
          </div>
          <label class="settings-toggle">
            <input type="checkbox" data-check="preservePreviewSoftBreaks" ${cur.preservePreviewSoftBreaks ? 'checked' : ''} />
            <span>${escapeHTML(t('preserveMarkdownSoftBreaks', lang))}</span>
          </label>
          <label class="settings-toggle">
            <input type="checkbox" data-check="allowRawHTML" ${cur.allowRawHTML ? 'checked' : ''} />
            <span>${escapeHTML(t('allowRawHTML', lang))}</span>
          </label>
          <p class="settings-note">${escapeHTML(t('preserveMarkdownSoftBreaksNote', lang))}</p>
        </section>

        <section class="settings-card">
          <h3>${escapeHTML(t('customPreviewCSS', lang))}</h3>
          <div class="settings-css-toolbar">
            <label class="settings-toggle">
              <input type="checkbox" data-check="customPreviewCSSEnabled" ${cur.customPreviewCSSEnabled ? 'checked' : ''} />
              <span>${escapeHTML(t('enableCustomCSS', lang))}</span>
            </label>
            <div class="spacer"></div>
            <button type="button" class="btn btn-sm" data-css-import>${escapeHTML(t('importCSS', lang))}</button>
            <button type="button" class="btn btn-sm" data-css-export>${escapeHTML(t('exportCSS', lang))}</button>
            <button type="button" class="btn btn-sm" data-css-example>${escapeHTML(t('example', lang))}</button>
            <button type="button" class="btn btn-sm" data-css-clear>${escapeHTML(t('clear', lang))}</button>
          </div>
          <textarea class="css-editor mono" rows="6" data-css-text ${cur.customPreviewCSSEnabled ? '' : 'disabled'}>${escapeHTML(cur.customPreviewCSS || '')}</textarea>
          <p class="settings-note">${escapeHTML(t('customCSSNote', lang))}</p>
        </section>

        <section class="settings-card">
          <h3>${escapeHTML(t('functionalBackground', lang))}</h3>
          <div class="settings-row">
            <span>${escapeHTML(t('backgroundTransparency', lang))}</span>
            <div class="range-wrap">
              <input type="range" min="0.1" max="0.95" step="0.05" data-range-float="workspaceBackgroundTransparency" value="${cur.workspaceBackgroundTransparency}" />
              <span class="mono" data-range-label="workspaceBackgroundTransparency">${Math.round(cur.workspaceBackgroundTransparency * 100)}%</span>
            </div>
          </div>
          <p class="settings-note">${escapeHTML(t('functionalBackgroundNote', lang))}</p>
        </section>

        <section class="settings-card">
          <h3>${escapeHTML(t('writingAndImages', lang))}</h3>
          <label class="settings-toggle">
            <input type="checkbox" data-check="typewriterScrollingEnabled" ${cur.typewriterScrollingEnabled ? 'checked' : ''} />
            <span>${escapeHTML(t('typewriterScroll', lang))}</span>
          </label>
          <label class="settings-toggle">
            <input type="checkbox" data-check="scrollSyncEnabled" ${cur.scrollSyncEnabled ? 'checked' : ''} />
            <span>${escapeHTML(t('syncScrolling', lang))}</span>
          </label>
          <div class="settings-row">
            <span>${escapeHTML(t('imageFolderMode', lang))}</span>
            <select data-select="imageAssetFolderMode">
              <option value="${IMAGE_FOLDER_MODE.SHARED}"${cur.imageAssetFolderMode === IMAGE_FOLDER_MODE.SHARED ? ' selected' : ''}>${escapeHTML(t('imageFolderShared', lang))}</option>
              <option value="${IMAGE_FOLDER_MODE.PER_DOCUMENT}"${cur.imageAssetFolderMode === IMAGE_FOLDER_MODE.PER_DOCUMENT ? ' selected' : ''}>${escapeHTML(t('imageFolderPerDoc', lang))}</option>
            </select>
          </div>
          <label class="settings-toggle">
            <input type="checkbox" data-check="compressPastedImages" ${cur.compressPastedImages ? 'checked' : ''} />
            <span>${escapeHTML(t('compressImages', lang))}</span>
          </label>
        </section>

        <section class="settings-card">
          <h3>${escapeHTML(t('geminiTitle', lang))}</h3>
          <div class="settings-row">
            <span>API Key</span>
            <div class="api-key-row">
              <input type="password" data-gemini-key placeholder="${escapeHTML(keyConfigured ? t('geminiKeyConfigured', lang) : t('geminiKeyPlaceholder', lang))}" />
              <button type="button" class="btn btn-sm btn-primary" data-gemini-save>${escapeHTML(t('save', lang))}</button>
              ${keyConfigured ? `<button type="button" class="btn btn-sm" data-gemini-clear>${escapeHTML(t('clear', lang))}</button>` : ''}
            </div>
          </div>
          <div class="settings-row">
            <span>${escapeHTML(t('geminiWritingModel', lang))}</span>
            <select data-select="geminiModel">
              ${GEMINI_TEXT_MODELS.map(
                (m) =>
                  `<option value="${m.id}"${cur.geminiModel === m.id ? ' selected' : ''}>${m.name} — ${m.subtitle[isEn ? 'en' : 'zh-Hans']}</option>`
              ).join('')}
            </select>
          </div>
          <div class="settings-row">
            <span>${escapeHTML(t('geminiImageModel', lang))}</span>
            <select data-select="geminiImageModel">
              ${GEMINI_IMAGE_MODELS.map(
                (m) =>
                  `<option value="${m.id}"${cur.geminiImageModel === m.id ? ' selected' : ''}>${m.name} — ${m.subtitle[isEn ? 'en' : 'zh-Hans']}</option>`
              ).join('')}
            </select>
          </div>
          <div class="settings-row">
            <span class="${keyConfigured ? 'status-ok' : 'muted-note'}">${escapeHTML(keyConfigured ? t('geminiKeyConfigured', lang) : t('geminiKeyMissing', lang))}</span>
            <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">${escapeHTML(t('geminiGetKey', lang))}</a>
          </div>
        </section>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn" data-reset>${escapeHTML(t('resetDefaults', lang))}</button>
        <div class="spacer"></div>
        <button type="button" class="btn btn-primary" data-close>${escapeHTML(t('done', lang))}</button>
      </div>
    `;

    bindEvents();
  };

  const commit = (patch, rerender = false) => {
    cur = { ...cur, ...patch };
    onUpdateSettings(patch);
    if (rerender) render();
  };

  const bindEvents = () => {
    const lang = cur.appLanguage || APP_LANGUAGE.CHINESE;
    modal.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));

    modal.querySelectorAll('[data-seg]').forEach((group) => {
      const key = group.dataset.seg;
      group.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => commit({ [key]: btn.dataset.val }, true));
      });
    });

    modal.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = THEME_PRESETS.find((p) => p.id === btn.dataset.preset);
        if (!preset) return;
        commit(
          {
            themePresetID: preset.id,
            editorBackgroundHex: preset.editorBackgroundHex,
            previewBackgroundHex: preset.previewBackgroundHex,
            editorFontIdentifier: preset.editorFontIdentifier,
            previewFontIdentifier: preset.previewFontIdentifier,
          },
          true
        );
      });
    });

    modal.querySelectorAll('[data-check]').forEach((cb) => {
      cb.addEventListener('change', () => {
        commit({ [cb.dataset.check]: cb.checked }, cb.dataset.check === 'customPreviewCSSEnabled');
      });
    });

    modal.querySelectorAll('[data-select]').forEach((sel) => {
      sel.addEventListener('change', () => commit({ [sel.dataset.select]: sel.value }));
    });

    modal.querySelectorAll('[data-val-input]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const val = inp.value.toUpperCase();
        const label = inp.parentElement.querySelector('.mono');
        if (label) label.textContent = val;
        commit({ [inp.dataset.valInput]: val });
      });
    });

    modal.querySelectorAll('[data-range]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const val = Number(inp.value);
        const lbl = modal.querySelector(`[data-range-label="${inp.dataset.range}"]`);
        if (lbl) lbl.textContent = `${val} px`;
        commit({ [inp.dataset.range]: val });
      });
    });

    modal.querySelectorAll('[data-range-float]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const val = Number(inp.value);
        const lbl = modal.querySelector(`[data-range-label="${inp.dataset.rangeFloat}"]`);
        if (lbl) lbl.textContent = `${Math.round(val * 100)}%`;
        commit({ [inp.dataset.rangeFloat]: val });
      });
    });

    const cssArea = modal.querySelector('[data-css-text]');
    cssArea?.addEventListener('input', () => commit({ customPreviewCSS: cssArea.value }));

    modal.querySelector('[data-css-example]')?.addEventListener('click', () => {
      commit({ customPreviewCSS: sampleCustomCSS(lang), customPreviewCSSEnabled: true }, true);
    });
    modal.querySelector('[data-css-clear]')?.addEventListener('click', () => {
      commit({ customPreviewCSS: '' }, true);
    });
    modal.querySelector('[data-css-import]')?.addEventListener('click', () => {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = '.css,text/css,text/plain';
      inp.onchange = async () => {
        const file = inp.files?.[0];
        if (!file) return;
        const text = await file.text();
        commit({ customPreviewCSS: text, customPreviewCSSEnabled: true }, true);
      };
      inp.click();
    });
    modal.querySelector('[data-css-export]')?.addEventListener('click', () => {
      const blob = new Blob([cur.customPreviewCSS || ''], { type: 'text/css;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'custom-preview.css';
      a.click();
      URL.revokeObjectURL(url);
    });

    modal.querySelector('[data-gemini-save]')?.addEventListener('click', () => {
      const val = modal.querySelector('[data-gemini-key]')?.value || '';
      if (val.trim()) {
        saveGeminiApiKey(val);
        render();
      }
    });
    modal.querySelector('[data-gemini-clear]')?.addEventListener('click', () => {
      saveGeminiApiKey('');
      render();
    });

    modal.querySelector('[data-reset]')?.addEventListener('click', () => {
      cur = { ...DEFAULT_SETTINGS, appLanguage: cur.appLanguage };
      onResetDefaults();
      render();
    });
  };

  render();
}

// =========================================================================
// 5. Gemini AI Assistant Modal
// =========================================================================

export function openGeminiAssistantModal({
  root,
  markdown,
  selection,
  settings,
  initialTab = 'write',
  initialAction = null,
  onUpdateSettings,
  onApplyText,
  onSaveAndInsertImage,
}) {
  const lang = settings.appLanguage || APP_LANGUAGE.CHINESE;
  const isEn = lang === APP_LANGUAGE.ENGLISH;

  let activeTab = initialTab;
  let textModel = settings.geminiModel || GEMINI_TEXT_MODELS[0].id;
  let imageModel = settings.geminiImageModel || GEMINI_IMAGE_MODELS[0].id;
  let streamedOutput = '';
  let thoughtSummary = '';
  let lastInteractionID = null;
  let lastUsage = null;
  let turnCount = 0;
  let isStreaming = false;
  let abortCtrl = null;
  let writingError = '';

  const selectedText = markdown.slice(selection.start, selection.end);
  const hasSelection = selectedText.trim().length > 0;
  const stats = computeStatistics(markdown);

  let imagePrompt = suggestIllustrationPrompt(selectedText, markdown, lang);
  let isGeneratingImage = false;
  let imageAbortCtrl = null;
  let generatedImage = null;
  let imageError = '';
  let imageNotice = '';

  const { backdrop, close } = createModalBackdrop(root, 'gemini-modal', () => {
    abortCtrl?.abort();
    imageAbortCtrl?.abort();
  });

  const modal = document.createElement('div');
  modal.className = 'modal-dialog modal-gemini';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  backdrop.appendChild(modal);

  const render = () => {
    const apiKey = loadGeminiApiKey();

    const keyBanner = apiKey
      ? ''
      : `
        <div class="gemini-key-banner">
          <div class="gemini-key-banner-head">
            <span>🔑 ${escapeHTML(t('geminiApiKeyBanner', lang))}</span>
            <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">${escapeHTML(t('geminiGetKey', lang))}</a>
          </div>
          <div class="gemini-key-banner-row">
            <input type="password" data-banner-key placeholder="${escapeHTML(t('geminiKeyPlaceholder', lang))}" />
            <button type="button" class="btn btn-primary btn-sm" data-banner-save>${escapeHTML(t('geminiSaveKey', lang))}</button>
          </div>
        </div>
      `;

    const modelOptions =
      activeTab === 'write'
        ? GEMINI_TEXT_MODELS.map(
            (m) => `<option value="${m.id}"${m.id === textModel ? ' selected' : ''}>${m.name}</option>`
          ).join('')
        : GEMINI_IMAGE_MODELS.map(
            (m) => `<option value="${m.id}"${m.id === imageModel ? ' selected' : ''}>${m.name}</option>`
          ).join('');

    const writeBody = `
      <div class="gemini-workspace">
        <div class="gemini-context-bar">
          <span class="pill pill-accent">${escapeHTML(
            hasSelection ? t('selectionBadge', lang, selectedText.length) : t('fullDocBadge', lang, stats.words)
          )}</span>
          ${
            lastInteractionID && turnCount > 0
              ? `<span class="pill">${escapeHTML(t('threadActiveBadge', lang, turnCount))}</span>
                 <button type="button" class="btn-link" data-new-thread>${escapeHTML(t('geminiNewThread', lang))}</button>`
              : ''
          }
        </div>
        <div class="gemini-chips">
          ${GEMINI_WRITING_ACTIONS.map(
            (a) =>
              `<button type="button" class="chip-btn" data-quick-action="${a.id}" ${isStreaming ? 'disabled' : ''}>${escapeHTML(a.title[isEn ? 'en' : 'zh-Hans'])}</button>`
          ).join('')}
        </div>
        <div class="gemini-prompt-row">
          <input type="text" data-prompt-input placeholder="${escapeHTML(
            lastInteractionID ? t('geminiRefinePlaceholder', lang) : t('geminiPromptPlaceholder', lang)
          )}" ${isStreaming ? 'disabled' : ''} />
          ${
            isStreaming
              ? `<button type="button" class="btn" data-stop-stream>■ ${escapeHTML(t('geminiStop', lang))}</button>`
              : `<button type="button" class="btn btn-primary" data-send-prompt>✦ ${escapeHTML(
                  lastInteractionID ? t('geminiRefine', lang) : t('geminiGenerate', lang)
                )}</button>`
          }
        </div>
        ${writingError ? `<div class="gemini-error">⚠ ${escapeHTML(writingError)}</div>` : ''}
        ${
          thoughtSummary
            ? `<details class="gemini-thought"><summary>${escapeHTML(t('geminiReasoningSummary', lang))}</summary><pre>${escapeHTML(thoughtSummary)}</pre></details>`
            : ''
        }
        <div class="gemini-output-box">
          ${
            !streamedOutput && !isStreaming
              ? `<div class="gemini-empty">
                  <div class="gemini-empty-icon">✦</div>
                  <p>${escapeHTML(t('geminiEmptyHint', lang))}</p>
                  <small>${escapeHTML(t('geminiPoweredBy', lang))}</small>
                </div>`
              : `<pre class="gemini-stream-pre" data-stream-pre>${escapeHTML(streamedOutput)}</pre>`
          }
        </div>
        <div class="gemini-footer">
          <span class="muted-note">
            ${
              isStreaming
                ? escapeHTML(t('streamingFrom', lang, GEMINI_TEXT_MODELS.find((m) => m.id === textModel)?.name || textModel))
                : lastUsage?.total_tokens
                  ? escapeHTML(
                      t(
                        'tokensUsage',
                        lang,
                        lastUsage.total_tokens,
                        lastUsage.total_input_tokens || 0,
                        lastUsage.total_output_tokens || 0
                      )
                    )
                  : ''
            }
          </span>
          <div class="spacer"></div>
          <button type="button" class="btn btn-sm" data-copy-out ${!streamedOutput ? 'disabled' : ''}>${escapeHTML(t('copy', lang))}</button>
          <button type="button" class="btn btn-sm" data-append-out ${!streamedOutput || isStreaming ? 'disabled' : ''}>${escapeHTML(t('geminiAppend', lang))}</button>
          <button type="button" class="btn btn-sm" data-insert-out ${!streamedOutput || isStreaming ? 'disabled' : ''}>${escapeHTML(t('geminiInsertAtCursor', lang))}</button>
          ${
            hasSelection
              ? `<button type="button" class="btn btn-sm btn-primary" data-replace-out ${!streamedOutput || isStreaming ? 'disabled' : ''}>${escapeHTML(t('geminiReplaceSelection', lang))}</button>`
              : ''
          }
        </div>
      </div>
    `;

    const illustrateBody = `
      <div class="gemini-workspace">
        <div class="gemini-context-bar">
          <span class="muted-note">${escapeHTML(GEMINI_IMAGE_MODELS.find((m) => m.id === imageModel)?.name || imageModel)}</span>
          <div class="spacer"></div>
          <button type="button" class="btn-link" data-suggest-img>✦ ${escapeHTML(t('geminiSuggestPrompt', lang))}</button>
        </div>
        <div class="gemini-img-prompt-row">
          <textarea rows="3" data-img-prompt>${escapeHTML(imagePrompt)}</textarea>
          ${
            isGeneratingImage
              ? `<button type="button" class="btn" data-cancel-img>${escapeHTML(t('cancel', lang))}</button>`
              : `<button type="button" class="btn btn-primary" data-gen-img>✦ ${escapeHTML(t('geminiGenerateImage', lang))}</button>`
          }
        </div>
        ${imageError ? `<div class="gemini-error">⚠ ${escapeHTML(imageError)}</div>` : ''}
        ${imageNotice ? `<div class="gemini-notice">✓ ${escapeHTML(imageNotice)}</div>` : ''}
        <div class="gemini-image-preview">
          ${
            isGeneratingImage
              ? `<div class="gemini-empty"><div class="spinner"></div><p>${escapeHTML(t('streamingFrom', lang, imageModel))}</p></div>`
              : generatedImage
                ? `<img src="${generatedImage.dataURL}" alt="Generated illustration" />`
                : `<div class="gemini-empty"><div class="gemini-empty-icon">🖼</div><p>${escapeHTML(t('geminiImageEmptyHint', lang))}</p></div>`
          }
        </div>
        <div class="gemini-footer">
          <div class="spacer"></div>
          <button type="button" class="btn btn-sm" data-dl-img ${!generatedImage ? 'disabled' : ''}>${escapeHTML(t('geminiSaveAs', lang))}</button>
          <button type="button" class="btn btn-sm btn-primary" data-insert-img ${!generatedImage ? 'disabled' : ''}>${escapeHTML(t('geminiInsertImage', lang))}</button>
        </div>
      </div>
    `;

    modal.innerHTML = `
      <div class="modal-header">
        <div class="gemini-header-left">
          <span class="gemini-sparkle">✦</span>
          <h2>Gemini AI</h2>
          <div class="segmented">
            <button type="button" data-tab="write" class="${activeTab === 'write' ? 'active' : ''}">${escapeHTML(t('geminiWriteTab', lang))}</button>
            <button type="button" data-tab="illustrate" class="${activeTab === 'illustrate' ? 'active' : ''}">${escapeHTML(t('geminiIllustrateTab', lang))}</button>
          </div>
        </div>
        <div class="modal-header-actions">
          <select class="model-select" data-model-select>${modelOptions}</select>
          <button type="button" class="btn btn-sm" data-close>${escapeHTML(t('done', lang))}</button>
        </div>
      </div>
      ${keyBanner}
      ${activeTab === 'write' ? writeBody : illustrateBody}
    `;

    bindGeminiEvents();
  };

  const runPrompt = async (instruction) => {
    const apiKey = loadGeminiApiKey();
    if (!apiKey) {
      writingError = isEn ? 'Please enter your Gemini API key above.' : '请先在上方输入 Gemini API Key。';
      render();
      return;
    }
    abortCtrl?.abort();
    abortCtrl = new AbortController();
    writingError = '';
    streamedOutput = '';
    thoughtSummary = '';
    lastUsage = null;
    isStreaming = true;
    render();

    const prompt = buildWritingPrompt({
      instruction,
      selectedText,
      documentText: markdown,
      isFollowUp: Boolean(lastInteractionID),
    });

    try {
      await streamGeminiInteraction({
        apiKey,
        model: textModel,
        input: prompt,
        previousInteractionID: lastInteractionID,
        signal: abortCtrl.signal,
        onEvent: (evt) => {
          if (evt.type === 'created') {
            lastInteractionID = evt.interactionID;
          } else if (evt.type === 'textDelta') {
            streamedOutput += evt.text;
            const pre = modal.querySelector('[data-stream-pre]');
            if (pre) pre.textContent = streamedOutput;
            else render();
          } else if (evt.type === 'thoughtSummaryDelta') {
            thoughtSummary += evt.text;
            render();
          } else if (evt.type === 'completed') {
            if (evt.interactionID) lastInteractionID = evt.interactionID;
            lastUsage = evt.usage;
          }
        },
      });
      if (streamedOutput) turnCount++;
    } catch (err) {
      if (err.name !== 'AbortError') {
        writingError = err.message || String(err);
      }
    } finally {
      isStreaming = false;
      render();
    }
  };

  const runImageGeneration = async () => {
    const apiKey = loadGeminiApiKey();
    if (!apiKey) {
      imageError = isEn ? 'Please enter your Gemini API key above.' : '请先在上方输入 Gemini API Key。';
      render();
      return;
    }
    if (!imagePrompt.trim()) return;
    imageAbortCtrl?.abort();
    imageAbortCtrl = new AbortController();
    imageError = '';
    imageNotice = '';
    isGeneratingImage = true;
    render();

    try {
      generatedImage = await generateGeminiImage({
        apiKey,
        model: imageModel,
        prompt: imagePrompt.trim(),
        signal: imageAbortCtrl.signal,
      });
    } catch (err) {
      if (err.name !== 'AbortError') imageError = err.message || String(err);
    } finally {
      isGeneratingImage = false;
      render();
    }
  };

  const bindGeminiEvents = () => {
    modal.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
    modal.querySelectorAll('[data-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        activeTab = b.dataset.tab;
        render();
      });
    });

    modal.querySelector('[data-model-select]')?.addEventListener('change', (e) => {
      if (activeTab === 'write') {
        textModel = e.target.value;
        onUpdateSettings({ geminiModel: textModel });
      } else {
        imageModel = e.target.value;
        onUpdateSettings({ geminiImageModel: imageModel });
      }
    });

    modal.querySelector('[data-banner-save]')?.addEventListener('click', () => {
      const val = modal.querySelector('[data-banner-key]')?.value || '';
      if (val.trim()) {
        saveGeminiApiKey(val);
        writingError = '';
        imageError = '';
        render();
      }
    });

    modal.querySelector('[data-new-thread]')?.addEventListener('click', () => {
      abortCtrl?.abort();
      lastInteractionID = null;
      lastUsage = null;
      turnCount = 0;
      streamedOutput = '';
      thoughtSummary = '';
      writingError = '';
      render();
    });

    modal.querySelectorAll('[data-quick-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = GEMINI_WRITING_ACTIONS.find((a) => a.id === btn.dataset.quickAction);
        if (action) runPrompt(action.instruction[isEn ? 'en' : 'zh-Hans']);
      });
    });

    const promptInp = modal.querySelector('[data-prompt-input]');
    const submitPrompt = () => {
      const v = (promptInp?.value || '').trim();
      if (!v) return;
      promptInp.value = '';
      runPrompt(v);
    };
    modal.querySelector('[data-send-prompt]')?.addEventListener('click', submitPrompt);
    promptInp?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitPrompt();
      }
    });
    modal.querySelector('[data-stop-stream]')?.addEventListener('click', () => {
      abortCtrl?.abort();
      isStreaming = false;
      render();
    });

    modal.querySelector('[data-copy-out]')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(streamedOutput);
        const btn = modal.querySelector('[data-copy-out]');
        if (btn) btn.textContent = t('copied', lang);
      } catch (_) {}
    });

    modal.querySelector('[data-append-out]')?.addEventListener('click', () => {
      const sep = markdown.endsWith('\n') || !markdown ? '' : '\n\n';
      const start = markdown.length + sep.length;
      const updated = markdown + sep + streamedOutput;
      onApplyText(updated, start, start + streamedOutput.length);
      close();
    });

    modal.querySelector('[data-insert-out]')?.addEventListener('click', () => {
      const pos = selection.end;
      const updated = markdown.slice(0, pos) + streamedOutput + markdown.slice(pos);
      onApplyText(updated, pos, pos + streamedOutput.length);
      close();
    });

    modal.querySelector('[data-replace-out]')?.addEventListener('click', () => {
      const updated = markdown.slice(0, selection.start) + streamedOutput + markdown.slice(selection.end);
      onApplyText(updated, selection.start, selection.start + streamedOutput.length);
      close();
    });

    const imgArea = modal.querySelector('[data-img-prompt]');
    imgArea?.addEventListener('input', () => {
      imagePrompt = imgArea.value;
    });
    modal.querySelector('[data-suggest-img]')?.addEventListener('click', () => {
      imagePrompt = suggestIllustrationPrompt(selectedText, markdown, lang);
      render();
    });
    modal.querySelector('[data-gen-img]')?.addEventListener('click', runImageGeneration);
    modal.querySelector('[data-cancel-img]')?.addEventListener('click', () => {
      imageAbortCtrl?.abort();
      isGeneratingImage = false;
      render();
    });
    modal.querySelector('[data-dl-img]')?.addEventListener('click', () => {
      if (!generatedImage) return;
      const a = document.createElement('a');
      a.href = generatedImage.dataURL;
      a.download = `illustration-${Date.now()}.${generatedImage.ext}`;
      a.click();
    });
    modal.querySelector('[data-insert-img]')?.addEventListener('click', async () => {
      if (!generatedImage) return;
      await onSaveAndInsertImage(generatedImage);
      close();
    });
  };

  render();

  if (initialTab === 'write' && initialAction) {
    const preset = GEMINI_WRITING_ACTIONS.find((a) => a.id === initialAction);
    if (preset) {
      const instruction = preset.instruction[isEn ? 'en' : 'zh-Hans'];
      if (loadGeminiApiKey()) {
        runPrompt(instruction);
      } else {
        const inp = modal.querySelector('[data-prompt-input]');
        if (inp) inp.value = instruction;
      }
    }
  }
}

// =========================================================================
// 6. Offline TXT -> Markdown Import Modal
// =========================================================================

export function openTxtImportModal({
  root,
  fileInfo,
  workspaceMode = 'virtual',
  localRootName = '',
  lang = APP_LANGUAGE.CHINESE,
  onConfirm,
  onRepick,
}) {
  const { backdrop, close } = createModalBackdrop(root, 'txt-import-modal');
  let mode = TXT_CONVERSION_MODE.SMART;
  let targetFilename = fileInfo.suggestedMarkdownName || normalizeMarkdownFilename(fileInfo.name);
  let alsoDownload = false;

  const modal = document.createElement('div');
  modal.className = 'modal-panel modal-txt-import';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  backdrop.appendChild(modal);

  const render = () => {
    const converted = convertTxtToMarkdown(fileInfo.text, mode);
    const stats = computeStatistics(converted);

    modal.innerHTML = `
      <div class="modal-header">
        <div>
          <h3>${escapeHTML(t('txtImportTitle', lang))}</h3>
          <div class="txt-import-subtitle">${escapeHTML(t('txtImportOfflineNote', lang, fileInfo.name, fileInfo.encodingName))}</div>
        </div>
        <div class="modal-header-actions">
          <button type="button" class="btn btn-sm" data-txt-repick>${escapeHTML(t('txtChooseAnother', lang))}</button>
          <button type="button" class="icon-close" data-close aria-label="Close">×</button>
        </div>
      </div>

      <div class="modal-body txt-import-body">
        <div class="txt-section">
          <label class="txt-section-label">${escapeHTML(t('txtModeLabel', lang))}</label>
          <div class="txt-mode-grid">
            <button type="button" class="txt-mode-card${mode === TXT_CONVERSION_MODE.SMART ? ' active' : ''}" data-txt-mode="${TXT_CONVERSION_MODE.SMART}">
              <span class="txt-mode-title">${escapeHTML(t('txtModeSmart', lang))}</span>
              <span class="txt-mode-desc">${escapeHTML(t('txtModeSmartDesc', lang))}</span>
            </button>
            <button type="button" class="txt-mode-card${mode === TXT_CONVERSION_MODE.PLAIN ? ' active' : ''}" data-txt-mode="${TXT_CONVERSION_MODE.PLAIN}">
              <span class="txt-mode-title">${escapeHTML(t('txtModePlain', lang))}</span>
              <span class="txt-mode-desc">${escapeHTML(t('txtModePlainDesc', lang))}</span>
            </button>
          </div>
        </div>

        <div class="txt-section">
          <div class="form-row">
            <label for="txt-target-name">${escapeHTML(t('txtTargetFilename', lang))}</label>
            <input type="text" id="txt-target-name" data-txt-filename value="${escapeHTML(targetFilename)}" autocomplete="off" spellcheck="false" />
          </div>
          ${
            workspaceMode === 'local' && localRootName
              ? `<div class="txt-hint">${escapeHTML(t('txtLocalDirHint', lang, localRootName))}</div>`
              : `<label class="txt-check-row">
                  <input type="checkbox" data-txt-download ${alsoDownload ? 'checked' : ''} />
                  <span>${escapeHTML(t('txtAlsoDownload', lang))}</span>
                </label>`
          }
        </div>

        <div class="txt-section">
          <div class="txt-preview-header">
            <label class="txt-section-label">${escapeHTML(t('txtPreviewLabel', lang))}</label>
            <span class="txt-preview-stats">${escapeHTML(t('txtPreviewStats', lang, stats.lines, stats.characters))}</span>
          </div>
          <pre class="txt-preview-box">${escapeHTML(converted || t('txtEmptyFile', lang))}</pre>
        </div>
      </div>

      <div class="modal-footer">
        <button type="button" class="btn" data-close>${escapeHTML(t('cancel', lang))}</button>
        <button type="button" class="btn btn-primary" data-txt-confirm>${escapeHTML(t('txtConvertAndOpen', lang))}</button>
      </div>
    `;

    modal.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
    modal.querySelector('[data-txt-repick]')?.addEventListener('click', () => {
      close();
      onRepick?.();
    });
    modal.querySelectorAll('[data-txt-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        mode = btn.dataset.txtMode;
        render();
      });
    });

    const nameInp = modal.querySelector('[data-txt-filename]');
    nameInp?.addEventListener('input', () => {
      targetFilename = nameInp.value;
    });

    const dlCheck = modal.querySelector('[data-txt-download]');
    dlCheck?.addEventListener('change', () => {
      alsoDownload = dlCheck.checked;
    });

    modal.querySelector('[data-txt-confirm]')?.addEventListener('click', async () => {
      const safeFilename = normalizeMarkdownFilename(targetFilename);
      const finalMarkdown = convertTxtToMarkdown(fileInfo.text, mode);
      close();
      await onConfirm?.({
        filename: safeFilename,
        markdown: finalMarkdown,
        mode,
        alsoDownload,
      });
    });
  };

  render();
}
