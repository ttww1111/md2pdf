import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import matter from 'gray-matter';
import MarkdownIt from 'markdown-it';
import markdownItAnchor from 'markdown-it-anchor';
import markdownItFootnote from 'markdown-it-footnote';
import markdownItTaskLists from 'markdown-it-task-lists';
import hljs from 'highlight.js';
import katex from 'katex';
import { getMargins } from './pdf-engine.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SKILL_ROOT = path.resolve(__dirname, '..');
const THEMES_DIR = path.join(__dirname, 'themes');
const NODE_MODULES_DIR = path.join(SKILL_ROOT, 'node_modules');

export const VALID_THEMES = ['report', 'github', 'compact', 'academic', 'minimal'];

const CALLOUT_STYLE_MAP = {
  NOTE: { style: 'note', label: 'Note' },
  INFO: { style: 'note', label: 'Info' },
  TODO: { style: 'note', label: 'Todo' },
  ABSTRACT: { style: 'note', label: 'Abstract' },
  SUMMARY: { style: 'note', label: 'Summary' },
  TLDR: { style: 'note', label: 'TL;DR' },
  TIP: { style: 'tip', label: 'Tip' },
  HINT: { style: 'tip', label: 'Hint' },
  SUCCESS: { style: 'tip', label: 'Success' },
  CHECK: { style: 'tip', label: 'Check' },
  DONE: { style: 'tip', label: 'Done' },
  IMPORTANT: { style: 'important', label: 'Important' },
  EXAMPLE: { style: 'important', label: 'Example' },
  WARNING: { style: 'warning', label: 'Warning' },
  QUESTION: { style: 'warning', label: 'Question' },
  HELP: { style: 'warning', label: 'Help' },
  FAQ: { style: 'warning', label: 'FAQ' },
  CAUTION: { style: 'caution', label: 'Caution' },
  DANGER: { style: 'caution', label: 'Danger' },
  ERROR: { style: 'caution', label: 'Error' },
  BUG: { style: 'caution', label: 'Bug' },
  FAILURE: { style: 'caution', label: 'Failure' },
  FAIL: { style: 'caution', label: 'Fail' },
  MISSING: { style: 'caution', label: 'Missing' },
  QUOTE: { style: 'quote', label: 'Quote' },
  CITE: { style: 'quote', label: 'Cite' },
};

