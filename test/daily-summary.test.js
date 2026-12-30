const test = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const { createDailySummaryWorkbook } = require('../src/daily-summary-export');
const { createDashboardWorkbook } = require('../src/export');

test('generates 4-sheet daily summary workbook with D-1 dates, single daily tables, live SUM/Còn lại/% formulas, and roster filtering', async () => {
  const bytes = await createDailySummaryWorkbook({
    shop: '1435 - ĐMM_HPH',
    month: '2026-12',
    targetMonth: 3796,
    rosterEnabled: true,
    roster: [
      { id: '62051', name: 'Trần Đại Phước', target: 632.7 },
      { id: '234459', name: 'Nguyễn Tuấn Anh', target: 632.7 },
    ],
    rosterCategories: [
      { name: 'CE Samsung', shopTarget: 233, byPerson: { '62051': 45, '234459': 30 } },
      { name: 'Tivi TCL', shopTarget: 31, byPerson: { '62051': 5, '234459': 5 } },
    ],
    days: [
      {
        date: '2026-12-26', // pulled 26/12 => sales through 25/12
        dayTarget: 131.48,
        store: { actual: 3704, loan: 2195, target: 3796, forecast: 4906, ssg: 15.6, installment: 59.8 },
        people: [
          { id: '62051', name: 'Trần Đại Phước', revenue: 631, target: 632.7, deferred: 460, installmentRate: 72.9 },
          { id: '234459', name: 'Nguyễn Tuấn Anh', revenue: 355, target: 632.7, deferred: 129, installmentRate: 36.3 },
          { id: '99999', name: 'Nhân viên ngoài danh sách', revenue: 99, target: 100, deferred: 10, installmentRate: 10 },
        ],
        monthlyCategories: [
          { name: 'CE Samsung', target: 233, actual: 180, projected: 102.3 },
          { name: 'Tivi TCL', target: 31, actual: 35, projected: 149.5 },
          { name: 'Ngành ngoài danh sách', target: 50, actual: 10, projected: 25 },
        ],
        detail: [
          { id: '62051', name: 'CE Samsung', basis: 'monthly', target: 45, actual: 38.4, projected: 113.0 },
          { id: '234459', name: 'CE Samsung', basis: 'monthly', target: 30, actual: 19.1, projected: 84.3 },
          { id: '62051', name: 'Tivi TCL', basis: 'monthly', target: 5, actual: 7.4, projected: 196.0 },
          { id: '234459', name: 'Tivi TCL', basis: 'monthly', target: 5, actual: 3.0, projected: 79.5 },
          { id: '99999', name: 'Ngành ngoài danh sách', basis: 'monthly', target: 10, actual: 5, projected: 50 },
        ],
      },
      {
        date: '2026-12-27', // pulled 27/12 => sales on 26/12
        dayTarget: 191.4,
        store: { actual: 3850, loan: 2290, target: 3796, forecast: 4940, ssg: 16.0, installment: 60.1 },
        people: [
          { id: '62051', name: 'Trần Đại Phước', revenue: 660, target: 632.7, deferred: 485, installmentRate: 73.5 },
          { id: '234459', name: 'Nguyễn Tuấn Anh', revenue: 370, target: 632.7, deferred: 138, installmentRate: 37.3 },
          { id: '99999', name: 'Nhân viên ngoài danh sách', revenue: 120, target: 100, deferred: 12, installmentRate: 10 },
        ],
        monthlyCategories: [
          { name: 'CE Samsung', target: 233, actual: 192, projected: 105.7 },
          { name: 'Tivi TCL', target: 31, actual: 38, projected: 157.3 },
          { name: 'Ngành ngoài danh sách', target: 50, actual: 15, projected: 35 },
        ],
        detail: [
          { id: '62051', name: 'CE Samsung', basis: 'monthly', target: 45, actual: 41.2, projected: 117.5 },
          { id: '234459', name: 'CE Samsung', basis: 'monthly', target: 30, actual: 21.0, projected: 89.8 },
          { id: '62051', name: 'Tivi TCL', basis: 'monthly', target: 5, actual: 8.1, projected: 207.9 },
          { id: '234459', name: 'Tivi TCL', basis: 'monthly', target: 5, actual: 3.4, projected: 87.3 },
        ],
      },
    ],
  });

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes);
  assert.deepEqual(wb.worksheets.map(s => s.name), [
    '1. Tổng hợp ST',
    '2. Nhân viên theo ngày',
    '3. Ngành hàng theo ngày',
    '4. NH của NV theo ngày',
  ]);

  const freezeOf = sheet => ({ state: sheet.views[0].state, xSplit: sheet.views[0].xSplit, ySplit: sheet.views[0].ySplit });
  const s1 = wb.getWorksheet('1. Tổng hợp ST');
  assert.deepEqual(freezeOf(s1), { state: 'frozen', xSplit: 2, ySplit: 4 });
  // Dates displayed are D - 1 (25/12/2026 and 26/12/2026)
  assert.equal(s1.getCell('A5').value.toISOString().slice(0, 10), '2026-12-25');
  assert.equal(s1.getCell('A6').value.toISOString().slice(0, 10), '2026-12-26');
  assert.equal(s1.getCell('C2').value, 3796);
  assert.equal(s1.getCell('F2').value, null);
  assert.equal(s1.getCell('G2').value, null);
  assert.equal(s1.getCell('C5').value, 131);
  assert.equal(s1.getCell('H4').value, 'Trả chậm Ngày');
  assert.equal(s1.getCell('I4').value, 'DT Trả chậm LK');
  assert.equal(s1.getCell('D6').value.result, 146);
  assert.equal(s1.getCell('H6').value.result, 95);

  const s2 = wb.getWorksheet('2. Nhân viên theo ngày');
  assert.deepEqual(freezeOf(s2), { state: 'frozen', xSplit: 4, ySplit: 2 });
  assert.equal(s2.getCell('D2').value, 'Target\nCá nhân');
  assert.equal(s2.getCell('E2').value, 'LK đến\n25/12');
  assert.equal(s2.getCell('F2').value, '26/12');
  assert.equal(s2.getCell('G2').value, 'Lũy kế');
  assert.equal(s2.getCell('H2').value, 'DT trả chậm');
  assert.equal(s2.getCell('I2').value, '% HT Target');
  assert.equal(s2.getCell('J2').value, '% Trả chậm');
  // Filtered to 2 roster employees, no total row
  assert.equal(s2.getCell('B3').value, '62051');
  assert.equal(s2.getCell('B4').value, '234459');
  assert.equal(s2.getCell('B5').value, null);
  // Daily sales on 26/12 for Phước = 660 - 631 = 29; Lũy kế = SUM(E3:F3) = 660
  assert.equal(s2.getCell('E3').value, 631);
  assert.equal(s2.getCell('F3').value, 29);
  assert.equal(s2.getCell('G3').value.result, 660);
  assert.match(s2.getCell('G3').value.formula, /SUM\(E3:F3\)/);

  const s3 = wb.getWorksheet('3. Ngành hàng theo ngày');
  assert.deepEqual(freezeOf(s3), { state: 'frozen', xSplit: 3, ySplit: 2 });
  assert.equal(s3.getCell('C2').value, 'Target\nTháng');
  assert.equal(s3.getCell('D2').value, 'LK đến\n25/12');
  assert.equal(s3.getCell('E2').value, '26/12');
  assert.equal(s3.getCell('F2').value, 'Lũy kế');
  assert.equal(s3.getCell('G2').value, 'Còn lại');
  assert.equal(s3.getCell('H2').value, '% HT Target');
  assert.equal(s3.getCell('I2').value, '% Dự kiến');
  // Daily sales for CE Samsung on 26/12 = 192 - 180 = 12; Lũy kế = 192
  assert.equal(s3.getCell('D3').value, 180);
  assert.equal(s3.getCell('E3').value, 12);
  assert.equal(s3.getCell('F3').value.result, 192);
  assert.equal(s3.getCell('G4').value.result, 'Đạt');
  assert.match(s3.getCell('I3').value.formula, /'1\. Tổng hợp ST'!\$J\$6\/'1\. Tổng hợp ST'!\$G\$6/);

  const s4 = wb.getWorksheet('4. NH của NV theo ngày');
  assert.deepEqual(freezeOf(s4), { state: 'frozen', xSplit: 3, ySplit: 3 });
  assert.equal(s4.getCell('A2').value, 'STT');
  assert.equal(s4.getCell('B2').value, 'Ngành hàng');
  assert.equal(s4.getCell('C2').value, 'Target\nCá nhân');
  assert.equal(s4.getCell('D2').value, 'LK đến 25/12/2026');
  assert.equal(s4.getCell('D3').value, '62051\nPhước');
  assert.equal(s4.getCell('E3').value, '234459\nAnh');
  assert.equal(s4.getCell('F2').value, 'Ngày 26/12/2026');
  assert.equal(s4.getCell('H2').value, 'Lũy kế');
  assert.equal(s4.getCell('J2').value, 'Còn lại');
  assert.equal(s4.getCell('L2').value, '% HT Target');
  assert.equal(s4.getCell('N2').value, '% Dự kiến');
  // Phước CE Samsung: 25/12 baseline = 38.4, 26/12 daily = 2.8, Lũy kế = SUM(D4,F4) = 41.2
  assert.equal(s4.getCell('D4').value, 38.4);
  assert.equal(s4.getCell('F4').value, 2.8);
  assert.equal(s4.getCell('H4').value.result, 41.2);
  assert.match(s4.getCell('H4').value.formula, /SUM\(D4,F4\)/);
  // Phước Tivi TCL: 8.1 >= 5 => Đạt
  assert.equal(s4.getCell('J5').value.result, 'Đạt');
});

