const TSV_FIELDS = ['level', 'page', 'block', 'paragraph', 'line', 'word', 'left', 'top', 'width', 'height', 'confidence', 'text'];

function linesFromTsv(tsv) {
  const groups = new Map();
  for (const raw of tsv.split(/\r?\n/)) {
    const values = raw.split('\t');
    if (values.length < 12) continue;
    const word = Object.fromEntries(TSV_FIELDS.map((field, index) => [field, values[index]]));
    if (word.level !== '5' || !word.text.trim()) continue;
    const key = `${word.page}:${word.block}:${word.paragraph}:${word.line}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(word);
  }
  return [...groups.values()].map(words => ({
    text: words.map(word => word.text).join(' ').trim(),
    left: Math.min(...words.map(word => Number(word.left))),
    right: Math.max(...words.map(word => Number(word.left) + Number(word.width))),
    top: Math.min(...words.map(word => Number(word.top))),
    confidence: words.reduce((sum, word) => sum + Number(word.confidence), 0) / words.length,
  })).sort((a, b) => a.top - b.top || a.left - b.left);
}

function cleanCategory(text) {
  return text.replace(/^[\s—–−+]+/, '')
    .replace(/\s*\[[^\]]{1,6}\]?\s*$/, '')
    .replace(/^(T\d{1,2})\s*-\s*/i, '$1 - ')
    .replace(/\s+/g, ' ').trim();
}

function parseNumber(text) {
  const cleaned = String(text).trim().replace(/\s/g, '').replace(/,/g, '');
  return /^\d+(?:\.\d+)?$/.test(cleaned) ? Number(cleaned) : null;
}

function parsePercent(text) {
  const match = String(text).replace(/\s/g, '').match(/^(\d+(?:\.\d+)?)%$/);
  return match ? Number(match[1]) : null;
}

function nearLine(lines, anchor, minX, maxX) {
  return lines.filter(line => line.left >= minX && line.right <= maxX && Math.abs(line.top - anchor.top) <= 35);
}

function valueAt(lines, anchor, minX, maxX, parse) {
  const candidates = nearLine(lines, anchor, minX, maxX)
    .map(line => ({ value: parse(line.text), distance: Math.abs(line.top - anchor.top), confidence: line.confidence }))
    .filter(candidate => candidate.value !== null)
    .sort((a, b) => a.distance - b.distance || b.confidence - a.confidence);
  return candidates[0]?.value ?? null;
}

function fixMissingDecimal(actual, target, projected, category) {
  if (actual === null || !target || projected === null || !category.actual || !category.target || category.projected === null) return { actual, target };
  const factor = category.projected / (category.actual / category.target * 100);
  const options = [];
  for (const a of [actual, ...(actual >= 100 && Number.isInteger(actual) ? [actual / 100] : [])]) {
    for (const t of [target, ...(target >= 100 && Number.isInteger(target) ? [target / 100] : [])]) {
      options.push({ actual: a, target: t, error: Math.abs(a / t * 100 * factor - projected) });
    }
  }
  options.sort((a, b) => a.error - b.error);
  return options[0].error + 4 < options.find(option => option.actual === actual && option.target === target).error ? options[0] : { actual, target };
}

function recordIssues(record, category) {
  const issues = [];
  if (record.actual === null) issues.push('Thiếu lũy kế');
  if (record.actual !== 0 && record.target === null) issues.push('Thiếu target');
  if (record.target !== null && record.projected === null) issues.push('Thiếu tỷ lệ dự kiến');
  if (record.actual !== null && record.target && record.projected !== null && category.actual && category.target && category.projected !== null) {
    const factor = category.projected / (category.actual / category.target * 100);
    if (Math.abs(record.actual / record.target * 100 * factor - record.projected) > 4) issues.push('Kiểm tra số OCR');
  }
  return issues;
}

function parseScreenshot(tsv, width) {
  const lines = linesFromTsv(tsv);
  const metadata = { period: '', capturedAt: '', shop: '' };
  const categories = [];
  const employees = [];
  const records = [];
  const employeeById = new Map();
  const categoryByKey = new Map();
  let category = null;

  for (const line of lines) {
    if (!metadata.period) metadata.period = line.text.match(/Tháng\s+\d{1,2}\/\d{4}/i)?.[0] || '';
    if (!metadata.capturedAt) metadata.capturedAt = line.text.match(/\d{1,2}:\d{2}\s+\d{1,2}\/\d{1,2}\/\d{4}/)?.[0] || '';
    if (!metadata.shop && /Siêu thị\s+\d+/i.test(line.text)) metadata.shop = line.text.match(/Siêu thị\s+\d+/i)?.[0] || '';
    if (line.left > width * 0.34) continue;

    if (/\bT\d{1,2}\s*[-–]\s*\S/i.test(line.text)) {
      const label = cleanCategory(line.text);
      const key = label.toLocaleLowerCase('vi');
      category = categoryByKey.get(key);
      if (!category) {
        category = { id: key, label, actual: null, target: null, projected: null, hasDetails: false };
        categoryByKey.set(key, category);
        categories.push(category);
      }
      category.actual = valueAt(lines, line, width * 0.33, width * 0.46, parseNumber);
      category.target = valueAt(lines, line, width * 0.46, width * 0.59, parseNumber);
      category.projected = valueAt(lines, line, width * 0.79, width * 0.89, parsePercent);
      continue;
    }
    if (!category) continue;
    if (/TGD_|Lach Tray|Lạch Tray|Lach Tr/i.test(line.text)) {
      const shopName = line.text.match(/\d+\s+(?:Lach|Lạch)\s+Tr\S*/i)?.[0];
      if (shopName && !metadata.shop.includes('-')) metadata.shop += ` - ${shopName}`;
      continue;
    }
    const match = line.text.match(/^(\d{4,7})\s*[-–]\s*(.{3,})$/);
    if (!match) continue;
    const id = match[1];
    const name = match[2].trim();
    if (!employeeById.has(id)) {
      const employee = { id, name };
      employeeById.set(id, employee);
      employees.push(employee);
    } else if (name.match(/[À-ỹĐđ]/g)?.length > (employeeById.get(id).name.match(/[À-ỹĐđ]/g)?.length || 0)) {
      employeeById.get(id).name = name;
    }
    let actual = valueAt(lines, line, width * 0.33, width * 0.46, parseNumber);
    let target = valueAt(lines, line, width * 0.46, width * 0.59, parseNumber);
    const projected = valueAt(lines, line, width * 0.79, width * 0.89, parsePercent);
    ({ actual, target } = fixMissingDecimal(actual, target, projected, category));
    category.hasDetails = true;
    const record = { categoryId: category.id, employeeId: id, actual, target, projected, sourceTop: line.top, issues: [] };
    record.issues = recordIssues(record, category);
    records.push(record);
  }
  return { metadata, categories, employees, records };
}

function mergeScans(scans) {
  const result = { metadata: { period: '', capturedAt: '', shop: '' }, categories: [], employees: [], records: [] };
  const categories = new Map();
  const employees = new Map();
  const records = new Map();
  for (const scan of scans) {
    for (const [key, value] of Object.entries(scan.metadata)) if (value) result.metadata[key] = value;
    for (const category of scan.categories) {
      const previous = categories.get(category.id);
      categories.set(category.id, previous ? { ...previous, ...category, hasDetails: previous.hasDetails || category.hasDetails } : category);
    }
    for (const employee of scan.employees) {
      const previous = employees.get(employee.id);
      const accents = value => value.match(/[À-ỹĐđ]/g)?.length || 0;
      if (!previous || accents(employee.name) > accents(previous.name)) employees.set(employee.id, employee);
    }
    for (const record of scan.records) records.set(`${record.categoryId}:${record.employeeId}`, record);
  }
  result.categories = [...categories.values()];
  result.employees = [...employees.values()];
  result.records = [...records.values()];
  return result;
}

module.exports = { linesFromTsv, parseScreenshot, mergeScans, cleanCategory, parseNumber, recordIssues };