const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;
const OBSIDIAN_ASSET_DIRS = [
  'assets',
  'attachments',
  'images',
  'img',
  'media',
  '_assets',
  path.join('..', 'assets'),
  path.join('..', 'attachments'),
  path.join('..', 'images'),
];

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatLocalDate(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function slugify(str) {
  return String(str)
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-') || 'section';
}

function transformInlineOutsideCode(line) {
  // Mask inline code spans so bold/Obsidian/highlight transforms never corrupt code
  const masks = [];
  let text = line.replace(/`+[^`\n]+`+/g, (m) => {
    const id = `\u0000CODE${masks.length}\u0000`;
    masks.push({ id, text: m });
    return id;
  });

  // 1. Obsidian image embeds: ![[image.png|500]], ![[image.png|500x300]], ![[image.png|alt|500]], ![[image.png]]
  text = text.replace(/!\[\[([^\]]+)\]\]/g, (full, rawInner) => {
    const parts = rawInner.split('|').map((s) => s.trim()).filter(Boolean);
    const target = parts[0] || '';
    if (!IMAGE_EXT_RE.test(target)) return full;

    let width = '';
    let alt = path.basename(target, path.extname(target));
    for (let i = 1; i < parts.length; i++) {
      const dim = parts[i].match(/^(\d+)(?:x(\d+))?$/i);
      if (dim) {
        width = dim[1];
      } else {
        alt = parts[i];
      }
    }
    const styleAttr = width ? ` style="width:${width}px;max-width:100%"` : '';
    return `<img src="${escapeHtml(target)}" alt="${escapeHtml(alt)}"${styleAttr}>`;
  });

  // 2. Obsidian wikilinks: [[note#heading|alias]], [[note|alias]], [[note#heading]], [[note]]
  text = text.replace(/(?<!!)\[\[([^\]]+)\]\]/g, (_, rawInner) => {
    const pipeIdx = rawInner.indexOf('|');
    let display;
    if (pipeIdx !== -1) {
      display = rawInner.slice(pipeIdx + 1).trim();
    } else {
      const cleaned = rawInner.trim();
      display = cleaned.startsWith('#') ? cleaned.slice(1) : cleaned.replace(/#/g, ' › ');
    }
    return `<span class="wikilink">${escapeHtml(display)}</span>`;
  });

  // 3. Obsidian highlight syntax: ==text==
  text = text.replace(/(?<!\\)==([^=\n]+?)(?<!\\)==/g, '<mark>$1</mark>');

  // 4. Fix CommonMark CJK punctuation edge-case where **“text”** or **text）** fails to parse as bold
  text = text.replace(/\*\*([^*]+?)\*\*/g, (m, inner) => {
    if (/[“”‘’（）()「」『』【】《》]/.test(inner)) {
      return `<strong>${inner}</strong>`;
    }
    return m;
  });

  for (const item of masks) {
    text = text.split(item.id).join(item.text);
  }
  return text;
}

function preCleanMarkdown(md) {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  // Strip AI export artifacts at end of file
  while (lines.length > 0) {
    const last = lines[lines.length - 1];
    if (
      /^\s*$/.test(last) ||
      /^\s*`{3,}\s*\[cite:[^\]]*\]\s*$/i.test(last) ||
      /^\s*\(no newline at end of file\)\s*$/i.test(last) ||
      /^\s*\[End of file\.?\]\s*$/i.test(last)
    ) {
      lines.pop();
    } else {
      break;
    }
  }

  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  const out = [];

  for (const line of lines) {
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (!inFence) {
        inFence = true;
        fenceChar = marker[0];
        fenceLen = marker.length;
      } else if (marker[0] === fenceChar && marker.length >= fenceLen) {
        inFence = false;
      }
      out.push(line);
      continue;
    }

    if (inFence) {
      out.push(line);
      continue;
    }

    // Explicit page break comment: <!-- pagebreak --> or <!-- page-break -->
    if (/^\s*<!--\s*page-?break\s*-->\s*$/i.test(line)) {
      out.push('<div class="page-break"></div>');
      continue;
    }

    // Fix accidentally merged headings like "# Title## Subtitle" outside code fences
    if (/^\s*#{1,6}\s+/.test(line)) {
      const fixed = line.replace(/([^\s#])(#{1,6}\s+)/g, '$1\n\n$2');
      out.push(transformInlineOutsideCode(fixed));
    } else {
      out.push(transformInlineOutsideCode(line));
    }
  }
  return out.join('\n');
}

function stripTags(html) {
  return String(html)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function extractLeadingMetaLines(mdText) {
  const lines = mdText.split('\n');
  let h1Idx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*#\s+/.test(lines[i])) {
      h1Idx = i;
      break;
    }
    if (lines[i].trim() !== '') {
      // First non-empty line is not H1; skip meta extraction
      return { bodyMd: mdText, metaItems: [] };
    }
  }
  if (h1Idx === -1) return { bodyMd: mdText, metaItems: [] };

  let cursor = h1Idx + 1;
  while (cursor < lines.length && lines[cursor].trim() === '') cursor++;

  const metaItems = [];
  let j = cursor;
  while (j < lines.length) {
    const m = lines[j].match(/^\*\*([^*]{1,20})\*\*[：:]\s*(.+?)\s*$/);
    if (!m) break;
    metaItems.push({ label: m[1].trim(), rawValue: m[2].trim() });
    j++;
  }

  if (metaItems.length < 3) {
    return { bodyMd: mdText, metaItems: [] };
  }

  // Skip trailing blank lines and an optional horizontal rule right after the meta block
  let afterIdx = j;
  while (afterIdx < lines.length && lines[afterIdx].trim() === '') afterIdx++;
  if (afterIdx < lines.length && /^\s*([-*_]){3,}\s*$/.test(lines[afterIdx])) {
    afterIdx++;
  }

  const kept = [...lines.slice(0, h1Idx + 1), '', ...lines.slice(afterIdx)];
  return { bodyMd: kept.join('\n'), metaItems };
}

function visualLength(str) {
  let len = 0;
  for (const ch of String(str)) {
    len += /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(ch) ? 2 : 1;
  }
  return len;
}

