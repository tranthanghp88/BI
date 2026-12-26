const { createWorker, PSM } = require('tesseract.js');
const { parseScreenshot, mergeScans, parseNumber, recordIssues, refineMobileNames } = require('./parser');
const { createWorkbook, createDashboardWorkbook } = require('./export');
const { createDailySummaryWorkbook } = require('./daily-summary-export');
const { imageLayout } = require('./image-layout');
const { parseRevenueCards, parseRealtimeCards, readRealtimeCategories } = require('./revenue-ocr');
const { runOverviewPipeline, rereadCell } = require('./ocr-pipeline');
const { grayscale, estimateSkew, filterGray, decimalFromGray, normalizeForOcr } = require('./ocr-preprocessor');
const { parseObserved, safeThresholds } = require('./ocr-validator');

const workerOptions = {
  workerPath: '/ocr/worker.min.js',
  corePath: '/ocr',
  langPath: '/ocr',
  workerBlobURL: false,
};
let workerPromise;
let vieWorkerPromise;
let engWorkerPromise;
let scanQueue = Promise.resolve();
const imageCache = new Map();

function enqueueScan(task) {
  const job = scanQueue.then(task);
  scanQueue = job.catch(() => {});
  return job;
}

function prepareCleanCanvas(bitmap) {
  const { width, height } = bitmap;
  const cleanCanvas = document.createElement('canvas');
  cleanCanvas.width = width;
  cleanCanvas.height = height;
  const context = cleanCanvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(bitmap, 0, 0);
  const pixels = context.getImageData(0, 0, width, height);
  const { gray, dark } = normalizeForOcr(pixels.data);
  for (let i = 0; i < gray.length; i++) {
    pixels.data[i * 4] = pixels.data[i * 4 + 1] = pixels.data[i * 4 + 2] = gray[i];
    pixels.data[i * 4 + 3] = 255;
  }
  context.putImageData(pixels, 0, 0);
  const fullScale = width < 1400 && width * height * 4 <= 20_000_000 ? 2 : 1;
  return { width, height, dark, cleanCanvas, bitmap, fullScale };
}

function nameCrop(source, box, nativeSize) {
  const canvas = document.createElement('canvas');
  const scale = nativeSize === 'id' ? 5 : nativeSize === true ? 2 : 4;
  canvas.width = box.width * scale;
  canvas.height = box.height * scale;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, box.left, box.top, box.width, box.height, 0, 0, canvas.width, canvas.height);
  if (nativeSize === true) return canvas;
  const threshold = nativeSize === 'id' ? 205 : 175;
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const light = pixels.data[i] * 0.2126 + pixels.data[i + 1] * 0.7152 + pixels.data[i + 2] * 0.0722;
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = light >= threshold ? 255 : 0;
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}

function overviewInput(prepared, file) {
  const { width, height, dark, cleanCanvas, bitmap, fullScale } = prepared;
  function crop(box, scale, source = cleanCanvas) {
    const canvas = document.createElement('canvas');
    canvas.width = box.width * scale;
    canvas.height = box.height * scale;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.imageSmoothingQuality = 'high';
    context.drawImage(source, box.left, box.top, box.width, box.height, 0, 0, canvas.width, canvas.height);
    return canvas;
  }
  function preprocess(box, variant) {
    const scale = box.height < 54 ? 3 : 2;
    if (box.width * box.height * scale * scale > 2500000) throw new Error('Vùng quá lớn. Hãy khoanh riêng ô cần đọc.');
    const canvas = crop(box, scale);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    let pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    const angle = estimateSkew(grayscale(pixels.data), canvas.width, canvas.height);
    if (angle) {
      const copy = crop(box, scale), x = canvas.width / 2, y = canvas.height / 2;
      context.fillStyle = 'white';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.translate(x, y);
      context.rotate(-angle * Math.PI / 180);
      context.drawImage(copy, -x, -y);
      context.resetTransform();
      pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    }
    const filtered = filterGray(grayscale(pixels.data), canvas.width, canvas.height, variant);
    for (let i = 0; i < filtered.length; i++) {
      pixels.data[i * 4] = pixels.data[i * 4 + 1] = pixels.data[i * 4 + 2] = filtered[i];
    }
    context.putImageData(pixels, 0, 0);
    return canvas;
  }
  const fullImage = dark ? file : cleanCanvas;
  return {
    image: fullImage,
    width,
    height,
    crop: (box, scale) => crop(box, scale, cleanCanvas),
    rawCrop: (box, scale) => crop(box, scale, bitmap),
    prepareFull() {
      if (fullScale <= 1) return { image: fullImage, scale: 1 };
      const canvas = document.createElement('canvas');
      canvas.width = width * fullScale;
      canvas.height = height * fullScale;
      const context = canvas.getContext('2d');
      context.imageSmoothingQuality = 'high';
      context.drawImage(dark ? bitmap : cleanCanvas, 0, 0, canvas.width, canvas.height);
      return { image: canvas, scale: fullScale };
    },
    preprocess,
    refineCrop: (box, native) => nameCrop(cleanCanvas, box, native),
    inspectDecimal(box, digits) {
      const canvas = crop(box, 1, cleanCanvas);
      const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
      return decimalFromGray(grayscale(pixels.data), canvas.width, canvas.height, digits);
    },
  };
}

