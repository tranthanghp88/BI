const { parseObserved } = require('./ocr-validator');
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
    bottom: Math.max(...words.map(word => Number(word.top) + Number(word.height))),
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
  const cleaned = String(text).replace(/\s/g, '').replace(/^O(?=[.,]|$)/i, '0').replace(/^−/, '-');
  return /^[+-]?\d[\d.,]*$/.test(cleaned) ? parseObserved(cleaned, 'number') : null;
}

function parsePercent(text) {
  const match = String(text).replace(/\s/g, '').match(/^([+−-]?\d[\d.,]*)%$/);
  return match ? parseNumber(match[1]) : null;
}

const normalizedName = value => value.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/\s+/g, ' ').trim();

function cleanMobileHeading(text) {
  let label = String(text || '').trim();
  // Strip leading icons/symbols and OCR artifacts of star icons (e.g. "4 Điện thoại Oppo", "Ww TiviTCL", "Wr ...", "Fr ...").
  for (let pass = 0; pass < 2; pass++) {
    label = label
      .replace(/^[^\p{L}\p{N}]+/gu, '')
      .replace(/^(?!T\d{1,2}\s*-)(?:\d\s+|(?:[Ww][wrfv]?|[Ff]r|[Yy]|Ñ|[★☆*•●])\s+)/u, '')
      .trim();
  }
  label = label
    .replace(/(?<=[\p{Ll}])(?:DT|SL)\s*$/u, '')
    .replace(/\s*[|[\](]?\s*(?:DT|ĐT|D7|Dr|D1|BT|QT|0T|Dĩ|Di|pĩ|pi|Dpr|opt|SL|St|SI|5L|OT|oT|5T|pr|pt|bt|br|bor|or|b7|57|of)\s*[\])|]*$/i, '')
    .replace(/\s+[|[\](]?\s*[DbBptos]\s*[\])|]*$/, '')
    .replace(/[|.\u2026\]]+$/, '')
    .replace(/HC\)\s*&\s*Ví\s*trả\s*sau/i, 'HC) & Ví trả sau').trim();
  const key = normalizedName(label).replace(/[^a-z0-9]/g, '');
  const labels = {
    cesamsung: 'CE Samsung',
    dienthoaioppo: 'Điện thoại OPPO',
    baohiemteng: 'Bảo hiểm tổng',
    baohiemtong: 'Bảo hiểm tổng',
    baohiemncc: 'Bảo hiểm NCC',
    tivitcl: 'Tivi TCL',
    maylanh: 'Máy Lạnh',
    maylocnuoc: 'Máy lọc nước',
    maylocnuec: 'Máy lọc nước',
    mayloocnuoc: 'Máy lọc nước',
    meylocnuec: 'Máy lọc nước',
    simvas: 'SIM + VAS',
    donghosmartwatch: 'Đồng hồ & Smartwatch',
    donghdsmartwatch: 'Đồng hồ & Smartwatch',
    trachamhomecredit: 'Trả chậm Home Credit',
    trachamkhongtinhhcvitrasau: 'Trả chậm (Không tính HC) & Ví trả sau',
    tabletdienthoaiandroid: 'Tablet & Điện thoại Android',
    vaytienmatmmthe: 'Vay tiền mặt & Mở thẻ',
    vaytienmatmthe: 'Vay tiền mặt & Mở thẻ',
    vaytienmatmothe: 'Vay tiền mặt & Mở thẻ',
    hutbuimaylockkhutamtaoam: 'Hút bụi / Máy Lọc KK / Hút Ẩm / Tạo Ẩm',
    hutbuimaylockkhgtamtaoam: 'Hút bụi / Máy Lọc KK / Hút Ẩm / Tạo Ẩm',
  };
  if (labels[key]) return labels[key];
  if (key.startsWith('maygiatmaysay')) return 'Máy giặt, Máy sấy, Máy rửa chén';
  if (key.startsWith('hutbui') && key.includes('kk')) return 'Hút bụi / Máy Lọc KK / Hút Ẩm / Tạo Ẩm';
  if (key.startsWith('trachamkhongtinhhc')) return 'Trả chậm (Không tính HC) & Ví trả sau';
  if (key.startsWith('tulanhtudong')) return 'Tủ lạnh, Tủ đông, Tủ mát';
  if (/^vaytienm[a-z]{1,4}t.*th[e]?$/.test(key) || /^vaytien.*mothe$/.test(key)) return 'Vay tiền mặt & Mở thẻ';
  if (key.endsWith('smartwatch') && key.length >= 14) return 'Đồng hồ & Smartwatch';
  return label;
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

