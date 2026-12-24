const { readOverviewImage } = require('./overview-ocr');
const { linesFromTsv, recordIssues } = require('./parser');
const { fields, fieldType, parseObserved, validateRow, classify, safeThresholds } = require('./ocr-validator');

const code = /^[a-z0-9][a-z0-9_-]{2,19}$/i;
const lane = {
  mobile: { actual:[.355,.50], target:[.50,.665], completion:[.665,.78], projected:[.78,.905] },
  exported: { actual:[.35,.454], target:[.47,.575], completion:[.575,.805], projected:[.80,.88] },
  daily: { actual:[.39,.557], target:[.56,.726], completion:[.73,.86], rate:[.73,.86] },
};

function region(left, top, right, bottom, width, height) {
  const x = Math.max(0, Math.round(left)), y = Math.max(0, Math.round(top));
  const w = Math.min(width, Math.round(right)) - x, h = Math.min(height, Math.round(bottom)) - y;
  return w > 0 && h > 0 ? { left:x, top:y, width:w, height:h } : null;
}

function audit(result, lines, width, height, thresholds, { actualOnly = false, hasStoreTarget = false } = {}) {
  const cells = [];
  const leftLabel = row => row.name || row.label || row.id || '';
  const format = result.kind === 'categories' ? 'daily' : result.layout === 'exported-cumulative' ? 'exported' : 'mobile';
  const roster = new Map();
  function add(row, path, keys, label, sourceTop, lanes) {
    // The realtime card shows a rounded revenue and may use the loan amount in its completion percentage.
    const rowForValidation = actualOnly && (path[0] === 'detail' || path[0] === 'values')
      ? Object.fromEntries(keys.map(k => [k, row[k]]))
      : (result.kind === 'realtime' && path[0] === 'values' ? { ...row, completion: undefined } : row);
    const errors = validateRow(rowForValidation);
    for (const key of keys) {
      const value = row[key] ?? null, type = fieldType(key);
      const band = lanes?.[key.replace(/^shop(A|T|P)/, (_, c) => c.toLowerCase())];
      let source, box;
      if (band && Number.isFinite(sourceTop)) {
        const delta = Math.round(width * .012);
        box = region(width * band[0], sourceTop - delta, width * band[1], sourceTop + width * .022, width, height);
        source = lines.find(line => line.left >= width * band[0] && line.right <= width * band[1] &&
          Math.abs(line.top - sourceTop) < delta && value !== null && parseObserved(line.text, type) === value);
      } else if (result.profile || type === 'text' || type === 'id') {
        const hits = value === null ? [] : lines.filter(line =>
          (!result.profile || line.top < width * (type === 'text' || type === 'id' ? .13 : .57)) &&
          (parseObserved(line.text, type) === value || (type === 'id' && line.text.match(/^\d{4,7}\b/)?.[0] === value)));
        if (hits.length === 1 && (type !== 'number' || !result.profile)) {
          source = hits[0];
          box = region(source.left - 3, source.top - 3, source.right + 3, source.bottom + 3, width, height);
        }
      }
      if (result.profile && key === 'target' && !box) {
        const badge = lines.find(line => /^MT\s*\d/i.test(line.text) && line.left > width * .42 && line.left < width * .57 &&
          line.top > width * .36 && line.top < width * .50);
        box = badge ? region(badge.left - 6, badge.top - 6, badge.right + 6, badge.bottom + 6, width, height)
          : region(width * .45, width * .428, width * .525, width * .455, width, height);
      } else if (result.profile && !box) {
        const card = { revenue:[.21,.34,.39], projected:[.56,.65,.39], bill:[.89,.965,.39], attachment:[.88,.965,.476] }[key];
        if (card) box = region(width * card[0], width * card[2], width * card[1], width * (card[2] + .062), width, height);
      }
      const expectedBlank = value === null && (key === 'target' || key === 'projected') &&
        Number.isFinite(row.actual) && row.target == null && row.projected == null;
      if (expectedBlank) continue;
      const valid = type === 'id' ? code.test(value ?? '') : type === 'text' ? typeof value === 'string' && value.trim() !== '' : Number.isFinite(value);
      const evidence = row.ocrEvidence?.[key];
      const rowIssue = ['actual','target','projected','completion'].includes(key) ? row.issues?.find(issue => issue.startsWith('Kiểm tra')) : '';
      const cell = { path: [...path, key], key, type, label: fields[key] || key,
        row:label, group: row.employeeId ? `${row.employeeId}:${row.categoryId}` : row.id || null,
        value, valid, raw: evidence?.raw ?? source?.text ?? null,
        confidence: evidence?.confidence ?? source?.confidence ?? null,
        initialConfidence: evidence?.confidence ?? source?.confidence ?? null,
        box: evidence?.box || box, error: errors.get(key) || rowIssue || '', conflict: false };
      cell.status = classify(cell, thresholds);
      cells.push(cell);
    }
  }
  if (result.kind === 'people') {
    const peopleAllowed = new Set(['id', 'name', 'revenue', 'deferred', 'installmentRate']);
    result.rows.forEach((row, i) => {
      add(row, ['rows', i], Object.keys(row).filter(key => fields[key] && (key !== 'id' || row.id) && (!actualOnly || peopleAllowed.has(key))), leftLabel(row));
    });
  }
  if (result.kind === 'store' || result.kind === 'realtime') {
    const skipped = actualOnly
      ? new Set(result.kind === 'store'
        ? ['growth3m', 'conversion', 'profit', 'ebill', ...(hasStoreTarget ? ['target', 'forecastRate'] : [])]
        : ['growth3m', 'completion', ...(hasStoreTarget ? ['target'] : [])])
      : null;
    const keys = Object.keys(result.values).filter(key => fields[key] && (!skipped || !skipped.has(key)));
    add(result.values, ['values'], keys, result.kind === 'store' ? 'Siêu thị lũy kế' : 'Siêu thị realtime');
  }
  if (result.kind === 'categories') result.rows.forEach((row, i) =>
    add(row, ['rows', i], ['name','actual','target','rate'], leftLabel(row), row.sourceTop, lane.daily));
  const detail = result.detail;
  if (detail) {
    for (const employee of detail.employees) {
      const name = employee.name.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
      roster.set(name, [...(roster.get(name) || []), employee.id]);
    }
    const names = new Map(detail.employees.map(person => [person.id, person.name]));
    const categories = new Map(detail.categories.map(category => [category.id, category.label]));
    const identityIssues = new Map(detail.records.filter(row => row.identityIssue).map(row => [row.employeeId, row.identityIssue]));
    const seenRows = new Set();
    detail.employees.forEach((person, i) => {
      add(person, ['detail','employees', i], ['name'], leftLabel(person));
      add(person, ['detail','employees', i], ['id'], leftLabel(person));
      const id = cells.at(-1);
      if (identityIssues.has(person.id)) {
        id.error = identityIssues.get(person.id);
        id.status = 'error';
      }
      const name = person.name.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
      if (new Set(roster.get(name)).size > 1 && id.status !== 'error') {
        id.conflict = true;
        id.error = 'Trùng tên với mã khác trong ảnh. Xác nhận theo mã.';
        id.status = 'review';
      }
    });
    detail.records.forEach((record, i) => {
      const id = record.categoryId + ':' + record.employeeId;
      const duplicate = seenRows.has(id);
      seenRows.add(id);
      const start = cells.length;
      const recordKeys = actualOnly
        ? ['actual']
        : ['actual','target', ...(format === 'daily' ? [] : ['projected']), ...(record.completion != null ? ['completion'] : [])];
      add(record, ['detail','records', i], recordKeys,
        [record.employeeId, names.get(record.employeeId), categories.get(record.categoryId)].filter(Boolean).join(' · '), record.sourceTop, lane[format]);
      if (duplicate) for (const cell of cells.slice(start)) {
        cell.conflict = true;
        cell.error = 'Trùng nhân viên và ngành hàng trong ảnh';
        cell.status = 'review';
      }
    });
    if (result.kind === 'detail') detail.categories.forEach((category, i) => {
      add(category, ['detail','categories', i], ['label'], leftLabel(category));
      if (category.shopTop != null) add(category, ['detail','categories', i], actualOnly ? ['shopActual'] : ['shopActual','shopTarget','shopProjected'],
        'Siêu thị · ' + category.label, category.shopTop, lane[format]);
      else if (!actualOnly && Number.isFinite(category.target)) add(category, ['detail','categories', i], ['target'],
        category.label, category.sourceTop, lane[format]);
    });
    if (result.kind === 'detail') for (const category of detail.categories) {
      const rows = detail.records.filter(row => row.categoryId === category.id);
      if (!rows.length || !Number.isFinite(category.shopActual) || !rows.every(row => Number.isFinite(row.actual) && row.actual >= 0)) continue;
      const sum = rows.reduce((total, row) => total + row.actual, 0);
      if (sum <= category.shopActual + .01 * (rows.length + 1)) continue;
      for (const cell of cells) if (cell.path[0] === 'detail' && cell.path[1] === 'records' &&
        detail.records[cell.path[2]].categoryId === category.id && cell.key === 'actual') {
        cell.error ||= 'Tổng thực hiện từ các dòng vượt số của siêu thị trên ảnh';
        cell.status = classify(cell, thresholds);
      }
    }
  }
  return cells;
}