function buildMetaCardHtml(metaItems, md) {
  if (!metaItems || metaItems.length === 0) return '';
  const prepared = metaItems.map((item) => {
    const renderedVal = md.renderInline(item.rawValue);
    const vLen = visualLength(stripTags(renderedVal));
    const isFull = vLen > 68 || item.rawValue.includes('|');
    return { label: item.label, renderedVal, isFull, labelVLen: visualLength(item.label) };
  });
  const fullCount = prepared.filter((p) => p.isFull).length;
  const useSingleCol = fullCount >= Math.ceil(prepared.length / 2);
  const maxLabelEm = Math.min(10, Math.max(4.5, Math.ceil(Math.max(...prepared.map((p) => p.labelVLen)) / 2) + 0.6));

  const itemsHtml = prepared
    .map((item) => {
      const cls = !useSingleCol && item.isFull ? 'meta-item meta-item-full' : 'meta-item';
      return `<div class="${cls}"><span class="meta-label">${escapeHtml(item.label)}</span><span class="meta-value">${item.renderedVal}</span></div>`;
    })
    .join('\n');
  const cardCls = useSingleCol ? 'meta-card meta-card-single' : 'meta-card';
  return `<section class="${cardCls}" style="--meta-label-w:${maxLabelEm}em">\n${itemsHtml}\n</section>`;
}

function markNumberedHeadings(html) {
  return html.replace(/<h3(\s[^>]*)?>([\s\S]*?)<\/h3>/gi, (full, attrs = '', inner) => {
    const plain = stripTags(inner);
    if (!/^(?:\d+[.、）)]|[一二三四五六七八九十]+[、.）)]|[（(]\d+[)）])/.test(plain)) {
      return full;
    }
    if (/class\s*=\s*["']/i.test(attrs)) {
      const updatedAttrs = attrs.replace(/class\s*=\s*["']([^"']*)["']/i, 'class="$1 h3-numbered"');
      return `<h3${updatedAttrs}>${inner}</h3>`;
    }
    return `<h3${attrs} class="h3-numbered">${inner}</h3>`;
  });
}

function highlightLeadCallouts(html) {
  const leadPattern = /<p><strong>(一句话结论|核心结论|简单说|结论|要点总结|TL;DR)([：:]?)(<\/strong>[\s\S]*?|[\s\S]*?<\/strong>)<\/p>/gi;
  return html.replace(leadPattern, (full, label, colon, rest) => {
    if (rest.startsWith('</strong>')) {
      return `<p class="lead-callout"><strong>${label}${colon}</strong>${rest.slice('</strong>'.length)}</p>`;
    }
    return `<p class="lead-callout"><strong>${label}${colon}${rest}</p>`;
  });
}