const accentCount = value => (String(value || '').normalize('NFD').match(/\p{M}/gu) || []).length +
  (String(value || '').match(/[đĐ]/g) || []).length;

function chooseBestName(candidates) {
  if (!candidates.length) return '';
  if (candidates.length === 1) return candidates[0].text;
  const byLen = new Map();
  for (const item of candidates) {
    const words = item.text.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    if (!byLen.has(words.length)) byLen.set(words.length, []);
    byLen.get(words.length).push({ ...item, words });
  }
  const bestGroup = [...byLen.values()].sort((a, b) => b.length - a.length)[0];
  if (!bestGroup) return candidates[0].text;
  const wordCount = bestGroup[0].words.length;
  const chosen = [];
  for (let i = 0; i < wordCount; i++) {
    const tally = new Map();
    for (const item of bestGroup) {
      const word = item.words[i];
      const entry = tally.get(word) || { word, count: 0, confSum: 0, maxConf: 0 };
      entry.count++;
      const conf = Number.isFinite(item.confidence) ? item.confidence : 80;
      entry.confSum += conf;
      entry.maxConf = Math.max(entry.maxConf, conf);
      tally.set(word, entry);
    }
    const ranked = [...tally.values()].sort((a, b) => {
      const scoreA = a.count * 120 + (a.confSum / a.count) + accentCount(a.word) * 14;
      const scoreB = b.count * 120 + (b.confSum / b.count) + accentCount(b.word) * 14;
      return scoreB - scoreA || b.maxConf - a.maxConf;
    });
    chosen.push(ranked[0].word);
  }
  return chosen.join(' ');
}

function lineBox(line, pad = 3) {
  if (!line || !Number.isFinite(line.left) || !Number.isFinite(line.top)) return undefined;
  const left = Math.max(0, Math.round(line.left - pad));
  const top = Math.max(0, Math.round(line.top - pad));
  const right = Math.round((line.right ?? line.left + 20) + pad);
  const bottom = Math.round((line.bottom ?? line.top + 16) + pad);
  return right > left && bottom > top ? { left, top, width: right - left, height: bottom - top } : undefined;
}

function attachEvidence(target, field, line) {
  if (!line) return;
  target.ocrEvidence ||= {};
  target.ocrEvidence[field] = {
    raw: line.text,
    confidence: Number.isFinite(line.confidence) ? line.confidence : null,
    box: lineBox(line),
  };
}