function makeWorker(langs, psm) {
  return createWorker(langs, 1, workerOptions).then(async instance => {
    if (psm) await instance.setParameters({ tessedit_pageseg_mode: psm });
    return instance;
  });
}

function worker() {
  workerPromise ||= makeWorker(['vie', 'eng'], PSM.SPARSE_TEXT)
    .catch(error => { workerPromise = undefined; throw error; });
  return workerPromise;
}

function vieWorker() {
  vieWorkerPromise ||= makeWorker('vie', PSM.SINGLE_LINE)
    .catch(error => { vieWorkerPromise = undefined; throw error; });
  return vieWorkerPromise;
}

function engWorker() {
  engWorkerPromise ||= makeWorker('eng', PSM.SINGLE_LINE)
    .catch(error => { engWorkerPromise = undefined; throw error; });
  return engWorkerPromise;
}

async function getOcrEngines() {
  const [main, vie, eng] = await Promise.all([worker(), vieWorker(), engWorker()]);
  return {
    recognize: (...args) => main.recognize(...args),
    setParameters: (...args) => main.setParameters(...args),
    reinitialize: (...args) => main.reinitialize(...args),
    vie,
    eng,
  };
}

function downscaleTsv(tsv, scale) {
  if (!scale || scale <= 1) return tsv;
  return tsv.split(/\r?\n/).map(row => {
    const cols = row.split('\t');
    if (cols.length < 12) return row;
    for (const idx of [6, 7, 8, 9]) {
      const n = Number(cols[idx]);
      if (Number.isFinite(n)) cols[idx] = String(Math.round(n / scale));
    }
    return cols.join('\t');
  }).join('\n');
}

async function scan(files) {
  if (!files.length || files.length > 30) throw new Error('Hãy chọn từ 1 đến 30 ảnh.');
  const ocr = await getOcrEngines();
  const scans = [];
  for (const file of files) {
    if (file.size > 12 * 1024 * 1024) throw new Error(`${file.name} vượt quá 12 MB.`);
    const bitmap = await createImageBitmap(file);
    try {
      const prepared = prepareCleanCanvas(bitmap);
      const input = overviewInput(prepared, file);
      await ocr.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
      const { image: fullImage, scale } = input.prepareFull();
      const result = await ocr.recognize(fullImage, {}, { tsv: true, text: true });
      const data = parseScreenshot(downscaleTsv(result.data.tsv, scale), prepared.width);
      await refineMobileNames(data, ocr, (box, nativeSize) => nameCrop(prepared.cleanCanvas, box, nativeSize));
      if (!data.categories.length) {
        const plain = result.data.text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
        if (/dt\s+quy\s+doi/.test(plain) && /dt\s+du\s+kien/.test(plain)) {
          throw new Error(`${file.name} là ảnh doanh thu. Bỏ ảnh này khỏi danh sách KPI và chọn Thêm ảnh doanh thu siêu thị.`);
        }
        throw new Error(`Không tìm thấy bảng thi đua trong ${file.name}.`);
      }
      for (const record of data.records) {
        if (record.issues.includes('Kiểm tra số OCR')) {
          const corrected = { ...record };
          for (const [field, start] of [['actual', 0.335], ['target', 0.462]]) {
            const left = Math.round(prepared.width * start);
            const top = Math.max(0, record.sourceTop - 21);
            const width = Math.round(prepared.width * 0.12);
            const height = Math.min(72, prepared.height - top);
            const crop = input.crop({ left, top, width, height }, 4);
            const value = parseNumber((await ocr.eng.recognize(crop, {
              tessedit_pageseg_mode: PSM.SINGLE_LINE, tessedit_char_whitelist: '0123456789.,',
            })).data.text);
            if (value !== null) corrected[field] = value;
          }
          const category = data.categories.find(item => item.id === record.categoryId);
          corrected.issues = recordIssues(corrected, category);
          if (corrected.issues.length < record.issues.length) Object.assign(record, corrected);
        }
        delete record.sourceTop;
      }
      scans.push(data);
    } finally {
      bitmap.close();
    }
  }
  return mergeScans(scans);
}

