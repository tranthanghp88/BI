const { linesFromTsv, parseScreenshot, parseNumber, parsePercent, refineMobileNames } = require('./parser');
const { parseRevenueCards, parseRealtimeCards, readRealtimeCategories } = require('./revenue-ocr');

const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[đð]/g, 'd').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

function employeeProfile(lines, width) {
  const id = lines.find(line => /^\d{4,7}\s*[-·]\s*BP\b/i.test(line.text));
  const name = id && lines.filter(line => line.top < id.top && line.top > id.top - width * 0.055 &&
    Math.abs(line.left - id.left) < width * 0.035 && /\p{L}/u.test(line.text)).at(-1);
  if (!id || !name) return null;
  const find = (x, key, parse) => {
    const heading = lines.find(line => line.left / width >= x && line.left / width < x + 0.25 &&
      line.top / width > 0.33 && line.top / width < 0.57 && normalize(line.text) === key);
    if (!heading) return null;
    return lines.filter(line => line.left >= heading.left - 8 && line.right < heading.left + width * 0.295 &&
      line.top > heading.top && line.top < heading.top + width * 0.045).map(line => parse(line.text)).find(Number.isFinite) ?? null;
  };
  return { id: id.text.match(/^\d+/)[0], name: name.text,
    revenue: find(0, 'doanh thu qd', text => parseNumber(text.replace(/\s*tr$/i, ''))),
    projected: find(0.35, 'target', parsePercent),
    bill: find(0.65, 'so luot bill ban hang', parseNumber),
    attachment: find(0.65, 'ban kem', parsePercent),
  };
}

function employeeRows(lines, width) {
  const installment = lines.find(line => normalize(line.text).includes('ty trong tra cham') && line.left > width * 0.35);
  if (installment) {
    return lines.filter(line => line.top > installment.top + width * 0.095 && line.left > width * 0.50 &&
      line.right <= width * 0.79 && Number.isFinite(parsePercent(line.text))).flatMap(rate => {
      const names = lines.filter(line => line.left < width * 0.13 && line.right <= width * 0.43 &&
        Math.abs(line.top - rate.top) < width * 0.025 && /\p{L}/u.test(line.text));
      return names.length === 1 ? [{ name: names[0].text, installmentRate: parsePercent(rate.text) }] : [];
    });
  }
  const heading = lines.find(line => normalize(line.text).includes('nhan vien') && line.left < width * 0.20 &&
    lines.some(other => normalize(other.text) === 'gop' && Math.abs(other.top - line.top) < width * 0.085));
  if (!heading) return null;
  const ids = lines.filter(line => line.top > heading.top && line.left < width * 0.26 && /^i?d\s*:\s*\d{4,7}$/i.test(line.text));
  return ids.map((id, index) => {
    const start = Math.max(ids[index - 1]?.top ?? heading.top, id.top - width * 0.11);
    const nearby = lines.filter(line => line.top > start && line.top < id.top);
    const name = nearby.filter(line => line.left > width * 0.06 && line.right < width * 0.302 && /\p{L}/u.test(line.text))
      .map(line => line.text).join(' ');
    const deferred = nearby.filter(line => line.left > width * 0.745 && line.right < width * 0.87)
      .map(line => parseNumber(line.text)).find(Number.isFinite) ?? null;
    return { id: id.text.replace(/\D/g, ''), name, deferred };
  }).filter(row => row.name);
}

async function readOverviewImage(ocr, { image, width, height, crop, refineCrop }) {
  const result = await ocr.recognize(image, {}, { tsv: true, text: true });
  const lines = linesFromTsv(result.data.tsv);
  const text = normalize(result.data.text);
  if (text.includes('so luot bill ban hang') && text.includes('nang suat')) {
    const employee = employeeProfile(lines, width);
    if (!employee) throw new Error('Không đọc được mã hoặc tên trên ảnh hồ sơ nhân viên.');
    const mt = lines.find(line => /^MT\s*\d/i.test(line.text) && line.top > width * 0.35 && line.top < width * 0.55);
    if (mt) {
      const left = Math.max(0, mt.left - 6);
      const top = Math.max(0, mt.top - 6);
      const box = { left, top, width: Math.min(width - left, mt.right - left + 12), height: Math.min(height - top, Math.round(width * 0.027)) };
      const { data } = await ocr.recognize(await crop(box, 3), { tessedit_pageseg_mode: '7' });
      const value = data.text.match(/\bMT\s*([\d.]+)\s*tr\b/i)?.[1];
      if (value && (/\./.test(value) || value === '0')) employee.target = parseNumber(value);
      else {
        const original = mt.text.match(/\bMT\s*(\d+\.\d+)\s*tr\b/i)?.[1];
        if (original) employee.target = parseNumber(original);
      }
    }
    return { kind: 'people', rows: [employee] };
  }
  const staff = employeeRows(lines, width);
  if (staff?.length) return { kind: 'people', rows: staff };
  if (lines.some(line => normalize(line.text) === 'chuong trinh')) {
    if (/target\s+ngay/.test(text) || lines.some(line => normalize(line.text) === 'ngay' && line.left > width * 0.55 && line.left < width * 0.72)) {
      const categoryData = await readRealtimeCategories(ocr, result.data.tsv, width, height, box => crop(box, 3), true);
      return { kind: 'categories', ...categoryData };
    }
    const detail = parseScreenshot(result.data.tsv, width);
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
    return { kind: realtime ? 'realtime' : 'store', ...(realtime ? parseRealtimeCards(...columns) : parseRevenueCards(...columns)) };
  }
  throw new Error('Chưa nhận diện được mẫu ảnh nguồn.');
}

module.exports = { readOverviewImage };
