const ExcelJS = require('exceljs');

const SHEET1_NAME = '1. Tổng hợp ST';
const SHEET2_NAME = '2. Nhân viên theo ngày';
const SHEET3_NAME = '3. Ngành hàng theo ngày';
const SHEET4_NAME = '4. NH của NV theo ngày';

const FONT_NAME = 'Calibri';
const NUM_FMT_INT = '#,##0';
const NUM_FMT_SIGNED_INT = '+#,##0;-#,##0;0';

function colLetter(n) {
  let s = '';
  let x = n;
  while (x > 0) {
    const rem = (x - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    x = Math.floor((x - 1) / 26);
  }
  return s;
}

function normalizeName(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function numOrNull(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function roundInt(value) {
  return Number.isFinite(value) ? Math.round(value) : null;
}

function round2(value) {
  return Number.isFinite(value) ? Number(value.toFixed(2)) : null;
}

function formulaCell(formula, result) {
  if (typeof result === 'number' && Number.isFinite(result)) return { formula, result };
  if (typeof result === 'string' || typeof result === 'boolean') return { formula, result };
  return { formula };
}

function parseIsoDate(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function shortDateLabel(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}` : String(iso || '');
}

function fullDateLabel(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso || '');
}

function vietnameseDow(iso) {
  const d = parseIsoDate(iso);
  if (!d) return '';
  return ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][d.getUTCDay()];
}

function shortEmployeeLabels(employees) {
  const lastCounts = new Map();
  for (const emp of employees) {
    const parts = String(emp.name || '').trim().split(/\s+/).filter(Boolean);
    const last = parts.at(-1)?.toLowerCase() || '';
    if (last) lastCounts.set(last, (lastCounts.get(last) || 0) + 1);
  }
  return employees.map(emp => {
    const parts = String(emp.name || '').trim().split(/\s+/).filter(Boolean);
    const last = parts.at(-1) || '';
    const short = !parts.length
      ? ''
      : (lastCounts.get(last.toLowerCase()) > 1 && parts.length >= 2 ? parts.slice(-2).join(' ') : last);
    const label = [emp.id, short].filter(Boolean).join(' ');
    return { ...emp, short, label };
  });
}

function styleCell(cell, {
  fill,
  color = '182230',
  size = 10.5,
  bold = false,
  italic = false,
  align = 'center',
  wrap = false,
  border = true,
  leftBorderMedium = false,
  rightBorderMedium = false,
} = {}) {
  cell.font = { name: FONT_NAME, size, bold, italic, color: { argb: `FF${color}` } };
  cell.alignment = { horizontal: align, vertical: 'middle', wrapText: wrap };
  if (fill) {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${fill}` } };
  }
  if (border) {
    const thin = { style: 'thin', color: { argb: 'FFD0DAE6' } };
    const med = { style: 'medium', color: { argb: 'FF1F4E8C' } };
    cell.border = {
      top: thin,
      bottom: thin,
      left: leftBorderMedium ? med : thin,
      right: rightBorderMedium ? med : thin,
    };
  }
}

function addPercentCF(sheet, ref) {
  const first = ref.split(':')[0];
  sheet.addConditionalFormatting({
    ref,
    rules: [
      {
        type: 'expression',
        formulae: [`AND(ISNUMBER(${first}),${first}>=1)`],
        style: {
          font: { bold: true, color: { argb: 'FF08783F' } },
          fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEAF7EF' }, bgColor: { argb: 'FFEAF7EF' } },
        },
      },
      {
        type: 'expression',
        formulae: [`AND(ISNUMBER(${first}),${first}<1)`],
        style: {
          font: { bold: true, color: { argb: 'FFBD2130' } },
          fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFDEBEC' }, bgColor: { argb: 'FFFDEBEC' } },
        },
      },
    ],
  });
}

function addSignCF(sheet, ref) {
  const first = ref.split(':')[0];
  sheet.addConditionalFormatting({
    ref,
    rules: [
      {
        type: 'expression',
        formulae: [`AND(ISNUMBER(${first}),${first}>=0)`],
        style: { font: { bold: true, color: { argb: 'FF08783F' } } },
      },
      {
        type: 'expression',
        formulae: [`AND(ISNUMBER(${first}),${first}<0)`],
        style: { font: { bold: true, color: { argb: 'FFBD2130' } } },
      },
    ],
  });
}

function addDoneTextCF(sheet, ref) {
  const first = ref.split(':')[0];
  sheet.addConditionalFormatting({
    ref,
    rules: [
      {
        type: 'expression',
        formulae: [`${first}="Đã về số"`],
        style: {
          font: { bold: true, color: { argb: 'FF08783F' } },
          fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEAF7EF' }, bgColor: { argb: 'FFEAF7EF' } },
        },
      },
    ],
  });
}

function buildEmployeeList(days, roster = [], filterByRoster = false) {
  const map = new Map();
  const order = [];
  const add = (id, name, target) => {
    const cleanId = String(id || '').trim();
    if (!cleanId || /^online$/i.test(cleanId)) return;
    const key = cleanId.toLowerCase();
    const existing = map.get(key);
    if (!existing) {
      const entry = { id: cleanId, key, name: String(name || '').trim(), target: numOrNull(target) };
      map.set(key, entry);
      order.push(entry);
    } else {
      if (name && !existing.name) existing.name = String(name).trim();
      if (numOrNull(target) !== null) existing.target = numOrNull(target);
    }
  };
  for (const r of roster || []) add(r.id, r.name, r.target);
  if (filterByRoster && order.length) return shortEmployeeLabels(order);
  for (const day of days) {
    for (const p of day.people || []) add(p.id, p.name, p.target);
    for (const d of day.detail || []) {
      if (d.basis === 'monthly' || !d.basis) add(d.id, '', null);
    }
  }
  return shortEmployeeLabels(order);
}

function buildCategoryList(days, rosterCategories = [], filterByRoster = false) {
  const map = new Map();
  const order = [];
  const add = (name, shopTarget, personalTarget, byPerson) => {
    const clean = String(name || '').trim();
    if (!clean) return;
    const key = normalizeName(clean);
    if (!key) return;
    const existing = map.get(key);
    if (!existing) {
      const entry = {
        name: clean,
        key,
        shopTarget: numOrNull(shopTarget),
        personalTarget: numOrNull(personalTarget),
        byPerson: byPerson && typeof byPerson === 'object' ? { ...byPerson } : {},
      };
      map.set(key, entry);
      order.push(entry);
    } else {
      if (numOrNull(shopTarget) !== null) existing.shopTarget = numOrNull(shopTarget);
      if (numOrNull(personalTarget) !== null) existing.personalTarget = numOrNull(personalTarget);
      if (byPerson && typeof byPerson === 'object') Object.assign(existing.byPerson, byPerson);
    }
  };
  for (const c of rosterCategories || []) add(c.name, c.shopTarget, c.personalTarget, c.byPerson);
  if (filterByRoster && order.length) return order;
  for (const day of days) {
    for (const c of day.monthlyCategories || []) add(c.name, c.target, null, null);
    for (const d of day.detail || []) {
      if (d.basis === 'monthly' || !d.basis) add(d.name, null, null, null);
    }
  }
  return order;
}

function lookupByPerson(byPerson, empId) {
  if (!byPerson || !empId) return null;
  const target = String(empId).trim().toLowerCase();
  for (const [k, v] of Object.entries(byPerson)) {
    if (k.trim().toLowerCase() === target && numOrNull(v) !== null) return v;
  }
  return null;
}