test('maps 01/01 closing report to previous December month and treats day 02 as 01/MM sales day', async () => {
  const bytes = await createDailySummaryWorkbook({
    shop: '1435',
    days: [
      {
        date: '2026-12-02', // sales on 01/12/2026
        dayTarget: 131,
        store: { actual: 150, loan: 80, target: 3796, forecast: null, ssg: 10, installment: 53 },
        people: [{ id: '62051', name: 'Trần Đại Phước', revenue: 40, target: 633, deferred: 20, installmentRate: 50 }],
        monthlyCategories: [{ name: 'CE Samsung', target: 233, actual: 12, projected: 160 }],
        detail: [{ id: '62051', name: 'CE Samsung', basis: 'monthly', target: 45, actual: 3, projected: 206 }],
      },
      {
        date: '2027-01-01', // sales on 31/12/2026
        dayTarget: 131,
        store: { actual: 4950, loan: 2800, target: 3796, forecast: null, ssg: 16, installment: 57 },
        people: [{ id: '62051', name: 'Trần Đại Phước', revenue: 800, target: 633, deferred: 520, installmentRate: 65 }],
        monthlyCategories: [{ name: 'CE Samsung', target: 233, actual: 250, projected: 107.3 }],
        detail: [{ id: '62051', name: 'CE Samsung', basis: 'monthly', target: 45, actual: 50, projected: 111.1 }],
      },
    ],
  });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes);
  const s1 = wb.getWorksheet('1. Tổng hợp ST');
  assert.match(String(s1.getCell('A1').value), /THÁNG 12\/2026/);
  assert.equal(s1.getCell('A5').value.toISOString().slice(0, 10), '2026-12-01');
  assert.equal(s1.getCell('A6').value.toISOString().slice(0, 10), '2026-12-31');
  assert.equal(s1.getCell('D5').value.result, 150);
  assert.match(s1.getCell('D5').value.formula, /G5/);
  assert.equal(s1.getCell('H5').value.result, 80);

  const s2 = wb.getWorksheet('2. Nhân viên theo ngày');
  // Since salesDate is 01/12, label is "01/12" (not "LK đến")
  assert.equal(s2.getCell('E2').value, '01/12');
  assert.equal(s2.getCell('F2').value, '31/12');

  const s3 = wb.getWorksheet('3. Ngành hàng theo ngày');
  assert.ok(Math.abs(s3.getCell('I3').value.result - (250 / 233)) < 1e-6);
});

