import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SKILL_ROOT = path.resolve(__dirname, '..');

const CANDIDATE_BROWSERS = {
  win32: [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ],
  darwin: [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  ],
  linux: [
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/microsoft-edge',
  ],
};

export function findBrowserExecutable(overridePath) {
  const explicit = overridePath || process.env.MD2PDF_BROWSER;
  if (explicit) {
    if (fs.existsSync(explicit)) return explicit;
    throw new Error(`Browser not found at specified path: ${explicit}`);
  }
  const candidates = CANDIDATE_BROWSERS[process.platform] || CANDIDATE_BROWSERS.linux;
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  throw new Error('No Chrome or Edge executable found. Pass --browser <path> or set MD2PDF_BROWSER.');
}

export function getMargins(theme) {
  if (theme === 'compact') {
    return { top: '12mm', bottom: '13mm', left: '11mm', right: '11mm' };
  }
  if (theme === 'github') {
    return { top: '16mm', bottom: '16mm', left: '15mm', right: '15mm' };
  }
  if (theme === 'academic') {
    return { top: '18mm', bottom: '18mm', left: '18mm', right: '18mm' };
  }
  if (theme === 'minimal') {
    return { top: '16mm', bottom: '16mm', left: '16mm', right: '16mm' };
  }
  return { top: '14mm', bottom: '15mm', left: '13mm', right: '13mm' };
}

function mmToPx(mmStr) {
  const num = parseFloat(String(mmStr));
  return (Number.isFinite(num) ? num : 14) * (96 / 25.4);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildHeaderTemplate(title, margins) {
  if (!title || !String(title).trim()) {
    return '<div></div>';
  }
  return `<div style="width:100%;padding:0 ${margins.right} 0 ${margins.left};box-sizing:border-box;">
    <div style="width:100%;font-size:8px;color:#64748b;font-family:'PingFang SC','Microsoft YaHei',sans-serif;padding-bottom:3px;display:flex;justify-content:space-between;align-items:center;border-bottom:0.5px solid #e2e8f0;box-sizing:border-box;">
      <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;">${escapeHtml(title)}</span>
    </div>
  </div>`;
}

function buildFooterTemplate(leftText, margins, isCjk = true) {
  const pageLabel = isCjk
    ? '第 <span class="pageNumber"></span> / <span class="totalPages"></span> 页'
    : 'Page <span class="pageNumber"></span> / <span class="totalPages"></span>';
  return `<div style="width:100%;padding:0 ${margins.right} 0 ${margins.left};box-sizing:border-box;">
    <div style="width:100%;font-size:8px;color:#64748b;font-family:'PingFang SC','Microsoft YaHei',sans-serif;padding-top:3px;display:flex;justify-content:space-between;align-items:center;border-top:0.5px solid #e2e8f0;box-sizing:border-box;">
      <span>${escapeHtml(leftText || '')}</span>
      <span>${pageLabel}</span>
    </div>
  </div>`;
}

export function countPdfPages(pdfPath) {
  try {
    const buf = fs.readFileSync(pdfPath);
    const text = buf.toString('latin1');
    // Prefer /Type /Pages /Count N (take maximum to get root Pages tree count)
    let maxCount = 0;
    const countRe = /\/Type\s*\/Pages[\s\S]{0,200}?\/Count\s+(\d+)/g;
    let m;
    while ((m = countRe.exec(text)) !== null) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxCount) maxCount = n;
    }
    if (maxCount > 0) return maxCount;
    const matches = text.match(/\/Type\s*\/Page\b(?!s)/g);
    return matches ? matches.length : 0;
  } catch {
    return 0;
  }
}

export async function createPuppeteerSession(executablePath, debug = false) {
  const puppeteer = (await import('puppeteer-core')).default;
  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    pipe: false,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--allow-file-access-from-files',
      '--disable-gpu-sandbox',
    ],
    dumpio: Boolean(debug),
  });
  return browser;
}

