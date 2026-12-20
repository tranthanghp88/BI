const { linesFromTsv, cleanMobileHeading, parseNumber, parsePercent } = require('./parser');

const normalize = text => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');

const fields = {
  actual: ['left', /\bdt quy doi\s*$/],
  forecast: ['left', /\bdt du kien/],
  growth3m: ['left', /tt\s*vs\s*tb\s*3/],
  conversion: ['left', /tlpvtc/],
  profit: ['left', /ht\s*lnq[dđ]/],
  loan: ['right', /dt quy doi.*vay/],
  forecastRate: ['right', /ht target dt/],
  ssg: ['right', /\bssg(?=\b|\s*lu|\s*h[oa]m)/],
  installment: ['right', /ty trong tr/],
  ebill: ['right', /ty\s*le\s*e\s*bill/],
};

function parseRevenueCards(left, right) {
  const columns = { left: left.split(/\r?\n/), right: right.split(/\r?\n/) };
  const values = {};
  for (const [key, [side, label]] of Object.entries(fields)) {
    const lines = columns[side];
    const index = lines.findIndex(line => label.test(normalize(line).trim()));
    if (index < 0) continue;
    const next = lines.slice(index + 1).find(line => line.trim())?.trim();
    const value = ['actual', 'forecast', 'loan'].includes(key) ? parseNumber(next) : parsePercent(next);
    if (value !== null) values[key] = value;
  }
  const target = normalize(right).match(/\bdu kien\s*[-·:]?\s*target\s+(\d[\d.,]*\d|\d)/);
  const targetValue = parseNumber(target?.[1]);
  if (targetValue !== null) values.target = targetValue;
  const progress = normalize(left).match(/quy\s*th[oa]i\s*gian\s*:\s*(\d{1,2})\s*\/\s*(\d{2})/);
  if (progress && +progress[1] <= +progress[2] && +progress[2] >= 28 && +progress[2] <= 31) {
    values.progress = `${progress[1]}/${progress[2]}`;
  }
  return { values, companyScope: /toan\s*cong\s*ty/.test(normalize(left)) };
}

function parseRealtimeCards(left, right, { preserveBlank = false } = {}) {
  if (!/dt\s*du\s*kien\s*ngay/.test(normalize(left)) || !/ht\s*target\s*ngay/.test(normalize(right))) {
    throw new Error('Hãy chọn ảnh doanh thu realtime có các ô DT dự kiến ngày và % HT target ngày.');
  }
  const { values, companyScope } = parseRevenueCards(left, right);
  delete values.target;
  const hasLoan = Number.isFinite(values.loan);
  const loanLine = right.split(/\r?\n/).filter(line => line.trim());
  const loanIndex = loanLine.findIndex(line => /dt quy doi.*vay/.test(normalize(line)));
  if (!preserveBlank && !hasLoan && loanIndex >= 0 && /^[—–-]$/.test(loanLine[loanIndex + 1]?.trim() || '')) values.loan = 0;
  if (!Number.isFinite(values.actual)) throw new Error('Chưa đọc được ô DT quy đổi trong ảnh realtime.');
  const completion = right.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const index = completion.findIndex(line => /ht\s*target\s*ngay/.test(normalize(line)));
  const rate = index >= 0 ? parsePercent(completion[index + 1] || '') : null;
  if (rate !== null) values.completion = rate;
  const dayTarget = /^target\s*ngay\s*[:：-]?\s*(\d[\d.,]*)(?:\s*tr(?:ieu(?:\s*dong)?)?)?$/;
  const targetMatch = index >= 0 && completion.slice(index + 1, index + 4).map(line => dayTarget.exec(normalize(line))).find(Boolean);
  const target = parseNumber(targetMatch?.[1]);
  if (target > 0) values.target = target;
  return { values, companyScope };
}

