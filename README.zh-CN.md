# md2pdf

[English](README.md) | 简体中文

**100% 离线、极致省 Token 的 Markdown → A4 PDF Agent Skill 与 CLI 工具**，直接复用本机 Chrome 或 Edge 无头打印引擎。

专为 AI Agent 生成的 Markdown 文档设计：中英混排、智能宽表、Mermaid 流程图、KaTeX 数学公式、GitHub Alerts 与自动版式精修一次出片，**不上传云端、不重复下载浏览器、无需多轮转图返工**。

## 核心亮点

| 特性 | 说明 |
| :--- | :--- |
| **面向 Agent 极省 Token** | Agent 无需预读 `.md` 原文、CSS 模板或回读 PDF 图片；默认每个文件仅输出 **1 行结果摘要**。 |
| **100% 本地离线安全** | 通过 `puppeteer-core` 直连本机 Chrome/Edge（不额外下载 300MB Chromium、零 CDN、涉密文档不出本机），异常时自动降级为纯命令行 `--print-to-pdf`。 |
| **AI 脏格式自动清洗** | 自动剥离文末导出残留（`` ```[cite: ...] ``、`[End of file.]`、`(no newline at end of file)`）；修复粘连标题（`# A## B`）；修复中文引号/括号紧邻 `**...**` 导致的加粗失效。 |
| **自动商务排版增强** | 文首 `**字段**：值` 自动抽为两列信息卡（行内代码/链接正常渲染）；章首「一句话结论 / 核心结论 / 简单说」自动高亮框；扁平短列表（`≥ 6` 项）自动双栏节省纵向空间。 |
| **表格与分页防崩** | 按列内容权重自动生成 `<colgroup>`（保护 8–10 位货号列不断行）；`≤ 12` 行中小表整表防拆分，`> 12` 行长表跨页自动重复表头；`li { break-inside: avoid }` 防止列表项被腰斩；原生支持 2/3/4 空格嵌套列表。 |
| **DOM 测算防孤尾（免看图返工）** | 打印前用 JS 测算末页高度占比，若末页内容 `< 22%` 自动微调一次字号与行距压回整数页，告别“末页只剩几行”和反复转 PNG 检查。 |
| **现代 Markdown 全语法** | GFM 表格、任务列表、脚注、GitHub Alerts（5 类提示框）、`highlight.js` 代码高亮、离线 **KaTeX**（不误伤 `$100` 等货币）、按需注入离线 **Mermaid** SVG、本地相对路径缺图检测、封面、目录、水印与 PDF 书签大纲。 |

## 环境要求

- **Node.js** `>= 18`
- 本机已安装 **Google Chrome** 或 **Microsoft Edge**（自动探测 Windows / macOS / Linux 路径）

## 安装

### 作为 Agent Skill 安装

```bash
# 通过 skills.sh CLI 安装
npx skills add ttww1111/md2pdf -g -y
```

也可直接克隆到对应 Agent 的 skills 目录（如 `~/.claude/skills/md2pdf`、`~/.gemini/config/skills/md2pdf`、`~/.workbuddy/skills/md2pdf`），然后安装一次依赖：

```bash
git clone https://github.com/ttww1111/md2pdf.git
cd md2pdf
npm install --no-audit --no-fund
```

### 作为独立 CLI 使用

```bash
node scripts/md2pdf.mjs input.md
node scripts/md2pdf.mjs input.md -o out.pdf --theme report --cover --toc --watermark "内部资料"
node scripts/md2pdf.mjs ./docs -o ./pdfs --theme compact
```

## 内置主题

- **`report`** *（默认）*：深青省墨商务报告风（白底深青标题条/表头、淡琥珀重点引用框，适合背调、方案与正式交付）。
- **`github`**：清爽技术文档风（高可读性代码块与中性边框，适合架构/开发文档）。
- **`compact`**：高密度紧凑归档风（窄边距省纸，适合跟进记录、证据清单与会议纪要）。

## CLI 参数

| 参数 | 说明 |
| :--- | :--- |
| `-o, --output <path>` | 输出 PDF 路径（目录批处理模式下为输出目录） |
| `--theme <name>` | `report`（默认）\| `github` \| `compact` |
| `--cover` | 生成封面页（自动读取 YAML frontmatter 的 `title`/`subtitle`/`author`/`date`） |
| `--toc` | 生成目录（`H1`–`H3`） |
| `--watermark <text>` | 添加斜向浅色水印 |
| `--landscape` | A4 横向模式 |
| `--auto-landscape` | 表格 `≥ 8` 列时自动切换横向 A4 |
| `--no-fit` | 关闭自动末页防孤尾微调 |
| `--no-header-footer` | 隐藏页眉与 `第 X / Y 页` 页脚 |
| `--keep-html` | 在 PDF 同目录保留生成的中间 HTML |
| `--engine <mode>` | `auto`（默认）\| `puppeteer` \| `cli` |
| `--browser <path>` | 手动指定 Chrome/Edge 可执行文件路径 |
| `--json` | 输出紧凑单行 JSON（供 Agent 解析） |
| `--debug` | 显示浏览器 stderr 诊断信息 |

## 输出格式

默认每个文件仅打印 1 行：

```text
OK | /path/to/output.pdf | 4p | 392KB | report | puppeteer | warnings:0
```

自动检测并报告告警（不中断出片）：`missing_image`、`mermaid_error`、`katex_error`、`wide_table`、`table_overflow`。

## 许可协议

[MIT](LICENSE) © 2026 ttww1111
