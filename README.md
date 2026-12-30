# md2pdf

English | [简体中文](README.zh-CN.md)

**100% offline, token-efficient Markdown & Obsidian → A4/Letter/A5 PDF Agent Skill & CLI** powered by your local Chrome or Edge headless engine.

Designed for AI-generated Markdown and Obsidian notes — rich CJK + Latin typography, smart tables, Obsidian callouts/wikilinks/embeds, Mermaid diagrams, KaTeX math, GitHub Alerts, and automatic layout polish with **zero cloud uploads** and **zero visual re-work loops**.

## Why md2pdf?

| Feature | Benefit |
| :--- | :--- |
| **Token-Efficient for AI Agents** | Agents pass file paths directly without reading `.md` contents, CSS templates, or output PDF screenshots. Supports multi-file & directory batch mode; default stdout is strictly **1 line per file**. |
| **100% Local & Offline** | Reuses installed Chrome/Edge via `puppeteer-core` (no 300 MB Chromium download, no CDN requests, `--offline` blocks remote assets). Auto-falls back to raw Chrome/Edge CLI. |
| **Obsidian Compatible** | Converts `[[note\|alias]]`, `![[image.png\|500]]` (auto-searches `assets/` / `attachments/` / `images/`), `==highlight==`, `> [!callout] Custom Title`, and `<!-- pagebreak -->`. |
| **AI Markdown Auto-Polish** | Strips trailing export artifacts (`` ```[cite: ...] ``, `[End of file.]`, `(no newline at end of file)`), repairs merged headings (`# A## B`), and fixes CommonMark CJK punctuation bold edge-cases. |
| **Smart Executive Layout** | Leading `**Key**: Value` lines (`≥ 3`) turn into a 2-column info card; chapter lead conclusions (`一句话结论` / `核心结论`) become callout boxes; short flat lists (`≥ 6` items) auto-flow into 2 columns. |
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
node scripts/md2pdf.mjs --doctor
```

## Themes (5 Built-in)

- **`report`** *(default)* — Formal reports, memos, client deliverables (deep teal, ink-saving white background, amber blockquotes).
- **`github`** — Technical specs, architecture docs, code-heavy notes.
- **`compact`** — High-density archival logs, evidence lists, dense tables, meeting minutes.
- **`academic`** — Warm serif typography, essays, research notes, Obsidian long-form reading.
- **`minimal`** — Ink-wash monochrome, contracts, formal B&W printing.

## CLI Options & Frontmatter Mapping

| CLI Option | Frontmatter Key | Description |
| :--- | :--- | :--- |
| `-o, --output <path>` | — | Output PDF path (or directory in multi/batch mode) |
| `--theme <name>` | `theme` | `report` \| `github` \| `compact` \| `academic` \| `minimal` |
| `--format <size>` | `format` | `A4` (default) \| `Letter` \| `A5` |
| `--highlight-style <name>` | `highlight_style` | `highlight.js` style name (default `github`, e.g. `atom-one-light`, `vs`) |
| `--css <path>` | `css` | Append custom CSS stylesheet after theme styles |
| `--config-file <path>` | — | Load default CLI options from a JSON config file |
| `--cover` | `cover` | Cover page (`title`, `subtitle`, `author`, `version`, `date`, `logo`, `accent`) |
| `--toc` | `toc` | Table of contents (`H1`–`H3`) |
| `--watermark <text>` | `watermark` | Subtle diagonal watermark |
| `--landscape` / `--auto-landscape` | `landscape` | Landscape (`--auto-landscape` triggers at `≥ 8` table columns) |
| `--h1-new-page` / `--h2-new-page` | `h1_new_page` / `h2_new_page` | Start each H1 (after first) or H2 on a new page |
| `--no-fit` | — | Disable automatic tail-orphan tightening (on by default) |
| `--no-header-footer` | — | Hide running header/footer (or customize via `header` / `footer` in YAML) |
| `--offline` | — | Block remote HTTP(S) image/asset requests |
| `--keep-html` | — | Save rendered HTML next to PDF |
| `--engine <auto\|puppeteer\|cli>` | — | Default `auto` (falls back to raw Chrome/Edge CLI) |
| `--browser <path>` | — | Override Chrome/Edge executable path (or set `MD2PDF_BROWSER`) |
| `--doctor` / `--json` / `--debug` | — | Environment self-check / single-line JSON output / browser stderr |

## Verification

```bash
npm run doctor   # Verify Node.js, Chrome/Edge, and local dependencies
npm test         # Run the automated test suite
```

## Output & Warnings

Default stdout (1 line per file):

```text
OK | /path/to/output.pdf | 4p | 392KB | report | puppeteer | warnings:0
```

Warnings surfaced automatically without failing the build: `missing_image`, `remote_image`, `frontmatter_error`, `mermaid_error`, `katex_error`, `wide_table`, and `table_overflow`.

## License

[MIT](LICENSE) © 2026 ttww1111