export async function runDoctor(overrideBrowser) {
  const report = {
    node: process.version,
    platform: process.platform,
    browser: null,
    browserOk: false,
    assets: {},
    puppeteerOk: false,
    errors: [],
  };

  try {
    report.browser = findBrowserExecutable(overrideBrowser);
    report.browserOk = true;
  } catch (err) {
    report.errors.push(err.message);
  }

  const assetChecks = {
    'highlight.js': path.join(SKILL_ROOT, 'node_modules', 'highlight.js', 'styles', 'github.min.css'),
    katex: path.join(SKILL_ROOT, 'node_modules', 'katex', 'dist', 'katex.min.css'),
    mermaid: path.join(SKILL_ROOT, 'node_modules', 'mermaid', 'dist', 'mermaid.min.js'),
    'puppeteer-core': path.join(SKILL_ROOT, 'node_modules', 'puppeteer-core', 'package.json'),
  };
  for (const [name, p] of Object.entries(assetChecks)) {
    const ok = fs.existsSync(p);
    report.assets[name] = ok;
    if (!ok) report.errors.push(`Missing asset: ${name}`);
  }

  if (report.browserOk && report.assets['puppeteer-core']) {
    let browser = null;
    try {
      browser = await createPuppeteerSession(report.browser, false);
      report.puppeteerOk = true;
    } catch (err) {
      report.errors.push(`Puppeteer launch failed (CLI fallback available): ${err.message}`);
    } finally {
      if (browser) await browser.close().catch(() => {});
    }
  }

  return report;
}

const PAGE_DIMENSIONS_MM = {
  A4: { w: 210, h: 297 },
  Letter: { w: 215.9, h: 279.4 },
  A5: { w: 148, h: 210 },
};

