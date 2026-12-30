---
name: md-to-pdf
description: Convert local Markdown or Obsidian notes/directories to offline A4/Letter PDFs via Chrome/Edge headless printing with CJK typography, tables, GitHub Alerts, Obsidian callouts/wikilinks/embeds, KaTeX, and Mermaid. Triggers: 转pdf, 转PDF, Markdown转PDF, md转pdf, 导出PDF, 生成PDF报告, AI文档转PDF, Obsidian转PDF, md2pdf. Do NOT use for filling PDF forms, designing posters/resumes from scratch without a Markdown source, or exporting Word/PPT.
---

# md-to-pdf (Offline, Token-Efficient)

## Token-Saving Rules
- **Do NOT read the input `.md` file** just to convert it — pass its path directly to the CLI.
- **Do NOT read `scripts/` or `themes/`** during normal conversion.
- **Do NOT visually inspect the output PDF** unless the user asks or the CLI reports a warning/error.
- Use **multi-file or directory batch mode** for multiple files (1 tool call instead of N).

## Command

```bash
node "<skill-dir>/scripts/md2pdf.mjs" "<input.md...|dir>" [options]
```

- Missing `node_modules/`? Run `npm install --no-audit --no-fund` once inside `<skill-dir>`.
- Environment check: `node "<skill-dir>/scripts/md2pdf.mjs" --doctor`

## Theme Selection
- `report` (default): formal reports, memos, client deliverables (deep teal, ink-saving)
- `github`: technical specs, architecture docs, code-heavy notes
- `compact`: archival logs, evidence lists, dense tables, meeting minutes
- `academic`: warm serif typography, essays, research notes, Obsidian long-form reading
- `minimal`: ink-wash monochrome, contracts, formal B&W printing

## Options & Frontmatter Mapping

| CLI Option | Frontmatter Key | Description |
| :--- | :--- | :--- |
| `-o, --output <path>` | — | Output PDF path (or directory in multi/batch mode) |
| `--theme <name>` | `theme` | `report` \| `github` \| `compact` \| `academic` \| `minimal` |
| `--format <size>` | `format` | `A4` (default) \| `Letter` \| `A5` |
| `--highlight-style <name>` | `highlight_style` | highlight.js style name (default `github`, e.g. `atom-one-light`, `vs`) |
| `--css <path>` | `css` | Append custom CSS stylesheet after theme styles |
| `--config-file <path>` | — | Load default CLI options from a JSON config file |
| `--cover` | `cover` | Add cover page (`title`, `subtitle`, `author`, `version`, `date`, `logo`, `accent`) |
| `--toc` | `toc` | Add table of contents (H1–H3) |
| `--watermark <text>` | `watermark` | Diagonal watermark |
| `--landscape` / `--auto-landscape` | `landscape` | Landscape (`--auto-landscape` triggers at ≥ 8 table cols) |
| `--h1-new-page` / `--h2-new-page` | `h1_new_page` / `h2_new_page` | Start each H1 (after first) or H2 on a new page |
| `--no-fit` | — | Disable automatic last-page orphan tightening (on by default) |
| `--no-header-footer` | — | Hide running header and footer (or customize via `header` / `footer` in YAML) |
| `--offline` | — | Block remote HTTP(S) image/asset requests |
| `--keep-html` | — | Save rendered HTML next to PDF |
| `--engine <auto\|puppeteer\|cli>` | — | Default `auto` (falls back to raw Chrome/Edge CLI) |
| `--browser <path>` | — | Override Chrome/Edge binary path (or set `MD2PDF_BROWSER`) |
| `--doctor` / `--json` / `--debug` | — | Self-check / single-line JSON output / browser stderr |

## Built-in Auto-Enhancements (No Manual MD Pre-Editing Needed)
- **Obsidian compatible**: converts `[[note|alias]]`, `![[image.png|500]]` (auto-searches `assets/`/`attachments/`/`images/`), `==highlight==`, and `> [!callout] Custom Title`.
- **AI-output cleanup**: fixes merged headings (`# A## B`), strips trailing `[cite:...]`, turns ≥ 3 leading `**Key**: Value` lines into a 2-column meta card, highlights `一句话结论`/`核心结论` lead paragraphs, auto-formats `<!-- pagebreak -->`, and balances table column widths.

## Output & Warnings
Default stdout is 1 line per file:
`OK | <outPath> | <pages>p | <sizeKB>KB | <theme> | <engine> | warnings:<n>`

If `warnings` contains:
- `missing_image`: report the missing relative path to the user.
- `remote_image`: remote HTTP(S) image detected (pass `--offline` to skip network waits).
- `frontmatter_error`: malformed or disallowed YAML/JS frontmatter was safely ignored.
- `mermaid_error` / `katex_error`: report or fix the diagram/formula syntax error.
- `wide_table` / `table_overflow`: re-run with `--landscape` if the user wants wider columns.
