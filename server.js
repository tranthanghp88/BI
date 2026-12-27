const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { parseScreenshot, mergeScans, parseNumber, recordIssues, refineMobileNames } = require('./src/parser');
const { cloudConfig } = require('./src/cloud-config');
const { parseRevenueCards, parseRealtimeCards, readRealtimeCategories } = require('./src/revenue-ocr');
const { runOverviewPipeline, rereadCell } = require('./src/ocr-pipeline');
const { estimateSkew, filterGray, decimalFromGray, normalizeForOcr } = require('./src/ocr-preprocessor');
const { safeThresholds } = require('./src/ocr-validator');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || (process.env.BI_PORTABLE === '1' ? 32187 : 3000);
const desktopReport = process.env.BI_PORTABLE === '1' || process.env.BI_DESKTOP_REPORT === '1';
const dependencies = process.env.BI_PORTABLE === '1' ? process.env.BI_DEPS_DIR : undefined;
let workerPromise;
let vieWorkerPromise;
let engWorkerPromise;
let scanQueue = Promise.resolve();
const overviewCache = new Map();
let dependenciesReady = !dependencies;

async function waitForDependencies() {
  if (dependenciesReady) return;
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    if (await fs.stat(path.join(dependencies, 'complete')).catch(() => null)) {
      dependenciesReady = true;
      return;
    }
    if (process.env.BI_DEPS_ERROR && await fs.stat(process.env.BI_DEPS_ERROR).catch(() => null)) break;
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  throw new Error('Chưa chuẩn bị được bộ quét và xuất báo cáo. Hãy đóng app rồi mở lại.');
}

function makeWorker(langs, psm) {
  const { createWorker } = require('tesseract.js');
  const ocrPath = path.join(dependencies || ROOT, 'ocr-data');
  return createWorker(langs, 1, {
    langPath: ocrPath,
    cachePath: ocrPath,
  }).then(async worker => {
    if (psm) await worker.setParameters({ tessedit_pageseg_mode: psm });
    return worker;
  });
}

function getWorker() {
  if (!workerPromise) {
    const { PSM } = require('tesseract.js');
    workerPromise = makeWorker(['vie', 'eng'], PSM.SPARSE_TEXT)
      .catch(error => { workerPromise = undefined; throw error; });
  }
  return workerPromise;
}

function getVieWorker() {
  if (!vieWorkerPromise) {
    const { PSM } = require('tesseract.js');
    vieWorkerPromise = makeWorker('vie', PSM.SINGLE_LINE)
      .catch(error => { vieWorkerPromise = undefined; throw error; });
  }
  return vieWorkerPromise;
}

function getEngWorker() {
  if (!engWorkerPromise) {
    const { PSM } = require('tesseract.js');
    engWorkerPromise = makeWorker('eng', PSM.SINGLE_LINE)
      .catch(error => { engWorkerPromise = undefined; throw error; });
  }
  return engWorkerPromise;
}

async function getOcrEngines() {
  const [main, vie, eng] = await Promise.all([getWorker(), getVieWorker(), getEngWorker()]);
  return {
    recognize: (...args) => main.recognize(...args),
    setParameters: (...args) => main.setParameters(...args),
    reinitialize: (...args) => main.reinitialize(...args),
    vie,
    eng,
  };
}

async function prepareCleanImage(sharp, bytes) {
  const uprightPng = await sharp(bytes).autoOrient().png().toBuffer();
  const upright = await sharp(uprightPng).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = upright.info;
  if (!width || !height) throw new Error('Ảnh không đọc được.');
  const { gray, dark } = normalizeForOcr(upright.data);
  const cleanPng = await sharp(Buffer.from(gray), { raw: { width, height, channels: 1 } }).png().toBuffer();
  // On dark-mode high-res screenshots, Tesseract LSTM handles native light-on-dark cleaner for the full pass,
  // while cleanPng (inverted) is used for cell crops, adaptive/contrast retries, and decimal inspection.
  const fullSource = dark ? uprightPng : cleanPng;
  const fullScale = width < 1400 ? 2 : 1;
  return { width, height, dark, gray, cleanPng, uprightPng, fullSource, fullScale };
}

