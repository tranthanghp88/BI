const { linesFromTsv, parseScreenshot, parseExportedCompetition, parseNumber, parsePercent, recordIssues, refineMobileNames } = require('./parser');
const { parseRevenueCards, parseRealtimeCards, readRealtimeCategories } = require('./revenue-ocr');

const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[đð]/g, 'd').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

function rememberCell(row, field, box, data) {
  const lines = linesFromTsv(data.tsv || '');
  if (lines.length !== 1) return;
  row.ocrEvidence ||= {};
  row.ocrEvidence[field] = { raw: lines[0].text, confidence: lines[0].confidence, box };
}

function profileIdentity(lines, width) {
  const code = /^[A-Z0-9][A-Z0-9_]{2,19}\b/i;
  const id = lines.find(line => line.top < width * 0.12 && line.left < width * 0.35 &&
    code.test(line.text) && (/\bBP\b/i.test(line.text) ||
      lines.some(other => Math.abs(other.top - line.top) < width * 0.016 &&
        other.left >= line.right && other.left < line.right + width * 0.055 && /^BP\b/i.test(other.text))));
  const name = id && lines.filter(line => line.top < id.top && line.top > id.top - width * 0.055 &&
    Math.abs(line.left - id.left) < width * 0.035 &&
    /^\p{L}[\p{L}\p{M} ]+$/u.test(line.text)).at(-1);
  return name ? { id: id.text.match(code)[0], name: name.text } : null;
}

function employeeProfile(lines, width) {
  const find = (x, label, parse) => {
    const heading = lines.find(line => line.left / width >= x && line.left / width < x + 0.25 &&
      line.top / width > 0.33 && line.top / width < 0.57 && label.test(normalize(line.text)));
    if (!heading) return null;
    return lines.filter(line => line.left >= heading.left - 8 && line.right < heading.left + width * 0.295 &&
      line.top > heading.top && line.top < heading.top + width * 0.045).map(line => parse(line.text)).find(Number.isFinite) ?? null;
  };
  return {
    revenue: find(0, /^doanh thu q[db]$/, profileRevenue),
    projected: find(0.35, /^target$/, parsePercent),
    bill: find(0.65, /^so luot bill ban hang$/, parseNumber),
    attachment: find(0.65, /^ban kem$/, parsePercent),
  };
}

function profileRevenue(text) {
  const value = text.trim().match(/^(\d+(?:[.,]\d)?)\s*tr$/i)?.[1];
  return value && (/[.,]/.test(value) || value === '0') ? Number(value.replace(',', '.')) : null;
}