async function scanRevenue(file, mode) {
  if (file.size > 12 * 1024 * 1024) throw new Error('Ảnh doanh thu vượt quá 12 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    const prepared = prepareCleanCanvas(bitmap);
    const input = overviewInput(prepared, file);
    const ocr = await getOcrEngines();
    await ocr.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    if (mode === 'categories') {
      const { image: fullImage, scale } = input.prepareFull();
      const { data } = await ocr.recognize(fullImage, {}, { tsv: true });
      return await readRealtimeCategories(ocr, downscaleTsv(data.tsv, scale), prepared.width, prepared.height,
        box => input.crop(box, 3));
    }
    const middle = Math.floor(prepared.width / 2);
    const columns = [];
    const canvas = document.createElement('canvas');
    const scale = prepared.fullScale;
    canvas.height = prepared.height * scale;
    const context = canvas.getContext('2d');
    for (const [left, width] of [[0, middle], [middle, prepared.width - middle]]) {
      canvas.width = width * scale;
      context.imageSmoothingQuality = 'high';
      context.drawImage(prepared.cleanCanvas, left, 0, width, prepared.height, 0, 0, canvas.width, canvas.height);
      columns.push((await ocr.recognize(canvas)).data.text);
    }
    const report = mode === 'realtime' ? parseRealtimeCards(...columns) : parseRevenueCards(...columns);
    if (!Object.keys(report.values).some(key => key !== 'progress')) {
      throw new Error('Không đọc được số liệu doanh thu. Hãy dùng ảnh chụp các ô doanh thu hoặc nhập tay.');
    }
    return report;
  } finally {
    bitmap.close();
  }
}

const excelMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
globalThis.BIWeb = {
  scanOverview(file, settings) { return enqueueScan(async () => {
    if (file.size > 12 * 1024 * 1024) throw new Error('Ảnh vượt quá 12 MB.');
    const pipelineSettings = {
      ...safeThresholds(settings),
      actualOnly: Boolean(settings?.actualOnly),
      hasStoreTarget: Boolean(settings?.hasStoreTarget),
    };
    const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    const key = 'v3:' + Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('') + JSON.stringify(pipelineSettings);
    const cached = imageCache.get(key);
    if (cached) return structuredClone(cached);
    const bitmap = await createImageBitmap(file);
    try {
      const prepared = prepareCleanCanvas(bitmap);
      const ocr = await getOcrEngines();
      await ocr.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
      const result = await runOverviewPipeline(ocr, overviewInput(prepared, file), pipelineSettings);
      if (imageCache.size >= 34) imageCache.delete(imageCache.keys().next().value);
      imageCache.set(key, result);
      return structuredClone(result);
    } finally { bitmap.close(); }
  }); },
  retryCell(file, cell, variant) { return enqueueScan(async () => {
    const bitmap = await createImageBitmap(file);
    try {
      const prepared = prepareCleanCanvas(bitmap);
      return await rereadCell(await getOcrEngines(), overviewInput(prepared, file), cell, variant);
    } finally { bitmap.close(); }
  }); },
  async cellImage(file, box) {
    const bitmap = await createImageBitmap(file);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = box.width;
      canvas.height = box.height;
      canvas.getContext('2d').drawImage(bitmap, box.left, box.top, box.width, box.height, 0, 0, box.width, box.height);
      return canvas.toDataURL('image/png');
    } finally { bitmap.close(); }
  },
  parseCell: parseObserved,
  scan(files) { return enqueueScan(() => scan(files)); },
  scanRevenue(file, mode) { return enqueueScan(() => scanRevenue(file, mode)); },
  async exportDashboard(input) { return new Blob([await createDashboardWorkbook(input)], { type: excelMime }); },
  async exportDailySummary(input) { return new Blob([await createDailySummaryWorkbook(input)], { type: excelMime }); },
  async export(input, asImage) {
    const bytes = await createWorkbook(input);
    return asImage ? imageLayout(bytes) : new Blob([bytes], { type: excelMime });
  },
};
