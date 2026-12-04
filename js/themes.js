import { APP_LANGUAGE } from './i18n.js';

export const FONT_IDENTIFIER = {
  SYSTEM_SANS: '__systemSans',
  SYSTEM_SERIF: '__systemSerif',
  SYSTEM_MONOSPACED: '__systemMonospaced',
};

export const INTERFACE_STYLE = {
  SIMPLE: 'simple',
  FUNCTIONAL: 'functional',
};

export const PANE_MODE = {
  SPLIT: 'split',
  EDITOR: 'editor',
  PREVIEW: 'preview',
};

export const IMAGE_FOLDER_MODE = {
  SHARED: 'shared',
  PER_DOCUMENT: 'perDocument',
};

export const FONT_CHOICES = [
  { id: FONT_IDENTIFIER.SYSTEM_SANS, labelKey: 'systemSans' },
  { id: FONT_IDENTIFIER.SYSTEM_SERIF, labelKey: 'systemSerif' },
  { id: FONT_IDENTIFIER.SYSTEM_MONOSPACED, labelKey: 'systemMonospaced' },
  { id: 'Inter', label: 'Inter' },
  { id: 'SF Pro Text', label: 'SF Pro Text' },
  { id: 'PingFang SC', label: 'PingFang SC' },
  { id: 'Noto Serif SC', label: 'Noto Serif SC' },
  { id: 'Georgia', label: 'Georgia' },
  { id: 'JetBrains Mono', label: 'JetBrains Mono' },
  { id: 'Fira Code', label: 'Fira Code' },
  { id: 'Menlo', label: 'Menlo' },
];

export const DEFAULT_SETTINGS = {
  editorBackgroundHex: '#141414',
  previewBackgroundHex: '#1C1C1E',
  editorFontIdentifier: FONT_IDENTIFIER.SYSTEM_MONOSPACED,
  previewFontIdentifier: FONT_IDENTIFIER.SYSTEM_SANS,
  editorFontSize: 15,
  previewFontSize: 16,
  interfaceStyle: INTERFACE_STYLE.SIMPLE,
  linkedSelectionHighlightEnabled: true,
  preservePreviewSoftBreaks: false,
  workspaceBackgroundTransparency: 0.6,
  appLanguage: APP_LANGUAGE.CHINESE,
  editorPaneMode: PANE_MODE.SPLIT,
  typewriterScrollingEnabled: false,
  allowRawHTML: false,
  scrollSyncEnabled: true,
  imageAssetFolderMode: IMAGE_FOLDER_MODE.SHARED,
  compressPastedImages: false,
  themePresetID: 'midnight',
  customPreviewCSS: '',
  customPreviewCSSEnabled: true,
  geminiModel: 'gemini-4-hydrogen',
  geminiImageModel: 'gemini-nano-banana-2.1',
  splitRatio: 0.5,
  showsOutline: true,
};