async function profileTarget(lines, width, height, ocr, crop, refineCrop, inspectDecimal, preprocess) {
  // Require the MT label and a visible decimal to avoid accepting the adjacent
  // company average or a value whose decimal point was lost during OCR.
  const read = text => {
    const match = text.match(/\bMT\s*(\d+[.,]\d{1,2}|0)\s*tr\b/i);
    return match ? Number(match[1].replace(',', '.')) : null;
  };
  const label = lines.find(line => /^MT\s*\d/i.test(line.text) && line.left > width * 0.42 &&
    line.left < width * 0.57 && line.top > width * 0.36 && line.top < width * 0.50) ||
    lines.find(line => /\d/.test(line.text) && line.left > width * 0.44 && line.left < width * 0.51 &&
      line.top > width * 0.42 && line.top < width * 0.455);
  if (label) {
    const left = Math.max(0, label.left - 6);
    const top = Math.max(0, label.top - 6);
    const box = { left, top, width: Math.min(width - left, label.right - left + 12),
      height: Math.min(height - top, Math.round(width * 0.027)) };
    const { data } = await ocr.recognize(await crop(box, 3), { tessedit_pageseg_mode: '7' });
    const value = read(data.text) ?? read(label.text);
    if (value !== null) return value;
    const joined = /^MT\s*(\d{3,})\s*(?:tr)?\s*$/i.exec(label.text)?.[1] ||
      /\bMT\s*(\d{3,})\s*tr\b/i.exec(data.text)?.[1];
    if (joined && preprocess) {
      const { data: retry } = await ocr.recognize(await preprocess(box, 'contrast'), {
        tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789.,',
      });
      const amount = retry.text.trim();
      if (/^\d+[.,]\d{1,2}$/.test(amount) && amount.replace(/[.,]/g, '') === joined) return parseNumber(amount);
    }
  }
  const top = Math.round(width * 0.428);
  if (top >= height) return null;
  const badge = { left: Math.round(width * 0.45), top, width: Math.round(width * 0.075),
    height: Math.min(height - top, Math.round(width * 0.027)) };
  const { data } = await ocr.recognize(await crop(badge, 3), { tessedit_pageseg_mode: '7' });
  const value = read(data.text);
  if (value !== null || !refineCrop) return value;
  const enhanced = await ocr.recognize(await refineCrop(badge, false), { tessedit_pageseg_mode: '7' });
  const enhancedValue = read(enhanced.data.text);
  if (enhancedValue !== null) return enhancedValue;
  // Isolate the number from the MT label and unit so the recognizer can
  // preserve a faint decimal separator without interpreting it as prose.
  const amountBox = { left: Math.round(width * 0.473), top,
    width: Math.round(width * 0.036), height: badge.height };
  const number = await ocr.recognize(await refineCrop(amountBox, 'id'), {
    tessedit_pageseg_mode: '8', tessedit_char_whitelist: '0123456789.,',
  });
  const amount = number.data.text.trim();
  const whole = /\bMT\s*(\d+)\s*tr\b/i.exec(data.text)?.[1] ||
    /\bMT\s*(\d+)\s*tr\b/i.exec(label?.text || '')?.[1];
  if (/^\d+[.,]\d{1,2}$/.test(amount) && amount.replace(/[.,]/g, '') === whole) return Number(amount.replace(',', '.'));
  return whole && amount === whole && inspectDecimal ? inspectDecimal(amountBox, whole) : null;
}

