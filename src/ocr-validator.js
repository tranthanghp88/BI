const percentFields = new Set(['projected','completion','shopProjected','installmentRate','attachment','rate','forecastRate','installment','ssg','growth3m','conversion','profit','ebill']);
const currencies = new Set(['actual','target','revenue','deferred','loan','forecast','shopActual','shopTarget']);
const fields = { id:'Mã NV', name:'Tên NV / ngành hàng', actual:'Thực hiện', target:'Target', projected:'% dự kiến',
  completion:'% hoàn thành', shopActual:'Thực hiện siêu thị', shopTarget:'Target siêu thị', shopProjected:'% dự kiến siêu thị',
  revenue:'Doanh thu QĐ', deferred:'DT trả chậm', installmentRate:'% trả chậm', attachment:'% bán kèm',
  bill:'Lượt bill', rate:'% hoàn thành ngày', forecast:'Doanh thu dự kiến', forecastRate:'% dự kiến', loan:'DT khoản vay',
  installment:'% trả chậm', ssg:'SSG', growth3m:'TT vs TB 3 tháng', conversion:'TLPVTC', profit:'% HT LNQĐ', ebill:'% E-bill' };

function fieldType(key) {
  if (key === 'date') return 'date';
  if (percentFields.has(key)) return 'percent';
  if (currencies.has(key) || key === 'bill') return 'number';
  return key === 'id' ? 'id' : 'text';
}

function parseObserved(text, type) {
  const source = String(text ?? '').trim();
  if (type === 'date') {
    const parts = source.match(/(?:^|\s)(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
    if (!parts) return null;
    const [, day, month, year] = parts.map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
      ? [String(day).padStart(2,'0'), String(month).padStart(2,'0'), year].join('/') : null;
  }
  if (type === 'id') return /^[A-Z0-9][A-Z0-9_-]{2,19}$/i.test(source) ? source : null;
  if (type === 'text') return /\p{L}/u.test(source) && source.length <= 160 ? source : null;
  const value = source.replace(/\s*(?:%|tr)\s*$/iu, '').replace(/^[−–—]/, '-').trim();
  if (!/^[+-]?\d[\d.,]*$/.test(value)) return null;
  if (/^[+-]?\d+(?:\.\d+)?$/.test(value)) return Number(value);
  if (/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(value)) return Number(value.replaceAll(',', ''));
  if (/^[+-]?\d{1,3}(?:\.\d{3})+,\d+$/.test(value)) return Number(value.replaceAll('.', '').replace(',', '.'));
  if (/^[+-]?\d+,\d{1,2}$/.test(value)) return Number(value.replace(',', '.'));
  return null;
}

function validateRow(row) {
  const issues = new Map();
  const fail = (keys, message) => keys.forEach(key => issues.set(key, message));
  const { actual, target, completion } = row;
  if (Number.isFinite(target) && target < 0) fail(['target'], 'Target âm');
  if (Number.isFinite(row.bill) && (!Number.isInteger(row.bill) || row.bill < 0)) fail(['bill'], 'Số bill không hợp lệ');
  if (Number.isFinite(row.installmentRate) && (row.installmentRate < 0 || row.installmentRate > 100)) fail(['installmentRate'], 'Tỷ trọng ngoài 0–100%');
  if ([actual, target, completion].every(Number.isFinite) && target > 0) {
    const expected = actual / target * 100;
    const rounding = 0.51 + 0.005 / target * (100 + Math.abs(expected));
    if (Math.abs(expected - completion) > Math.max(0.15, rounding)) {
      fail(['actual','target','completion'], 'Thực hiện, target và % hoàn thành chưa khớp');
    }
  }
  return issues;
}

function classify(cell, thresholds) {
  if (!cell.valid || cell.value === null || cell.error) return 'error';
  if (cell.conflict || cell.confidence === null || cell.confidence < thresholds.accept) return 'review';
  return 'ok';
}

function safeThresholds(input = {}) {
  const accept = Number(input.accept ?? 95), retry = Number(input.retry ?? 85);
  return Number.isFinite(accept) && Number.isFinite(retry) && retry >= 0 && accept <= 100 && retry <= accept
    ? { accept, retry } : { accept: 95, retry: 85 };
}

module.exports = { fields, fieldType, parseObserved, validateRow, classify, safeThresholds };