async function rereadCell(ocr, input, cell, variant = 'adaptive') {
  const { box, type } = cell;
  if (!box) throw new Error('Chọn vùng của ô trong ảnh gốc trước.');
  const amount = type === 'number' || type === 'percent';
  const options = { tessedit_pageseg_mode: '7' };
  if (amount) {
    if (cell.key === 'revenue' && /tr/i.test(cell.raw || '')) options.tessedit_char_whitelist = '0123456789.,+-trTR ';
    else options.tessedit_char_whitelist = type === 'percent' ? '0123456789.,%+-' : '0123456789.,+-';
  }
  if (type === 'id') options.tessedit_char_whitelist = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
  if (type === 'date') options.tessedit_char_whitelist = '0123456789/.-';
  const engine = (amount || type === 'id' || type === 'date') ? (ocr.eng || ocr) : (ocr.vie || ocr);
  const image = input.preprocess ? await input.preprocess(box, variant) : await input.crop(box, 3);
  const { data } = await engine.recognize(image, options, { text: true, tsv: true });
  const lines = linesFromTsv(data.tsv || '');
  const raw = data.text.trim();
  // Percent values on the image require the actual percent sign.
  const value = type === 'percent' && !raw.endsWith('%') ? null : parseObserved(raw, type);
  const confidence = lines.length === 1 && Number.isFinite(lines[0].confidence) ? lines[0].confidence : null;
  return { raw, value, confidence, variant };
}