function autoTwoColumnLists(html) {
  return html.replace(/<(ol|ul)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi, (full, tag, attrs = '', inner) => {
    if (/class\s*=\s*["'][^"']*contains-task-list/i.test(attrs)) return full;
    if (/<(ol|ul)\b/i.test(inner)) return full;
    const liMatches = inner.match(/<li\b[^>]*>[\s\S]*?<\/li>/gi);
    if (!liMatches || liMatches.length < 6) return full;
    const allShort = liMatches.every((li) => stripTags(li).length <= 28);
    if (!allShort) return full;
    if (/class\s*=\s*["']/i.test(attrs)) {
      const updatedAttrs = attrs.replace(/class\s*=\s*["']([^"']*)["']/i, 'class="$1 list-two-col"');
      return `<${tag}${updatedAttrs}>${inner}</${tag}>`;
    }
    return `<${tag}${attrs} class="list-two-col">${inner}</${tag}>`;
  });
}

function enhanceTables(html) {
  return html.replace(/<table(\s[^>]*)?>([\s\S]*?)<\/table>/gi, (full, attrs = '', inner) => {
    if (/<colgroup\b/i.test(inner)) return full;

    const tbodyMatch = inner.match(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i);
    const bodyRows = tbodyMatch ? (tbodyMatch[1].match(/<tr\b/gi) || []).length : 0;

    const rowMatches = inner.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) || [];
    const headerLens = [];
    const colLens = [];

    for (let rIdx = 0; rIdx < rowMatches.length; rIdx++) {
      const cells = rowMatches[rIdx].match(/<(th|td)\b[^>]*>[\s\S]*?<\/\1>/gi) || [];
      let hasSpan = false;
      for (const c of cells) {
        if (/colspan\s*=\s*["']?(?:[2-9]|\d{2,})/i.test(c)) {
          hasSpan = true;
          break;
        }
      }
      if (hasSpan) continue;

      const isHeader = cells.length > 0 && /^<th\b/i.test(cells[0]);
      for (let cIdx = 0; cIdx < cells.length; cIdx++) {
        const vLen = Math.max(1, visualLength(stripTags(cells[cIdx])));
        if (!colLens[cIdx]) colLens[cIdx] = [];
        colLens[cIdx].push(vLen);
        if (isHeader) {
          headerLens[cIdx] = vLen;
        }
      }
    }

    const colCount = colLens.length;
    const classes = [];
    if (bodyRows > 0 && bodyRows <= 12) classes.push('table-keep-together');

    let colgroupHtml = '';
    if (colCount >= 2) {
      let widths = [];
      if (colCount === 2) {
        const col0Max = Math.max(...colLens[0]);
        const w0 = col0Max <= 18 ? 18 : 24;
        widths = [w0, 100 - w0];
      } else {
        const weights = colLens.map((arr, idx) => {
          const avg = arr.reduce((a, b) => a + b, 0) / arr.length;
          const max = Math.max(...arr);
          const hLen = headerLens[idx] || 6;
          const raw = Math.max(8, Math.min(72, avg * 0.65 + max * 0.35));
          // Ensure Chinese/mixed headers get enough room to avoid 1-char widow wraps
          return Math.max(raw, Math.min(28, hLen * 1.25));
        });
        const total = weights.reduce((a, b) => a + b, 0) || 1;
        widths = weights.map((w, idx) => {
          const max = Math.max(...colLens[idx]);
          // Keep 8-12 char ID/SKU columns from wrapping mid-code
          const minPct = (colCount <= 5 && max >= 7 && max <= 14) ? 11.5 : 8.5;
          return Math.max(minPct, (w / total) * 100);
        });
        const norm = widths.reduce((a, b) => a + b, 0) || 1;
        widths = widths.map((w) => (w / norm) * 100);
      }
      classes.push('table-fixed-cols');
      colgroupHtml = `<colgroup>${widths.map((w) => `<col style="width:${w.toFixed(1)}%">`).join('')}</colgroup>\n`;
    }

    if (classes.length === 0) return full;
    const clsStr = classes.join(' ');
    const newAttrs = /class\s*=\s*["']/i.test(attrs)
      ? attrs.replace(/class\s*=\s*["']([^"']*)["']/i, `class="$1 ${clsStr}"`)
      : `${attrs} class="${clsStr}"`;
    return `<table${newAttrs}>\n${colgroupHtml}${inner}</table>`;
  });
}

function extractAndRenderMath(md, warnings) {
  const mathTokens = [];
  let hasMath = false;

  const store = (tex, displayMode) => {
    hasMath = true;
    let rendered;
    try {
      rendered = katex.renderToString(tex.trim(), {
        displayMode,
        throwOnError: false,
        strict: 'ignore',
      });
      if (rendered.includes('katex-error')) {
        warnings.push(`katex_error: ${tex.trim().slice(0, 60)}`);
      }
    } catch (err) {
      warnings.push(`katex_error: ${err.message}`);
      rendered = `<code>${escapeHtml(tex)}</code>`;
    }
    const id = `MD2PDFMATHPLACEHOLDER${mathTokens.length}END`;
    mathTokens.push({ id, html: displayMode ? `<div class="math-display">${rendered}</div>` : rendered });
    return id;
  };

  // Mask fenced code blocks and inline code spans so $ inside code is untouched
  const codeMasks = [];
  const maskCode = (match) => {
    const id = `MD2PDFCODEPLACEHOLDER${codeMasks.length}END`;
    codeMasks.push({ id, text: match });
    return id;
  };

  let text = md.replace(/(^|\n)(`{3,}|~{3,})[\s\S]*?\n\2[ \t]*(?=\n|$)/g, maskCode);
  text = text.replace(/`+[^`\n]+`+/g, maskCode);

  // Display math: $$...$$ (multi-line or single-line)
  text = text.replace(/(?<!\\)\$\$([\s\S]+?)(?<!\\)\$\$/g, (_, tex) => store(tex, true));

  // Inline math: $...$ (avoid matching currency like $100 or spaces right after/before $)
  text = text.replace(/(?<![\\$\d])\$(?!\s)([^\n$]+?)(?<!\s|\$)\$(?!\d)/g, (full, tex) => {
    if (/^\d[\d.,]*$/.test(tex.trim())) return full;
    return store(tex, false);
  });

  // Restore code spans
  for (const item of codeMasks) {
    text = text.split(item.id).join(item.text);
  }

  return { text, mathTokens, hasMath };
}

function restoreMath(html, mathTokens) {
  let out = html;
  for (const item of mathTokens) {
    out = out.split(item.id).join(item.html);
  }
  return out;
}

function transformAlertsAndCallouts(html) {
  // Supports GitHub Alerts (> [!NOTE]) and Obsidian Callouts (> [!tip]- Custom Title)
  return html.replace(
    /<blockquote>\s*<p>\[!([a-zA-Z]+)\][+-]?([^\n<]*)(?:\s*<br\s*\/?>|\n)?([\s\S]*?)<\/p>([\s\S]*?)<\/blockquote>/gi,
    (full, rawType, customTitle, firstBody, restBody) => {
      const type = rawType.toUpperCase();
      const spec = CALLOUT_STYLE_MAP[type];
      if (!spec) return full;
      const titleText = customTitle && customTitle.trim() ? customTitle.trim() : spec.label;
      const trimmedFirst = firstBody.trim();
      const firstPara = trimmedFirst ? `<p>${trimmedFirst}</p>` : '';
      return `<div class="markdown-alert markdown-alert-${spec.style}"><p class="markdown-alert-title">${titleText}</p>${firstPara}${restBody}</div>`;
    }
  );
}

function resolveLocalImagePath(rawSrc, baseDir) {
  let decodedSrc = rawSrc;
  try {
    decodedSrc = decodeURI(rawSrc);
  } catch {
    // keep raw
  }
  const cleanSrc = decodedSrc.split(/[?#]/)[0];
  if (path.isAbsolute(cleanSrc)) {
    return fs.existsSync(cleanSrc) ? cleanSrc : null;
  }

  const direct = path.resolve(baseDir, cleanSrc);
  if (fs.existsSync(direct)) return direct;

  // Fallback: search common Obsidian attachment folders
  const fileName = path.basename(cleanSrc);
  for (const sub of OBSIDIAN_ASSET_DIRS) {
    const cand1 = path.resolve(baseDir, sub, cleanSrc);
    if (fs.existsSync(cand1)) return cand1;
    if (fileName !== cleanSrc) {
      const cand2 = path.resolve(baseDir, sub, fileName);
      if (fs.existsSync(cand2)) return cand2;
    }
  }
  return null;
}

function resolveImages(html, baseDir, warnings) {
  let remoteWarnCount = 0;
  const replaceSrc = (full, prefix, rawSrc, suffix) => {
    const src = rawSrc.trim();
    if (!src || /^(data:|file:|mailto:|#)/i.test(src)) {
      return full;
    }
    if (/^https?:/i.test(src)) {
      if (remoteWarnCount < 5) {
        warnings.push(`remote_image: ${src.slice(0, 90)}`);
        remoteWarnCount++;
      }
      return full;
    }
    const resolved = resolveLocalImagePath(src, baseDir);
    if (!resolved) {
      warnings.push(`missing_image: ${rawSrc}`);
      return full;
    }
    const fileUrl = pathToFileURL(resolved).href;
    return `${prefix}${fileUrl}${suffix}`;
  };

  return html.replace(/(<img\b[^>]*?\bsrc=["'])([^"']+)(["'][^>]*>)/gi, replaceSrc);
}

function buildTocHtml(headings, isCjk) {
  const filtered = headings.filter((h) => h.level >= 1 && h.level <= 3);
  if (filtered.length === 0) return '';
  const items = filtered
    .map((h) => {
      const cls = `toc-level-${h.level}`;
      return `<li class="${cls}"><a href="#${escapeHtml(h.id)}">${escapeHtml(h.text)}</a></li>`;
    })
    .join('\n');
  const tocTitle = isCjk ? '目录' : 'Table of Contents';
  return `<nav class="toc">\n<h2 class="toc-title">${tocTitle}</h2>\n<ul class="toc-list">\n${items}\n</ul>\n</nav>`;
}

function buildCoverHtml(meta, isCjk) {
  const title = escapeHtml(meta.title || 'Untitled Document');
  const subtitle = meta.subtitle ? `<p class="cover-subtitle">${escapeHtml(meta.subtitle)}</p>` : '';
  const logoHtml = meta.logoUrl ? `<img class="cover-logo" src="${escapeHtml(meta.logoUrl)}" alt="Logo">` : '';
  const infoRows = [];
  if (meta.author) {
    const lbl = isCjk ? '作者：' : 'Author: ';
    infoRows.push(`<span><strong>${lbl}</strong>${escapeHtml(meta.author)}</span>`);
  }
  if (meta.version) {
    const lbl = isCjk ? '版本：' : 'Version: ';
    infoRows.push(`<span><strong>${lbl}</strong>${escapeHtml(meta.version)}</span>`);
  }
  if (meta.date) {
    const lbl = isCjk ? '日期：' : 'Date: ';
    infoRows.push(`<span><strong>${lbl}</strong>${escapeHtml(meta.date)}</span>`);
  }
  const metaHtml = infoRows.length ? `<div class="cover-meta">${infoRows.join('')}</div>` : '';

  return `<section class="cover-page">
  ${logoHtml}
  <div class="cover-accent"></div>
  <h1 class="cover-title">${title}</h1>
  ${subtitle}
  <div class="cover-divider"></div>
  ${metaHtml}
</section>`;
}

function readThemeCss(themeName) {
  const theme = VALID_THEMES.includes(themeName) ? themeName : 'report';
  const baseCss = fs.readFileSync(path.join(THEMES_DIR, 'base.css'), 'utf8');
  const themeCss = fs.readFileSync(path.join(THEMES_DIR, `${theme}.css`), 'utf8');
  return { theme, css: `${baseCss}\n${themeCss}` };
}

function parseFrontmatterSafe(raw, warnings) {
  const disabledJsEngine = () => {
    throw new Error('JavaScript frontmatter engine is disabled for security');
  };
  try {
    const parsed = matter(raw, {
      engines: {
        js: disabledJsEngine,
        javascript: disabledJsEngine,
      },
    });
    return { data: parsed.data || {}, content: parsed.content || '' };
  } catch (err) {
    warnings.push(`frontmatter_error: ${String(err && err.message ? err.message : err).slice(0, 100)}`);
    return { data: {}, content: raw };
  }
}

function normalizePageFormat(rawFormat) {
  const f = String(rawFormat || 'A4').trim().toLowerCase();
  if (f === 'letter') return 'Letter';
  if (f === 'a5') return 'A5';
  return 'A4';
}

function resolveHighlightCssUrl(requestedStyle, warnings) {
  const stylesDir = path.join(NODE_MODULES_DIR, 'highlight.js', 'styles');
  const fallback = path.join(stylesDir, 'github.min.css');
  if (!requestedStyle) return pathToFileURL(fallback).href;
  const clean = String(requestedStyle).trim().replace(/\.min\.css$|\.css$/i, '');
  if (!/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)?$/i.test(clean)) {
    warnings.push(`invalid_highlight_style: ${requestedStyle}`);
    return pathToFileURL(fallback).href;
  }
  const candMin = path.join(stylesDir, `${clean}.min.css`);
  if (fs.existsSync(candMin)) return pathToFileURL(candMin).href;
  const candRaw = path.join(stylesDir, `${clean}.css`);
  if (fs.existsSync(candRaw)) return pathToFileURL(candRaw).href;
  warnings.push(`highlight_style_not_found: ${requestedStyle}`);
  return pathToFileURL(fallback).href;
}

export function renderMarkdownToHtml(inputPath, options = {}) {
  const absInput = path.resolve(inputPath);
  const baseDir = path.dirname(absInput);
  const raw = fs.readFileSync(absInput, 'utf8');
  const warnings = [];

  const parsed = parseFrontmatterSafe(raw, warnings);
  const fm = parsed.data || {};
  const cleanedMd = preCleanMarkdown(parsed.content || '');
  const { bodyMd, metaItems } = extractLeadingMetaLines(cleanedMd);

  const requestedTheme = options.theme || fm.theme || 'report';
  const { theme, css: themeBaseCss } = readThemeCss(requestedTheme);
  const format = normalizePageFormat(options.format || fm.format || 'A4');
  const highlightStyle = options.highlightStyle || fm.highlight_style || fm.highlightStyle || '';

  const enableCover = options.cover ?? Boolean(fm.cover);
  const enableToc = options.toc ?? Boolean(fm.toc);
  const watermark = options.watermark !== undefined ? options.watermark : (fm.watermark ? String(fm.watermark) : '');
  const requestedLandscape = options.landscape ?? Boolean(fm.landscape);
  const h1NewPage = options.h1NewPage ?? Boolean(fm.h1_new_page ?? fm.h1NewPage);
  const h2NewPage = options.h2NewPage ?? Boolean(fm.h2_new_page ?? fm.h2NewPage);

  // Optional custom CSS override (--css or frontmatter css:)
  let customCss = '';
  const customCssPath = options.css || (fm.css ? String(fm.css) : '');
  if (customCssPath) {
    const resolvedCss = path.isAbsolute(customCssPath)
      ? customCssPath
      : path.resolve(options.css ? process.cwd() : baseDir, customCssPath);
    if (!fs.existsSync(resolvedCss)) {
      throw new Error(`Custom CSS file not found: ${resolvedCss}`);
    }
    customCss = fs.readFileSync(resolvedCss, 'utf8');
  }

  // Optional accent color override from frontmatter
  const accentCss = fm.accent
    ? `:root { --accent-color: ${String(fm.accent).trim()}; --heading-color: ${String(fm.accent).trim()}; }\n`
    : '';

  const { text: mathPreppedMd, mathTokens, hasMath } = extractAndRenderMath(bodyMd, warnings);

  let hasMermaid = false;
  let hasCodeBlock = false;
  let maxTableCols = 0;
  const headings = [];

  const md = new MarkdownIt({
    html: true,
    linkify: true,
    typographer: false,
    highlight(str, lang) {
      hasCodeBlock = true;
      const lineCount = str.replace(/\n$/, '').split('\n').length;
      const keepCls = lineCount <= 20 ? ' pre-keep-together' : '';
      if (lang && hljs.getLanguage(lang)) {
        try {
          return `<pre class="hljs${keepCls}"><code>${hljs.highlight(str, { language: lang, ignoreIllegals: true }).value}</code></pre>`;
        } catch {
          // fallback below
        }
      }
      return `<pre class="hljs${keepCls}"><code>${escapeHtml(str)}</code></pre>`;
    },
  });

  // Handle mermaid blocks directly so they don't get wrapped inside <pre><code>
  const defaultFence = md.renderer.rules.fence || ((tokens, idx, opts, env, self) => self.renderToken(tokens, idx, opts));
  md.renderer.rules.fence = (tokens, idx, opts, env, self) => {
    const token = tokens[idx];
    const firstWord = token.info ? token.info.trim().split(/\s+/)[0].toLowerCase() : '';
    if (firstWord === 'mermaid') {
      hasMermaid = true;
      return `<div class="mermaid">${escapeHtml(token.content)}</div>\n`;
    }
    return defaultFence(tokens, idx, opts, env, self);
  };

  md.use(markdownItAnchor, {
    slugify,
    permalink: false,
  });
  md.use(markdownItFootnote);
  md.use(markdownItTaskLists, { enabled: false, label: true });

  // Parse tokens to extract headings (for title & TOC) and max table columns
  const tokens = md.parse(mathPreppedMd, {});
  let inTableRow = false;
  let currentCols = 0;
  let inHeading = false;
  let headingLevel = 0;
  let headingText = '';
  let headingId = '';

  for (const t of tokens) {
    if (t.type === 'tr_open') {
      inTableRow = true;
      currentCols = 0;
    } else if (t.type === 'tr_close') {
      if (currentCols > maxTableCols) maxTableCols = currentCols;
      inTableRow = false;
    } else if (inTableRow && (t.type === 'th_open' || t.type === 'td_open')) {
      const colspan = Number(t.attrGet('colspan') || 1);
      currentCols += Number.isFinite(colspan) ? colspan : 1;
    }

    if (t.type === 'heading_open') {
      inHeading = true;
      headingLevel = Number(t.tag.slice(1));
      headingId = t.attrGet('id') || '';
      headingText = '';
    } else if (t.type === 'heading_close') {
      if (inHeading && headingText.trim()) {
        const cleanHeading = stripTags(md.renderInline(headingText.trim()));
        headings.push({
          level: headingLevel,
          id: headingId || slugify(cleanHeading),
          text: cleanHeading,
        });
      }
      inHeading = false;
    } else if (inHeading && t.type === 'inline') {
      headingText += t.content;
    }
  }

  let landscape = requestedLandscape;
  if (maxTableCols >= 8 && !landscape) {
    if (options.autoLandscape) {
      landscape = true;
    } else {
      warnings.push(`wide_table(${maxTableCols} cols): consider --landscape`);
    }
  }

  // Fallback author/date from leading meta card if not set in YAML frontmatter
  const findMetaVal = (re) => {
    const hit = metaItems.find((item) => re.test(item.label));
    return hit ? stripTags(md.renderInline(hit.rawValue)) : '';
  };

  const firstH1 = headings.find((h) => h.level === 1)?.text || '';
  const fallbackTitle = path.basename(absInput, path.extname(absInput));
  const title = fm.title ? String(fm.title) : (firstH1 || fallbackTitle);
  const author = fm.author ? String(fm.author) : findMetaVal(/^(作者|撰写|起草|Author)$/i);
  const dateStr = fm.date
    ? (fm.date instanceof Date ? formatLocalDate(fm.date) : String(fm.date))
    : (findMetaVal(/^(日期|时间|生成日期|Date)$/i) || formatLocalDate());

  // Resolve optional cover logo
  let logoUrl = '';
  if (fm.logo) {
    const rawLogo = String(fm.logo).trim();
    if (/^(https?:|data:|file:)/i.test(rawLogo)) {
      logoUrl = rawLogo;
    } else {
      const resolvedLogo = resolveLocalImagePath(rawLogo, baseDir);
      if (resolvedLogo) {
        logoUrl = pathToFileURL(resolvedLogo).href;
      } else {
        warnings.push(`missing_image: ${rawLogo}`);
      }
    }
  }

  const meta = {
    title,
    subtitle: fm.subtitle ? String(fm.subtitle) : '',
    author,
    version: fm.version ? String(fm.version) : '',
    date: dateStr,
    logoUrl,
    header: fm.header !== undefined ? String(fm.header) : undefined,
    footer: fm.footer !== undefined ? String(fm.footer) : undefined,
  };

  const isCjk = /[\u4e00-\u9fff]/.test(`${title}\n${bodyMd.slice(0, 1500)}`);

  let bodyHtml = md.renderer.render(tokens, md.options, {});
  bodyHtml = restoreMath(bodyHtml, mathTokens);
  bodyHtml = transformAlertsAndCallouts(bodyHtml);
  bodyHtml = markNumberedHeadings(bodyHtml);
  bodyHtml = highlightLeadCallouts(bodyHtml);
  bodyHtml = autoTwoColumnLists(bodyHtml);
  bodyHtml = enhanceTables(bodyHtml);
  bodyHtml = resolveImages(bodyHtml, baseDir, warnings);

  if (metaItems.length > 0) {
    const metaCardHtml = buildMetaCardHtml(metaItems, md);
    if (/<\/h1>/i.test(bodyHtml)) {
      bodyHtml = bodyHtml.replace(/<\/h1>/i, `</h1>\n${metaCardHtml}`);
    } else {
      bodyHtml = `${metaCardHtml}\n${bodyHtml}`;
    }
  }

  const hljsCssUrl = hasCodeBlock ? resolveHighlightCssUrl(highlightStyle, warnings) : '';
  const katexCssUrl = hasMath
    ? pathToFileURL(path.join(NODE_MODULES_DIR, 'katex', 'dist', 'katex.min.css')).href
    : '';
  const mermaidJsUrl = hasMermaid
    ? pathToFileURL(path.join(NODE_MODULES_DIR, 'mermaid', 'dist', 'mermaid.min.js')).href
    : '';

  const margins = getMargins(theme);
  const pageCss = `@page { size: ${format} ${landscape ? 'landscape' : 'portrait'}; margin: ${margins.top} ${margins.right} ${margins.bottom} ${margins.left}; }\n`;

  const coverHtml = enableCover ? buildCoverHtml(meta, isCjk) : '';
  const tocHtml = enableToc ? buildTocHtml(headings, isCjk) : '';
  const watermarkHtml = watermark
    ? `<div class="watermark-layer" aria-hidden="true"><span>${escapeHtml(watermark)}</span></div>`
    : '';

  const mermaidScript = hasMermaid
    ? `<script src="${mermaidJsUrl}"></script>
<script>
  window.__MD2PDF_MERMAID_ERRORS__ = [];
  window.__MD2PDF_READY__ = false;
  (async () => {
    try {
      if (window.mermaid) {
        mermaid.initialize({ startOnLoad: false, theme: 'default', securityLevel: 'loose' });
        await mermaid.run({ querySelector: '.mermaid' });
      }
    } catch (e) {
      window.__MD2PDF_MERMAID_ERRORS__.push(e && e.message ? e.message : String(e));
    } finally {
      window.__MD2PDF_READY__ = true;
    }
  })();
</script>`
    : `<script>window.__MD2PDF_MERMAID_ERRORS__ = []; window.__MD2PDF_READY__ = true;</script>`;

  const bodyClasses = [
    `theme-${theme}`,
    landscape ? 'is-landscape' : '',
    enableCover ? 'has-cover' : '',
    h1NewPage ? 'h1-new-page' : '',
    h2NewPage ? 'h2-new-page' : '',
  ].filter(Boolean).join(' ');

  const html = `<!DOCTYPE html>
<html lang="${isCjk ? 'zh-CN' : 'en'}">
<head>
<meta charset="UTF-8">
<title>${escapeHtml(meta.title)}</title>
${hljsCssUrl ? `<link rel="stylesheet" href="${hljsCssUrl}">` : ''}
${katexCssUrl ? `<link rel="stylesheet" href="${katexCssUrl}">` : ''}
<style>
${pageCss}${themeBaseCss}
${accentCss}${customCss}
</style>
</head>
<body class="${bodyClasses}">
${watermarkHtml}
${coverHtml}
${tocHtml}
<main class="markdown-body">
${bodyHtml}
</main>
${mermaidScript}
</body>
</html>`;

  return {
    html,
    meta,
    theme,
    format,
    landscape,
    isCjk,
    hasMath,
    hasMermaid,
    maxTableCols,
    warnings,
    cover: enableCover,
  };
}
