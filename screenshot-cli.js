#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

function help() {
  console.log(`Usage: screenshot-cli.js --url <url> --outDir <directory> [options]\n\nOptions:\n  --url <url>                 URL to capture (required)\n  --outDir <directory>        Output directory (required)\n  --width <n>                 Viewport width (default: 1800)\n  --height <n>                Viewport height (default: 900)\n  --format <png|jpeg>         Image format (default: png)\n  --quality <1-100>           JPEG quality, ignored for PNG (default: 90)\n  --delayMs <n>               Delay before capture in ms (default: 0)\n  --timeoutMs <n>             Navigation timeout in ms (default: 30000)\n  --fileName <name>           Base file name (without extension)\n  --fullPage                  Capture full page (default: false)\n  --help                      Show this help\n`);
}

function parseArgs(argv) {
  const args = {
    width: 1800,
    height: 900,
    format: 'png',
    quality: 90,
    delayMs: 0,
    timeoutMs: 30000,
    fullPage: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    const next = argv[i + 1];
    switch (key) {
      case '--help':
        args.help = true;
        break;
      case '--url':
        args.url = next; i++; break;
      case '--outDir':
      case '--out-dir':
        args.outDir = next; i++; break;
      case '--width':
        args.width = Number(next); i++; break;
      case '--height':
        args.height = Number(next); i++; break;
      case '--format':
        args.format = next; i++; break;
      case '--quality':
        args.quality = Number(next); i++; break;
      case '--delayMs':
      case '--delay-ms':
        args.delayMs = Number(next); i++; break;
      case '--timeoutMs':
      case '--timeout-ms':
        args.timeoutMs = Number(next); i++; break;
      case '--fileName':
      case '--file-name':
        args.fileName = next; i++; break;
      case '--fullPage':
      case '--full-page':
        args.fullPage = true; break;
      default:
        throw new Error(`Unknown argument: ${key}`);
    }
  }

  return args;
}

function sanitizeBaseName(name) {
  return name.replace(/[^a-zA-Z0-9-_]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100) || 'screenshot';
}

async function run() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    help();
    process.exit(0);
  }

  if (!opts.url || !opts.outDir) {
    throw new Error('Missing required --url and/or --outDir');
  }
  if (!['png', 'jpeg'].includes(opts.format)) {
    throw new Error('--format must be png or jpeg');
  }

  fs.mkdirSync(opts.outDir, { recursive: true });

  const host = (() => {
    try { return new URL(opts.url).hostname; } catch { return 'site'; }
  })();
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const baseName = sanitizeBaseName(opts.fileName || `${host}-${ts}`);
  const filePath = path.resolve(opts.outDir, `${baseName}.${opts.format}`);

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: opts.width, height: opts.height } });
    await page.goto(opts.url, { waitUntil: 'networkidle', timeout: opts.timeoutMs });
    if (opts.delayMs > 0) await page.waitForTimeout(opts.delayMs);

    const shotOpts = { path: filePath, fullPage: !!opts.fullPage, type: opts.format };
    if (opts.format === 'jpeg') shotOpts.quality = opts.quality;
    await page.screenshot(shotOpts);
  } finally {
    await browser.close();
  }

  process.stdout.write(`${filePath}\n`);
}

run().catch((err) => {
  process.stderr.write(`${err?.message || String(err)}\n`);
  process.exit(1);
});
