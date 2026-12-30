# md2pdf

English | [简体中文](README.zh-CN.md)

**100% offline, token-efficient Markdown → A4 PDF Agent Skill & CLI** powered by your local Chrome or Edge headless engine.

Designed specifically for AI-generated Markdown documents — rich CJK + Latin typography, smart tables, Mermaid diagrams, KaTeX math, GitHub Alerts, and automatic layout polish with **zero cloud uploads** and **zero visual re-work loops**.

## Why md2pdf?

| Feature | Benefit |
| :--- | :--- |
| **Token-Efficient for AI Agents** | Agents pass file paths directly without reading `.md` contents, CSS templates, or output PDF screenshots. Default stdout is strictly **1 line per file**. |
| **100% Local & Offline** | Reuses installed Chrome/Edge via `puppeteer-core` (no 300 MB Chromium download, no CDN requests, no data leaves your machine). Auto-falls back to raw Chrome/Edge CLI. |
| **AI Markdown Auto-Polish** | Strips trailing export artifacts (`` ```[cite: ...] ``, `[End of file.]`, `(no newline at end of file)`), repairs merged headings (`# A## B`), and fixes CommonMark CJK punctuation bold edge-cases. |
| **Smart Executive Layout** | Leading `**Key**: Value` lines turn into a 2-column info card; chapter lead conclusions become callout boxes; short flat lists (`≥ 6` items) auto-flow into 2 columns. |
| **Table & Pagination Hygiene** | Auto-weighted `<colgroup>` widths (protects 8–10 char SKU/ID columns from mid-code wrapping); small tables (`≤ 12` rows) stay intact, long tables repeat `<thead>` across pages; `li { break-inside: avoid }`. |
| **Zero-Vision Tail-Orphan Fit** | Measures rendered DOM height before printing; if the last page is sparse (`< 22%`), gently tightens font/spacing once to eliminate trailing orphan lines without multi-round image checks. |
| **Full Modern Markdown** | GFM tables, task lists, footnotes, GitHub Alerts (`NOTE`/`TIP`/`IMPORTANT`/`WARNING`/`CAUTION`), `highlight.js`, offline **KaTeX** (currency-safe), on-demand offline **Mermaid** SVG, local image audit, cover, TOC, watermark, and PDF bookmarks. |

## Requirements

- **Node.js** `>= 18`
- **Google Chrome** or **Microsoft Edge** installed locally (auto-detected on Windows, macOS, and Linux)

## Installation

### As an Agent Skill

```bash
# Via skills.sh CLI
npx skills add ttww1111/md2pdf -g -y
```

Or clone into your agent's skills directory (e.g. `~/.claude/skills/md2pdf`, `~/.gemini/config/skills/md2pdf`, `~/.workbuddy/skills/md2pdf`) and install dependencies once:

```bash
git clone https://github.com/ttww1111/md2pdf.git
cd md2pdf
npm install --no-audit --no-fund
```

### Standalone CLI

```bash
node scripts/md2pdf.mjs input.md
node scripts/md2pdf.mjs input.md -o out.pdf --theme report --cover --toc --watermark "INTERNAL"
node scripts/md2pdf.mjs ./docs -o ./pdfs --theme compact
```

## Themes

- **`report`** *(default)* — Executive deep-teal report style (ink-saving white background, amber blockquotes, balanced A4 density).
- **`github`** — Clean technical documentation style with crisp borders and code blocks.
- **`compact`** — High-density archival style for logs, evidence tables, and meeting minutes.

## CLI Options

| Flag | Description |
| :--- | :--- |
| `-o, --output <path>` | Output PDF path (or target directory in batch mode) |
| `--theme <name>` | `report` (default) \| `github` \| `compact` |
| `--cover` | Add cover page (uses YAML frontmatter `title`/`subtitle`/`author`/`date`) |
| `--toc` | Add table of contents (`H1`–`H3`) |
| `--watermark <text>` | Subtle diagonal watermark |
| `--landscape` | A4 landscape orientation |
| `--auto-landscape` | Auto-switch to landscape when any table has `≥ 8` columns |
| `--no-fit` | Disable automatic tail-orphan tightening |
| `--no-header-footer` | Hide running header and `第 X / Y 页` footer |
| `--keep-html` | Keep generated HTML alongside PDF |
| `--engine <mode>` | `auto` (default) \| `puppeteer` \| `cli` |
| `--browser <path>` | Override Chrome/Edge executable path |
| `--json` | Compact single-line JSON output |
| `--debug` | Print browser stderr diagnostics |

## Output Format

Default stdout (1 line per file):

```text
OK | /path/to/output.pdf | 4p | 392KB | report | puppeteer | warnings:0
```

Warnings surfaced automatically without failing the build: `missing_image`, `mermaid_error`, `katex_error`, `wide_table`, and `table_overflow`.

## License

[MIT](LICENSE) © 2026 ttww1111