async function runOverviewPipeline(ocr, input, settings) {
  let lines;
  const started = Date.now();
  const thresholds = safeThresholds(settings);
  const actualOnly = Boolean(settings?.actualOnly);
  const hasStoreTarget = Boolean(settings?.hasStoreTarget);
  const result = await readOverviewImage(ocr, { ...input, actualOnly, onSource: value => { lines = value; } });
  const cells = audit(result, lines, input.width, input.height, thresholds, { actualOnly, hasStoreTarget });
  const candidates = cells.filter(cell => cell.box && ['number','percent'].includes(cell.type) &&
    (cell.value === null || cell.error || (cell.confidence !== null && cell.confidence < thresholds.retry)));
  const exported = result.layout === 'exported-cumulative';
  const repairedRecords = new Set();
  const parentFor = cell => cell.path.slice(0, -1).reduce((object, key) => object[key], result);
  const readVisualDecimal = async (cell, reading) => {
    if (!exported || cell.type !== 'number' || !input.inspectDecimal || !/^\d{3,}$/.test(reading?.raw || '')) return reading;
    const value = await input.inspectDecimal(cell.box, reading.raw);
    return Number.isFinite(value) ? { ...reading, value, visualDecimal: true } : reading;
  };
  const categoriesById = new Map((result.detail?.categories || []).map(category => [category.id, category]));
  for (const cell of candidates.slice(0, 60)) {
    const row = parentFor(cell);
    const category = cell.path[1] === 'categories' ? row : categoriesById.get(row.categoryId);
    const isQuantity = category?.unit === 'quantity';
    cell.retry = await rereadCell(ocr, input, cell, 'contrast').catch(() => null);
    cell.retry = await readVisualDecimal(cell, cell.retry);
    if (cell.retry?.value != null && cell.retry.value !== cell.value) {
      // A reread that only loses punctuation does not disprove an observed decimal.
      if (Number.isFinite(cell.value) && /[.,]\d/.test(cell.raw || '') &&
        /^\d+(?:%|\s*tr)?$/i.test(cell.retry.raw) && cell.retry.raw.replace(/\D/g, '') === cell.raw.replace(/\D/g, '')) continue;
      if (cell.key === 'completion' && row.target > 0 && Number.isFinite(row.actual) &&
        !validateRow(row).has('completion') && validateRow({ ...row, completion: cell.retry.value }).has('completion')) continue;
      if (exported) {
        for (const variant of ['gray', 'adaptive']) {
          const reread = await rereadCell(ocr, input, cell, variant).catch(() => null);
          const confirmation = await readVisualDecimal(cell, reread);
          const decimalObserved = isQuantity || cell.type === 'percent' || cell.retry.visualDecimal ||
            /\.\d{2}$/.test(cell.retry.raw);
          if (!decimalObserved || confirmation?.value !== cell.retry.value) continue;
          if (cell.type === 'number' && !isQuantity && !confirmation.visualDecimal && !/\.\d{2}$/.test(confirmation.raw)) continue;
          if (Math.max(cell.retry.confidence ?? 0, confirmation.confidence ?? 0) < thresholds.retry) continue;
          row[cell.key] = cell.retry.value;
          cell.value = cell.retry.value;
          cell.valid = true;
          cell.raw = cell.retry.raw;
          cell.confidence = cell.retry.confidence;
          cell.status = classify(cell, thresholds);
          if (cell.path[1] === 'records') repairedRecords.add(cell.path[2]);
          break;
        }
        if (cell.retry.value === cell.value) continue;
      }
      cell.conflict = true;
      cell.status = cell.value === null ? 'error' : 'review';
    }
  }
  if (repairedRecords.size && !actualOnly) {
    const byId = new Map(result.detail.categories.map(category => [category.id, category]));
    for (const index of repairedRecords) {
      const row = result.detail.records[index];
      const issues = validateRow(row);
      const forecastIssue = recordIssues(row, byId.get(row.categoryId)).includes('Kiểm tra số OCR');
      for (const cell of cells) {
        if (cell.path[1] !== 'records' || cell.path[2] !== index) continue;
        if (cell.error === 'Kiểm tra số OCR' || cell.error === 'Thực hiện, target và % hoàn thành chưa khớp') {
          cell.error = issues.get(cell.key) || (forecastIssue ? 'Kiểm tra số OCR' : '');
          cell.status = classify(cell, thresholds);
        }
      }
    }
  }
  const date = parseObserved(result.detail?.metadata?.capturedAt ||
    lines.find(line => /(?:ngày|chụp lúc|cập nhật)/i.test(line.text) && /\d{1,2}\/\d{1,2}\/\d{4}$/.test(line.text))?.text, 'date');
  for (const rows of [result.rows, result.detail?.records, result.detail?.categories, result.detail?.employees]) {
    for (const row of rows || []) delete row.ocrEvidence;
  }
  if (result.values) delete result.values.ocrEvidence;
  if (exported) {
    const unresolved = cells.filter(cell => cell.status === 'error' || cell.conflict);
    const examples = unresolved.slice(0, 3).map(cell => `${cell.row} / ${cell.label}`);
    const remaining = unresolved.length > examples.length ? ` và ${unresolved.length - examples.length} ô khác` : '';
    result.warning = examples.length ? `Cần kiểm tra ${examples.join('; ')}${remaining}` : '';
  }
  return { ...result, review: { cells, thresholds, date, width: input.width, height: input.height, ms: Date.now() - started,
    template: result.layout || (result.profile ? 'employee-profile' : result.kind) } };
}

module.exports = { runOverviewPipeline, rereadCell };

