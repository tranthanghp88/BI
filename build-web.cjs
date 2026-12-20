const { cp, mkdir, readdir, copyFile, readFile, writeFile } = require('node:fs/promises');
const { createHash } = require('node:crypto');
const esbuild = require('esbuild');
const { cloudConfig } = require('./src/cloud-config');

async function build() {
  await cp('public', 'dist', { recursive: true });
  await copyFile('node_modules/@supabase/supabase-js/dist/umd/supabase.js', 'dist/supabase.js');
  await writeFile('dist/bi-cloud.json', JSON.stringify(cloudConfig()));
  await mkdir('dist/ocr', { recursive: true });
  for (const name of await readdir('node_modules/tesseract.js-core')) {
    if (name.endsWith('.wasm') || name.endsWith('.wasm.js')) {
      await copyFile(`node_modules/tesseract.js-core/${name}`, `dist/ocr/${name}`);
    }
  }
  await copyFile('node_modules/tesseract.js/dist/worker.min.js', 'dist/ocr/worker.min.js');
  for (const language of ['eng', 'vie']) {
    await copyFile(`node_modules/@tesseract.js-data/${language}/4.0.0/${language}.traineddata.gz`, `dist/ocr/${language}.traineddata.gz`);
  }
  await esbuild.build({ entryPoints: ['src/web-entry.js'], bundle: true, platform: 'browser', minify: true, outfile: 'dist/web.js' });
  const versionHash = createHash('sha256');
  for (const file of ['web.js', 'app.js', 'account.js', 'ocr-review.js', 'desktop-report.js', 'style.css', 'desktop-report.css']) {
    versionHash.update(await readFile(`dist/${file}`));
  }
  const ocrVersion = versionHash.digest('hex').slice(0, 12);
  const html = await readFile('public/index.html', 'utf8');
  await writeFile('dist/index.html', html
    .replace('href="/style.css"', `href="/style.css?v=${ocrVersion}"`)
    .replace('<script src="/app.js"', `<script src="/web.js?v=${ocrVersion}" defer></script>\n  <script src="/app.js?v=${ocrVersion}"`)
    .replace('<script src="/account.js"', `<script src="/account.js?v=${ocrVersion}"`)
    .replace('</head>', `<link rel="stylesheet" href="/desktop-report.css?v=${ocrVersion}">\n  <script src="/ocr-review.js?v=${ocrVersion}" defer></script>\n  <script src="/desktop-report.js?v=${ocrVersion}" defer></script>\n</head>`));
}

build().catch(error => { console.error(error); process.exitCode = 1; });