function parseExportedCompetition(lines, width) {
  const title = lines.find(line => line.top < width * 0.065 &&
    /^bc thi dua\b/.test(normalizedName(line.text)));
  const header = lines.filter(line => line.top > width * 0.05 && line.top < width * 0.15);
  const actualHeader = header.find(line => line.left > width * 0.30 && line.right < width * 0.46 &&
    /\bthuc hien\b/.test(normalizedName(line.text)));
  const targetHeader = header.find(line => line.left > width * 0.46 && line.right < width * 0.59 &&
    /^target$/i.test(line.text));
  const forecastHeader = header.find(line => line.left > width * 0.59 && /\bdu kien\b/.test(normalizedName(line.text)));
  const headings = [actualHeader, targetHeader, forecastHeader].filter(Boolean);
  const periodRow = /^[^\d]{0,6}?T[\dIl]{1,2}\s*[-–—−]/i;
  const rowLabel = text => text.replace(/^[^\p{L}\p{N}]+/u, '');
  const hasPeriodRows = lines.some(line => line.left < width * 0.085 && periodRow.test(rowLabel(line.text)));
  if (headings.length < 2 || (!title && (headings.length !== 3 || !hasPeriodRows))) return null;
  const headerTop = Math.max(...headings.map(line => line.top));
  if (headerTop - Math.min(...headings.map(line => line.top)) > width * 0.025) return null;
  const date = lines.find(line => line.top < headerTop && /\d{1,2}:\d{2}\s+\d{1,2}\/\d{1,2}\/\d{4}/.test(line.text));
  const metadata = { period: title?.text.match(/Tháng\s+\d{1,2}\/\d{4}/i)?.[0] || '',
    capturedAt: date?.text.match(/\d{1,2}:\d{2}\s+\d{1,2}\/\d{1,2}\/\d{4}/)?.[0] || '', shop: '' };
  const categories = [], employees = new Map(), employeeVotes = new Map(), records = [], repairs = [];
  let current;
  function metrics(anchor, destination, shop = false) {
    for (const [key, from, to, parse] of [
      ['actual', 0.35, 0.454, parseNumber], ['target', 0.47, 0.575, parseNumber],
      ['projected', 0.81, 0.876, parsePercent],
    ]) {
      const line = lines.find(line => line.left >= width * from && line.right <= width * to &&
        Math.abs(line.top - anchor.top) <= width * 0.010 && parse(line.text) !== null);
      const field = shop ? 'shop' + key[0].toUpperCase() + key.slice(1) : key;
      destination[field] = line ? parse(line.text) : null;
      if (line) attachEvidence(destination, field, line);
      if (key !== 'projected' && !current.unit && line && /^\d{1,2}$/.test(line.text.trim())) {
        current.unit = 'quantity';
      }
      if (key !== 'projected' && (!line || /^\d{3,}$/.test(line.text))) {
        repairs.push({ destination, category: current, field, raw: line?.text, left: Math.round(width * from),
          right: Math.round(width * to), top: line?.top ?? anchor.top, quantity: current.unit === 'quantity' });
      }
      if (key === 'projected' && !destination.employeeId && (line || shop && destination.shopTarget > 0)) {
        repairs.push({ destination, category: current, field, raw: line?.text, left: Math.round(width * 0.80),
          right: Math.round(width * 0.88), top: line?.top ?? anchor.top, percent: true });
      }
    }
  }
  for (const line of lines) {
    if (line.top <= headerTop + width * 0.022 || line.left >= width * 0.18) continue;
    const label = rowLabel(line.text);
    if (periodRow.test(label)) {
      let rawName = label.replace(periodRow, '').trim();
      if (rawName.length < 4) {
        const continuation = lines.find(other => other.left > line.right && other.right < width * 0.34 &&
          Math.abs(other.top - line.top) < width * 0.008 && /^\p{L}{2}/u.test(other.text));
        if (continuation) rawName += ' ' + continuation.text;
      }
      let name = cleanMobileHeading(rawName
        .replace(/[|[\](.\s]+(?:57|5t|st|ot|or|of|b7|sl|dt|si|5l|di|dĩ|pi|pĩ)\s*[\])|]*$/i, '')
        .replace(/\s+[|[\](]?\s*[DbBptos]\s*[\])|]*$/, '')
        .replace(/[|.\u2026\]]+$/, '').trim());
      const key = normalizedName(name).replace(/[^a-z0-9]/g, '');
      const canonical = { vaytienmatmathe: 'Vay tiền mặt & Mở thẻ', vaytienmatmath: 'Vay tiền mặt & Mở thẻ', trachamhomecredit: 'Trả chậm Home Credit',
        simvas: 'SIM + VAS', baohiemtong: 'Bảo hiểm tổng', baohiemncc: 'Bảo hiểm NCC',
        cesamsung: 'CE Samsung', tivitcl: 'Tivi TCL', maylocnuoc: 'Máy lọc nước',
        mayloocnuoc: 'Máy lọc nước', meylocnuec: 'Máy lọc nước', dientu: 'Điện tử',
        dithoaivivorealme: 'Điện thoại Vivo & Realme',
        donghosmartwatch: 'Đồng hồ & Smartwatch', donghdsmartwatch: 'Đồng hồ & Smartwatch',
        tulanhtudongtumat: 'Tủ lạnh, Tủ đông, Tủ mát',
        maygiatmaysaymayruachen: 'Máy giặt, Máy sấy, Máy rửa chén' };
      if (key.startsWith('trachamkhongtinhhc')) name = 'Trả chậm (Không tính HC) & Ví trả sau';
      else if (key.startsWith('hutbui') && key.includes('kk')) name = 'Hút bụi / Máy Lọc KK / Hút Ẩm / Tạo Ẩm';
      else if (key.startsWith('maygiatmaysay')) name = 'Máy giặt, Máy sấy, Máy rửa chén';
      else if (key.startsWith('tulanhtudong')) name = 'Tủ lạnh, Tủ đông, Tủ mát';
      else if (key.endsWith('smartwatch') && key.length >= 14) name = 'Đồng hồ & Smartwatch';
      else name = canonical[key] || name;
      if (!name) continue;
      current = { id: name.toLocaleLowerCase('vi'), label: name, hasDetails: false, sourceTop: line.top };
      attachEvidence(current, 'label', line);
      if (/\bSL\b|\[(?:SL|St|5L|SI)\b/i.test(label)) current.unit = 'quantity';
      categories.push(current);
      metrics(line, current);
      continue;
    }
    if (!current) continue;
    if (/^[\p{L}\d.]+_[\p{L}\d.]+_/u.test(label)) {
      metadata.shop ||= label;
      current.shopTop = line.top;
      metrics(line, current, true);
      continue;
    }
    const employee = label.match(/^([A-Za-z0-9][A-Za-z0-9_]{2,19})\s*[-–—−]\s*(\p{L}.{2,})$/u);
    if (!employee) continue;
    const [, id, rawName] = employee;
    if (/^online$/i.test(id)) continue;
    const name = rawName.replace(/[.,;]+$/, '').trim();
    const voteList = employeeVotes.get(id) || [];
    voteList.push({ text: name, confidence: line.confidence, line });
    employeeVotes.set(id, voteList);
    if (!employees.has(id)) {
      const person = { id, name };
      attachEvidence(person, 'id', line);
      attachEvidence(person, 'name', line);
      employees.set(id, person);
    }
    const record = { categoryId: current.id, employeeId: id, sourceTop: line.top, idLeft: line.left, issues: [] };
    metrics(line, record);
    const marker = lines.find(other => other.left >= width * .575 && other.right <= width * .805 &&
      other.top >= line.top - width * .022 && other.top <= line.top + width * .003 &&
      parsePercent(other.text) !== null);
    const completion = marker ? parsePercent(marker.text) : null;
    const expected = Number.isFinite(record.actual) && record.target > 0 ? record.actual / record.target * 100 : null;
    const tol = expected !== null ? Math.max(.6, .51 + .005 / record.target * (100 + Math.abs(expected))) : .6;
    if (completion !== null && (expected === null || Math.abs(completion - expected) <= tol)) {
      record.completion = completion;
      attachEvidence(record, 'completion', marker);
    }
    current.hasDetails = true;
    records.push(record);
  }
  for (const [id, votes] of employeeVotes) {
    const person = employees.get(id);
    if (!person) continue;
    person.name = chooseBestName(votes);
    const bestLine = [...votes].sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0))[0]?.line;
    if (bestLine) {
      attachEvidence(person, 'id', bestLine);
      attachEvidence(person, 'name', bestLine);
      const box = lineBox(bestLine, 4);
      if (box) person.nameLineBox = box;
    }
    person.voteCount = votes.length;
  }
  for (const repair of repairs) {
    if (repair.category?.unit === 'quantity') repair.quantity = true;
    delete repair.category;
  }
  return categories.length ? { metadata, categories, employees: [...employees.values()], records, repairs } : null;
}