async function employeeRows(lines, width, height, ocr, crop) {
  const installment = lines.find(line => normalize(line.text).includes('ty trong tra cham') && line.left > width * 0.35);
  if (installment) {
    const rows = lines.filter(line => line.top > installment.top + width * 0.095 && line.left > width * 0.50 &&
      line.right <= Math.min(width * 0.86, installment.right + width * 0.04) &&
      Number.isFinite(parsePercent(line.text))).flatMap(rate => {
      const names = lines.filter(line => line.left < width * 0.13 && line.right <= width * 0.43 &&
        Math.abs(line.top - rate.top) < width * 0.025 && /\p{L}/u.test(line.text));
      return names.length === 1 ? [{ name: names[0].text, installmentRate: parsePercent(rate.text) }] : [];
    });
    return { rows };
  }
  const heading = lines.find(line => /^nhan vien\b/.test(normalize(line.text)) && line.left < width * 0.20);
  if (!heading) return null;
  const headers = lines.filter(line => line.left > width * 0.265 && line.right < width * 0.98 &&
    Math.abs(line.top - heading.top) < width * 0.095);
  const deferredHeading = headers.find(line => /^(?:dt tra )?gop q[dbop]$/.test(normalize(line.text)));
  const center = line => (line.left + line.right) / 2;
  const revenueHeading = headers.find(line => /^doanh thu q[dbop]$/.test(normalize(line.text)));
  const revenueLabel = headers.find(line => /^doanh(?: thu)?$/.test(normalize(line.text)));
  const revenueSecondLine = revenueLabel && headers.find(line => line.top > revenueLabel.top &&
    line.top - revenueLabel.top < width * 0.049 && Math.abs(center(line) - center(revenueLabel)) < width * 0.035 &&
    (/^doanh thu$/.test(normalize(revenueLabel.text)) ? /^q[dbop]$/ : /^thu q[dbop]$/).test(normalize(line.text)));
  const revenue = revenueHeading || (revenueSecondLine && { ...revenueLabel, bottom: revenueSecondLine.bottom });
  const measures = [];
  if (revenue) {
    const x = center(revenue);
    measures.push({ key: 'revenue', left: Math.round(x - width * 0.073), right: Math.min(width, Math.round(x + width * 0.073)) });
  }
  if (deferredHeading) measures.push({ key: 'deferred', left: Math.round(deferredHeading.left - width * 0.035),
    right: Math.min(width, Math.round(deferredHeading.right + width * 0.019)) });
  if (!measures.length) return null;
  const idsFrom = source => source.flatMap(line => {
    if (line.top <= heading.top || line.left >= width * 0.26) return [];
    const inline = /^i?d\s*[:.;]?\s*(\d{4,7})$/i.exec(line.text)?.[1];
    if (inline) return [{ ...line, id: inline }];
    if (!/^i?d\s*[:.;]?$/i.test(line.text)) return [];
    const adjacent = source.find(candidate => candidate.left >= line.right && candidate.left - line.right < width * 0.035 &&
      Math.abs(candidate.top - line.top) < width * 0.012 && /^\d{4,7}$/.test(candidate.text));
    return adjacent ? [{ ...line, id: adjacent.text }] : [];
  });
  const pageFooter = line => /^(\d+) (\d+) tong (\d+) dong$/.exec(normalize(line.text));
  const footer = lines.find(line => line.top > heading.top && pageFooter(line));
  const [, first, last, total] = footer ? pageFooter(footer).map(Number) : [];
  const pageSize = footer ? last - first + 1 : 0;
  const headerBottom = Math.max(heading.bottom, revenue?.bottom ?? 0, deferredHeading?.bottom ?? 0);
  let identityLines = lines;
  let ids = idsFrom(lines);
  if (!ids.length || ids.length < pageSize) {
    const left = Math.round(width * 0.064), top = Math.round(headerBottom + width * 0.035);
    const box = { left, top, width: Math.round(width * 0.245), height: Math.min(height, footer?.top ?? height) - top };
    if (box.height > 0) {
      const scale = box.width * box.height * 9 <= 2500000 ? 3 : 2;
      const { data } = await ocr.recognize(await crop(box, scale), { tessedit_pageseg_mode: '6' }, { tsv: true });
      const column = linesFromTsv(data.tsv || '').map(line => ({ ...line,
        left: left + line.left / scale, right: left + line.right / scale,
        top: Math.round(top + line.top / scale), bottom: Math.round(top + line.bottom / scale),
      }));
      const recovered = idsFrom(column);
      if (recovered.length > ids.length) {
        identityLines = column;
        ids = recovered;
      }
    }
  }
  const staffNameLines = (source, start, end) => source.filter(line => line.top > start && line.top < end &&
    line.left > width * 0.012 && line.right < width * 0.31 && /\p{L}{2}.*[\p{L}\p{M}]/u.test(line.text));
  const staffName = parts => parts.map(line => line.text.replace(/^[+\s]+/, '')).join(' ');
  const marks = text => (text.normalize('NFD').match(/\p{M}/gu) || []).length;
  const rows = [];
  for (const [index, id] of ids.entries()) {
    const start = Math.max(ids[index - 1]?.bottom ?? headerBottom, id.top - width * 0.112);
    const nearby = lines.filter(line => line.top > start && line.top < id.top);
    const original = staffName(staffNameLines(nearby, start, id.top));
    const confirmedLines = staffNameLines(identityLines, start, id.top);
    const confirmed = staffName(confirmedLines);
    let name = confirmed;
    if (confirmed && original !== confirmed && normalize(original) === normalize(confirmed)) {
      if (marks(original) > marks(name)) name = original;
      const top = Math.max(start, confirmedLines[0].top - 5);
      const left = Math.round(width * 0.075);
      const box = { left, top, width: Math.round(width * 0.23), height: id.top - top };
      const { data } = await ocr.recognize(await crop(box, 2), { tessedit_pageseg_mode: confirmedLines.length > 1 ? '6' : '7' });
      const focused = data.text.trim().replace(/\s+/g, ' ');
      if (normalize(focused) === normalize(name) && marks(focused) >= marks(name)) name = focused;
    }
    if (!name) continue;
    const top = Math.max(start, Math.round(id.top - width * 0.051));
    const person = { id: id.id, name };
    for (const { key, left, right } of measures) {
      const box = { left, top, width: right - left, height: Math.min(height, id.top + Math.round(width * 0.007)) - top };
      const source = nearby.find(line => line.top >= top && line.left >= left && line.right <= right && parseNumber(line.text) !== null);
      if (source) {
        person[key] = parseNumber(source.text);
        person.ocrEvidence ||= {};
        person.ocrEvidence[key] = { raw: source.text, confidence: source.confidence, box };
        continue;
      }
      person.ocrEvidence ||= {};
      person.ocrEvidence[key] = { box };
      const { data } = await ocr.recognize(await crop(box, 3), {
        tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789.,-',
      }, { text: true, tsv: true });
      person[key] = parseNumber(data.text);
      if (person[key] !== null) rememberCell(person, key, box, data);
    }
    rows.push(person);
  }
  const source = { rows, employeeRevenueColumn: Boolean(revenue) };
  if (deferredHeading) source.installmentColumn = { rowCount: Math.max(ids.length, pageSize), totalRows: total ?? null };
  return source;
}

