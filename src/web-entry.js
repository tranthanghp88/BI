const { createWorker, PSM } = require('tesseract.js');
const { parseScreenshot, mergeScans, parseNumber, recordIssues, refineMobileNames } = require('./parser');
const { createWorkbook } = require('./export');
const { imageLayout } = require('./image-layout');

let workerPromise;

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
      const result = await ocr.recognize(file, {}, { tsv: true });
      const data = parseScreenshot(result.data.tsv, bitmap.width);
      await refineMobileNames(data, ocr, (box, nativeSize) => nameCrop(bitmap, box, nativeSize));
      if (!data.categories.length) throw new Error(`Không tìm thấy bảng thi đua trong ${file.name}.`);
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

globalThis.BIWeb = {
  scan,
  async export(input, asImage) {
    const bytes = await createWorkbook(input);
    return asImage ? imageLayout(bytes) : new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  },
};