function parseMobileTable(lines, width) {
  const header = lines.find(line => line.left < width * 0.35 && /\bchuong trinh\b/.test(normalizedName(line.text)));
  if (!header || !lines.some(line => /^id\s*[:：]?\s*\d*$/i.test(line.text) ||
    (/\bTARGET\b/i.test(line.text) && Math.abs(line.top - header.top) < width * 0.06))) return null;
  const metadata = { period: '', capturedAt: '', shop: '' };
  const date = lines.filter(line => line.top < header.top).map(line => line.text).join(' ')
    .match(/(\d{1,2}:\d{2}:\d{2})\s+(\d{1,2})[/J](\d{1,2})[/J](\d{4})/i);
  if (date) {
    metadata.capturedAt = `${date[1]} ${date[2]}/${date[3]}/${date[4]}`;
    metadata.period = `Tháng ${date[3]}/${date[4]}`;
  }
  const rows = [];
  for (const line of lines) {
    if (line.top <= header.top + width * 0.06 || line.left < width * 0.35 || line.right > width * 0.905 ||
        (parseNumber(line.text) === null && parsePercent(line.text) === null)) continue;
    if (!rows.length || line.top - rows.at(-1) > width * 0.018) rows.push(line.top);
  }
  const categories = new Map(), employees = new Map(), records = [];
  let category;
  rows.forEach((top, index) => {
    const lower = index ? Math.max(top - width * 0.062, (rows[index - 1] + top) / 2) : top - width * 0.062;
    const upper = index + 1 < rows.length ? Math.min(top + width * 0.062, (rows[index + 1] + top) / 2) : top + width * 0.062;
    const parts = lines.filter(line => line.top > lower && line.top < upper);
    const text = (min, max) => parts.filter(line => line.left >= width * min && line.left < width * max && line.right <= width * 0.35 && /\p{L}/u.test(line.text));
    const read = (min, max, parse) => parse(parts.filter(line => Math.abs(line.top - top) < width * 0.018 && line.left >= width * 0.35 && line.right > width * min && line.right <= width * max)
      .sort((a, b) => a.left - b.left).map(line => line.text).join(''));
    const actual = read(0.35, 0.51, parseNumber);
    const target = read(0.51, 0.665, parseNumber);
    const completion = read(0.665, 0.78, parsePercent);
    const projected = read(0.78, 0.905, parsePercent);
    const headingText = text(0.07, 0.10).filter(line => line.top < top + width * 0.026).map(line => line.text).join(' ');
    const heading = cleanMobileHeading(headingText);
    const shopLines = text(0.10, 0.122).filter(line => !/^(?:DT|ĐT|OT|SL)$/i.test(line.text));
    if (heading) {
      const id = heading.toLocaleLowerCase('vi');
      category = categories.get(id) || { id, label: heading, hasDetails: false, sourceTop: top };
      Object.assign(category, { actual, target, projected });
      const unitLabel = [headingText, ...text(0.10, 0.35).map(line => line.text)].join(' ');
      if (/\bSL\b/i.test(unitLabel)) category.unit = 'quantity';
      else if (/\b(?:DT|ĐT)\b/i.test(unitLabel)) category.unit = 'revenue';
      if (actual === null) {
        category.actualBox = { left: Math.round(width * 0.355), top: Math.round(top - width * 0.008),
          width: Math.round(width * 0.134), height: Math.round(width * 0.035) };
      }
      categories.set(id, category);
    } else if (shopLines.length) {
      if (!metadata.shop) metadata.shop = shopLines.map(line => line.text).join(' ').replace(/\s+/g, ' ');
      if (category && /[\p{L}\p{N}]+_[\p{L}\p{N}]+_/u.test(shopLines[0].text) && Number.isFinite(actual)) {
        category.shopActual = actual;
        category.shopTarget = target;
        category.shopProjected = projected;
        category.shopTop = top;
      }
      if (category && actual !== null && category.actual === actual && target !== null) {
        category.target = target;
      }
    }
    const names = text(0.122, 0.33);
    const idLine = names.find(line => /^(?:i?d\s*[:：]\s*[\dSIOl ]{0,9}|id\s*\d{0,7}|d)$/i.test(line.text));
    if (!category || !idLine) return;
    const id = [idLine.text.replace(/\D/g, ''), ...parts.filter(line =>
      Math.abs(line.top - idLine.top) <= width * 0.005 &&
      line.left >= idLine.right && line.right < width * 0.29 && /^\d+$/.test(line.text))
      .sort((a, b) => a.left - b.left).map(line => line.text)].join('');
    const nameLines = names.filter(line => line.top < idLine.top);
    const name = nameLines.map(line => line.text).join(' ');
    if (!name || id.length > 7) return;
    const needsId = !/^id/i.test(idLine.text) || id.length < 4 || /[SIOl]/.test(idLine.text.slice(2));
    const employeeId = needsId ? `partial:${id}:${normalizedName(name)}` : id;
    const left = Math.min(...nameLines.map(line => line.left)) - Math.round(width * 0.007);
    const topEdge = nameLines[0].top - Math.round(width * 0.008);
    const nameBox = { left, top: topEdge, width: Math.ceil(Math.max(...nameLines.map(line => line.right)) - left + width * 0.01),
      height: Math.floor(idLine.top - width * 0.006 - topEdge) };
    const nameRows = nameLines.map(line => ({
      text: line.text,
      box: { left, top: line.top - Math.round(width * 0.008),
        width: Math.min(Math.round(width * 0.22), Math.floor(width * 0.344) - left),
        height: Math.round(width * 0.031) },
    }));
    const idBox = needsId ? { left: Math.round(width * 0.161), top: idLine.top - Math.round(width * 0.007),
      width: Math.round(width * 0.12), height: Math.round(width * 0.032) } : undefined;
    employees.set(employeeId, { id: employeeId, name, nameBox, nameRows, idBox });
    category.hasDetails = true;
    const record = { categoryId: category.id, employeeId, actual, target, projected, sourceTop: top, completion };
    record.issues = recordIssues(record, category).filter(issue => issue !== 'Kiểm tra số OCR');
    if (completion !== null && actual !== null && target > 0 && Math.abs(actual / target * 100 - completion) > 0.75) {
      record.issues.push('Kiểm tra lũy kế hoặc target');
    }
    records.push(record);
  });
  return categories.size ? { metadata, categories: [...categories.values()], employees: [...employees.values()], records } : null;
}