function json(res, status, value) {
  const body = Buffer.from(JSON.stringify(value));
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length });
  res.end(body);
}

function readJson(req, maxBytes = 65 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let bytes = 0;
    req.on('data', chunk => {
      bytes += chunk.length;
      if (bytes > maxBytes) reject(new Error('Lượt gửi quá lớn. Mỗi ảnh tối đa 12 MB.'));
      else chunks.push(chunk);
    });
    req.on('end', () => {
      if (bytes > maxBytes) return;
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new Error('Dữ liệu gửi lên không hợp lệ.')); }
    });
    req.on('error', reject);
  });
}

async function recognizeImages(images) {
  if (!Array.isArray(images) || !images.length || images.length > 30) throw new Error('Hãy chọn từ 1 đến 30 ảnh.');
  await waitForDependencies();
  const sharp = require('sharp');
  const { PSM } = require('tesseract.js');
  const ocr = await getOcrEngines();
  await ocr.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
  const scans = [];
  for (const image of images) {
    if (typeof image?.data !== 'string' || !image.data) throw new Error('Thiếu dữ liệu ảnh.');
    const bytes = Buffer.from(image.data.split(',').pop(), 'base64');
    if (bytes.length > 12 * 1024 * 1024) throw new Error(`${image.name || 'Ảnh'} vượt quá 12 MB.`);
    const prepared = await prepareCleanImage(sharp, bytes).catch(() => null);
    if (!prepared) throw new Error(`${image.name || 'Ảnh'} không đọc được.`);
    const { width, height, cleanPng, fullSource, fullScale } = prepared;
    const fullImage = fullScale > 1
      ? await sharp(fullSource).resize({ width: width * fullScale }).png().toBuffer()
      : fullSource;
    const result = await ocr.recognize(fullImage, {}, { tsv: true, text: true });
    const tsv = fullScale > 1
      ? result.data.tsv.split(/\r?\n/).map(row => {
          const cols = row.split('\t');
          if (cols.length < 12) return row;
          for (const idx of [6, 7, 8, 9]) {
            const n = Number(cols[idx]);
            if (Number.isFinite(n)) cols[idx] = String(Math.round(n / fullScale));
          }
          return cols.join('\t');
        }).join('\n')
      : result.data.tsv;
    const scan = parseScreenshot(tsv, width);
    await refineMobileNames(scan, ocr, (box, nativeSize) => {
      const crop = sharp(cleanPng).extract(box);
      if (nativeSize === 'id') return crop.resize({ width: box.width * 5 }).threshold(205).png().toBuffer();
      return (nativeSize ? crop.resize({ width: box.width * 2 }) : crop.resize({ width: box.width * 4 })).png().toBuffer();
    });
    await ocr.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    if (!scan.categories.length) {
      const plain = result.data.text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
      if (desktopReport && /dt\s+quy\s+doi/.test(plain) && /dt\s+du\s+kien/.test(plain)) {
        throw new Error(`${image.name || 'Ảnh'} là ảnh doanh thu. Bỏ ảnh này khỏi danh sách KPI và chọn Thêm ảnh doanh thu siêu thị.`);
      }
      throw new Error(`Không tìm thấy bảng thi đua trong ${image.name || 'ảnh'}. Hãy chụp đủ các cột từ Chương trình đến % HT dự kiến và giữ tiêu đề nhóm cần quét.`);
    }
    const categoryById = new Map(scan.categories.map(category => [category.id, category]));
    const suspicious = scan.records.filter(record => record.issues.includes('Kiểm tra số OCR'));
    if (suspicious.length) {
      for (const record of suspicious) {
        const values = {};
        for (const [field, start] of [['actual', 0.335], ['target', 0.462]]) {
          const left = Math.round(width * start);
          const top = Math.max(0, record.sourceTop - 21);
          const crop = await sharp(cleanPng).extract({ left, top, width: Math.round(width * 0.12), height: Math.min(72, height - top) }).resize({ width: Math.round(width * 0.48) }).png().toBuffer();
          values[field] = parseNumber((await ocr.eng.recognize(crop, { tessedit_pageseg_mode: PSM.SINGLE_LINE, tessedit_char_whitelist: '0123456789.,' })).data.text);
        }
        const candidate = { ...record, ...Object.fromEntries(Object.entries(values).filter(([, value]) => value !== null)) };
        const category = categoryById.get(record.categoryId);
        if (recordIssues(candidate, category).length < record.issues.length) {
          record.actual = candidate.actual;
          record.target = candidate.target;
          record.issues = recordIssues(record, category);
        }
      }
    }
    scan.records.forEach(record => delete record.sourceTop);
    scans.push(scan);
  }
  return scans;
}