export const THEME_PRESETS = [
  {
    id: 'midnight',
    title: { 'zh-Hans': '暗夜默认', en: 'Midnight (Default)' },
    subtitle: { 'zh-Hans': '经典原生深色写作', en: 'Classic macOS dark writing' },
    editorBackgroundHex: '#141414',
    previewBackgroundHex: '#1C1C1E',
    previewTextHex: null,
    previewLinkHex: null,
    editorFontIdentifier: FONT_IDENTIFIER.SYSTEM_MONOSPACED,
    previewFontIdentifier: FONT_IDENTIFIER.SYSTEM_SANS,
    additionalPreviewCSS: '',
  },
  {
    id: 'githubLight',
    title: { 'zh-Hans': 'GitHub 浅色', en: 'GitHub Light' },
    subtitle: { 'zh-Hans': '清爽技术文档风格', en: 'Clean documentation style' },
    editorBackgroundHex: '#F6F8FA',
    previewBackgroundHex: '#FFFFFF',
    previewTextHex: '#1F2328',
    previewLinkHex: '#0969DA',
    editorFontIdentifier: FONT_IDENTIFIER.SYSTEM_MONOSPACED,
    previewFontIdentifier: FONT_IDENTIFIER.SYSTEM_SANS,
    additionalPreviewCSS: `
.md-preview-body { max-width: 920px; line-height: 1.65; }
.md-preview-body h1, .md-preview-body h2 { border-bottom-color: #D0D7DE; }
.md-preview-body blockquote { border-left-color: #D0D7DE; color: #656D76; }
.md-preview-body pre { background: #F6F8FA; border-color: #D0D7DE; }
.md-preview-body code { background: rgba(175, 184, 193, 0.22); }
.md-preview-body th { background: #F6F8FA; }`,
  },
  {
    id: 'githubDark',
    title: { 'zh-Hans': 'GitHub 暗色', en: 'GitHub Dark' },
    subtitle: { 'zh-Hans': 'GitHub 深灰代码风格', en: 'GitHub dark slate palette' },
    editorBackgroundHex: '#0D1117',
    previewBackgroundHex: '#0D1117',
    previewTextHex: '#E6EDF3',
    previewLinkHex: '#58A6FF',
    editorFontIdentifier: FONT_IDENTIFIER.SYSTEM_MONOSPACED,
    previewFontIdentifier: FONT_IDENTIFIER.SYSTEM_SANS,
    additionalPreviewCSS: `
.md-preview-body { max-width: 920px; line-height: 1.65; }
.md-preview-body h1, .md-preview-body h2 { border-bottom-color: #30363D; }
.md-preview-body blockquote { border-left-color: #3B434B; color: #8B949E; }
.md-preview-body pre { background: #161B22; border-color: #30363D; }
.md-preview-body code { background: rgba(110, 118, 129, 0.35); }
.md-preview-body th { background: #161B22; }`,
  },
  {
    id: 'paper',
    title: { 'zh-Hans': '暖纸护眼', en: 'Warm Paper' },
    subtitle: { 'zh-Hans': '柔和米色衬线阅读', en: 'Warm cream serif reading' },
    editorBackgroundHex: '#FAF6EC',
    previewBackgroundHex: '#F9F4E8',
    previewTextHex: '#3B3126',
    previewLinkHex: '#9A5B13',
    editorFontIdentifier: FONT_IDENTIFIER.SYSTEM_MONOSPACED,
    previewFontIdentifier: FONT_IDENTIFIER.SYSTEM_SERIF,
    additionalPreviewCSS: `
.md-preview-body { max-width: 780px; line-height: 1.85; letter-spacing: 0.01em; }
.md-preview-body h1, .md-preview-body h2, .md-preview-body h3 { color: #2A2118; border-bottom-color: #E2D6BE; }
.md-preview-body blockquote { background: rgba(154, 91, 19, 0.05); border-left: 3px solid #C9A97C; border-radius: 0 8px 8px 0; padding: .55em 1em; }
.md-preview-body pre { background: #F2EBD9; border-color: #DFD2B8; }
.md-preview-body code { background: #EFE6D1; }`,
  },
  {
    id: 'newsprint',
    title: { 'zh-Hans': '报刊排版', en: 'Newsprint' },
    subtitle: { 'zh-Hans': '典雅书刊排印风格', en: 'Editorial book typography' },
    editorBackgroundHex: '#F5F4F0',
    previewBackgroundHex: '#F3F2EE',
    previewTextHex: '#1F1F1F',
    previewLinkHex: '#2D5A88',
    editorFontIdentifier: FONT_IDENTIFIER.SYSTEM_MONOSPACED,
    previewFontIdentifier: FONT_IDENTIFIER.SYSTEM_SERIF,
    additionalPreviewCSS: `
.md-preview-body { max-width: 760px; line-height: 1.82; }
.md-preview-body h1 { text-align: center; border-bottom: 2px double var(--md-border); padding-bottom: .45em; }
.md-preview-body h2 { border-bottom: 1px solid var(--md-border); }
.md-preview-body blockquote { font-style: italic; border-left: 3px solid #888; }`,
  },
  {
    id: 'solarizedLight',
    title: { 'zh-Hans': 'Solarized 浅色', en: 'Solarized Light' },
    subtitle: { 'zh-Hans': '低眩光经典暖色', en: 'Low-glare warm contrast' },
    editorBackgroundHex: '#FDF6E3',
    previewBackgroundHex: '#FDF6E3',
    previewTextHex: '#586E75',
    previewLinkHex: '#268BD2',
    editorFontIdentifier: FONT_IDENTIFIER.SYSTEM_MONOSPACED,
    previewFontIdentifier: FONT_IDENTIFIER.SYSTEM_SANS,
    additionalPreviewCSS: `
.md-preview-body { max-width: 860px; }
.md-preview-body h1, .md-preview-body h2, .md-preview-body h3 { color: #073642; border-bottom-color: #E3DAC0; }
.md-preview-body pre { background: #EEE8D5; border-color: #DDD5BD; }
.md-preview-body code { background: #EEE8D5; color: #B58900; }
.md-preview-body blockquote { border-left-color: #2AA198; color: #657B83; }
.md-preview-body th { background: #EEE8D5; }`,
  },
  {
    id: 'solarizedDark',
    title: { 'zh-Hans': 'Solarized 暗色', en: 'Solarized Dark' },
    subtitle: { 'zh-Hans': '经典青灰护眼暗色', en: 'Deep cyan-slate contrast' },
    editorBackgroundHex: '#002B36',
    previewBackgroundHex: '#002B36',
    previewTextHex: '#93A1A1',
    previewLinkHex: '#2AA198',
    editorFontIdentifier: FONT_IDENTIFIER.SYSTEM_MONOSPACED,
    previewFontIdentifier: FONT_IDENTIFIER.SYSTEM_SANS,
    additionalPreviewCSS: `
.md-preview-body { max-width: 860px; }
.md-preview-body h1, .md-preview-body h2, .md-preview-body h3 { color: #EEE8D5; border-bottom-color: #073642; }
.md-preview-body pre { background: #073642; border-color: #154B59; }
.md-preview-body code { background: #073642; color: #B58900; }
.md-preview-body blockquote { border-left-color: #268BD2; color: #839496; }
.md-preview-body th { background: #073642; }`,
  },
  {
    id: 'nord',
    title: { 'zh-Hans': '北欧极光 Nord', en: 'Nord' },
    subtitle: { 'zh-Hans': '柔和极光冷色调', en: 'Arctic blue-gray calm' },
    editorBackgroundHex: '#2E3440',
    previewBackgroundHex: '#2E3440',
    previewTextHex: '#ECEFF4',
    previewLinkHex: '#88C0D0',
    editorFontIdentifier: FONT_IDENTIFIER.SYSTEM_MONOSPACED,
    previewFontIdentifier: FONT_IDENTIFIER.SYSTEM_SANS,
    additionalPreviewCSS: `
.md-preview-body { max-width: 880px; }
.md-preview-body h1, .md-preview-body h2 { border-bottom-color: #434C5E; color: #ECEFF4; }
.md-preview-body pre { background: #3B4252; border-color: #4C566A; }
.md-preview-body code { background: #3B4252; color: #88C0D0; }
.md-preview-body blockquote { border-left-color: #81A1C1; color: #D8DEE9; }
.md-preview-body th { background: #3B4252; }`,
  },
];