test('styles dayGoal highlight and green Đạt in store dashboard Excel', async () => {
  const bytes = await createDashboardWorkbook({
    title: 'Lũy kế siêu thị',
    shop: '1435',
    period: '',
    date: '2026-12-26',
    sheets: [{
      name: 'Lũy kế siêu thị',
      revenueSummary: 'store',
      blocks: [
        { title: 'Doanh thu lũy kế', headers: ['Doanh thu QĐ', 'DT QĐ khoản vay', 'Target tháng', 'Doanh thu dự kiến', '% HT dự kiến'], rows: [[3850, 2290, 3796, 4940, 1.3]], percentages: [4] },
        { title: 'Ngành hàng siêu thị lũy kế', headers: ['STT', 'Ngành hàng', 'Target tháng', 'Lũy kế', 'Còn lại', '% HT', '% dự kiến'], rows: [[1, 'Tivi TCL', 31, 38, 'Đạt', 1.2258, 1.573]], percentages: [5, 6] },
        { title: 'Mục tiêu ngày', accent: 'dayGoal', headers: ['Doanh thu', 'Trả chậm (35%)'], rows: [[191.4, 66.99]], percentages: [] },
      ],
    }],
  });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes);
  const sheet = wb.worksheets[0];
  let foundDone = false;
  let foundGoal = false;
  sheet.eachRow(row => {
    row.eachCell(cell => {
      if (cell.value === 'Đạt') {
        foundDone = true;
        assert.equal(cell.font.color.argb, 'FF08783F');
      }
      if (cell.value === 'Mục tiêu ngày') {
        foundGoal = true;
        assert.equal(cell.fill.fgColor.argb, 'FF0B6E4F');
      }
    });
  });
  assert.ok(foundDone && foundGoal);
});

