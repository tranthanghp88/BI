const test = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const { parseScreenshot, mergeScans } = require('../src/parser');
const { createWorkbook } = require('../src/export');

function line(text, left, top, lineNumber) {
  const words = text.split(' ');
  let x = left;
  return words.map((word, index) => {
    const width = Math.max(12, word.length * 11);
    const row = [5, 1, lineNumber, 1, 1, index + 1, x, top, width, 24, 96, word].join('\t');
    x += width + 7;
    return row;
  }).join('\n');
}

function fixture() {
  return [
    line('BC Thi đua - Tháng 11/2026 - Lũy kế', 30, 40, 1),
    line('Siêu thị 507 - Lưới', 30, 90, 2),
    line('— T11- Camera [DT', 58, 250, 3),
    line('8.00', 900, 255, 4), line('9.96', 1160, 255, 5), line('96.4%', 1780, 258, 6),
    line('132108 - Dinh Thu Trang', 174, 420, 7),
    line('1.31', 900, 425, 8), line('1.99', 1160, 425, 9), line('78.9%', 1780, 428, 10),
    line('T11- VAS [SL', 100, 510, 11),
    line('42', 920, 515, 12), line('50', 1180, 515, 13), line('100.8%', 1770, 518, 14),
  ].join('\n');
}

test('reads employee rows and keeps collapsed categories', () => {
  const data = parseScreenshot(fixture(), 2126);
  assert.equal(data.metadata.period, 'Tháng 11/2026');
  assert.equal(data.categories.length, 2);
  assert.equal(data.employees[0].id, '132108');
  assert.equal(data.records.length, 1);
  assert.deepEqual(data.records[0].issues, []);
  assert.equal(data.records[0].actual, 1.31);
  assert.equal(data.categories[1].hasDetails, false);
});

test('reads mobile rows with separate IDs and uses projected completion', () => {
  const tsv = [
    line('CHƯƠNG TRÌNH', 62, 268, 1),
    line('Home Credit', 72, 342, 2),
    line('139.92', 354, 356, 3), line('1086.9', 464, 356, 4), line('129.7%', 677, 356, 5),
    line('Phạm Văn', 112, 425, 6), line('Minh', 112, 450, 7), line('id:', 112, 474, 8), line('90123', 150, 475, 14),
    line('15.00', 367, 450, 9), line('150.', 484, 450, 10), line('25', 531, 450, 11),
    line('10%', 602, 450, 12), line('1,182.4%', 669, 450, 13),
  ].join('\n');
  const data = parseScreenshot(tsv, 868);
  assert.equal(data.employees[0].id, '90123');
  assert.equal(data.employees[0].name, 'Phạm Văn Minh');
  assert.equal(data.records[0].target, 150.25);
  assert.equal(data.records[0].projected, 1182.4);
});

test('merges repeated scans by category and employee', () => {
  const first = parseScreenshot(fixture(), 2126);
  const second = structuredClone(first);
  second.records[0].actual = 1.5;
  second.employees[0].name = 'Đinh Thu Trang';
  const merged = mergeScans([first, second]);
  assert.equal(merged.records.length, 1);
  assert.equal(merged.records[0].actual, 1.5);
  assert.equal(merged.employees[0].name, 'Đinh Thu Trang');
});

test('accepts a mobile crop with a partially read ID label and wider KPI columns', () => {
  const data = parseScreenshot([
    line('CHƯƠNG TRINH', 65, 295, 1), line('TARGET', 465, 299, 2),
    line('Loa DT', 75, 379, 3), line('1.38', 387, 388, 4), line('11.70', 521, 388, 5),
    line('DMM_HPH_NDS', 96, 450, 13), line('1.23', 387, 461, 14), line('10.25', 521, 461, 15),
    line('54%', 739, 388, 6), line('Phạm Văn Minh', 115, 566, 7), line('d: 90123', 120, 595, 8),
    line('1.38', 386, 575, 9), line('1.95', 520, 575, 10), line('70.8%', 616, 575, 11),
    line('323.7%', 704, 575, 12),
  ].join('\n'), 868);
  assert.equal(data.categories[0].label, 'Loa');
  assert.equal(data.categories[0].unit, 'revenue');
  assert.equal(data.categories[0].shopActual, 1.23);
  assert.equal(data.categories[0].shopTarget, 10.25);
  assert.equal(data.records[0].target, 1.95);
  assert.equal(data.records[0].projected, 323.7);
  assert.ok(data.employees[0].idBox);
});