export function parseHexColor(hex, fallback = { r: 28, g: 28, b: 30 }) {
  const cleaned = String(hex || '').trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return fallback;
  const num = parseInt(cleaned, 16);
  return {
    r: (num >> 16) & 0xff,
    g: (num >> 8) & 0xff,
    b: num & 0xff,
  };
}

export function rgbToHex({ r, g, b }) {
  const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function isDarkHex(hex) {
  const { r, g, b } = parseHexColor(hex);
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return luminance < 0.52;
}

export function adjustedHex(hex, amount) {
  const { r, g, b } = parseHexColor(hex);
  const target = amount >= 0 ? 255 : 0;
  const frac = Math.min(1, Math.max(0, Math.abs(amount)));
  return rgbToHex({
    r: r + (target - r) * frac,
    g: g + (target - g) * frac,
    b: b + (target - b) * frac,
  });
}

export function contrastingTextHex(bgHex) {
  return isDarkHex(bgHex) ? '#F5F5F5' : '#1A1A1A';
}

export function secondaryTextHex(bgHex) {
  const base = contrastingTextHex(bgHex);
  return adjustedHex(base, isDarkHex(bgHex) ? -0.32 : 0.4);
}

export function defaultLinkHex(bgHex) {
  return isDarkHex(bgHex) ? '#7DC2FF' : '#0D66D9';
}

export function cssFontStack(identifier, fallback = FONT_IDENTIFIER.SYSTEM_SANS) {
  switch (identifier) {
    case FONT_IDENTIFIER.SYSTEM_SANS:
      return '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Helvetica Neue", sans-serif';
    case FONT_IDENTIFIER.SYSTEM_SERIF:
      return '"New York", Georgia, "Songti SC", "Noto Serif SC", "Times New Roman", serif';
    case FONT_IDENTIFIER.SYSTEM_MONOSPACED:
      return '"SF Mono", ui-monospace, Menlo, Monaco, "JetBrains Mono", Consolas, monospace';
    default: {
      const escaped = String(identifier || '').replace(/"/g, '\\"');
      return `"${escaped}", ${cssFontStack(fallback)}`;
    }
  }
}

export function getPresetById(id) {
  return THEME_PRESETS.find((p) => p.id === id) || null;
}

export function getMatchingPreset(settings) {
  const preset = getPresetById(settings.themePresetID);
  if (!preset) return null;
  if (preset.previewBackgroundHex.toLowerCase() !== String(settings.previewBackgroundHex || '').toLowerCase()) {
    return null;
  }
  return preset;
}

export function sanitizeCustomCSS(rawCSS) {
  const trimmed = String(rawCSS || '').trim();
  if (!trimmed) return '';
  return trimmed
    .replace(/\0/g, '')
    .replace(/<\/\s*style\b[^>]*>/gi, '')
    .replace(/<\s*\/?\s*script\b[^>]*>/gi, '')
    .replace(/<\/\s*style/gi, '')
    .trim();
}

export function scopeCustomCSSForLivePreview(css) {
  // For live preview inside .md-preview-body, map `body` selectors gently so user CSS
  // written with `body { ... }` works seamlessly both live and in exported HTML.
  const sanitized = sanitizeCustomCSS(css);
  if (!sanitized) return '';
  return sanitized.replace(/(^|[\s,}])body(?=\s*[{,:.\[#])/gim, '$1.md-preview-body');
}

export function sampleCustomCSS(lang = APP_LANGUAGE.CHINESE) {
  if (lang === APP_LANGUAGE.ENGLISH) {
    return `/* Custom preview CSS — available variables:
   --md-bg, --md-text, --md-muted, --md-surface,
   --md-code-bg, --md-border, --md-link */
body {
  max-width: 840px;
}

h1 {
  letter-spacing: -0.02em;
}

blockquote {
  border-left-width: 4px;
  border-radius: 0 8px 8px 0;
  background: var(--md-surface);
  padding: 0.6em 1em;
}`;
  }
  return `/* 自定义预览 CSS — 可用主题变量：
   --md-bg, --md-text, --md-muted, --md-surface,
   --md-code-bg, --md-border, --md-link */
body {
  max-width: 840px;
}

h1 {
  letter-spacing: -0.02em;
}

blockquote {
  border-left-width: 4px;
  border-radius: 0 8px 8px 0;
  background: var(--md-surface);
  padding: 0.6em 1em;
}`;
}

export function resolveAppearanceTokens(settings) {
  const preset = getMatchingPreset(settings);
  const editorBg = settings.editorBackgroundHex || DEFAULT_SETTINGS.editorBackgroundHex;
  const previewBg = settings.previewBackgroundHex || DEFAULT_SETTINGS.previewBackgroundHex;
  const editorIsDark = isDarkHex(editorBg);
  const previewIsDark = isDarkHex(previewBg);

  return {
    preset,
    editorBg,
    editorText: contrastingTextHex(editorBg),
    editorMuted: secondaryTextHex(editorBg),
    editorIsDark,
    editorFontCSS: cssFontStack(settings.editorFontIdentifier, FONT_IDENTIFIER.SYSTEM_MONOSPACED),
    editorFontSize: Math.min(Math.max(Number(settings.editorFontSize) || 15, 11), 32),

    previewBg,
    previewText: preset?.previewTextHex || contrastingTextHex(previewBg),
    previewMuted: secondaryTextHex(previewBg),
    previewLink: preset?.previewLinkHex || defaultLinkHex(previewBg),
    previewSurface: adjustedHex(previewBg, previewIsDark ? 0.08 : -0.04),
    previewCodeBg: adjustedHex(previewBg, previewIsDark ? 0.14 : -0.08),
    previewBorder: adjustedHex(previewBg, previewIsDark ? 0.22 : -0.2),
    previewIsDark,
    previewFontCSS: cssFontStack(settings.previewFontIdentifier, FONT_IDENTIFIER.SYSTEM_SANS),
    previewFontSize: Math.min(Math.max(Number(settings.previewFontSize) || 16, 11), 32),
    presetPreviewCSS: preset?.additionalPreviewCSS || '',
    customPreviewCSS: settings.customPreviewCSSEnabled ? sanitizeCustomCSS(settings.customPreviewCSS) : '',
  };
}
