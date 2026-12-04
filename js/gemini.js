import { APP_LANGUAGE } from './i18n.js';
import { plainTextFromMarkdown } from './markdown-utils.js';

const STORAGE_KEY_GEMINI_API = 'markdown_md_web_gemini_api_key';
export const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1/interactions';

export const GEMINI_TEXT_MODELS = [
  { id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen', subtitle: { 'zh-Hans': '快速均衡（默认）', en: 'Fast & balanced (Default)' } },
  { id: 'gemini-4-argon', name: 'Gemini 4 Argon', subtitle: { 'zh-Hans': '高效前沿推理', en: 'Efficient frontier reasoning' } },
  { id: 'gemini-4-neon', name: 'Gemini 4 Neon', subtitle: { 'zh-Hans': '旗舰智能与高速完成', en: 'Frontier intelligence' } },
  { id: 'gemini-4-carbon', name: 'Gemini 4 Carbon', subtitle: { 'zh-Hans': '最强深度推理', en: 'Strongest deep reasoning' } },
  { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash-Lite', subtitle: { 'zh-Hans': '极速低成本', en: 'Ultra-fast, lowest cost' } },
];

export const GEMINI_IMAGE_MODELS = [
  { id: 'gemini-nano-banana-2.1', name: 'Nano Banana 2.1', subtitle: { 'zh-Hans': '高效默认生图', en: 'High-efficiency default' } },
  { id: 'gemini-3-pro-image', name: 'Nano Banana Pro', subtitle: { 'zh-Hans': '高质量精绘', en: 'Highest visual quality' } },
  { id: 'gemini-3.1-flash-lite-image', name: 'Nano Banana 2 Lite', subtitle: { 'zh-Hans': '极速草图生成', en: 'Ultra-fast drafts' } },
];

export const GEMINI_WRITING_ACTIONS = [
  {
    id: 'continueWriting',
    title: { 'zh-Hans': '续写', en: 'Continue' },
    instruction: {
      'zh-Hans': '顺着当前内容的语气、结构和 Markdown 风格自然续写下去，不要重复已有段落。',
      en: 'Continue writing naturally from where the text ends, matching its tone, structure, and Markdown style.',
    },
  },
  {
    id: 'polish',
    title: { 'zh-Hans': '润色优化', en: 'Polish' },
    instruction: {
      'zh-Hans': '润色并优化表达的清晰度、流畅度与专业度，保持原意和所有 Markdown 语法结构不变。',
      en: 'Polish and improve clarity, flow, and phrasing while preserving the original meaning and all Markdown syntax.',
    },
  },
  {
    id: 'summarize',
    title: { 'zh-Hans': '生成摘要', en: 'Summarize' },
    instruction: {
      'zh-Hans': '提炼核心观点与要点，输出结构清晰的 Markdown 摘要。',
      en: 'Write a concise Markdown summary capturing the key points and takeaways.',
    },
  },
  {
    id: 'fixGrammar',
    title: { 'zh-Hans': '纠错校对', en: 'Fix Grammar' },
    instruction: {
      'zh-Hans': '修正错别字、语法、标点与不通顺的表述，尽量保持原有风格与 Markdown 格式不变。',
      en: 'Fix grammar, spelling, punctuation, and awkward phrasing with minimal stylistic changes. Preserve Markdown formatting.',
    },
  },
  {
    id: 'translate',
    title: { 'zh-Hans': '中英互译', en: 'EN ↔ 中文' },
    instruction: {
      'zh-Hans': '在简体中文与英文之间互译（中文译为英文，英文译为简体中文），完整保留所有 Markdown 语法、代码块、公式与链接。',
      en: 'Translate the Markdown content between English and Simplified Chinese (English -> Simplified Chinese, Chinese -> English). Preserve all Markdown formatting, code blocks, formulas, and links.',
    },
  },
  {
    id: 'generateOutline',
    title: { 'zh-Hans': '生成大纲', en: 'Outline' },
    instruction: {
      'zh-Hans': '根据上下文整理或生成层次清晰的 Markdown 文档大纲（含标题与要点列表）。',
      en: 'Create a structured Markdown outline with clear headings and bullet points based on the context.',
    },
  },
  {
    id: 'mermaidDiagram',
    title: { 'zh-Hans': 'Mermaid 图表', en: 'Mermaid' },
    instruction: {
      'zh-Hans': '根据文本中的概念或流程，生成一个规范且可直接渲染的 ```mermaid 代码块图表。',
      en: 'Create a clean, valid Mermaid diagram inside a ```mermaid fenced code block that visualizes the concepts or workflow in the text.',
    },
  },
  {
    id: 'markdownTable',
    title: { 'zh-Hans': '转为表格', en: 'Table' },
    instruction: {
      'zh-Hans': '将文本中的关键信息整理为一个规范的 GFM Markdown 表格。',
      en: 'Organize the key information from the text into a clean GitHub Flavored Markdown (GFM) table.',
    },
  },
];

export const WRITING_SYSTEM_INSTRUCTION = `You are an expert Markdown writing assistant built into markdown.md.
Return clean, well-structured GitHub Flavored Markdown ready to be inserted directly into the user's document.
Do not wrap your entire answer in outer \`\`\`markdown fences unless the user explicitly asks for raw Markdown code.
Preserve existing links, inline code, KaTeX math ($...$ / $$...$$), and YAML front matter when editing existing text.
Respond in the same language as the document or user instruction unless translation is requested.`;

export function loadGeminiApiKey() {
  try {
    return (localStorage.getItem(STORAGE_KEY_GEMINI_API) || '').trim();
  } catch (_) {
    return '';
  }
}

export function saveGeminiApiKey(key) {
  const cleaned = String(key || '').trim();
  try {
    if (!cleaned) localStorage.removeItem(STORAGE_KEY_GEMINI_API);
    else localStorage.setItem(STORAGE_KEY_GEMINI_API, cleaned);
    return true;
  } catch (_) {
    return false;
  }
}

export function buildWritingPrompt({ instruction, selectedText, documentText, isFollowUp }) {
  const cleanInstruction = String(instruction || '').trim();
  if (isFollowUp) return cleanInstruction;

  const trimmedSel = String(selectedText || '').trim();
  const trimmedDoc = String(documentText || '').trim();

  if (trimmedSel) {
    return `Task: ${cleanInstruction}

Selected text to operate on:
<selection>
${trimmedSel}
</selection>

Surrounding document context (for tone and consistency):
<document>
${trimmedDoc.slice(0, 6000)}
</document>

Output only the resulting Markdown for the selected text or requested artifact.`;
  }

  if (trimmedDoc) {
    return `Task: ${cleanInstruction}

Current Markdown document:
<document>
${trimmedDoc.slice(0, 24000)}
</document>

Output clean Markdown ready to insert into the document.`;
  }

  return cleanInstruction;
}

export function suggestIllustrationPrompt(selectedText, documentText, lang = APP_LANGUAGE.CHINESE) {
  const source = String(selectedText || '').trim() || String(documentText || '');
  const plain = plainTextFromMarkdown(source)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 4)
    .join(' ')
    .slice(0, 220);

  if (!plain) {
    return lang === APP_LANGUAGE.ENGLISH
      ? 'Minimalist editorial illustration with soft studio lighting, crisp geometry, 16:9 composition'
      : '极简编辑风插画，柔和工作室光线，构图精致清晰，16:9 画面比例';
  }
  return lang === APP_LANGUAGE.ENGLISH
    ? `Clean editorial header illustration for an article about: ${plain}. Crisp composition, harmonious colors, no embedded text.`
    : `为以下主题绘制一张精致的编辑风配图：${plain}。构图简洁、色彩和谐、不包含文字水印。`;
}

export function parseGeminiSSELine(line) {
  const trimmed = String(line || '').replace(/\r?\n$/, '');
  if (!trimmed.startsWith('data:')) return null;
  const payload = trimmed.slice(5).trim();
  if (!payload) return null;
  if (payload === '[DONE]') return { type: 'done' };

  try {
    const env = JSON.parse(payload);
    switch (env.event_type) {
      case 'interaction.created':
        if (env.interaction?.id) return { type: 'created', interactionID: env.interaction.id };
        return null;
      case 'step.delta':
        if (env.delta?.type === 'text' && env.delta.text) {
          return { type: 'textDelta', text: env.delta.text };
        }
        if (env.delta?.type === 'thought_summary' && env.delta.content?.text) {
          return { type: 'thoughtSummaryDelta', text: env.delta.content.text };
        }
        return null;
      case 'interaction.completed':
        return {
          type: 'completed',
          interactionID: env.interaction?.id || null,
          usage: env.interaction?.usage || null,
        };
      case 'error':
        return {
          type: 'error',
          message: env.error?.message || 'Unknown Gemini stream error',
          code: env.error?.code || null,
        };
      default:
        return null;
    }
  } catch (_) {
    return null;
  }
}

export async function streamGeminiInteraction({
  apiKey,
  model,
  input,
  systemInstruction = WRITING_SYSTEM_INSTRUCTION,
  previousInteractionID = null,
  signal,
  onEvent,
}) {
  const key = String(apiKey || '').trim();
  if (!key) throw new Error('Missing Gemini API Key');

  const body = {
    model,
    input,
    system_instruction: systemInstruction,
    stream: true,
    store: true,
  };
  if (previousInteractionID) {
    body.previous_interaction_id = previousInteractionID;
  }

  const resp = await fetch(GEMINI_ENDPOINT, {
    method: 'POST',
    headers: {
      'x-goog-api-key': key,
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify(body),
    signal,
  });

  if (!resp.ok) {
    let msg = resp.statusText;
    try {
      const errJson = await resp.json();
      msg = errJson?.error?.message || msg;
    } catch (_) {}
    throw new Error(`Gemini API error (${resp.status}): ${msg}`);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const evt = parseGeminiSSELine(line);
      if (!evt) continue;
      if (evt.type === 'error') {
        throw new Error(evt.code ? `Stream error (${evt.code}): ${evt.message}` : evt.message);
      }
      onEvent?.(evt);
      if (evt.type === 'done') return;
    }
  }

  if (buffer.trim()) {
    const evt = parseGeminiSSELine(buffer);
    if (evt) onEvent?.(evt);
  }
}

export async function generateGeminiImage({ apiKey, model, prompt, signal }) {
  const key = String(apiKey || '').trim();
  if (!key) throw new Error('Missing Gemini API Key');

  const resp = await fetch(GEMINI_ENDPOINT, {
    method: 'POST',
    headers: {
      'x-goog-api-key': key,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      input: prompt,
      store: true,
    }),
    signal,
  });

  if (!resp.ok) {
    let msg = resp.statusText;
    try {
      const errJson = await resp.json();
      msg = errJson?.error?.message || msg;
    } catch (_) {}
    throw new Error(`Gemini API error (${resp.status}): ${msg}`);
  }

  const data = await resp.json();
  let latestImage = null;
  for (const step of data.steps || []) {
    if (step.type !== 'model_output') continue;
    for (const block of step.content || []) {
      if (block.type === 'image' && block.data) {
        latestImage = {
          base64: block.data,
          mimeType: block.mime_type || 'image/png',
          interactionID: data.id || null,
        };
      }
    }
  }

  if (!latestImage) {
    throw new Error('Gemini did not return an image for this prompt.');
  }

  const binary = atob(latestImage.base64.replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const blob = new Blob([bytes], { type: latestImage.mimeType });
  const dataURL = `data:${latestImage.mimeType};base64,${latestImage.base64}`;
  const ext = latestImage.mimeType.includes('jpeg')
    ? 'jpg'
    : latestImage.mimeType.includes('webp')
      ? 'webp'
      : 'png';

  return { blob, dataURL, mimeType: latestImage.mimeType, ext };
}
