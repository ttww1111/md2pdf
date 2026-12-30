import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { renderMarkdownToHtml, VALID_THEMES } from '../scripts/renderer.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const CLI = path.join(ROOT, 'scripts', 'md2pdf.mjs');
const SAMPLE_MD = path.join(__dirname, 'sample.md');

function runCli(args) {
  return execFileSync(process.execPath, [CLI, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'md2pdf-test-'));

try {
  // 1. Doctor check
  const doctorOut = runCli(['--doctor', '--json']);
  const doctor = JSON.parse(doctorOut);
  assert.equal(doctor.browserOk, true, 'Browser should be detected by --doctor');
  assert.equal(doctor.assets['katex'], true, 'KaTeX asset should exist');
  console.log('[PASS] --doctor');

  // 2. Unit test renderer: Obsidian syntax, inline code bold safety, pagebreak, custom CSS, @page
  const obsidianMd = path.join(tmpDir, 'obsidian-note.md');
  fs.mkdirSync(path.join(tmpDir, 'attachments'), { recursive: true });
  fs.copyFileSync(path.join(__dirname, 'assets', 'test.png'), path.join(tmpDir, 'attachments', 'pic.png'));

  fs.writeFileSync(
    obsidianMd,
    `---
author: 测试作者
version: v1.1
accent: "#1e40af"
---

# **Obsidian** \`API\` 笔记

关联笔记：[[项目架构|架构设计]] 与 [[研发规范#命名约定]]，以及 ==重点高亮内容==。

行内代码保护：\`const x = a ** (b + c) ** d;\` 不应被改写；正文 **（加粗括号测试）** 应生效。

> [!tip]- 自定义提示标题
> 这是 Obsidian 折叠 Callout 测试。

> [!danger] 高危警告
> 请勿直接操作生产库。

![[pic.png|320]]

<!-- pagebreak -->

# 第二章：新页面测试

\`\`\`js
${Array.from({ length: 25 }, (_, i) => `console.log("line ${i + 1}");`).join('\n')}
\`\`\`
`,
    'utf8'
  );

  const customCssPath = path.join(tmpDir, 'brand.css');
  fs.writeFileSync(customCssPath, 'body { letter-spacing: 0.01em; }\n', 'utf8');

  const rendered = renderMarkdownToHtml(obsidianMd, {
    theme: 'academic',
    css: customCssPath,
    cover: true,
    toc: true,
    landscape: true,
    h1NewPage: true,
  });

  assert.equal(rendered.warnings.length, 0, `Expected 0 warnings, got: ${rendered.warnings.join(', ')}`);
  assert.equal(rendered.meta.title, 'Obsidian API 笔记', 'H1 markdown formatting should be stripped from title');
  assert.ok(rendered.html.includes('<span class="wikilink">架构设计</span>'), 'Wikilink alias should render');
  assert.ok(rendered.html.includes('<span class="wikilink">研发规范 › 命名约定</span>'), 'Wikilink heading should render');
  assert.ok(rendered.html.includes('<mark>重点高亮内容</mark>'), 'Obsidian highlight should render');
  assert.ok(rendered.html.includes('const x = a ** (b + c) ** d;'), 'Inline code ** must NOT be rewritten to <strong>');
  assert.ok(rendered.html.includes('<strong>（加粗括号测试）</strong>'), 'CJK bold with parens should render');
  assert.ok(rendered.html.includes('自定义提示标题'), 'Obsidian custom callout title should render');
  assert.ok(rendered.html.includes('markdown-alert-caution'), 'Obsidian danger callout should map to caution');
  assert.ok(rendered.html.includes('width:320px') && rendered.html.includes('file:///'), 'Obsidian image embed should resolve from attachments/');
  assert.ok(rendered.html.includes('<div class="page-break"></div>'), 'Explicit pagebreak comment should render');
  assert.ok(rendered.html.includes('@page { size: A4 landscape;'), '@page landscape CSS should be injected');
  assert.ok(rendered.html.includes('letter-spacing: 0.01em'), 'Custom CSS should be appended');
  assert.ok(!/class="[^"]*pre-keep-together/.test(rendered.html), 'Long code block (>20 lines) should NOT get pre-keep-together');
  console.log('[PASS] renderer (Obsidian, inline-code safety, pagebreak, custom CSS, @page)');

  // 3. End-to-end PDF generation across all 5 themes
  for (const theme of VALID_THEMES) {
    const outPdf = path.join(tmpDir, `sample-${theme}.pdf`);
    const out = runCli([SAMPLE_MD, '-o', outPdf, '--theme', theme, '--json']);
    const res = JSON.parse(out);
    assert.ok(fs.existsSync(outPdf), `PDF should exist for theme ${theme}`);
    assert.ok(res.pages >= 1, `PDF pages should be >= 1 for theme ${theme}`);
    assert.equal(res.theme, theme);
    assert.equal(res.warnings.length, 0, `Theme ${theme} had warnings: ${res.warnings.join(', ')}`);
    console.log(`[PASS] theme=${theme} (${res.pages}p, ${res.sizeKB}KB)`);
  }

  // 4. Test -o <existing-dir> and --cover --toc --watermark --keep-html
  const outDir = path.join(tmpDir, 'out-dir');
  fs.mkdirSync(outDir, { recursive: true });
  const dirOut = runCli([obsidianMd, '-o', outDir, '--theme', 'academic', '--cover', '--toc', '--watermark', 'INTERNAL', '--keep-html', '--json']);
  const dirRes = JSON.parse(dirOut);
  assert.equal(dirRes.output, path.join(outDir, 'obsidian-note.pdf'));
  assert.ok(fs.existsSync(path.join(outDir, 'obsidian-note.pdf')));
  assert.ok(fs.existsSync(path.join(outDir, 'obsidian-note.html')));
  assert.ok(dirRes.pages >= 3, `Expected >= 3 pages with cover+toc+pagebreak, got ${dirRes.pages}`);
  console.log(`[PASS] -o <dir> + cover + toc + watermark + keep-html (${dirRes.pages}p)`);

  // 5. Test --engine cli fallback with --landscape
  const cliPdf = path.join(tmpDir, 'cli-landscape.pdf');
  const cliOut = runCli([SAMPLE_MD, '-o', cliPdf, '--engine', 'cli', '--landscape', '--json']);
  const cliRes = JSON.parse(cliOut);
  assert.equal(cliRes.engine, 'cli');
  assert.equal(cliRes.landscape, true);
  assert.ok(fs.existsSync(cliPdf) && cliRes.pages >= 1);
  console.log(`[PASS] --engine cli --landscape (${cliRes.pages}p, ${cliRes.sizeKB}KB)`);

  // 6. Security & resilience: block ---js frontmatter and degrade malformed YAML gracefully
  const jsFmMd = path.join(tmpDir, 'evil-js.md');
  fs.writeFileSync(jsFmMd, '---js\n{ title: "pwned" }\n---\n# Safe Body\n', 'utf8');
  const jsRendered = renderMarkdownToHtml(jsFmMd);
  assert.ok(jsRendered.warnings.some((w) => w.startsWith('frontmatter_error:')), 'JS frontmatter must be blocked');
  assert.ok(jsRendered.html.includes('Safe Body'), 'Body should still render after blocked JS frontmatter');

  const badYamlMd = path.join(tmpDir, 'bad-yaml.md');
  fs.writeFileSync(badYamlMd, '---\ntitle: *invalid: [yaml\n---\n# Fallback Title\n', 'utf8');
  const badYamlRendered = renderMarkdownToHtml(badYamlMd);
  assert.ok(badYamlRendered.warnings.some((w) => w.startsWith('frontmatter_error:')), 'Bad YAML should warn instead of crash');

  // 7. Test --format Letter, --highlight-style, --config-file, and multi-file CLI input
  const letterRendered = renderMarkdownToHtml(obsidianMd, { format: 'Letter', highlightStyle: 'atom-one-light' });
  assert.equal(letterRendered.format, 'Letter');
  assert.ok(letterRendered.html.includes('@page { size: Letter portrait;'), '@page should use Letter');
  assert.ok(letterRendered.html.includes('atom-one-light.min.css'), 'Custom highlight.js style should be linked');

  const cfgPath = path.join(tmpDir, 'md2pdf.config.json');
  fs.writeFileSync(cfgPath, JSON.stringify({ theme: 'minimal', format: 'Letter' }), 'utf8');
  const multiDir = path.join(tmpDir, 'multi-out');
  const multiOut = runCli([SAMPLE_MD, obsidianMd, '-o', multiDir, '--config-file', cfgPath, '--json']);
  const multiRes = JSON.parse(multiOut);
  assert.equal(Array.isArray(multiRes), true);
  assert.equal(multiRes.length, 2);
  assert.equal(multiRes[0].theme, 'minimal');
  assert.equal(multiRes[0].format, 'Letter');
  console.log('[PASS] security (JS frontmatter block + YAML fallback) & multi-file + config + Letter + highlight-style');

  console.log('\nALL TESTS PASSED');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