function prevIsoDate(iso) {
  const d = parseIsoDate(iso);
  if (!d) return '';
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function cumulativeMonthOf(iso) {
  return prevIsoDate(iso).slice(0, 7);
}

function fallbackMonthFactor(isoDate) {
  const salesIso = prevIsoDate(isoDate);
  const m = salesIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return 1;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const salesDay = Number(m[3]);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return salesDay > 0 ? daysInMonth / salesDay : 1;
}

async function createDailySummaryWorkbook({
  shop,
  month,
  targetMonth = null,
  days = [],
  roster = [],
  rosterCategories = [],
  rosterEnabled = false,
}) {
  if (!Array.isArray(days) || !days.length) {
    throw new Error('Chưa có dữ liệu ngày nào trong tháng để tổng hợp.');
  }
  const sortedDays = [...days]
    .filter(d => d && /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || '')))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!sortedDays.length) {
    throw new Error('Không tìm thấy ngày chốt số hợp lệ.');
  }

  const ym = /^\d{4}-\d{2}$/.test(String(month || '')) ? month : cumulativeMonthOf(sortedDays[sortedDays.length - 1].date);
  const monthLabel = `${ym.slice(5, 7)}/${ym.slice(0, 4)}`;
  const shopName = String(shop || 'Siêu thị').trim();

  const lastDay = sortedDays[sortedDays.length - 1];
  const resolvedTargetMonth = numOrNull(targetMonth)
    ?? numOrNull(lastDay.store?.target)
    ?? [...sortedDays].reverse().map(d => numOrNull(d.store?.target)).find(v => v !== null)
    ?? null;

  const lastActual = numOrNull(lastDay.store?.actual);
  const lastForecast = numOrNull(lastDay.store?.forecast);
  const fallbackFactor = Number(fallbackMonthFactor(lastDay.date).toFixed(4));
  const resolvedFactor = (lastActual && lastActual > 0 && lastForecast && lastForecast > 0)
    ? lastForecast / lastActual
    : fallbackFactor;

  const filterPeople = Boolean(rosterEnabled) && Array.isArray(roster) && roster.length > 0;
  const filterCats = Boolean(rosterEnabled) && Array.isArray(rosterCategories) && rosterCategories.length > 0;
  const employees = buildEmployeeList(sortedDays, roster, filterPeople);
  const categories = buildCategoryList(sortedDays, rosterCategories, filterCats);

  const workbook = new ExcelJS.Workbook();
  workbook.calcProperties.fullCalcOnLoad = true;

  // =========================================================================
  // SHEET 1: 1. Tổng hợp ST
  // =========================================================================
  const s1 = workbook.addWorksheet(SHEET1_NAME, {
    views: [{ state: 'frozen', xSplit: 2, ySplit: 4 }],
  });

  const dataStart1 = 5;
  const dataEnd1 = dataStart1 + sortedDays.length - 1;
  const totRow1 = dataEnd1 + 1;
  const factorExpr = `IF(AND('${SHEET1_NAME}'!$G$${dataEnd1}>0,'${SHEET1_NAME}'!$J$${dataEnd1}>0),'${SHEET1_NAME}'!$J$${dataEnd1}/'${SHEET1_NAME}'!$G$${dataEnd1},${fallbackFactor})`;

  s1.mergeCells('A1:N1');
  s1.getCell('A1').value = `BẢNG TỔNG HỢP CHỈ SỐ SIÊU THỊ THEO NGÀY — THÁNG ${monthLabel} · ${shopName}`;
  styleCell(s1.getCell('A1'), { fill: '083A8D', color: 'FFFFFF', size: 14, bold: true, align: 'left', border: false });
  s1.getRow(1).height = 30;

  s1.mergeCells('A2:B2');
  s1.getCell('A2').value = 'Target tháng (triệu):';
  styleCell(s1.getCell('A2'), { fill: 'EDF5FF', color: '173C6B', size: 10.5, bold: true, align: 'right' });
  s1.getCell('C2').value = roundInt(resolvedTargetMonth);
  s1.getCell('C2').numFmt = NUM_FMT_INT;
  styleCell(s1.getCell('C2'), { fill: 'FFF9DB', color: '083A8D', size: 11.5, bold: true, align: 'right' });
  s1.getRow(2).height = 24;

  s1.mergeCells('A3:A4');
  s1.mergeCells('B3:B4');
  s1.mergeCells('C3:F3');
  s1.mergeCells('G3:N3');
  s1.getCell('A3').value = 'Ngày';
  s1.getCell('B3').value = 'Thứ';
  s1.getCell('C3').value = 'PHÁT SINH TRONG NGÀY';
  s1.getCell('G3').value = 'CHỈ SỐ LŨY KẾ SIÊU THỊ TẠI NGÀY CHỐT';
  for (const addr of ['A3', 'B3', 'A4', 'B4']) {
    styleCell(s1.getCell(addr), { fill: '083A8D', color: 'FFFFFF', size: 10.5, bold: true });
  }
  for (let c = 3; c <= 6; c++) styleCell(s1.getCell(3, c), { fill: '136F4A', color: 'FFFFFF', size: 10.5, bold: true, leftBorderMedium: c === 3 });
  for (let c = 7; c <= 14; c++) styleCell(s1.getCell(3, c), { fill: '1D4E89', color: 'FFFFFF', size: 10.5, bold: true, leftBorderMedium: c === 7 });
  s1.getRow(3).height = 24;

  const s1SubHeaders = [
    '', '',
    'Target ngày', 'DT ngày', 'Chênh lệch', '% HT ngày',
    'DT QĐ lũy kế', 'Trả chậm Ngày', 'DT Trả chậm LK', 'DT dự kiến', '% HT dự kiến', 'SSG lũy kế', '% Trả chậm', 'NH đạt',
  ];
  for (let c = 3; c <= 14; c++) {
    s1.getCell(4, c).value = s1SubHeaders[c - 1];
    styleCell(s1.getCell(4, c), { fill: 'FFDF69', color: '172232', size: 10, bold: true, wrap: true, leftBorderMedium: c === 3 || c === 7 });
  }
  s1.getRow(4).height = 26;

  let sumTargetActive = 0;
  let sumDailyRev = 0;
  let sumDailyLoan = 0;

  sortedDays.forEach((d, idx) => {
    const r = dataStart1 + idx;
    const prev = idx > 0 ? sortedDays[idx - 1] : null;
    const isFirstSalesDayOfMonth = d.date.endsWith('-02');
    const rowFill = idx % 2 === 0 ? 'FFFFFF' : 'F3F7FC';
    const dow = vietnameseDow(d.date);
    const isWeekend = dow === 'T7' || dow === 'CN';

    const curAct = numOrNull(d.store?.actual);
    const prevAct = prev ? numOrNull(prev.store?.actual) : null;
    const dailyRev = idx === 0
      ? (isFirstSalesDayOfMonth ? curAct : null)
      : (curAct !== null && prevAct !== null ? round2(curAct - prevAct) : null);

    const curLoan = numOrNull(d.store?.loan);
    const prevLoan = prev ? numOrNull(prev.store?.loan) : null;
    const dailyLoan = idx === 0
      ? (isFirstSalesDayOfMonth ? curLoan : null)
      : (curLoan !== null && prevLoan !== null ? round2(curLoan - prevLoan) : null);

    const dayTarget = roundInt(numOrNull(d.dayTarget));
    const diffDay = dailyRev !== null && dayTarget !== null ? round2(dailyRev - dayTarget) : null;
    const dayPct = dailyRev !== null && dayTarget && dayTarget > 0 ? dailyRev / dayTarget : null;
    const forecast = numOrNull(d.store?.forecast);
    const fcRate = forecast !== null && resolvedTargetMonth && resolvedTargetMonth > 0
      ? forecast / resolvedTargetMonth
      : (numOrNull(d.store?.forecastRate) !== null ? d.store.forecastRate / 100 : null);
    const ssg = numOrNull(d.store?.ssg) !== null ? d.store.ssg / 100 : null;
    const inst = numOrNull(d.store?.installment) !== null ? d.store.installment / 100 : null;

    if (dailyRev !== null) {
      sumDailyRev += dailyRev;
      if (dayTarget !== null) sumTargetActive += dayTarget;
    }
    if (dailyLoan !== null) sumDailyLoan += dailyLoan;

    const trackedCats = categories.length
      ? new Set(categories.map(c => c.key))
      : new Set((d.monthlyCategories || []).map(c => normalizeName(c.name)).filter(Boolean));
    const dayCats = (d.monthlyCategories || []).filter(c => trackedCats.has(normalizeName(c.name)));
    const catPass = dayCats.filter(c => numOrNull(c.projected) !== null && c.projected >= 100).length;
    const catTotal = trackedCats.size || dayCats.length;
    const nhText = catTotal > 0 ? `${catPass} / ${catTotal}` : null;
    const nhRatio = catTotal > 0 ? catPass / catTotal : null;

    const row = s1.getRow(r);
    row.height = 22;

    row.getCell(1).value = parseIsoDate(d.date);
    row.getCell(1).numFmt = 'dd/mm/yyyy';
    styleCell(row.getCell(1), { fill: rowFill, bold: true, align: 'center' });

    row.getCell(2).value = { formula: `CHOOSE(WEEKDAY(A${r},2),"T2","T3","T4","T5","T6","T7","CN")`, result: dow };
    styleCell(row.getCell(2), { fill: rowFill, color: isWeekend ? '083A8D' : '475569', bold: isWeekend, align: 'center' });

    row.getCell(3).value = dayTarget;
    row.getCell(3).numFmt = NUM_FMT_INT;
    styleCell(row.getCell(3), { fill: rowFill, align: 'right', leftBorderMedium: true });

    if (idx === 0) {
      row.getCell(4).value = isFirstSalesDayOfMonth
        ? formulaCell(`IF(G${r}="","",G${r})`, dailyRev)
        : null;
    } else {
      row.getCell(4).value = formulaCell(
        `IF(OR(G${r}="",G${r - 1}=""),"",G${r}-G${r - 1})`,
        dailyRev,
      );
    }
    row.getCell(4).numFmt = NUM_FMT_INT;
    styleCell(row.getCell(4), { fill: rowFill, bold: true, align: 'right' });

    row.getCell(5).value = formulaCell(
      `IF(OR(D${r}="",C${r}=""),"",D${r}-C${r})`,
      diffDay,
    );
    row.getCell(5).numFmt = NUM_FMT_SIGNED_INT;
    styleCell(row.getCell(5), { fill: rowFill, align: 'right' });

    row.getCell(6).value = formulaCell(
      `IF(AND(C${r}>0,D${r}<>""),D${r}/C${r},"")`,
      dayPct,
    );
    row.getCell(6).numFmt = '0.0%';
    styleCell(row.getCell(6), { fill: rowFill, bold: true, align: 'right' });

    row.getCell(7).value = curAct;
    row.getCell(7).numFmt = NUM_FMT_INT;
    styleCell(row.getCell(7), { fill: rowFill, bold: true, align: 'right', leftBorderMedium: true });

    if (idx === 0) {
      row.getCell(8).value = isFirstSalesDayOfMonth
        ? formulaCell(`IF(I${r}="","",I${r})`, dailyLoan)
        : null;
    } else {
      row.getCell(8).value = formulaCell(
        `IF(OR(I${r}="",I${r - 1}=""),"",I${r}-I${r - 1})`,
        dailyLoan,
      );
    }
    row.getCell(8).numFmt = NUM_FMT_INT;
    styleCell(row.getCell(8), { fill: rowFill, align: 'right' });

    row.getCell(9).value = curLoan;
    row.getCell(9).numFmt = NUM_FMT_INT;
    styleCell(row.getCell(9), { fill: rowFill, align: 'right' });

    row.getCell(10).value = forecast;
    row.getCell(10).numFmt = NUM_FMT_INT;
    styleCell(row.getCell(10), { fill: rowFill, align: 'right' });

    row.getCell(11).value = formulaCell(
      `IF(AND($C$2>0,J${r}<>""),J${r}/$C$2,"")`,
      fcRate,
    );
    row.getCell(11).numFmt = '0.0%';
    styleCell(row.getCell(11), { fill: rowFill, bold: true, align: 'right' });

    row.getCell(12).value = ssg;
    row.getCell(12).numFmt = '+0.0%;-0.0%;0.0%';
    styleCell(row.getCell(12), { fill: rowFill, align: 'right' });

    row.getCell(13).value = inst;
    row.getCell(13).numFmt = '0.0%';
    styleCell(row.getCell(13), { fill: rowFill, align: 'right' });

    row.getCell(14).value = nhText;
    styleCell(row.getCell(14), {
      fill: rowFill,
      color: nhRatio === null ? '182230' : (nhRatio >= 0.5 ? '08783F' : 'BD2130'),
      bold: nhRatio !== null,
      align: 'center',
    });
  });

  // Sheet 1 Total / Latest row
  s1.mergeCells(`A${totRow1}:B${totRow1}`);
  const tRow1 = s1.getRow(totRow1);
  tRow1.height = 26;
  tRow1.getCell(1).value = 'TỔNG / MỚI NHẤT';
  styleCell(tRow1.getCell(1), { fill: 'DCE8F8', color: '083A8D', bold: true, align: 'center' });
  styleCell(tRow1.getCell(2), { fill: 'DCE8F8', color: '083A8D', bold: true, align: 'center' });

  tRow1.getCell(3).value = formulaCell(
    `SUMIF(D${dataStart1}:D${dataEnd1},"<>",C${dataStart1}:C${dataEnd1})`,
    roundInt(sumTargetActive),
  );
  tRow1.getCell(3).numFmt = NUM_FMT_INT;
  styleCell(tRow1.getCell(3), { fill: 'DCE8F8', color: '083A8D', bold: true, align: 'right', leftBorderMedium: true });

  tRow1.getCell(4).value = formulaCell(`SUM(D${dataStart1}:D${dataEnd1})`, round2(sumDailyRev));
  tRow1.getCell(4).numFmt = NUM_FMT_INT;
  styleCell(tRow1.getCell(4), { fill: 'DCE8F8', color: '083A8D', bold: true, align: 'right' });

  tRow1.getCell(5).value = formulaCell(
    `IF(C${totRow1}=0,"",D${totRow1}-C${totRow1})`,
    sumTargetActive > 0 ? round2(sumDailyRev - sumTargetActive) : null,
  );
  tRow1.getCell(5).numFmt = NUM_FMT_SIGNED_INT;
  styleCell(tRow1.getCell(5), { fill: 'DCE8F8', bold: true, align: 'right' });

  tRow1.getCell(6).value = formulaCell(
    `IF(C${totRow1}>0,D${totRow1}/C${totRow1},"")`,
    sumTargetActive > 0 ? sumDailyRev / sumTargetActive : null,
  );
  tRow1.getCell(6).numFmt = '0.0%';
  styleCell(tRow1.getCell(6), { fill: 'DCE8F8', bold: true, align: 'right' });

  tRow1.getCell(7).value = formulaCell(`G${dataEnd1}`, lastActual);
  tRow1.getCell(7).numFmt = NUM_FMT_INT;
  styleCell(tRow1.getCell(7), { fill: 'DCE8F8', color: '083A8D', bold: true, align: 'right', leftBorderMedium: true });

  tRow1.getCell(8).value = formulaCell(`SUM(H${dataStart1}:H${dataEnd1})`, round2(sumDailyLoan));
  tRow1.getCell(8).numFmt = NUM_FMT_INT;
  styleCell(tRow1.getCell(8), { fill: 'DCE8F8', color: '083A8D', bold: true, align: 'right' });

  for (const [col, fmt, align] of [
    [9, NUM_FMT_INT, 'right'],
    [10, NUM_FMT_INT, 'right'],
    [11, '0.0%', 'right'],
    [12, '+0.0%;-0.0%;0.0%', 'right'],
    [13, '0.0%', 'right'],
    [14, null, 'center'],
  ]) {
    const letter = colLetter(col);
    const refVal = s1.getCell(`${letter}${dataEnd1}`).value;
    const cached = refVal && typeof refVal === 'object' ? ('result' in refVal ? refVal.result : undefined) : refVal;
    tRow1.getCell(col).value = formulaCell(`${letter}${dataEnd1}`, cached);
    if (fmt) tRow1.getCell(col).numFmt = fmt;
    styleCell(tRow1.getCell(col), { fill: 'DCE8F8', color: '083A8D', bold: true, align });
  }

  addSignCF(s1, `E${dataStart1}:E${totRow1}`);
  addPercentCF(s1, `F${dataStart1}:F${totRow1}`);
  addPercentCF(s1, `K${dataStart1}:K${totRow1}`);
  addSignCF(s1, `L${dataStart1}:L${totRow1}`);

  [13, 7, 13, 13, 13, 12, 15, 14, 15, 14, 13, 12, 13, 12].forEach((w, i) => {
    s1.getColumn(i + 1).width = w;
  });

  // =========================================================================
  // SHEET 2: 2. Nhân viên theo ngày (Bảng A Lũy kế + Bảng B Phát sinh ngày)
  // =========================================================================
  const s2 = workbook.addWorksheet(SHEET2_NAME, {
    views: [{ state: 'frozen', xSplit: 4, ySplit: 3 }],
  });

  const nDays = sortedDays.length;
  const s2FirstDateCol = 5; // E
  const s2LastDateCol = s2FirstDateCol + nDays - 1;
  const s2LkCol = s2LastDateCol + 1;
  const s2HtCol = s2LkCol + 1;
  const s2DefCol = s2HtCol + 1;
  const s2InstCol = s2DefCol + 1;
  const s2NhCol = s2InstCol + 1;
  const s2LastCol = s2NhCol;

  s2.mergeCells(1, 1, 1, s2LastCol);
  s2.getCell(1, 1).value = `THEO DÕI DOANH THU NHÂN VIÊN THEO NGÀY — THÁNG ${monthLabel} · ${shopName}`;
  styleCell(s2.getCell(1, 1), { fill: '083A8D', color: 'FFFFFF', size: 14, bold: true, align: 'left', border: false });
  s2.getRow(1).height = 29;

  s2.mergeCells(2, 1, 2, s2LastCol);
  s2.getCell(2, 1).value = 'BẢNG A · DOANH THU QĐ LŨY KẾ NHÂN VIÊN THEO NGÀY';
  styleCell(s2.getCell(2, 1), { fill: '1D4E89', color: 'FFFFFF', size: 11, bold: true, align: 'left' });
  s2.getRow(2).height = 24;

  const s2HeadersA = [
    'STT', 'User', 'Họ tên', 'Target CN',
    ...sortedDays.map(d => shortDateLabel(d.date)),
    'LK mới nhất', '% HT Target', 'DT trả chậm', '% Trả chậm', 'Thi đua NH',
  ];
  s2HeadersA.forEach((label, idx) => {
    const col = idx + 1;
    s2.getCell(3, col).value = label;
    styleCell(s2.getCell(3, col), {
      fill: 'FFDF69',
      color: '172232',
      size: 10,
      bold: true,
      wrap: true,
      leftBorderMedium: col === s2FirstDateCol || col === s2LkCol,
    });
  });
  s2.getRow(3).height = 26;

  const dayPeopleMaps = sortedDays.map(d => new Map((d.people || []).map(p => [String(p.id || '').trim().toLowerCase(), p])));
  const latestTrackedSet = new Set(categories.map(c => c.key));
  const latestAchievedMap = new Map();
  for (const row of lastDay.detail || []) {
    if ((row.basis && row.basis !== 'monthly') || !row.id) continue;
    const catKey = normalizeName(row.name);
    if (latestTrackedSet.size && !latestTrackedSet.has(catKey)) continue;
    if (numOrNull(row.projected) === null || row.projected < 100) continue;
    const empKey = String(row.id).trim().toLowerCase();
    if (!latestAchievedMap.has(empKey)) latestAchievedMap.set(empKey, new Set());
    latestAchievedMap.get(empKey).add(catKey);
  }
  const trackedCatCount = latestTrackedSet.size || new Set((lastDay.monthlyCategories || []).map(c => normalizeName(c.name))).size;

  const s2StartA = 4;
  employees.forEach((emp, idx) => {
    const r = s2StartA + idx;
    const fill = idx % 2 === 0 ? 'FFFFFF' : 'F3F7FC';
    const row = s2.getRow(r);
    row.height = 22;

    row.getCell(1).value = idx + 1;
    styleCell(row.getCell(1), { fill, align: 'center' });
    row.getCell(2).value = emp.id;
    styleCell(row.getCell(2), { fill, align: 'center', bold: true });
    row.getCell(3).value = emp.name;
    styleCell(row.getCell(3), { fill, align: 'left', bold: true });

    const latestPerson = dayPeopleMaps[nDays - 1].get(emp.key);
    const empTarget = numOrNull(latestPerson?.target) ?? emp.target;
    row.getCell(4).value = empTarget;
    row.getCell(4).numFmt = NUM_FMT_INT;
    styleCell(row.getCell(4), { fill, align: 'right' });

    let latestRev = null;
    sortedDays.forEach((_, di) => {
      const col = s2FirstDateCol + di;
      const p = dayPeopleMaps[di].get(emp.key);
      const rev = numOrNull(p?.revenue);
      if (di === nDays - 1) latestRev = rev;
      row.getCell(col).value = rev;
      row.getCell(col).numFmt = NUM_FMT_INT;
      styleCell(row.getCell(col), { fill, align: 'right', leftBorderMedium: di === 0 });
    });

    const lastDateLetter = colLetter(s2LastDateCol);
    const lkLetter = colLetter(s2LkCol);
    row.getCell(s2LkCol).value = formulaCell(`IF(${lastDateLetter}${r}="","",${lastDateLetter}${r})`, latestRev);
    row.getCell(s2LkCol).numFmt = NUM_FMT_INT;
    styleCell(row.getCell(s2LkCol), { fill, bold: true, align: 'right', leftBorderMedium: true });

    const htPct = latestRev !== null && empTarget && empTarget > 0 ? latestRev / empTarget : null;
    row.getCell(s2HtCol).value = formulaCell(
      `IF(AND(D${r}>0,${lkLetter}${r}<>""),${lkLetter}${r}/D${r},"")`,
      htPct,
    );
    row.getCell(s2HtCol).numFmt = '0.0%';
    styleCell(row.getCell(s2HtCol), { fill, bold: true, align: 'right' });

    const latestDef = numOrNull(latestPerson?.deferred);
    row.getCell(s2DefCol).value = latestDef;
    row.getCell(s2DefCol).numFmt = NUM_FMT_INT;
    styleCell(row.getCell(s2DefCol), { fill, align: 'right' });

    const latestInst = numOrNull(latestPerson?.installmentRate) !== null ? latestPerson.installmentRate / 100 : null;
    row.getCell(s2InstCol).value = latestInst;
    row.getCell(s2InstCol).numFmt = '0.0%';
    styleCell(row.getCell(s2InstCol), { fill, align: 'right' });

    const achieved = latestAchievedMap.get(emp.key)?.size ?? 0;
    const nhText = trackedCatCount > 0 ? `${achieved} / ${trackedCatCount}` : null;
    const nhRatio = trackedCatCount > 0 ? achieved / trackedCatCount : null;
    row.getCell(s2NhCol).value = nhText;
    styleCell(row.getCell(s2NhCol), {
      fill,
      color: nhRatio === null ? '182230' : (nhRatio >= 0.5 ? '08783F' : 'BD2130'),
      bold: nhRatio !== null,
      align: 'center',
    });
  });

  const s2EndA = s2StartA + Math.max(0, employees.length - 1);
  if (employees.length) {
    const htL = colLetter(s2HtCol);
    addPercentCF(s2, `${htL}${s2StartA}:${htL}${s2EndA}`);
  }

  // Sheet 2 Bảng B: Phát sinh từng ngày (chỉ hiện khi có >= 2 ngày)
  const s2DailyDates = sortedDays.slice(1);
  if (s2DailyDates.length && employees.length) {
    const s2TitleB = s2EndA + 2;
    const s2ColCountB = Math.max(6, 4 + s2DailyDates.length + 2);
    s2.mergeCells(s2TitleB, 1, s2TitleB, Math.max(s2LastCol, s2ColCountB));
    s2.getCell(s2TitleB, 1).value = 'BẢNG B · DOANH THU QĐ PHÁT SINH TỪNG NGÀY';
    styleCell(s2.getCell(s2TitleB, 1), { fill: '136F4A', color: 'FFFFFF', size: 11, bold: true, align: 'left' });
    s2.getRow(s2TitleB).height = 24;

    const hdrB = s2TitleB + 1;
    const sumColB = 5 + s2DailyDates.length;
    const avgColB = sumColB + 1;
    const headersB = ['STT', 'User', 'Họ tên', 'Target CN', ...s2DailyDates.map(d => shortDateLabel(d.date)), 'Tổng phát sinh', 'BQ / ngày'];
    headersB.forEach((label, idx) => {
      const col = idx + 1;
      s2.getCell(hdrB, col).value = label;
      styleCell(s2.getCell(hdrB, col), {
        fill: 'D4F2E3',
        color: '0B5D3B',
        size: 10,
        bold: true,
        wrap: true,
        leftBorderMedium: col === 5 || col === sumColB,
      });
    });
    s2.getRow(hdrB).height = 25;

    const startB = hdrB + 1;
    const firstDailyLetter = colLetter(5);
    const lastDailyLetter = colLetter(4 + s2DailyDates.length);
    employees.forEach((_, idx) => {
      const rA = s2StartA + idx;
      const rB = startB + idx;
      const fill = idx % 2 === 0 ? 'FFFFFF' : 'F3FAF6';
      const row = s2.getRow(rB);
      row.height = 22;

      row.getCell(1).value = { formula: `A${rA}`, result: idx + 1 };
      styleCell(row.getCell(1), { fill, align: 'center' });
      row.getCell(2).value = { formula: `B${rA}`, result: employees[idx].id };
      styleCell(row.getCell(2), { fill, align: 'center', bold: true });
      row.getCell(3).value = { formula: `C${rA}`, result: employees[idx].name };
      styleCell(row.getCell(3), { fill, align: 'left', bold: true });
      row.getCell(4).value = { formula: `IF(D${rA}="","",D${rA})` };
      row.getCell(4).numFmt = NUM_FMT_INT;
      styleCell(row.getCell(4), { fill, align: 'right' });

      s2DailyDates.forEach((_, di) => {
        const col = 5 + di;
        const curA = colLetter(s2FirstDateCol + di + 1);
        const prevA = colLetter(s2FirstDateCol + di);
        row.getCell(col).value = {
          formula: `IF(OR(${curA}${rA}="",${prevA}${rA}=""),"",${curA}${rA}-${prevA}${rA})`,
        };
        row.getCell(col).numFmt = NUM_FMT_INT;
        styleCell(row.getCell(col), { fill, align: 'right', leftBorderMedium: di === 0 });
      });

      row.getCell(sumColB).value = { formula: `SUM(${firstDailyLetter}${rB}:${lastDailyLetter}${rB})` };
      row.getCell(sumColB).numFmt = NUM_FMT_INT;
      styleCell(row.getCell(sumColB), { fill, bold: true, align: 'right', leftBorderMedium: true });

      row.getCell(avgColB).value = { formula: `IFERROR(AVERAGE(${firstDailyLetter}${rB}:${lastDailyLetter}${rB}),"")` };
      row.getCell(avgColB).numFmt = NUM_FMT_INT;
      styleCell(row.getCell(avgColB), { fill, align: 'right' });
    });
  }

  s2.getColumn(1).width = 6;
  s2.getColumn(2).width = 11;
  s2.getColumn(3).width = 24;
  s2.getColumn(4).width = 13;
  for (let c = 5; c <= s2LastCol; c++) s2.getColumn(c).width = c === s2NhCol ? 12 : 12.5;

  // =========================================================================
  // SHEET 3: 3. Ngành hàng theo ngày (Bảng A Lũy kế + Bảng B Phát sinh ngày)
  // =========================================================================
  const s3 = workbook.addWorksheet(SHEET3_NAME, {
    views: [{ state: 'frozen', xSplit: 3, ySplit: 3 }],
  });

  const s3FirstDateCol = 4; // D
  const s3LastDateCol = s3FirstDateCol + nDays - 1;
  const s3LkCol = s3LastDateCol + 1;
  const s3RemCol = s3LkCol + 1;
  const s3HtCol = s3RemCol + 1;
  const s3ProjCol = s3HtCol + 1;
  const s3LastCol = s3ProjCol;

  s3.mergeCells(1, 1, 1, s3LastCol);
  s3.getCell(1, 1).value = `THEO DÕI NGÀNH HÀNG SIÊU THỊ THEO NGÀY — THÁNG ${monthLabel} · ${shopName}`;
  styleCell(s3.getCell(1, 1), { fill: '083A8D', color: 'FFFFFF', size: 14, bold: true, align: 'left', border: false });
  s3.getRow(1).height = 29;

  s3.mergeCells(2, 1, 2, s3LastCol);
  s3.getCell(2, 1).value = 'BẢNG A · LŨY KẾ NGÀNH HÀNG SIÊU THỊ THEO NGÀY';
  styleCell(s3.getCell(2, 1), { fill: '1D4E89', color: 'FFFFFF', size: 11, bold: true, align: 'left' });
  s3.getRow(2).height = 24;

  const s3HeadersA = [
    'STT', 'Ngành hàng', 'Target tháng',
    ...sortedDays.map(d => shortDateLabel(d.date)),
    'LK mới nhất', 'Còn lại', '% HT thực tế', '% Dự kiến',
  ];
  s3HeadersA.forEach((label, idx) => {
    const col = idx + 1;
    s3.getCell(3, col).value = label;
    styleCell(s3.getCell(3, col), {
      fill: 'FFDF69',
      color: '172232',
      size: 10,
      bold: true,
      wrap: true,
      leftBorderMedium: col === s3FirstDateCol || col === s3LkCol,
    });
  });
  s3.getRow(3).height = 26;

  const dayCatMaps = sortedDays.map(d => new Map((d.monthlyCategories || []).map(c => [normalizeName(c.name), c])));
  const s3StartA = 4;

  categories.forEach((cat, idx) => {
    const r = s3StartA + idx;
    const fill = idx % 2 === 0 ? 'FFFFFF' : 'F3F7FC';
    const row = s3.getRow(r);
    row.height = 22;

    row.getCell(1).value = idx + 1;
    styleCell(row.getCell(1), { fill, align: 'center' });
    row.getCell(2).value = cat.name;
    styleCell(row.getCell(2), { fill, align: 'left', bold: true });

    const latestCat = dayCatMaps[nDays - 1].get(cat.key);
    const catTarget = numOrNull(latestCat?.target) ?? cat.shopTarget;
    row.getCell(3).value = catTarget;
    row.getCell(3).numFmt = NUM_FMT_INT;
    styleCell(row.getCell(3), { fill, align: 'right' });

    let latestAct = null;
    sortedDays.forEach((_, di) => {
      const col = s3FirstDateCol + di;
      const entry = dayCatMaps[di].get(cat.key);
      const act = numOrNull(entry?.actual);
      if (di === nDays - 1) latestAct = act;
      row.getCell(col).value = act;
      row.getCell(col).numFmt = NUM_FMT_INT;
      styleCell(row.getCell(col), { fill, align: 'right', leftBorderMedium: di === 0 });
    });

    const lastColL = colLetter(s3LastDateCol);
    const lkL = colLetter(s3LkCol);

    row.getCell(s3LkCol).value = formulaCell(`IF(${lastColL}${r}="","",${lastColL}${r})`, latestAct);
    row.getCell(s3LkCol).numFmt = NUM_FMT_INT;
    styleCell(row.getCell(s3LkCol), { fill, bold: true, align: 'right', leftBorderMedium: true });

    const remVal = catTarget !== null && latestAct !== null
      ? (catTarget > 0 && latestAct >= catTarget ? 'Đã về số' : round2(catTarget - latestAct))
      : null;
    row.getCell(s3RemCol).value = formulaCell(
      `IF(OR(C${r}="",${lkL}${r}=""),"",IF(AND(C${r}>0,${lkL}${r}>=C${r}),"Đã về số",C${r}-${lkL}${r}))`,
      remVal,
    );
    row.getCell(s3RemCol).numFmt = NUM_FMT_INT;
    styleCell(row.getCell(s3RemCol), { fill, align: 'right' });

    const htPct = latestAct !== null && catTarget && catTarget > 0 ? latestAct / catTarget : null;
    row.getCell(s3HtCol).value = formulaCell(
      `IF(AND(C${r}>0,${lkL}${r}<>""),${lkL}${r}/C${r},"")`,
      htPct,
    );
    row.getCell(s3HtCol).numFmt = '0.0%';
    styleCell(row.getCell(s3HtCol), { fill, bold: true, align: 'right' });

    const projPct = latestAct !== null && catTarget && catTarget > 0 ? (latestAct * resolvedFactor) / catTarget : null;
    row.getCell(s3ProjCol).value = formulaCell(
      `IF(AND(C${r}>0,${lkL}${r}<>""),(${lkL}${r}*(${factorExpr}))/C${r},"")`,
      projPct,
    );
    row.getCell(s3ProjCol).numFmt = '0.0%';
    styleCell(row.getCell(s3ProjCol), { fill, bold: true, align: 'right' });
  });

  const s3EndA = s3StartA + Math.max(0, categories.length - 1);
  if (categories.length) {
    addDoneTextCF(s3, `${colLetter(s3RemCol)}${s3StartA}:${colLetter(s3RemCol)}${s3EndA}`);
    addPercentCF(s3, `${colLetter(s3HtCol)}${s3StartA}:${colLetter(s3HtCol)}${s3EndA}`);
    addPercentCF(s3, `${colLetter(s3ProjCol)}${s3StartA}:${colLetter(s3ProjCol)}${s3EndA}`);
  }

  // Sheet 3 Bảng B: Phát sinh ngành hàng từng ngày (chỉ hiện khi có >= 2 ngày)
  const s3DailyDates = sortedDays.slice(1);
  if (s3DailyDates.length && categories.length) {
    const s3TitleB = s3StartA + categories.length + 1;
    s3.mergeCells(s3TitleB, 1, s3TitleB, Math.max(s3LastCol, 5 + s3DailyDates.length));
    s3.getCell(s3TitleB, 1).value = 'BẢNG B · PHÁT SINH NGÀNH HÀNG TỪNG NGÀY';
    styleCell(s3.getCell(s3TitleB, 1), { fill: '136F4A', color: 'FFFFFF', size: 11, bold: true, align: 'left' });
    s3.getRow(s3TitleB).height = 24;

    const hdrB = s3TitleB + 1;
    const sumColB = 4 + s3DailyDates.length;
    const avgColB = sumColB + 1;
    const headersB = ['STT', 'Ngành hàng', 'Target tháng', ...s3DailyDates.map(d => shortDateLabel(d.date)), 'Tổng phát sinh', 'BQ / ngày'];
    headersB.forEach((label, idx) => {
      const col = idx + 1;
      s3.getCell(hdrB, col).value = label;
      styleCell(s3.getCell(hdrB, col), {
        fill: 'D4F2E3',
        color: '0B5D3B',
        size: 10,
        bold: true,
        wrap: true,
        leftBorderMedium: col === 4 || col === sumColB,
      });
    });
    s3.getRow(hdrB).height = 25;

    const startB = hdrB + 1;
    const firstDL = colLetter(4);
    const lastDL = colLetter(3 + s3DailyDates.length);
    categories.forEach((cat, idx) => {
      const rA = s3StartA + idx;
      const rB = startB + idx;
      const fill = idx % 2 === 0 ? 'FFFFFF' : 'F3FAF6';
      const row = s3.getRow(rB);
      row.height = 22;

      row.getCell(1).value = { formula: `A${rA}`, result: idx + 1 };
      styleCell(row.getCell(1), { fill, align: 'center' });
      row.getCell(2).value = { formula: `B${rA}`, result: cat.name };
      styleCell(row.getCell(2), { fill, align: 'left', bold: true });
      row.getCell(3).value = { formula: `IF(C${rA}="","",C${rA})` };
      row.getCell(3).numFmt = NUM_FMT_INT;
      styleCell(row.getCell(3), { fill, align: 'right' });

      s3DailyDates.forEach((_, di) => {
        const col = 4 + di;
        const curA = colLetter(s3FirstDateCol + di + 1);
        const prevA = colLetter(s3FirstDateCol + di);
        row.getCell(col).value = {
          formula: `IF(OR(${curA}${rA}="",${prevA}${rA}=""),"",${curA}${rA}-${prevA}${rA})`,
        };
        row.getCell(col).numFmt = NUM_FMT_INT;
        styleCell(row.getCell(col), { fill, align: 'right', leftBorderMedium: di === 0 });
      });

      row.getCell(sumColB).value = { formula: `SUM(${firstDL}${rB}:${lastDL}${rB})` };
      row.getCell(sumColB).numFmt = NUM_FMT_INT;
      styleCell(row.getCell(sumColB), { fill, bold: true, align: 'right', leftBorderMedium: true });

      row.getCell(avgColB).value = { formula: `IFERROR(AVERAGE(${firstDL}${rB}:${lastDL}${rB}),"")` };
      row.getCell(avgColB).numFmt = NUM_FMT_INT;
      styleCell(row.getCell(avgColB), { fill, align: 'right' });
    });
  }

  s3.getColumn(1).width = 6;
  s3.getColumn(2).width = 34;
  s3.getColumn(3).width = 14;
  for (let c = 4; c <= s3LastCol; c++) s3.getColumn(c).width = c === s3RemCol ? 13 : 12;

  // =========================================================================
  // SHEET 4: 4. NH của NV theo ngày
  // Freeze: STT | Ngành hàng | Target CN (xSplit: 3, ySplit: 4)
  // =========================================================================
  const s4 = workbook.addWorksheet(SHEET4_NAME, {
    views: [{ state: 'frozen', xSplit: 3, ySplit: 4 }],
  });

  const empCount = employees.length;
  const dayDetailMaps = sortedDays.map(d => {
    const m = new Map();
    for (const row of d.detail || []) {
      if (row.basis && row.basis !== 'monthly') continue;
      const empKey = String(row.id || '').trim().toLowerCase();
      const catKey = normalizeName(row.name);
      if (empKey && catKey) m.set(`${empKey}:${catKey}`, row);
    }
    return m;
  });

  const empTargetsByCat = categories.map(cat => {
    const perEmp = employees.map(emp => {
      const fromLatest = numOrNull(dayDetailMaps[nDays - 1].get(`${emp.key}:${cat.key}`)?.target);
      const fromRoster = lookupByPerson(cat.byPerson, emp.id);
      const fallback = cat.personalTarget;
      return fromLatest ?? fromRoster ?? fallback ?? null;
    });
    const finiteVals = perEmp.filter(v => v !== null);
    const uniqueVals = new Set(finiteVals.map(v => Number(v.toFixed(2))));
    const displayTargetCN = !finiteVals.length
      ? (cat.personalTarget ?? null)
      : uniqueVals.size === 1
        ? finiteVals[0]
        : round2(finiteVals.reduce((a, b) => a + b, 0) / finiteVals.length);
    return { perEmp, varies: uniqueVals.size > 1, displayTargetCN };
  });
  const anyCatVaries = empTargetsByCat.some(item => item.varies);

  const s4FirstDayCol = 4; // D
  const s4ProjStartCol = empCount > 0 ? s4FirstDayCol + nDays * empCount : 4;
  const s4TargetRefStartCol = empCount > 0 && anyCatVaries ? s4ProjStartCol + empCount : null;
  const s4LastCol = empCount > 0
    ? (s4TargetRefStartCol ? s4TargetRefStartCol + empCount - 1 : s4ProjStartCol + empCount - 1)
    : 4;

  s4.mergeCells(1, 1, 1, s4LastCol);
  s4.getCell(1, 1).value = `NGÀNH HÀNG CỦA NHÂN VIÊN THEO NGÀY — THÁNG ${monthLabel} · ${shopName}`;
  styleCell(s4.getCell(1, 1), { fill: '083A8D', color: 'FFFFFF', size: 14, bold: true, align: 'left', border: false });
  s4.getRow(1).height = 29;

  s4.mergeCells(2, 1, 2, s4LastCol);
  s4.getCell(2, 1).value = 'BẢNG A · LŨY KẾ NGÀNH HÀNG CỦA NHÂN VIÊN THEO NGÀY';
  styleCell(s4.getCell(2, 1), { fill: '1D4E89', color: 'FFFFFF', size: 11, bold: true, align: 'left' });
  s4.getRow(2).height = 24;

  s4.mergeCells('A3:A4');
  s4.mergeCells('B3:B4');
  s4.mergeCells('C3:C4');
  s4.getCell('A3').value = 'STT';
  s4.getCell('B3').value = 'Ngành hàng';
  s4.getCell('C3').value = 'Target CN';
  for (const addr of ['A3', 'B3', 'C3', 'A4', 'B4', 'C4']) {
    styleCell(s4.getCell(addr), {
      fill: '083A8D',
      color: 'FFFFFF',
      size: 10.5,
      bold: true,
      rightBorderMedium: addr.startsWith('C'),
    });
  }
  s4.getRow(3).height = 24;
  s4.getRow(4).height = 28;

  if (empCount > 0) {
    sortedDays.forEach((d, di) => {
      const startCol = s4FirstDayCol + di * empCount;
      const endCol = startCol + empCount - 1;
      if (empCount > 1) s4.mergeCells(3, startCol, 3, endCol);
      s4.getCell(3, startCol).value = `Ngày ${fullDateLabel(d.date)}`;
      for (let c = startCol; c <= endCol; c++) {
        styleCell(s4.getCell(3, c), {
          fill: di % 2 === 0 ? '1D4E89' : '275D9C',
          color: 'FFFFFF',
          size: 10.5,
          bold: true,
          leftBorderMedium: c === startCol,
        });
      }
      employees.forEach((emp, ei) => {
        const col = startCol + ei;
        s4.getCell(4, col).value = emp.label;
        styleCell(s4.getCell(4, col), {
          fill: 'FFDF69',
          color: '172232',
          size: 9.5,
          bold: true,
          wrap: true,
          leftBorderMedium: ei === 0,
        });
      });
    });

    if (empCount > 1) s4.mergeCells(3, s4ProjStartCol, 3, s4ProjStartCol + empCount - 1);
    s4.getCell(3, s4ProjStartCol).value = `% Dự kiến mới nhất (${shortDateLabel(lastDay.date)})`;
    for (let c = s4ProjStartCol; c < s4ProjStartCol + empCount; c++) {
      styleCell(s4.getCell(3, c), {
        fill: '0B6E4F',
        color: 'FFFFFF',
        size: 10.5,
        bold: true,
        leftBorderMedium: c === s4ProjStartCol,
      });
    }
    employees.forEach((emp, ei) => {
      const col = s4ProjStartCol + ei;
      s4.getCell(4, col).value = emp.label;
      styleCell(s4.getCell(4, col), {
        fill: 'D4F2E3',
        color: '0B5D3B',
        size: 9.5,
        bold: true,
        wrap: true,
        leftBorderMedium: ei === 0,
      });
    });

    if (s4TargetRefStartCol) {
      if (empCount > 1) s4.mergeCells(3, s4TargetRefStartCol, 3, s4TargetRefStartCol + empCount - 1);
      s4.getCell(3, s4TargetRefStartCol).value = 'Target CN từng NV';
      for (let c = s4TargetRefStartCol; c < s4TargetRefStartCol + empCount; c++) {
        styleCell(s4.getCell(3, c), {
          fill: '475569',
          color: 'FFFFFF',
          size: 10,
          bold: true,
          leftBorderMedium: c === s4TargetRefStartCol,
        });
      }
      employees.forEach((emp, ei) => {
        const col = s4TargetRefStartCol + ei;
        s4.getCell(4, col).value = emp.label;
        styleCell(s4.getCell(4, col), {
          fill: 'E2E8F0',
          color: '1E293B',
          size: 9.5,
          bold: true,
          wrap: true,
          leftBorderMedium: ei === 0,
        });
      });
    }

    const s4StartA = 5;
    categories.forEach((cat, ci) => {
      const r = s4StartA + ci;
      const fill = ci % 2 === 0 ? 'FFFFFF' : 'F3F7FC';
      const row = s4.getRow(r);
      row.height = 22;
      const catTargets = empTargetsByCat[ci];

      row.getCell(1).value = ci + 1;
      styleCell(row.getCell(1), { fill, align: 'center' });
      row.getCell(2).value = cat.name;
      styleCell(row.getCell(2), { fill, align: 'left', bold: true });
      row.getCell(3).value = catTargets.displayTargetCN;
      row.getCell(3).numFmt = NUM_FMT_INT;
      styleCell(row.getCell(3), { fill, bold: true, align: 'right', rightBorderMedium: true });

      sortedDays.forEach((_, di) => {
        const startCol = s4FirstDayCol + di * empCount;
        employees.forEach((emp, ei) => {
          const col = startCol + ei;
          const rec = dayDetailMaps[di].get(`${emp.key}:${cat.key}`);
          row.getCell(col).value = numOrNull(rec?.actual);
          row.getCell(col).numFmt = NUM_FMT_INT;
          styleCell(row.getCell(col), { fill, align: 'right', leftBorderMedium: ei === 0 });
        });
      });

      const lastDayStartCol = s4FirstDayCol + (nDays - 1) * empCount;
      employees.forEach((emp, ei) => {
        const lastCellRef = `${colLetter(lastDayStartCol + ei)}${r}`;
        const targetRef = s4TargetRefStartCol
          ? `${colLetter(s4TargetRefStartCol + ei)}${r}`
          : `$C${r}`;
        const empTargetVal = catTargets.perEmp[ei];
        const lastActVal = numOrNull(dayDetailMaps[nDays - 1].get(`${emp.key}:${cat.key}`)?.actual);
        const projVal = lastActVal !== null && empTargetVal && empTargetVal > 0
          ? (lastActVal * resolvedFactor) / empTargetVal
          : null;
        const projCol = s4ProjStartCol + ei;
        row.getCell(projCol).value = formulaCell(
          `IF(AND(${targetRef}>0,${lastCellRef}<>""),(${lastCellRef}*(${factorExpr}))/${targetRef},"")`,
          projVal,
        );
        row.getCell(projCol).numFmt = '0.0%';
        styleCell(row.getCell(projCol), { fill, bold: true, align: 'right', leftBorderMedium: ei === 0 });

        if (s4TargetRefStartCol) {
          const tCol = s4TargetRefStartCol + ei;
          row.getCell(tCol).value = empTargetVal;
          row.getCell(tCol).numFmt = NUM_FMT_INT;
          styleCell(row.getCell(tCol), { fill: 'F8FAFC', color: '334155', align: 'right', leftBorderMedium: ei === 0 });
        }
      });
    });

    const s4EndA = s4StartA + Math.max(0, categories.length - 1);
    if (categories.length) {
      addPercentCF(
        s4,
        `${colLetter(s4ProjStartCol)}${s4StartA}:${colLetter(s4ProjStartCol + empCount - 1)}${s4EndA}`,
      );
    }

    // Sheet 4 Bảng B: Phát sinh từng ngày (chỉ hiện khi có >= 2 ngày)
    const s4DailyDates = sortedDays.slice(1);
    if (s4DailyDates.length && categories.length) {
      const s4TitleB = s4StartA + categories.length + 1;
      const s4LastColB = s4FirstDayCol + s4DailyDates.length * empCount - 1;
      s4.mergeCells(s4TitleB, 1, s4TitleB, Math.max(s4LastCol, s4LastColB));
      s4.getCell(s4TitleB, 1).value = 'BẢNG B · PHÁT SINH TỪNG NGÀY CỦA NHÂN VIÊN THEO NGÀNH HÀNG';
      styleCell(s4.getCell(s4TitleB, 1), { fill: '136F4A', color: 'FFFFFF', size: 11, bold: true, align: 'left' });
      s4.getRow(s4TitleB).height = 24;

      const hdrTopB = s4TitleB + 1;
      const hdrSubB = hdrTopB + 1;
      s4.mergeCells(hdrTopB, 1, hdrSubB, 1);
      s4.mergeCells(hdrTopB, 2, hdrSubB, 2);
      s4.mergeCells(hdrTopB, 3, hdrSubB, 3);
      s4.getCell(hdrTopB, 1).value = 'STT';
      s4.getCell(hdrTopB, 2).value = 'Ngành hàng';
      s4.getCell(hdrTopB, 3).value = 'Target CN';
      for (const r of [hdrTopB, hdrSubB]) {
        for (let c = 1; c <= 3; c++) {
          styleCell(s4.getCell(r, c), {
            fill: '0B6E4F',
            color: 'FFFFFF',
            size: 10.5,
            bold: true,
            rightBorderMedium: c === 3,
          });
        }
      }
      s4.getRow(hdrTopB).height = 24;
      s4.getRow(hdrSubB).height = 28;

      s4DailyDates.forEach((d, di) => {
        const startCol = s4FirstDayCol + di * empCount;
        const endCol = startCol + empCount - 1;
        if (empCount > 1) s4.mergeCells(hdrTopB, startCol, hdrTopB, endCol);
        s4.getCell(hdrTopB, startCol).value = `Ngày ${fullDateLabel(d.date)}`;
        for (let c = startCol; c <= endCol; c++) {
          styleCell(s4.getCell(hdrTopB, c), {
            fill: di % 2 === 0 ? '136F4A' : '1B855B',
            color: 'FFFFFF',
            size: 10.5,
            bold: true,
            leftBorderMedium: c === startCol,
          });
        }
        employees.forEach((emp, ei) => {
          const col = startCol + ei;
          s4.getCell(hdrSubB, col).value = emp.label;
          styleCell(s4.getCell(hdrSubB, col), {
            fill: 'D4F2E3',
            color: '0B5D3B',
            size: 9.5,
            bold: true,
            wrap: true,
            leftBorderMedium: ei === 0,
          });
        });
      });

      const startB = hdrSubB + 1;
      categories.forEach((cat, ci) => {
        const rA = s4StartA + ci;
        const rB = startB + ci;
        const fill = ci % 2 === 0 ? 'FFFFFF' : 'F3FAF6';
        const row = s4.getRow(rB);
        row.height = 22;

        row.getCell(1).value = { formula: `A${rA}`, result: ci + 1 };
        styleCell(row.getCell(1), { fill, align: 'center' });
        row.getCell(2).value = { formula: `B${rA}`, result: cat.name };
        styleCell(row.getCell(2), { fill, align: 'left', bold: true });
        row.getCell(3).value = formulaCell(`IF(C${rA}="","",C${rA})`, empTargetsByCat[ci].displayTargetCN);
        row.getCell(3).numFmt = NUM_FMT_INT;
        styleCell(row.getCell(3), { fill, bold: true, align: 'right', rightBorderMedium: true });

        s4DailyDates.forEach((_, di) => {
          const startColB = s4FirstDayCol + di * empCount;
          const curStartA = s4FirstDayCol + (di + 1) * empCount;
          const prevStartA = s4FirstDayCol + di * empCount;
          employees.forEach((_, ei) => {
            const col = startColB + ei;
            const curRef = `${colLetter(curStartA + ei)}${rA}`;
            const prevRef = `${colLetter(prevStartA + ei)}${rA}`;
            row.getCell(col).value = {
              formula: `IF(OR(${curRef}="",${prevRef}=""),"",${curRef}-${prevRef})`,
            };
            row.getCell(col).numFmt = NUM_FMT_INT;
            styleCell(row.getCell(col), { fill, align: 'right', leftBorderMedium: ei === 0 });
          });
        });
      });
    }
  } else {
    s4.getCell(3, 4).value = 'Chưa có dữ liệu nhân viên';
    styleCell(s4.getCell(3, 4), { fill: 'F8FAFC', color: '64748B', italic: true });
  }

  s4.getColumn(1).width = 6;
  s4.getColumn(2).width = 34;
  s4.getColumn(3).width = 12;
  for (let c = 4; c <= s4LastCol; c++) s4.getColumn(c).width = 12.5;

  return workbook.xlsx.writeBuffer();
}

module.exports = { createDailySummaryWorkbook };
