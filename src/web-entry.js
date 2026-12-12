const { createWorker, PSM } = require('tesseract.js');
const { parseScreenshot, mergeScans, parseNumber, recordIssues, refineMobileNames } = require('./parser');
const { createWorkbook, createDashboardWorkbook } = require('./export');
const { imageLayout } = require('./image-layout');
const { parseRevenueCards, parseRealtimeCards, readRealtimeCategories } = require('./revenue-ocr');
const { runOverviewPipeline, rereadCell } = require('./ocr-pipeline');
const { grayscale, estimateSkew, filterGray } = require('./ocr-preprocessor');
const { parseObserved, safeThresholds } = require('./ocr-validator');

let workerPromise;
let scanQueue = Promise.resolve();
const imageCache = new Map();

function enqueueScan(task) {
  const job = scanQueue.then(task);
  scanQueue = job.catch(() => {});
  return job;
}

function nameCrop(bitmap, box, nativeSize) {
  const canvas = document.createElement('canvas');
  const scale = nativeSize === 'id' ? 5 : nativeSize ? 1 : 4;
  canvas.width = box.width * scale;
  canvas.height = box.height * scale;
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, box.left, box.top, box.width, box.height, 0, 0, canvas.width, canvas.height);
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

function decimalFromPixels(canvas, digits) {
  const { width, height } = canvas;
  const { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
  const positions = [175, 185, 195].map(threshold => {
    const runs = [];
    for (let x = 0; x < width; x++) {
      let top = height, bottom = -1;
      for (let y = 0; y < height; y++) {
        const i = (y * width + x) * 4;
        if (data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722 >= threshold) continue;
        top = Math.min(top, y);
        bottom = y;
      }
      if (bottom < 0) continue;
      const last = runs.at(-1);
      if (last?.right === x - 1) {
        last.right = x;
        last.top = Math.min(last.top, top);
        last.bottom = Math.max(last.bottom, bottom);
      } else runs.push({ left: x, right: x, top, bottom });
    }
    if (runs.length !== digits.length + 1) return -1;
    const cap = Math.min(...runs.map(run => run.top));
    const baseline = Math.max(...runs.map(run => run.bottom));
    if (baseline - cap < 5) return -1;
    const isDot = run => run.right - run.left <= 1 && run.bottom - run.top <= 2 && run.top >= baseline - 2;
    const index = runs.findIndex(isDot);
    return index >= 1 && index < digits.length && runs.filter(isDot).length === 1 ? index : -1;
  });
  const dot = positions.find(index => index >= 1 && positions.filter(position => position === index).length >= 2);
  return dot === undefined || digits.length - dot > 2 ? null : Number(digits.slice(0, dot) + '.' + digits.slice(dot));
}

function overviewInput(bitmap, file) {
  function crop(box, scale) {
    const canvas = document.createElement('canvas');
    canvas.width = box.width * scale;
    canvas.height = box.height * scale;
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, box.left, box.top, box.width, box.height, 0, 0, canvas.width, canvas.height);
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
  return { image: file, width: bitmap.width, height: bitmap.height, crop, preprocess,
    refineCrop: (box, native) => nameCrop(bitmap, box, native),
    inspectDecimal: (box, digits) => decimalFromPixels(crop(box, 1), digits) };
}

function worker() {
  workerPromise ||= createWorker(['vie', 'eng'], 1, {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr',
    langPath: '/ocr',
    workerBlobURL: false,
  }).catch(error => { workerPromise = undefined; throw error; });
  return workerPromise;
}

async function scan(files) {
  if (!files.length || files.length > 30) throw new Error('Hãy chọn từ 1 đến 30 ảnh.');
  const ocr = await worker();
  const scans = [];
  for (const file of files) {
    if (file.size > 12 * 1024 * 1024) throw new Error(`${file.name} vượt quá 12 MB.`);
    const bitmap = await createImageBitmap(file);
    try {
      await ocr.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
      const result = await ocr.recognize(file, {}, { tsv: true, text: true });
      const data = parseScreenshot(result.data.tsv, bitmap.width);
      await refineMobileNames(data, ocr, (box, nativeSize) => nameCrop(bitmap, box, nativeSize));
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
            const left = Math.round(bitmap.width * start);
            const top = Math.max(0, record.sourceTop - 21);
            const width = Math.round(bitmap.width * 0.12);
            const height = Math.min(72, bitmap.height - top);
            const crop = document.createElement('canvas');
            crop.width = width * 4;
            crop.height = height * 4;
            crop.getContext('2d').drawImage(bitmap, left, top, width, height, 0, 0, crop.width, crop.height);
            const value = parseNumber((await ocr.recognize(crop, { tessedit_pageseg_mode: PSM.SINGLE_LINE })).data.text);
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
    const ocr = await worker();
    await ocr.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    if (mode === 'categories') {
      const { data } = await ocr.recognize(file, {}, { tsv: true });
      return await readRealtimeCategories(ocr, data.tsv, bitmap.width, bitmap.height,
        box => nameCrop(bitmap, box, false));
    }
    const middle = Math.floor(bitmap.width / 2);
    const columns = [];
    const canvas = document.createElement('canvas');
    canvas.height = bitmap.height;
    for (const [left, width] of [[0, middle], [middle, bitmap.width - middle]]) {
      canvas.width = width;
      canvas.getContext('2d').drawImage(bitmap, left, 0, width, bitmap.height, 0, 0, width, bitmap.height);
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
    const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    const key = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('') + JSON.stringify(safeThresholds(settings));
    const cached = imageCache.get(key);
    if (cached) return structuredClone(cached);
    const bitmap = await createImageBitmap(file);
    try {
      const ocr = await worker();
      await ocr.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
      const result = await runOverviewPipeline(ocr, overviewInput(bitmap, file), settings);
      if (imageCache.size >= 34) imageCache.delete(imageCache.keys().next().value);
      imageCache.set(key, result);
      return structuredClone(result);
    } finally { bitmap.close(); }
  }); },
  retryCell(file, cell, variant) { return enqueueScan(async () => {
    const bitmap = await createImageBitmap(file);
    try { return await rereadCell(await worker(), overviewInput(bitmap, file), cell, variant); }
    finally { bitmap.close(); }
  }); },
  async cellImage(file, box) {
    const bitmap = await createImageBitmap(file);
    try { return overviewInput(bitmap, file).crop(box, 1).toDataURL('image/png'); }
    finally { bitmap.close(); }
  },
  parseCell: parseObserved,
  scan(files) { return enqueueScan(() => scan(files)); },
  scanRevenue(file, mode) { return enqueueScan(() => scanRevenue(file, mode)); },
  async exportDashboard(input) { return new Blob([await createDashboardWorkbook(input)], { type: excelMime }); },
  async export(input, asImage) {
    const bytes = await createWorkbook(input);
    return asImage ? imageLayout(bytes) : new Blob([bytes], { type: excelMime });
  },
};
