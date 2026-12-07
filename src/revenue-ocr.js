const fields = {
  actual: ['left', /\bdt quy doi\s*$/],
  forecast: ['left', /\bdt du kien/],
  growth3m: ['left', /tt\s*vs\s*tb\s*3/],
  conversion: ['left', /tlpvtc/],
  profit: ['left', /ht\s*lnq[dđ]/],
  loan: ['right', /dt quy doi.*vay/],
  forecastRate: ['right', /ht target dt/],
  ssg: ['right', /\bssg\b/],
  installment: ['right', /ty trong tr/],
  ebill: ['right', /ty\s*le\s*e\s*bill/],
};

function parseRevenueCards(left, right) {
  const normalize = text => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
  const columns = { left: left.split(/\r?\n/), right: right.split(/\r?\n/) };
  const values = {};
  for (const [key, [side, label]] of Object.entries(fields)) {
    const lines = columns[side];
    const index = lines.findIndex(line => label.test(normalize(line).trim()));
    if (index < 0) continue;
    const next = lines.slice(index + 1).find(line => line.trim())?.trim();
    if (/^[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?\s*%?$/.test(next || '')) {
      const percent = !['actual', 'forecast', 'loan'].includes(key);
      if (percent === next.endsWith('%')) values[key] = Number(next.replace(/[,\s%]/g, ''));
    }
  }
  const target = normalize(right).match(/\bdu kien\s*[-·:]?\s*target\s+([\d,]+(?:\.\d+)?)/);
  if (target) values.target = Number(target[1].replaceAll(',', ''));
  const progress = normalize(left).match(/quy\s*th[oa]i\s*gian\s*:\s*(\d{1,2})\s*\/\s*(\d{2})/);
  if (progress && +progress[1] <= +progress[2] && +progress[2] >= 28 && +progress[2] <= 31) {
    values.progress = `${progress[1]}/${progress[2]}`;
  }
  return { values, companyScope: /toan\s*cong\s*ty/.test(normalize(left)) };
}

module.exports = { parseRevenueCards };