export async function printWithPuppeteer(browser, htmlPath, pdfPath, opts = {}) {
  const page = await browser.newPage();
  const warnings = [];
  try {
    if (opts.offline) {
      await page.setRequestInterception(true);
      page.on('request', (req) => {
        const url = req.url();
        if (/^(file:|data:|blob:)/i.test(url)) {
          req.continue();
        } else {
          req.abort('blockedbyclient');
        }
      });
    }

    const margins = getMargins(opts.theme);
    const displayHeaderFooter = !opts.noHeaderFooter;
    const effectiveMargins = displayHeaderFooter
      ? margins
      : { top: '12mm', bottom: '12mm', left: margins.left, right: margins.right };

    const format = PAGE_DIMENSIONS_MM[opts.format] ? opts.format : 'A4';
    const dims = PAGE_DIMENSIONS_MM[format];
    const pageWMm = opts.landscape ? dims.h : dims.w;
    const pageHMm = opts.landscape ? dims.w : dims.h;
    const contentWPx = Math.round(mmToPx(pageWMm) - mmToPx(effectiveMargins.left) - mmToPx(effectiveMargins.right));
    const usableHPx = Math.round(mmToPx(pageHMm) - mmToPx(effectiveMargins.top) - mmToPx(effectiveMargins.bottom));

    await page.setViewport({ width: contentWPx, height: usableHPx, deviceScaleFactor: 1 });

    const fileUrl = pathToFileURL(path.resolve(htmlPath)).href;
    await page.goto(fileUrl, { waitUntil: 'load', timeout: 30000 });

    await page.evaluate(async () => {
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }
      const imgs = Array.from(document.images || []);
      await Promise.all(
        imgs.map((img) => {
          if (img.complete) return Promise.resolve();
          return new Promise((res) => {
            img.addEventListener('load', res, { once: true });
            img.addEventListener('error', res, { once: true });
            setTimeout(res, 5000);
          });
        })
      );
    });

    await page.waitForFunction(() => window.__MD2PDF_READY__ === true, { timeout: 20000 });

    const mermaidErrors = await page.evaluate(() => window.__MD2PDF_MERMAID_ERRORS__ || []);
    for (const err of mermaidErrors) {
      warnings.push(`mermaid_error: ${String(err).slice(0, 120)}`);
    }

    // Deterministic tail-orphan fit pass scoped strictly to .markdown-body
    // Uses computed px baselines so themes smaller than 10.2pt (report/compact) actually shrink
    if (opts.fit !== false) {
      await page.evaluate((pageH) => {
        const bodyEl = document.querySelector('.markdown-body');
        if (!bodyEl) return;

        const measure = () => {
          const totalH = bodyEl.scrollHeight;
          const pages = Math.ceil(totalH / pageH);
          const rem = totalH % pageH;
          const tailRatio = rem === 0 ? 1 : rem / pageH;
          return { totalH, pages, tailRatio };
        };

        const base = measure();
        if (base.pages <= 1 || base.tailRatio >= 0.22) return;

        const bodyStyle = getComputedStyle(document.body);
        const baseFontPx = parseFloat(bodyStyle.fontSize) || 12.27;
        const rawLinePx = parseFloat(bodyStyle.lineHeight);
        const baseLineRatio = Number.isFinite(rawLinePx) && baseFontPx > 0
          ? rawLinePx / baseFontPx
          : 1.56;

        const firstTable = bodyEl.querySelector('table');
        const baseTablePx = firstTable
          ? (parseFloat(getComputedStyle(firstTable).fontSize) || baseFontPx * 0.9)
          : baseFontPx * 0.9;

        const levels = [
          { scale: 0.95, lineScale: 0.95, pad: 0.88 },
          { scale: 0.91, lineScale: 0.91, pad: 0.78 },
          { scale: 0.87, lineScale: 0.87, pad: 0.68 },
        ];

        const styleEl = document.createElement('style');
        styleEl.id = 'md2pdf-fit';
        document.head.appendChild(styleEl);

        for (const lv of levels) {
          const nextFontPx = (baseFontPx * lv.scale).toFixed(2);
          const nextTablePx = (baseTablePx * lv.scale).toFixed(2);
          const nextLine = Math.max(1.32, baseLineRatio * lv.lineScale).toFixed(3);
          styleEl.textContent = `
            .markdown-body { font-size: ${nextFontPx}px !important; line-height: ${nextLine} !important; }
            .markdown-body table { font-size: ${nextTablePx}px !important; margin: calc(0.55em * ${lv.pad}) 0 !important; }
            .markdown-body th, .markdown-body td { padding: calc(5px * ${lv.pad}) calc(6.5px * ${lv.pad}) !important; }
            .markdown-body h1 { margin: calc(0.75em * ${lv.pad}) 0 calc(0.4em * ${lv.pad}) !important; }
            .markdown-body h2 { margin: calc(0.95em * ${lv.pad}) 0 calc(0.35em * ${lv.pad}) !important; }
            .markdown-body h3 { margin: calc(0.7em * ${lv.pad}) 0 calc(0.25em * ${lv.pad}) !important; }
            .markdown-body p { margin: calc(0.35em * ${lv.pad}) 0 !important; }
            .markdown-body li { margin: calc(0.14em * ${lv.pad}) 0 !important; }
          `;
          const cur = measure();
          if (cur.pages < base.pages) return;
        }
        styleEl.remove();
      }, usableHPx);
    }

    const overflowCount = await page.evaluate(() => {
      const tables = Array.from(document.querySelectorAll('table'));
      return tables.filter((t) => t.scrollWidth > t.clientWidth + 3).length;
    });
    if (overflowCount > 0) {
      warnings.push(`table_overflow(${overflowCount}): consider --landscape`);
    }

    const headerText = opts.header !== undefined ? opts.header : (opts.title || '');
    const footerLeft = opts.footer !== undefined ? opts.footer : (opts.date || '');

    await page.pdf({
      path: pdfPath,
      format,
      landscape: Boolean(opts.landscape),
      printBackground: true,
      outline: true,
      margin: effectiveMargins,
      displayHeaderFooter,
      headerTemplate: displayHeaderFooter ? buildHeaderTemplate(headerText, effectiveMargins) : '',
      footerTemplate: displayHeaderFooter ? buildFooterTemplate(footerLeft, effectiveMargins, opts.isCjk !== false) : '',
      preferCSSPageSize: false,
    });
  } finally {
    await page.close().catch(() => {});
  }
  return warnings;
}

export async function printWithCli(executablePath, htmlPath, pdfPath, opts = {}) {
  const tempProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'md2pdf-chrome-'));
  const fileUrl = pathToFileURL(path.resolve(htmlPath)).href;
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--no-pdf-header-footer',
    '--allow-file-access-from-files',
    '--virtual-time-budget=5000',
    `--user-data-dir=${tempProfile}`,
    `--print-to-pdf=${path.resolve(pdfPath)}`,
    fileUrl,
  ];

  try {
    await new Promise((resolve, reject) => {
      const child = spawn(executablePath, args, {
        stdio: opts.debug ? 'inherit' : 'ignore',
        windowsHide: true,
      });
      child.on('error', reject);
      child.on('close', (code) => {
        if (code === 0 && fs.existsSync(pdfPath)) resolve();
        else reject(new Error(`Browser CLI exited with code ${code}`));
      });
    });
  } finally {
    fs.rmSync(tempProfile, { recursive: true, force: true });
  }
  return [];
}
