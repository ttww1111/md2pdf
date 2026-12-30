#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { renderMarkdownToHtml } from './renderer.mjs';
import {
  findBrowserExecutable,
  createPuppeteerSession,
  printWithPuppeteer,
  printWithCli,
  countPdfPages,
  runDoctor,
} from './pdf-engine.mjs';

const HELP = `Usage: node scripts/md2pdf.mjs <input.md...|dir> [options]

Options:
  -o, --output <path>       Output PDF path (or directory in multi/batch mode)
  --theme <name>            report (default) | github | compact | academic | minimal
  --format <size>           A4 (default) | Letter | A5
  --highlight-style <name>  highlight.js style name (default: github)
  --css <path>              Append custom CSS stylesheet after theme styles
  --config-file <path>      Load default options from a JSON config file
  --cover                   Add cover page
  --toc                     Add table of contents (H1-H3)
  --watermark <text>        Add subtle diagonal watermark
  --landscape               Landscape orientation
  --auto-landscape          Switch to landscape when table has >= 8 columns
  --h1-new-page             Start each H1 section (after the first) on a new page
  --h2-new-page             Start each H2 section on a new page
  --no-fit                  Disable automatic tail-orphan tightening
  --no-header-footer        Hide running header and page footer
  --offline                 Block remote HTTP(S) image/asset requests
  --keep-html               Keep rendered HTML next to output PDF
  --engine <mode>           auto (default) | puppeteer | cli
  --browser <path>          Override Chrome/Edge executable path
  --doctor                  Verify Node, browser, assets, and Puppeteer readiness
  --json                    Compact single-line JSON output
  --debug                   Show browser stderr output
  -h, --help                Show this help`;

function parseArgs(argv) {
  const opts = {
    inputs: [],
    output: '',
    theme: '',
    format: '',
    highlightStyle: '',
    css: '',
    configFile: '',
    cover: undefined,
    toc: undefined,
    watermark: undefined,
    landscape: undefined,
    autoLandscape: undefined,
    h1NewPage: undefined,
    h2NewPage: undefined,
    noFit: undefined,
    noHeaderFooter: undefined,
    offline: undefined,
    keepHtml: undefined,
    engine: '',
    browser: '',
    doctor: false,
    json: false,
    debug: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') opts.help = true;
    else if (a === '-o' || a === '--output') opts.output = argv[++i] || '';
    else if (a === '--theme') opts.theme = argv[++i] || '';
    else if (a === '--format') opts.format = argv[++i] || '';
    else if (a === '--highlight-style') opts.highlightStyle = argv[++i] || '';
    else if (a === '--css') opts.css = argv[++i] || '';
    else if (a === '--config-file') opts.configFile = argv[++i] || '';
    else if (a === '--cover') opts.cover = true;
    else if (a === '--toc') opts.toc = true;
    else if (a === '--watermark') opts.watermark = argv[++i] || '';
    else if (a === '--landscape') opts.landscape = true;
    else if (a === '--auto-landscape') opts.autoLandscape = true;
    else if (a === '--h1-new-page') opts.h1NewPage = true;
    else if (a === '--h2-new-page') opts.h2NewPage = true;
    else if (a === '--no-fit') opts.noFit = true;
    else if (a === '--no-header-footer') opts.noHeaderFooter = true;
    else if (a === '--offline') opts.offline = true;
    else if (a === '--keep-html') opts.keepHtml = true;
    else if (a === '--engine') opts.engine = argv[++i] || 'auto';
    else if (a === '--browser') opts.browser = argv[++i] || '';
    else if (a === '--doctor') opts.doctor = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--debug') opts.debug = true;
    else if (!a.startsWith('-')) opts.inputs.push(a);
    else throw new Error(`Unknown argument: ${a}`);
  }
  return opts;
}