async function verifyExportedEmployeeIds(detail, width, height, ocr, crop) {
  const employees = new Map(detail.employees.map(employee => [employee.id, employee]));
  const conflicts = new Map();
  for (const employee of detail.employees) {
    if (!/^1\d{5,6}$/.test(employee.id)) continue;
    const candidate = employees.get(employee.id.slice(1));
    if (candidate && normalize(candidate.name) === normalize(employee.name)) conflicts.set(employee.id, candidate.id);
  }
  if (!conflicts.size) return;
  for (const record of detail.records) {
    const alternative = conflicts.get(record.employeeId);
    if (!alternative) continue;
    const left = Math.max(0, Math.round(record.idLeft - width * .003));
    const top = Math.max(0, Math.round(record.sourceTop - width * .005));
    const box = { left, top, width: Math.min(width - left, Math.round(width * .054)),
      height: Math.min(height - top, Math.round(width * .024)) };
    const { data } = await ocr.recognize(await crop(box, 4),
      { tessedit_pageseg_mode: '7', tessedit_char_whitelist:'0123456789' });
    if (data.text.trim() === alternative) record.employeeId = alternative;
    else record.identityIssue = 'Mã nhân viên khác giữa các dòng. Đối chiếu ảnh gốc trước khi nhập.';
  }
  const retained = new Set(detail.records.map(record => record.employeeId));
  detail.employees = detail.employees.filter(employee => !conflicts.has(employee.id) || retained.has(employee.id));
}

async function verifyRevenueAmounts(ocr, values, lines, width, height, crop) {
  const unresolved = [];
  for (const [key, label, title] of [
    ['actual', /\bdt quy doi$/, 'DT quy đổi'], ['forecast', /\bdt du kien(?: ngay)?$/, 'DT dự kiến'],
  ]) {
    const heading = lines.find(line => line.left < width * 0.24 && line.right < width * 0.48 && label.test(normalize(line.text)));
    if (!heading) continue;
    const left = Math.round(width * 0.02), right = Math.round(width * 0.465);
    const top = Math.round(heading.bottom + width * 0.014);
    const bottom = Math.min(height, Math.round(heading.top + width * 0.12));
    if (bottom <= top) continue;
    const observed = lines.find(line => line.left >= left && line.right <= right && line.top >= top && line.bottom <= bottom &&
      parseNumber(line.text) !== null);
    const shortComma = /^[+-]?\d+,\d{1,2}$/.test(observed?.text || '');
    if (!shortComma && (Number.isInteger(values[key]) || (observed && parseNumber(observed.text) === values[key]))) continue;

    // A truncated thousands group can look like a valid decimal, even at high OCR confidence.
    const box = { left, top, width: right - left, height: bottom - top };
    const read = async scale => (await ocr.recognize(await crop(box, scale), {
      tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789.,+-',
    }, { text:true, tsv:true })).data;
    const first = await read(2);
    const second = await read(3);
    const amount = parseNumber(first.text);
    if (amount !== null && amount === parseNumber(second.text) &&
      (!shortComma || !/^[+-]?\d+,\d{1,2}$/.test(second.text.trim()))) {
      values[key] = amount;
      rememberCell(values, key, box, second);
    } else if (shortComma || values[key] == null) {
      values[key] = null;
      values.ocrEvidence ||= {};
      values.ocrEvidence[key] = { box, raw: observed?.text, confidence: observed?.confidence };
      unresolved.push(title);
    }
  }
  return unresolved;
}