test('styles personal KPI card with 5-column competition table, Đạt, and achieved badge', async () => {
  const bytes = await createDashboardWorkbook({
    title: 'Nhân viên',
    shop: '1435',
    period: '',
    date: '2026-12-27',
    sheets: [{
      name: 'KPI cá nhân',
      layout: 'personal',
      cards: [{
        blocks: [
          { title: '62051 - Trần Đại Phước', headers: ['Target QĐ', 'Lũy kế QĐ', '% HT Target', 'DT trả chậm', 'Tỉ trọng trả chậm'], rows: [[633, 680, 1.074, 420, 0.618]], percentages: [2, 4] },
          {
            title: 'Thi đua ngành hàng',
            badge: { text: 'Đạt 2/3 NH', good: true },
            headers: ['Ngành hàng', 'Target', 'Lũy kế', 'Còn lại', '% dự kiến'],
            rows: [
              ['Tivi TCL', 5, 8.1, 'Đạt', 1.85],
              ['CE Samsung', 45, 41.2, 3.8, 1.08],
              ['Laptop', 20, 10, 10, 0.59],
            ],
            percentages: [4],
          },
        ],
      }],
    }],
  });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes);
  const sheet = wb.worksheets[0];
  let foundBadge = false;
  let foundDone = false;
  sheet.eachRow(row => {
    row.eachCell(cell => {
      if (cell.value === 'Đạt 2/3 NH') {
        foundBadge = true;
        assert.equal(cell.font.color.argb, 'FF08783F');
      }
      if (cell.value === 'Đạt') {
        foundDone = true;
        assert.equal(cell.font.color.argb, 'FF08783F');
      }
    });
  });
  assert.ok(foundBadge && foundDone);
});

test('styles redesigned Matrix Excel with merged yellow STT/Ngành hàng, below-avg red Rank 1, and Tổng đạt NH footer', async () => {
  const bytes = await createDashboardWorkbook({
    title: 'Nhân viên',
    shop: '1435',
    period: '',
    date: '2026-12-30',
    sheets: [{
      name: 'Thi đua ngành hàng',
      layout: 'matrix',
      headings: ['62051 - Trần Đại Phước', 'TỔNG SIÊU THỊ'],
      headingStats: [
        { title: '62051 - Trần Đại Phước', rank: 1, achieved: 1, total: 3, ratio: 1 / 3, good: false, isShop: false },
        { title: 'TỔNG SIÊU THỊ', rank: null, achieved: 2, total: 3, ratio: 2 / 3, good: true, isShop: true },
      ],
      blocks: [{
        title: 'Theo dõi thi đua ngành hàng',
        headers: ['STT', 'Ngành hàng', 'Target', 'Lũy kế', '% dự kiến', 'Target', 'Lũy kế', '% dự kiến'],
        rows: [
          [1, 'Tivi TCL', 5, 6, 1.25, 30, 36, 1.25],
          [2, 'CE Samsung', 45, 35, 0.85, 230, 220, 1.02],
          [3, 'Điện thoại OPPO', 85, 40, 0.55, 500, 300, 0.65],
        ],
        percentages: [4, 7],
      }],
    }],
  });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes);
  const sheet = wb.worksheets[0];
  assert.equal(sheet.getCell('A4').value, 'STT');
  assert.equal(sheet.getCell('A4').fill.fgColor.argb, 'FFFFDF69');
  assert.equal(sheet.getCell('B4').value, 'Ngành hàng');
  assert.equal(sheet.getCell('B4').fill.fgColor.argb, 'FFFFDF69');
  // Rank 1 below 50% average => red-tinted header & red footer
  assert.match(String(sheet.getCell('C4').value), /🥇/);
  assert.equal(sheet.getCell('C4').fill.fgColor.argb, 'FFFDE2E5');
  assert.equal(sheet.getCell('F4').fill.fgColor.argb, 'FF0B3A82');
  // Uniform striping on Ngành hàng (white on row 6, soft blue on row 7 — NOT green D4ECAA)
  assert.equal(sheet.getCell('B6').fill.fgColor.argb, 'FFFFFFFF');
  assert.equal(sheet.getCell('B7').fill.fgColor.argb, 'FFF2F7FC');
  // 3-tier % projected heatmap
  assert.equal(sheet.getCell('E6').fill.fgColor.argb, 'FFE4F7EC');
  assert.equal(sheet.getCell('E7').fill.fgColor.argb, 'FFFEF4DD');
  assert.equal(sheet.getCell('E8').fill.fgColor.argb, 'FFFDEBEC');
  // Footer Tổng đạt NH row (row 9)
  assert.equal(sheet.getCell('A9').value, 'Tổng đạt NH');
  assert.equal(sheet.getCell('C9').value, 'Đạt 1/3 NH (33%)');
  assert.equal(sheet.getCell('C9').font.color.argb, 'FFBD2130');
  assert.equal(sheet.getCell('F9').value, 'Đạt 2/3 NH (67%)');
  assert.equal(sheet.getCell('F9').font.color.argb, 'FF08783F');
});