async function recognizeRevenue(image, mode, options) {
  if (typeof image !== 'string' || !image.startsWith('data:image/')) throw new Error('Hãy chọn ảnh doanh thu.');
  const bytes = Buffer.from(image.split(',').pop(), 'base64');
  if (bytes.length > 12 * 1024 * 1024) throw new Error('Ảnh doanh thu vượt quá 12 MB.');
  const thresholds = safeThresholds(options?.settings);
  const pipelineSettings = {
    ...thresholds,
    actualOnly: Boolean(options?.settings?.actualOnly),
    hasStoreTarget: Boolean(options?.settings?.hasStoreTarget),
  };
  const cacheKey = mode === 'overview' ? createHash('sha256').update('v3').update(bytes).update(JSON.stringify(pipelineSettings)).digest('hex') : null;
  if (cacheKey && overviewCache.has(cacheKey)) return overviewCache.get(cacheKey);
  await waitForDependencies();
  const sharp = require('sharp');
  const { width, height, cleanPng, fullSource, fullScale } = await prepareCleanImage(sharp, bytes);
  const ocr = await getOcrEngines();
  const { PSM } = require('tesseract.js');
  await ocr.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
  if (mode === 'overview' || mode === 'cell') {
    const crop = (box, scale) => sharp(cleanPng).extract(box).resize({ width: box.width * scale }).png().toBuffer();
    const input = { image: fullSource, width, height, crop,
      async prepareFull() {
        if (fullScale <= 1) return { image: fullSource, scale: 1 };
        const upscaled = await sharp(fullSource).resize({ width: width * fullScale }).png().toBuffer();
        return { image: upscaled, scale: fullScale };
      },
      async inspectDecimal(box, digits) {
        const gray = await sharp(cleanPng).extract(box).greyscale().raw().toBuffer();
        return decimalFromGray(gray, box.width, box.height, digits);
      },
      refineCrop: (box, native) => {
        const part = sharp(cleanPng).extract(box);
        return (native === true ? part.resize({ width: box.width * 2 }) : part.resize({ width: box.width * (native === 'id' ? 5 : 4) })
          .threshold(native === 'id' ? 205 : 175)).png().toBuffer();
      },
      async preprocess(box, variant) {
        const scale = box.height < 54 ? 3 : 2;
        if (box.width * box.height * scale * scale > 2500000) throw new Error('Vùng quét quá lớn.');
        const sized = await crop(box, scale);
        const gray = async image => sharp(image).greyscale().raw().toBuffer({ resolveWithObject: true });
        let { data, info } = await gray(sized);
        const angle = estimateSkew(data, info.width, info.height);
        if (angle) {
          const rotated = await sharp(sized).rotate(-angle, { background: 'white' }).png().toBuffer();
          ({ data, info } = await gray(rotated));
        }
        const pixels = filterGray(data, info.width, info.height, variant);
        return sharp(Buffer.from(pixels), { raw: { width: info.width, height: info.height, channels: 1 } }).png().toBuffer();
      },
    };
    if (mode === 'overview') {
      const result = await runOverviewPipeline(ocr, input, pipelineSettings);
      if (overviewCache.size >= 34) overviewCache.delete(overviewCache.keys().next().value);
      overviewCache.set(cacheKey, result);
      return result;
    }
    const { cell, variant } = options;
    const box = cell?.box;
    if (!box || !['number','percent','text','id'].includes(cell.type) ||
      ![box.left, box.top, box.width, box.height].every(Number.isInteger) ||
      box.left < 0 || box.top < 0 || box.width < 1 || box.height < 1 ||
      box.left + box.width > width || box.top + box.height > height) throw new Error('Vùng quét không hợp lệ.');
    return rereadCell(ocr, input, cell, variant);
  }
  if (mode === 'categories') {
    const fullImage = fullScale > 1 ? await sharp(cleanPng).resize({ width: width * fullScale }).png().toBuffer() : cleanPng;
    const { data } = await ocr.recognize(fullImage, {}, { tsv: true });
    const tsv = fullScale > 1
      ? data.tsv.split(/\r?\n/).map(row => {
          const cols = row.split('\t');
          if (cols.length < 12) return row;
          for (const idx of [6, 7, 8, 9]) {
            const n = Number(cols[idx]);
            if (Number.isFinite(n)) cols[idx] = String(Math.round(n / fullScale));
          }
          return cols.join('\t');
        }).join('\n')
      : data.tsv;
    return readRealtimeCategories(ocr, tsv, width, height,
      box => sharp(cleanPng).extract(box).resize({ width: box.width * 3 }).png().toBuffer());
  }
  const middle = Math.floor(width / 2);
  const columns = [];
  for (const [left, columnWidth] of [[0, middle], [middle, width - middle]]) {
    const column = await sharp(cleanPng).extract({ left, top: 0, width: columnWidth, height })
      .resize({ width: columnWidth * fullScale }).png().toBuffer();
    columns.push((await ocr.recognize(column)).data.text);
  }
  const report = mode === 'realtime' ? parseRealtimeCards(...columns) : parseRevenueCards(...columns);
  if (!Object.keys(report.values).some(key => key !== 'progress')) {
    throw new Error('Không đọc được số liệu doanh thu. Hãy dùng ảnh chụp các ô doanh thu hoặc nhập tay.');
  }
  return report;
}