async function readOverviewImage(ocr, { image, width, height, crop, refineCrop, inspectDecimal, preprocess, onSource }) {
  const result = await ocr.recognize(image, {}, { tsv: true, text: true });
  const lines = linesFromTsv(result.data.tsv);
  onSource?.(lines);
  const text = normalize(result.data.text);
  const exported = parseExportedCompetition(lines, width);
  if (exported) {
    const { repairs, ...detail } = exported;
    await verifyExportedEmployeeIds(detail, width, height, ocr, crop);
    const needed = repairs.filter(({ destination, field, raw, quantity }) => {
      if (quantity && raw) return false;
      // A blank target with a blank forecast can be intentional, but a weak read of
      // either field is still worth checking in the column pass below.
      return !(field === 'target' && !raw && destination.employeeId &&
        destination.target === null && destination.projected === null && Number.isFinite(destination.actual));
    });
    const columns = new Map();
    for (const { left, right, percent } of needed) columns.set(left, { left, right, percent });
    if (needed.length >= 16) for (const column of columns.values()) {
      const top = Math.max(0, Math.round(width * .10));
      const box = { left: column.left, top, width: column.right - column.left, height: height - top };
      const { data } = await ocr.recognize(await crop(box, 2), {
        tessedit_pageseg_mode: '6', tessedit_char_whitelist: column.percent ? '0123456789.,%' : '0123456789.,',
      }, { text:true, tsv:true });
      column.lines = linesFromTsv(data.tsv || '').map(line => ({
        ...line, top: top + line.top / 2, bottom: top + line.bottom / 2,
      }));
    }
    for (const { destination, field, raw, left, right, top, quantity, percent } of needed) {
      const boxTop = Math.max(0, Math.round(top - width * 0.004));
      const box = { left, top: boxTop, width: right - left, height: Math.min(height - boxTop, Math.round(width * 0.020)) };
      const readAmount = value => /^(?:\d+|\d{1,3}(?:,\d{3})+)\.\d{2}$/.test(value) ? parseNumber(value) : null;
      const band = columns.get(left)?.lines || [];
      const matches = band.filter(line => Math.abs(line.top - top) <= width * .010 && line.confidence >= 85);
      if (matches.length === 1 && !quantity) {
        const line = matches[0];
        const value = percent ? parsePercent(line.text) : readAmount(line.text);
        // When the full-image pass joined the digits, require that the column pass
        // reads those same digits and actually sees the decimal separator.
        if (value !== null && raw && line.text.replace(/\D/g, '') === raw.replace(/\D/g, '')) {
          destination[field] = value;
          destination.ocrEvidence ||= {};
          destination.ocrEvidence[field] = { raw: line.text, confidence: line.confidence, box };
          continue;
        }
      }
      const { data } = await ocr.recognize(await crop(box, 4), {
        tessedit_pageseg_mode: '7', tessedit_char_whitelist: percent ? '0123456789.,%' : '0123456789.,',
      }, { text:true, tsv:true });
      const value = data.text.trim();
      if (percent) {
        const rate = parsePercent(value);
        if (rate !== null) {
          destination[field] = rate;
          rememberCell(destination, field, box, data);
        }
        continue;
      }
      let amount = readAmount(value);
      if (amount === null && !quantity && /^\d{3,}$/.test(value) && value === raw) {
        const tight = { ...box, left: Math.round(width * (field.toLowerCase().endsWith('target') ? .493 : .382)) };
        tight.width = right - tight.left;
        const { data: check } = await ocr.recognize(await crop(tight, 3), {
          tessedit_pageseg_mode: '8', tessedit_char_whitelist: '0123456789.,',
        }, { text:true, tsv:true });
        const observed = check.text.trim();
        if (observed.replace(/\D/g, '') === raw) amount = readAmount(observed);
        if (amount !== null) {
          destination[field] = amount;
          rememberCell(destination, field, tight, check);
          continue;
        }
      }
      if (amount !== null) {
        destination[field] = amount;
        rememberCell(destination, field, box, data);
      }
      else if (quantity) destination[field] ??= parseNumber(value);
      else destination[field] = null;
    }
    const categories = new Map(detail.categories.map(category => [category.id, category]));
    for (const record of detail.records) {
      if (record.completion == null && Number.isFinite(record.actual) && record.target > 0) {
        const expected = record.actual / record.target * 100;
        // Use the ratio only to locate the printed marker, never as its value.
        const center = width * (.575 + Math.min(1.24, Math.max(0, expected / 100)) * .154);
        const left = Math.max(Math.round(width * .553), Math.round(center - width * .030));
        const top = Math.max(0, Math.round(record.sourceTop - width * .014));
        const box = { left, top, width: Math.min(Math.round(width * .065), Math.round(width * .802) - left),
          height: Math.min(height - top, Math.round(width * .020)) };
        const { data } = await ocr.recognize(await crop(box, 3), {
          tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789.,%',
        }, { text:true, tsv:true });
        const observed = parsePercent(data.text.trim());
        if (observed !== null && Math.abs(observed - expected) <= .6) {
          record.completion = observed;
          rememberCell(record, 'completion', box, data);
        }
      }
      const category = categories.get(record.categoryId);
      record.issues = recordIssues(record, category);
      if (!record.issues.includes('Kiểm tra số OCR') && !record.issues.includes('Thiếu tỷ lệ dự kiến')) continue;
      const left = Math.round(width * 0.80);
      const top = Math.max(0, Math.round(record.sourceTop - width * 0.005));
      const box = { left, top, width: Math.round(width * 0.08), height: Math.min(height - top, Math.round(width * 0.024)) };
      const { data } = await ocr.recognize(await crop(box, 4), {
        tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789.,%',
      }, { text:true, tsv:true });
      const projected = parsePercent(data.text.trim());
      if (projected === null) continue;
      const issues = recordIssues({ ...record, projected }, category);
      if (issues.length < record.issues.length) {
        Object.assign(record, { projected, issues });
        rememberCell(record, 'projected', box, data);
      }
    }
    const review = detail.records.filter(record => record.issues.some(issue => issue !== 'Thiếu target' || record.projected !== null));
    const names = new Map(detail.employees.map(employee => [employee.id, employee.name]));
    const examples = review.slice(0, 3).map(record =>
      `${names.get(record.employeeId)} / ${categories.get(record.categoryId)?.label}`);
    const more = review.length > examples.length ? ` và ${review.length - examples.length} dòng khác` : '';
    return { kind: 'detail', layout: 'exported-cumulative', detail, warning: review.length ? `Cần kiểm tra ${examples.join('; ')}${more}` : '' };
  }
  if (text.includes('so luot bill ban hang') && text.includes('nang suat')) {
    let identity = profileIdentity(lines, width);
    if (!identity) {
      const box = { left: Math.round(width * 0.13), top: Math.round(width * 0.045),
        width: Math.round(width * 0.51), height: Math.round(width * 0.056) };
      const { data } = await ocr.recognize(await crop(box, 3), { tessedit_pageseg_mode: '6' }, { tsv: true });
      const header = linesFromTsv(data.tsv).map(line => ({
        ...line, left: box.left + line.left / 3, right: box.left + line.right / 3, top: box.top + line.top / 3,
      }));
      identity = profileIdentity(header, width);
    }
    if (!identity) throw new Error('Không đọc được mã hoặc tên trên ảnh hồ sơ nhân viên.');
    const employee = { ...identity, ...employeeProfile(lines, width) };
    for (const [key, left, span, top, parse] of [
      ['revenue', 0.21, 0.13, 0.39, profileRevenue],
      ['projected', 0.56, 0.09, 0.39, parsePercent],
      ['bill', 0.89, 0.075, 0.39, parseNumber],
      ['attachment', 0.88, 0.085, 0.476, parsePercent],
    ]) {
      if (employee[key] !== null) continue;
      const box = { left: Math.round(width * left), top: Math.round(width * top),
        width: Math.round(width * span), height: Math.round(width * 0.062) };
      const { data } = await ocr.recognize(await crop(box, 3), { tessedit_pageseg_mode: '7' }, { text:true, tsv:true });
      employee[key] = parse(data.text);
      if (employee[key] != null) rememberCell(employee, key, box, data);
    }
    employee.target = await profileTarget(lines, width, height, ocr, crop, refineCrop, inspectDecimal, preprocess);
    const missing = Object.entries({ revenue: 'doanh thu QĐ', projected: '% dự kiến', target: 'target cá nhân',
      bill: 'lượt bill', attachment: '% bán kèm' }).filter(([key]) => employee[key] == null).map(([, label]) => label);
    return { kind: 'people', rows: [employee], profile: true,
      warning: missing.length ? `Cần kiểm tra ${employee.name} (${missing.join(', ')})` : '' };
  }
  const staff = await employeeRows(lines, width, height, ocr, crop);
  if (staff?.rows.length) return { kind: 'people', ...staff };
  if (lines.some(line => normalize(line.text) === 'chuong trinh')) {
    if (/target\s+ngay/.test(text) || lines.some(line => normalize(line.text) === 'ngay' && line.left > width * 0.55 && line.left < width * 0.72)) {
      const categoryData = await readRealtimeCategories(ocr, result.data.tsv, width, height, box => crop(box, 3), true);
      return { kind: 'categories', ...categoryData };
    }
    const detail = parseScreenshot(result.data.tsv, width, { allowInferred: false });
    if (detail.records.length) await refineMobileNames(detail, ocr, refineCrop);
    if (detail.categories.length) return { kind: 'detail', detail };
  }
  if (/dt\s+quy\s+doi/.test(text) && /dt\s+du\s+kien/.test(text)) {
    const middle = Math.floor(width / 2);
    const columns = [];
    for (const [left, w] of [[0, middle], [middle, width - middle]]) {
      columns.push((await ocr.recognize(await crop({ left, top: 0, width: w, height }, 1))).data.text);
    }
    const realtime = /dt\s*du\s*kien\s*ngay/.test(normalize(columns[0]));
    const updated = lines.filter(line => line.top < width * .32).map(line => line.text).join(' ')
      .match(/c[aậ]p nh[aậ]t l[uú]c\s*[:：]?\s*(\d{1,2}):(\d{2})(?::\d{2})?/i);
    const sourceTime = updated && +updated[1] < 24 && +updated[2] < 60 ? `${updated[1].padStart(2,'0')}:${updated[2]}` : null;
    const summary = realtime ? parseRealtimeCards(...columns, { preserveBlank: true }) : parseRevenueCards(...columns);
    const unresolved = await verifyRevenueAmounts(ocr, summary.values, lines, width, height, crop);
    const warnings = [];
    if (unresolved.length) warnings.push(`Cần kiểm tra ${unresolved.join(', ')} trên ảnh gốc.`);
    return { kind: realtime ? 'realtime' : 'store', sourceTime, ...summary, warning: warnings.join(' ') };
  }
  throw new Error('Chưa nhận diện được mẫu ảnh nguồn.');
}

module.exports = { readOverviewImage };