test('exports the reference layout with numeric percentages and blank collapsed detail', async () => {
  const data = parseScreenshot(fixture(), 2126);
  data.metadata.shop = 'Siêu thị Nhập Tay';
  data.metadata.reportDate = '2026-12-01';
  const colors = { greenFill: '#112233', greenText: '#445566', redFill: '#778899', redText: '#aabbcc' };
  const bytes = await createWorkbook({ data, colors, categoryIds: data.categories.map(x => x.id), employeeIds: ['132108'], metricKeys: ['target', 'actual', 'projected'], includeShop: true });
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes);
  const sheet = workbook.worksheets[0];
  assert.equal(sheet.getCell('A1').value, null);
  assert.match(sheet.getCell('C1').value, /SIÊU THỊ NHẬP TAY/);
  assert.equal(sheet.getCell('H1').value.toISOString().slice(0, 10), '2026-12-01');
  assert.equal(sheet.getCell('H1').numFmt, '"Ngày: "dd/mm/yyyy');
  assert.equal(sheet.getCell('I1').value, null);
  assert.equal(sheet.getCell('F2').value, 'SIÊU THỊ NHẬP TAY');
  assert.equal(sheet.getCell('B4').value, 'T11 - Camera');
  assert.equal(sheet.getCell('C4').value, 1.99);
  assert.equal(sheet.getCell('D4').value, 1.31);
  assert.equal(sheet.getCell('E4').value, 0.789);
  assert.equal(sheet.getCell('E4').numFmt, '0.0%');
  assert.equal(sheet.getCell('E4').font.color.argb, 'FFAABBCC');
  assert.equal(sheet.getCell('E4').fill.fgColor.argb, 'FF778899');
  assert.equal(sheet.getCell('H5').font.color.argb, 'FF445566');
  assert.equal(sheet.getCell('H5').fill.fgColor.argb, 'FF112233');
  assert.equal(sheet.getCell('E3').value, 'HOÀN THÀNH\nDỰ KIẾN');
  assert.equal(sheet.conditionalFormattings.length, 2);
  assert.deepEqual(sheet.conditionalFormattings[0].rules.map(rule => rule.formulae[0]), ['AND(E4>=1,E4<>"")', 'AND(E4<1,E4<>"")']);
  assert.equal(sheet.conditionalFormattings[0].rules[0].style.font.color.argb, 'FF445566');
  assert.equal(sheet.conditionalFormattings[0].rules[0].style.fill.fgColor.argb, 'FF112233');
  assert.equal(sheet.getCell('C5').value, null);
  assert.equal(sheet.getCell('F5').value, 50);
  assert.equal(sheet.getCell('G5').value, 42);
  assert.equal(sheet.getCell('H5').value, 1.008);
  assert.equal(sheet.views[0].xSplit, 2);
});

test('keeps projected completion even when other metrics are turned off', async () => {
  const data = parseScreenshot(fixture(), 2126);
  const bytes = await createWorkbook({ data, categoryIds: [data.categories[0].id], employeeIds: ['132108'], metricKeys: ['actual'], includeShop: false });
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes);
  const sheet = workbook.worksheets[0];
  assert.equal(sheet.getCell('E3').value, null);
  assert.equal(sheet.rowCount, 4);
  assert.equal(sheet.getCell('C3').value, 'LŨY KẾ');
  assert.equal(sheet.getCell('C4').value, 1.31);
  assert.equal(sheet.getCell('D3').value, 'HOÀN THÀNH\nDỰ KIẾN');
  assert.equal(sheet.getCell('D4').value, 0.789);
});

test('uses green at exactly 100% and red just below 100%', async () => {
  const data = parseScreenshot(fixture(), 2126);
  const input = { data, categoryIds: [data.categories[0].id], employeeIds: ['132108'], metricKeys: [], includeShop: false };
  data.records[0].projected = 100;
  const greenWorkbook = new ExcelJS.Workbook();
  await greenWorkbook.xlsx.load(await createWorkbook(input));
  assert.equal(greenWorkbook.worksheets[0].getCell('C4').value, 1);
  assert.equal(greenWorkbook.worksheets[0].getCell('C4').font.color.argb, 'FF00A65A');
  data.records[0].projected = 99.9;
  const redWorkbook = new ExcelJS.Workbook();
  await redWorkbook.xlsx.load(await createWorkbook(input));
  assert.ok(Math.abs(redWorkbook.worksheets[0].getCell('C4').value - 0.999) < 1e-10);
  assert.equal(redWorkbook.worksheets[0].getCell('C4').font.color.argb, 'FFE00000');
});
