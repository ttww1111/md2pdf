---
title: AI 生成报告转 PDF 综合测试文档
subtitle: Offline Markdown → A4 HTML → Chrome Headless PDF
author: CXD 自动化工具组
date: 2026-12-30
---

# 一、中英文混排与基础排版# 二、自动修复粘连标题

这是一段包含**中文**、*English*、`inline code` 以及货币金额 \$1,250.00 和 $299 的普通段落，用于验证 KaTeX 不会误伤普通金额文本，同时检验行距与字重。

- [x] 已完成本地 Chrome/Edge 自动探测
- [x] 已支持 YAML Frontmatter 提取与封面生成
- [ ] 待验证极端长英文/URL 自动折行：`https://example.com/very/long/path/to/some/extremely/nested/resource/document_v2026_final_approved_by_finance.pdf`

## 1.1 GitHub Alerts 全类型测试

> [!NOTE]
> 这是一条 Note 提示，用于补充背景信息与常规说明。

> [!TIP]
> 这是一条 Tip 建议：传入 `--auto-landscape` 可在表格 ≥ 8 列时自动切换横向 A4。

> [!IMPORTANT]
> 这是一条 Important 强调：所有转换 100% 本地离线执行，不上传任何云端服务。

> [!WARNING]
> 这是一条 Warning 警告：若相对路径图片缺失，CLI 将输出 `missing_image` 告警。

> [!CAUTION]
> 这是一条 Caution 警示：修改生产数据前务必先确认备份与回滚路径。

## 1.2 宽表格（7 列）与跨页重复表头测试

| 序号 | 模块名称 | 核心技术 | 中文兼容 | 离线可用 | 跨页表头 | 备注与长文本折行验证 |
| :---: | :--- | :--- | :---: | :---: | :---: | :--- |
| 1 | Markdown 解析 | `markdown-it` + GFM | 优 | 是 | 是 | 支持表格、任务列表、脚注、锚点 |
| 2 | 数学公式 | `katex` 服务端预渲染 | 优 | 是 | 是 | 零 JS 运行开销，仅含公式时加载 CSS |
| 3 | 流程图渲染 | `mermaid` v11 本地包 | 优 | 是 | 是 | 按需注入并在 SVG 完成后才打印 |
| 4 | 代码高亮 | `highlight.js` github | 优 | 是 | 是 | 自动换行防止宽代码溢出右边界 |
| 5 | 封面与目录 | YAML + H1–H3 自动提取 | 优 | 是 | 是 | 无需 Agent 预读原文即可提取标题 |
| 6 | 水印与页码 | Fixed CSS + Footer 模板 | 优 | 是 | 是 | 原生 `第 X / Y 页` 与 PDF 书签大纲 |
| 7 | 无头打印引擎 | `puppeteer-core` / CLI | 优 | 是 | 是 | 直连本机 Chrome/Edge，无额外浏览器下载 |

## 1.3 代码高亮测试

```javascript
import { renderMarkdownToHtml } from './renderer.mjs';

export function demo(path) {
  const result = renderMarkdownToHtml(path, { theme: 'report' });
  console.log(`Rendered "${result.meta.title}" with ${result.warnings.length} warnings.`);
  return result;
}
```

## 1.4 数学公式（KaTeX）测试

行内公式：质能方程 $E = mc^2$，以及复合增长率 $r = (V_f / V_i)^{1/n} - 1$。

块级公式：

$$\sigma = \sqrt{\frac{1}{N} \sum_{i=1}^{N} (x_i - \mu)^2}$$

## 1.5 Mermaid 流程图测试

```mermaid
flowchart LR
  A[AI 生成 MD] --> B[YAML 与粘连标题清洗]
  B --> C[markdown-it + KaTeX + HLJS]
  C --> D{含 Mermaid?}
  D -- 是 --> E[本地注入 mermaid.min.js]
  D -- 否 --> F[直接置 READY]
  E --> G[Chrome/Edge 无头打印 A4 PDF]
  F --> G
```

## 1.6 本地相对路径图片测试

![测试样例图片](assets/test.png)