function mergeConfigFile(opts) {
  if (!opts.configFile) {
    return {
      ...opts,
      autoLandscape: Boolean(opts.autoLandscape),
      noFit: Boolean(opts.noFit),
      noHeaderFooter: Boolean(opts.noHeaderFooter),
      offline: Boolean(opts.offline),
      keepHtml: Boolean(opts.keepHtml),
      engine: opts.engine || 'auto',
    };
  }
  const absCfg = path.resolve(opts.configFile);
  if (!fs.existsSync(absCfg)) {
    throw new Error(`Config file not found: ${absCfg}`);
  }
  const cfg = JSON.parse(fs.readFileSync(absCfg, 'utf8'));
  const cfgDir = path.dirname(absCfg);
  const resolvedCss = opts.css || (cfg.css ? (path.isAbsolute(cfg.css) ? cfg.css : path.resolve(cfgDir, cfg.css)) : '');

  return {
    ...opts,
    output: opts.output || cfg.output || '',
    theme: opts.theme || cfg.theme || '',
    format: opts.format || cfg.format || '',
    highlightStyle: opts.highlightStyle || cfg.highlightStyle || cfg.highlight_style || '',
    css: resolvedCss,
    cover: opts.cover ?? cfg.cover,
    toc: opts.toc ?? cfg.toc,
    watermark: opts.watermark !== undefined ? opts.watermark : cfg.watermark,
    landscape: opts.landscape ?? cfg.landscape,
    autoLandscape: opts.autoLandscape ?? Boolean(cfg.autoLandscape ?? cfg.auto_landscape),
    h1NewPage: opts.h1NewPage ?? (cfg.h1NewPage ?? cfg.h1_new_page),
    h2NewPage: opts.h2NewPage ?? (cfg.h2NewPage ?? cfg.h2_new_page),
    noFit: opts.noFit ?? Boolean(cfg.noFit ?? cfg.no_fit),
    noHeaderFooter: opts.noHeaderFooter ?? Boolean(cfg.noHeaderFooter ?? cfg.no_header_footer),
    offline: opts.offline ?? Boolean(cfg.offline),
    keepHtml: opts.keepHtml ?? Boolean(cfg.keepHtml ?? cfg.keep_html),
    engine: opts.engine || cfg.engine || 'auto',
    browser: opts.browser || cfg.browser || '',
  };
}

function resolveSingleOutputPath(absInput, rawOutput) {
  const defaultName = `${path.basename(absInput, path.extname(absInput))}.pdf`;
  if (!rawOutput) {
    return path.join(path.dirname(absInput), defaultName);
  }
  const absOut = path.resolve(rawOutput);
  if (fs.existsSync(absOut) && fs.statSync(absOut).isDirectory()) {
    return path.join(absOut, defaultName);
  }
  return absOut;
}

function resolveKeepHtmlPath(outputPath) {
  const dir = path.dirname(outputPath);
  const ext = path.extname(outputPath);
  const stem = ext ? path.basename(outputPath, ext) : path.basename(outputPath);
  return path.join(dir, `${stem}.html`);
}

function collectJobs(opts) {
  if (opts.inputs.length === 1) {
    const absInput = path.resolve(opts.inputs[0]);
    if (!fs.existsSync(absInput)) {
      throw new Error(`Input not found: ${absInput}`);
    }
    const stat = fs.statSync(absInput);
    if (stat.isFile()) {
      return [{ inputPath: absInput, outputPath: resolveSingleOutputPath(absInput, opts.output) }];
    }
    if (stat.isDirectory()) {
      const outDir = opts.output ? path.resolve(opts.output) : absInput;
      const files = fs.readdirSync(absInput)
        .filter((f) => /\.md$/i.test(f))
        .sort();
      if (files.length === 0) {
        throw new Error(`No .md files found in directory: ${absInput}`);
      }
      return files.map((f) => ({
        inputPath: path.join(absInput, f),
        outputPath: path.join(outDir, `${path.basename(f, path.extname(f))}.pdf`),
      }));
    }
    throw new Error(`Unsupported input path: ${absInput}`);
  }

  // Multi-file / mixed directory mode: -o acts as output directory if provided
  const outDir = opts.output ? path.resolve(opts.output) : '';
  const jobs = [];
  for (const rawIn of opts.inputs) {
    const absIn = path.resolve(rawIn);
    if (!fs.existsSync(absIn)) {
      throw new Error(`Input not found: ${absIn}`);
    }
    const stat = fs.statSync(absIn);
    if (stat.isFile()) {
      const basePdf = `${path.basename(absIn, path.extname(absIn))}.pdf`;
      jobs.push({
        inputPath: absIn,
        outputPath: outDir ? path.join(outDir, basePdf) : path.join(path.dirname(absIn), basePdf),
      });
    } else if (stat.isDirectory()) {
      const files = fs.readdirSync(absIn).filter((f) => /\.md$/i.test(f)).sort();
      for (const f of files) {
        const basePdf = `${path.basename(f, path.extname(f))}.pdf`;
        jobs.push({
          inputPath: path.join(absIn, f),
          outputPath: outDir ? path.join(outDir, basePdf) : path.join(absIn, basePdf),
        });
      }
    }
  }
  if (jobs.length === 0) {
    throw new Error('No .md files found in inputs.');
  }
  return jobs;
}

function formatResultLine(r) {
  if (r.error) {
    return `ERR | ${r.input} | ${r.error}`;
  }
  return `OK | ${r.output} | ${r.pages}p | ${r.sizeKB}KB | ${r.theme} | ${r.engine} | warnings:${r.warnings.length}`;
}