async function refineMobileNames(scan, ocr, crop) {
  const numericOcr = ocr.eng || ocr;
  for (const category of scan.categories) {
    if (!category.actualBox) continue;
    const result = await numericOcr.recognize(await crop(category.actualBox, false), { tessedit_pageseg_mode: '7' });
    const value = parseNumber(result.data.text);
    if (value !== null) category.actual = value;
    delete category.actualBox;
  }
  const employees = scan.employees.filter(employee => employee.nameBox);
  if (!employees.length) return;
  const dedicatedVie = Boolean(ocr.vie);
  const textOcr = ocr.vie || ocr;
  if (!dedicatedVie) await ocr.reinitialize('vie');
  try {
    for (const employee of employees) {
      if (employee.idBox) {
        const result = await numericOcr.recognize(await crop(employee.idBox, 'id'), {
          tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789',
        });
        const id = result.data.text.trim().match(/^\d{4,7}$/)?.[0];
        if (id) {
          for (const record of scan.records) if (record.employeeId === employee.id) record.employeeId = id;
          employee.id = id;
        }
        delete employee.idBox;
      }
      const image = await crop(employee.nameBox, false);
      const result = await textOcr.recognize(image, { tessedit_pageseg_mode: '6' });
      const name = result.data.text.trim().replace(/\s+/g, ' ');
      const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase();
      if (normalize(name) === normalize(employee.name) && accentCount(name) >= accentCount(employee.name)) employee.name = name;
      if (employee.nameRows?.length > 1) {
        const pieces = [];
        for (const row of employee.nameRows) {
          const line = await textOcr.recognize(await crop(row.box, true), { tessedit_pageseg_mode: '7' });
          const text = line.data.text.trim().replace(/\s+/g, ' ');
          pieces.push(line.data.confidence >= 80 && normalize(text) === normalize(row.text) ? text : row.text);
        }
        const alternative = pieces.join(' ');
        if (alternative !== employee.name && normalize(alternative) === normalize(employee.name) && accentCount(alternative) >= accentCount(employee.name)) {
          employee.name = alternative;
          employee.reviewName = true;
        }
      }
      delete employee.nameBox;
      delete employee.nameRows;
    }
  } finally {
    if (!dedicatedVie) {
      await ocr.reinitialize(['vie', 'eng']);
      await ocr.setParameters?.({ tessedit_pageseg_mode: '11' });
    }
  }
}