function parseRealtimeCategories(tsv, width, includePosition = false) {
  const lines = linesFromTsv(tsv);
  const header = lines.find(line => line.left < width * 0.35 && /^ch[uog]{2,4}ng\s+tr[il]nh$/.test(normalize(line.text)));
  const target = lines.find(line => line.left >= width * 0.56 && line.left < width * 0.74 &&
    header && Math.abs(line.top - header.top) < width * 0.075 && /\bngay\b/.test(normalize(line.text)));
  const completion = lines.find(line => line.left >= width * 0.74 && line.left < width * 0.86 &&
    header && Math.abs(line.top - header.top) < width * 0.075 && /\bngay\b/.test(normalize(line.text)));
  if (!header || !target || !completion) throw new Error('Hãy chọn ảnh ngành hàng realtime có cột Target ngày và % HT ngày.');
  const atColumn = (line, from, to) => line.right > width * from && line.right <= width * to;
  const anchors = [];
  for (const line of lines) {
    if (line.top <= Math.max(target.top, completion.top) + width * 0.025) continue;
    const numeric = atColumn(line, 0.42, 0.73) && parseNumber(line.text) !== null;
    const percent = atColumn(line, 0.73, 0.86) && parsePercent(line.text) !== null;
    if ((numeric || percent) && (!anchors.length || line.top - anchors.at(-1).top > width * 0.022)) anchors.push(line);
  }
  const rows = [];
  for (const [index, anchor] of anchors.entries()) {
    const before = anchors[index - 1]?.top ?? anchor.top - width * 0.085;
    const after = anchors[index + 1]?.top ?? anchor.top + width * 0.085;
    const parts = lines.filter(line => line.top >= (before + anchor.top) / 2 && line.top < (after + anchor.top) / 2);
    const labels = parts.filter(line => line.left > width * 0.065 && line.right <= width * 0.39 && /\p{L}/u.test(line.text));
    const idLine = labels.find(line => /^i?d\s*:\s*\d{4,7}$/i.test(line.text));
    const rawName = labels.filter(line => line !== idLine).map(line => line.text).join(' ');
    let name = cleanMobileHeading(rawName.replace(/^(?:fr|wf|wr|ñ)\s+(?=tivi)/i, ''));
    if (normalize(name) === 'bao hiem tong') name = 'Bảo hiểm tổng';
    if (/^tablet & di[eé]n thoai android$/.test(normalize(name))) name = 'Tablet & Điện thoại Android';
    if (normalize(name) === 'sim + vas') name = 'SIM + VAS';
    if (!name) continue;
    const sameLine = (from, to, parse) => parts
      .filter(line => atColumn(line, from, to) && Math.abs(line.top - anchor.top) < width * 0.02)
      .map(line => parse(line.text)).find(Number.isFinite) ?? null;
    const dailyTarget = sameLine(0.56, 0.73, parseNumber);
    const rate = sameLine(0.73, 0.86, parsePercent);
    if (dailyTarget === null && rate === null) continue;
    const row = { name, actual: sameLine(0.42, 0.56, parseNumber), target: dailyTarget, rate, unit: /\bSL\b/i.test(rawName) ? 'SL' : 'triệu' };
    if (includePosition) {
      row.top = anchor.top;
      if (idLine) row.employeeId = idLine.text.replace(/\D/g, '');
      else if (/^[\p{L}\d]+_[\p{L}\d]+_/u.test(rawName)) row.shop = true;
    }
    rows.push(row);
  }
  if (!rows.length) throw new Error('Không đọc được các dòng trong bảng ngành hàng realtime.');
  return rows;
}

async function readRealtimeCategories(ocr, tsv, width, height, crop, withDetail = false) {
  const rows = parseRealtimeCategories(tsv, width, true);
  const numOcr = ocr.eng || ocr;
  for (const row of rows) {
    for (const [key, start, end] of [['actual', 0.39, 0.557], ['target', 0.56, 0.726]]) {
      if (row[key] !== null) continue;
      const left = Math.round(width * start);
      const top = Math.max(0, row.top - Math.round(width * 0.012));
      const box = { left, top, width: Math.round(width * end) - left, height: Math.min(height - top, Math.round(width * 0.05)) };
      const result = await numOcr.recognize(await crop(box), { tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789.,+-' });
      row[key] = parseNumber(result.data.text);
    }
  }
  const categories = [];
  const detail = { categories: [], employees: [], records: [] };
  let category;
  for (const { employeeId, shop, top, ...row } of rows) {
    if (employeeId) {
      if (!category) continue;
      if (!detail.employees.some(employee => employee.id === employeeId)) detail.employees.push({ id: employeeId, name: row.name });
      detail.records.push({ categoryId: category.id, employeeId, target: row.target, actual: row.actual,
        completion: row.rate, projected: null, sourceTop: top });
    } else if (!shop) {
      categories.push(withDetail ? { ...row, sourceTop: top } : row);
      category = { id: row.name.toLocaleLowerCase('vi'), label: row.name };
      detail.categories.push(category);
    }
  }
  return withDetail ? { rows: categories, detail } : categories;
}

module.exports = { parseRevenueCards, parseRealtimeCards, parseRealtimeCategories, readRealtimeCategories };