async function main() {
  const rawOpts = parseArgs(process.argv.slice(2));
  if (rawOpts.help) {
    console.log(HELP);
    process.exit(0);
  }

  const opts = mergeConfigFile(rawOpts);

  if (opts.doctor) {
    const diag = await runDoctor(opts.browser);
    if (opts.json) {
      console.log(JSON.stringify(diag));
    } else {
      const ok = diag.browserOk && Object.values(diag.assets).every(Boolean);
      const status = ok ? 'OK' : 'ERR';
      console.log(`${status} | node:${diag.node} | browser:${diag.browser || 'MISSING'} | puppeteer:${diag.puppeteerOk ? 'ready' : 'fallback-cli'} | assets:${Object.entries(diag.assets).map(([k, v]) => `${k}:${v ? 'ok' : 'missing'}`).join(',')}`);
      for (const e of diag.errors) {
        console.log(`WARN | ${e}`);
      }
    }
    process.exit(diag.browserOk && Object.values(diag.assets).every(Boolean) ? 0 : 1);
  }

  if (opts.inputs.length === 0) {
    console.log(HELP);
    process.exit(1);
  }

  const jobs = collectJobs(opts);
  const browserPath = findBrowserExecutable(opts.browser);

  let engineUsed = opts.engine === 'cli' ? 'cli' : 'puppeteer';
  let puppeteerBrowser = null;

  if (engineUsed === 'puppeteer') {
    try {
      puppeteerBrowser = await createPuppeteerSession(browserPath, opts.debug);
    } catch (err) {
      if (opts.engine === 'puppeteer') throw err;
      if (opts.debug) console.error(`[md2pdf] puppeteer fallback to cli: ${err.message}`);
      engineUsed = 'cli';
    }
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'md2pdf-'));
  const results = [];
  let failedCount = 0;

  try {
    for (let i = 0; i < jobs.length; i++) {
      const { inputPath, outputPath } = jobs[i];
      try {
        fs.mkdirSync(path.dirname(outputPath), { recursive: true });

        const rendered = renderMarkdownToHtml(inputPath, {
          theme: opts.theme || undefined,
          format: opts.format || undefined,
          highlightStyle: opts.highlightStyle || undefined,
          css: opts.css || undefined,
          cover: opts.cover,
          toc: opts.toc,
          watermark: opts.watermark,
          landscape: opts.landscape,
          autoLandscape: opts.autoLandscape,
          h1NewPage: opts.h1NewPage,
          h2NewPage: opts.h2NewPage,
        });

        const htmlPath = opts.keepHtml
          ? resolveKeepHtmlPath(outputPath)
          : path.join(tempDir, `doc-${i}.html`);
        fs.writeFileSync(htmlPath, rendered.html, 'utf8');

        let engineWarnings = [];
        if (engineUsed === 'puppeteer' && puppeteerBrowser) {
          engineWarnings = await printWithPuppeteer(puppeteerBrowser, htmlPath, outputPath, {
            theme: rendered.theme,
            format: rendered.format,
            landscape: rendered.landscape,
            isCjk: rendered.isCjk,
            fit: !opts.noFit,
            noHeaderFooter: opts.noHeaderFooter,
            offline: opts.offline,
            title: rendered.meta.title,
            date: rendered.meta.date,
            header: rendered.meta.header,
            footer: rendered.meta.footer,
          });
        } else {
          engineWarnings = await printWithCli(browserPath, htmlPath, outputPath, {
            debug: opts.debug,
          });
        }

        const warnings = [...rendered.warnings, ...engineWarnings];
        const stat = fs.statSync(outputPath);
        const sizeKB = Math.max(1, Math.round(stat.size / 1024));
        const pages = countPdfPages(outputPath);

        results.push({
          input: inputPath,
          output: outputPath,
          pages,
          sizeKB,
          theme: rendered.theme,
          format: rendered.format,
          engine: engineUsed,
          landscape: rendered.landscape,
          warnings,
        });
      } catch (err) {
        failedCount++;
        const msg = err && err.message ? err.message : String(err);
        if (jobs.length === 1) throw err;
        results.push({
          input: inputPath,
          output: outputPath,
          error: msg,
          warnings: [],
        });
      }
    }
  } finally {
    if (puppeteerBrowser) {
      await puppeteerBrowser.close().catch(() => {});
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  }

  if (opts.json) {
    console.log(JSON.stringify(results.length === 1 ? results[0] : results));
  } else {
    for (const r of results) {
      console.log(formatResultLine(r));
      for (const w of r.warnings) {
        console.log(`WARN | ${w}`);
      }
    }
  }

  if (failedCount > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`ERR | ${err && err.message ? err.message : String(err)}`);
  process.exit(1);
});