function parseScreenshot(tsv, width, { allowInferred = true } = {}) {
  const lines = linesFromTsv(tsv);
  const mobile = parseMobileTable(lines, width);
  if (mobile) return mobile;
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
    if (/^[\p{L}\d.]+_[\p{L}\d.]+_|TGD_|Lach Tray|Lạch Tray|Lach Tr/i.test(line.text)) {
      const shopName = line.text.match(/\d+\s+(?:Lach|Lạch)\s+Tr\S*/i)?.[0] ||
        (/^[\p{L}\d.]+_[\p{L}\d.]+_/u.test(line.text) ? line.text.trim() : '');
      if (shopName && !metadata.shop.includes('-')) metadata.shop = metadata.shop ? `${metadata.shop} - ${shopName}` : shopName;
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
    if (allowInferred) ({ actual, target } = fixMissingDecimal(actual, target, projected, category));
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
      categories.set(category.id, previous ? {
        ...category,
        actual: category.actual ?? previous.actual,
        target: category.target ?? previous.target,
        projected: category.projected ?? previous.projected,
        shopActual: category.shopActual ?? previous.shopActual,
        shopTarget: category.shopActual != null ? category.shopTarget : previous.shopTarget,
        shopProjected: category.shopProjected ?? previous.shopProjected,
        unit: category.unit ?? previous.unit,
        hasDetails: previous.hasDetails || category.hasDetails,
      } : category);
    }
    for (const employee of scan.employees) {
      const previous = employees.get(employee.id);
      const accents = value => value.match(/[À-ỹĐđ]/g)?.length || 0;
      if (!previous || accents(employee.name) > accents(previous.name)) employees.set(employee.id, employee);
    }
  }
  const aliases = new Map();
  for (const employee of employees.values()) {
    const fragment = employee.id.startsWith('partial:') ? employee.id.split(':')[1] : employee.id;
    if (!fragment) continue;
    const matches = [...employees.values()].filter(candidate => /^\d{4,7}$/.test(candidate.id) &&
      candidate.id.length > fragment.length && normalizedName(candidate.name) === normalizedName(employee.name) &&
      (candidate.id.startsWith(fragment) || (employee.id.startsWith('partial:') && candidate.id.endsWith(fragment))));
    if (matches.length === 1) aliases.set(employee.id, matches[0].id);
  }
  for (const scan of scans) {
    for (const record of scan.records) {
      const employeeId = aliases.get(record.employeeId) || record.employeeId;
      if (employeeId.startsWith('partial:')) continue;
      const key = `${record.categoryId}:${employeeId}`;
      const previous = records.get(key);
      const quality = item => ['actual', 'target', 'projected'].filter(field => item[field] !== null).length - item.issues.length;
      if (!previous || quality(record) >= quality(previous)) records.set(key, { ...record, employeeId });
    }
  }
  result.categories = [...categories.values()];
  result.employees = [...employees.values()].filter(employee => !aliases.has(employee.id) && !employee.id.startsWith('partial:'));
  result.records = [...records.values()];
  return result;
}