async function serveFile(res, filename, type) {
  const bytes = await fs.readFile(path.join(ROOT, 'public', filename));
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': bytes.length });
  res.end(bytes);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    if (req.method === 'GET' && url.pathname === '/') {
      if (!desktopReport) return await serveFile(res, 'index.html', 'text/html; charset=utf-8');
      const html = await fs.readFile(path.join(ROOT, 'public', 'index.html'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(html.replace('</head>', '<link rel="stylesheet" href="/desktop-report.css">\n<script src="/ocr-review.js" defer></script>\n<script src="/desktop-report.js" defer></script>\n</head>'));
    }
    if (desktopReport && req.method === 'GET' && url.pathname === '/desktop-report.js') return await serveFile(res, 'desktop-report.js', 'text/javascript; charset=utf-8');
    if (desktopReport && req.method === 'GET' && url.pathname === '/ocr-review.js') return await serveFile(res, 'ocr-review.js', 'text/javascript; charset=utf-8');
    if (desktopReport && req.method === 'GET' && url.pathname === '/desktop-report.css') return await serveFile(res, 'desktop-report.css', 'text/css; charset=utf-8');
    if (desktopReport && req.method === 'POST' && url.pathname === '/api/scan-revenue') {
      const input = await readJson(req, 17 * 1024 * 1024);
      const job = scanQueue.then(() => recognizeRevenue(input.image, input.mode, input));
      scanQueue = job.catch(() => {});
      return json(res, 200, await job);
    }
    if (req.method === 'GET' && url.pathname === '/style.css') return await serveFile(res, 'style.css', 'text/css; charset=utf-8');
    if (req.method === 'GET' && url.pathname === '/app.js') return await serveFile(res, 'app.js', 'text/javascript; charset=utf-8');
    if (req.method === 'GET' && url.pathname === '/account.js') return await serveFile(res, 'account.js', 'text/javascript; charset=utf-8');
    if (req.method === 'GET' && url.pathname === '/bi-cloud.json') return json(res, 200, cloudConfig());
    if (req.method === 'GET' && url.pathname === '/supabase.js') {
      if (dependencies) return await serveFile(res, 'supabase.js', 'text/javascript; charset=utf-8');
      const script = await fs.readFile(path.join(ROOT, 'node_modules', '@supabase', 'supabase-js', 'dist', 'umd', 'supabase.js'));
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
      return res.end(script);
    }
    if (req.method === 'GET' && url.pathname === '/bi.ico') return await serveFile(res, 'bi.ico', 'image/x-icon');
    if (req.method === 'GET' && url.pathname === '/apple-touch-icon.png') return await serveFile(res, 'apple-touch-icon.png', 'image/png');
    if (req.method === 'GET' && url.pathname === '/icon-192.png') return await serveFile(res, 'icon-192.png', 'image/png');
    if (req.method === 'GET' && url.pathname === '/icon-512.png') return await serveFile(res, 'icon-512.png', 'image/png');
    if (req.method === 'GET' && url.pathname === '/manifest.webmanifest') return await serveFile(res, 'manifest.webmanifest', 'application/manifest+json; charset=utf-8');
    if (req.method === 'GET' && url.pathname === '/api/health') return json(res, 200, { ok: true });
    if (req.method === 'POST' && url.pathname === '/api/scan') {
      const input = await readJson(req);
      const job = scanQueue.then(() => recognizeImages(input.images));
      scanQueue = job.catch(() => {});
      const scans = await job;
      return json(res, 200, input.returnScans === true ? scans : mergeScans(scans));
    }
    if (req.method === 'POST' && url.pathname === '/api/merge-scans') {
      const { scans } = await readJson(req, 12 * 1024 * 1024);
      if (!Array.isArray(scans) || !scans.length || scans.length > 30 || scans.some(scan =>
        !scan?.metadata || !['categories', 'employees', 'records'].every(key => Array.isArray(scan[key])))) {
        throw new Error('Dữ liệu quét không hợp lệ.');
      }
      return json(res, 200, mergeScans(scans));
    }
    if (desktopReport && req.method === 'POST' && url.pathname === '/api/export-dashboard') {
      const input = await readJson(req, 12 * 1024 * 1024);
      await waitForDependencies();
      const { createDashboardWorkbook } = require('./src/export');
      const bytes = Buffer.from(await createDashboardWorkbook(input));
      res.writeHead(200, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Length': bytes.length });
      return res.end(bytes);
    }
    if (desktopReport && req.method === 'POST' && url.pathname === '/api/export-daily-summary') {
      const input = await readJson(req, 16 * 1024 * 1024);
      await waitForDependencies();
      const { createDailySummaryWorkbook } = require('./src/daily-summary-export');
      const bytes = Buffer.from(await createDailySummaryWorkbook(input));
      res.writeHead(200, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Length': bytes.length });
      return res.end(bytes);
    }
    if (req.method === 'POST' && ['/api/export', '/api/export-image'].includes(url.pathname)) {
      const input = await readJson(req, 8 * 1024 * 1024);
      await waitForDependencies();
      const { createWorkbook } = require('./src/export');
      const bytes = Buffer.from(await createWorkbook(input));
      if (url.pathname === '/api/export-image') {
        const { imageLayout } = require('./src/image-layout');
        return json(res, 200, await imageLayout(bytes));
      }
      const filename = `KPI_thi_dua_${new Date().toISOString().slice(0, 10)}.xlsx`;
      res.writeHead(200, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${filename}"`, 'Content-Length': bytes.length });
      return res.end(bytes);
    }
    json(res, 404, { error: 'Không tìm thấy trang.' });
  } catch (error) {
    console.error(error);
    if (!res.headersSent && !res.destroyed) json(res, 400, { error: error.message || 'Có lỗi khi xử lý.' });
  }
});

server.listen(PORT, '127.0.0.1', async () => {
  const port = server.address().port;
  console.log(`BI - Sức khỏe siêu thị: http://127.0.0.1:${port}`);
  if (process.env.BI_PORTABLE === '1') await fs.writeFile(process.env.BI_READY_FILE || path.join(ROOT, 'ready-port'), String(port));
});