function editDistance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i++) {
    const next = [i + 1];
    for (let j = 0; j < b.length; j++) {
      next.push(Math.min(next[j] + 1, row[j + 1] + 1, row[j] + Number(a[i] !== b[j])));
    }
    row = next;
  }
  return row[b.length];
}

function matchCategoryName(rawLabel, candidates = []) {
  const raw = String(rawLabel || '').trim();
  if (!raw || !candidates.length) return raw;
  const compact = value => normalizedName(value).replace(/[^a-z0-9]/g, '');
  const clean = value => normalizedName(value).replace(/[.\u2026]+$/, '').trim();
  const unique = [];
  const seen = new Set();
  for (const item of candidates) {
    const name = String(item || '').trim();
    const key = clean(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push({ name, clean: key, comp: compact(key) });
  }
  const tryMatch = text => {
    const sClean = clean(text);
    const sComp = compact(sClean);
    if (!sComp) return null;
    const exact = unique.find(c => c.clean === sClean || c.comp === sComp);
    if (exact) return exact.name;
    // Prefix match (~15 raw chars or >=11 compact alphanumeric chars) for truncated long categories.
    const prefixMatches = unique.filter(c => {
      if (sClean.length >= 12 && c.clean.startsWith(sClean)) return true;
      if (sComp.length >= 10 && c.comp.startsWith(sComp)) return true;
      if (sClean.length >= 15 && c.clean.length >= 15 && c.clean.slice(0, 15) === sClean.slice(0, 15)) return true;
      if (sComp.length >= 12 && c.comp.length >= 12 && c.comp.slice(0, 12) === sComp.slice(0, 12)) return true;
      if (c.comp.length >= 10 && sComp.startsWith(c.comp) && sComp.length - c.comp.length <= 2) return true;
      return false;
    });
    if (prefixMatches.length === 1) return prefixMatches[0].name;
    if (sComp.length >= 10) {
      const len = Math.min(15, sComp.length);
      const maxDist = len >= 12 ? 2 : 1;
      const scored = unique
        .filter(c => c.comp.length >= len)
        .map(c => ({ name: c.name, dist: editDistance(sComp.slice(0, len), c.comp.slice(0, len)) }))
        .filter(item => item.dist <= maxDist)
        .sort((a, b) => a.dist - b.dist);
      if (scored.length === 1 || (scored.length > 1 && scored[0].dist < scored[1].dist)) {
        return scored[0].name;
      }
    }
    return null;
  };
  const direct = tryMatch(raw);
  if (direct) return direct;
  const cleaned = cleanMobileHeading(raw);
  if (cleaned && cleaned !== raw) {
    const byCleaned = tryMatch(cleaned);
    if (byCleaned) return byCleaned;
  }
  // Try stripping a stray 1-2 char leading OCR icon token (e.g. "4 Điện thoại Oppo", "Ww TiviTCL", "k Máy lọc nước")
  // or stray trailing DT/SL token ONLY if it cleanly matches a known candidate.
  const variants = new Set();
  const base = cleaned || raw;
  const noTrail = base
    .replace(/(?<=[\p{Ll}])(?:DT|SL)\s*$/u, '')
    .replace(/\s+(?:DT|ĐT|SL|D7|Dr|D1|BT|QT|0T|[A-Za-z])\s*$/i, '').trim();
  if (noTrail && noTrail !== base) variants.add(noTrail);
  const noLead = base.replace(/^[^\s]{1,2}\s+(?=[\p{L}])/u, '').trim();
  if (noLead && noLead !== base) variants.add(noLead);
  const noBoth = noLead
    .replace(/(?<=[\p{Ll}])(?:DT|SL)\s*$/u, '')
    .replace(/\s+(?:DT|ĐT|SL|D7|Dr|D1|BT|QT|0T|[A-Za-z])\s*$/i, '').trim();
  if (noBoth && noBoth !== noLead) variants.add(noBoth);
  for (const variant of variants) {
    const matched = tryMatch(variant);
    if (matched) return matched;
  }
  return cleaned || raw;
}

module.exports = { linesFromTsv, parseScreenshot, parseExportedCompetition, mergeScans, cleanCategory, cleanMobileHeading, matchCategoryName, parseNumber, parsePercent, recordIssues, refineMobileNames, chooseBestName, accentCount, lineBox, attachEvidence };
