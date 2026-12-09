const ExcelJS = require('exceljs');

const METRICS = [
  { key: 'target', label: 'TARGET', width: 13 },
  { key: 'actual', label: 'LŨY KẾ', width: 13 },
  { key: 'projected', label: 'HOÀN THÀNH\nDỰ KIẾN', width: 17 },
];

const DEFAULT_COLORS = { greenFill: 'FFEAF7EF', greenText: 'FF00A65A', redFill: 'FFFDEBEC', redText: 'FFE00000' };

function colorFromPicker(value, fallback) {
  return /^#[0-9a-f]{6}$/i.test(value || '') ? `FF${value.slice(1).toUpperCase()}` : fallback;
}

function reportDateValue(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return new Date();
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : new Date();
}

function argb(value) {
  return value.length === 6 ? `FF${value}` : value;
}

function numberOrBlank(value) {
  return Number.isFinite(value) ? value : null;
}

function styleCell(cell, { fill, bold = false, color = '181818', size = 11, align = 'center', italic = false } = {}) {
  cell.font = { name: 'Times New Roman', size, bold, italic, color: { argb: argb(color) } };
  if (fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(fill) } };
  cell.alignment = { vertical: 'middle', horizontal: align, wrapText: true };
  cell.border = {
    top: { style: 'thin', color: { argb: 'FF333333' } },
    left: { style: 'thin', color: { argb: 'FF333333' } },
    bottom: { style: 'thin', color: { argb: 'FF333333' } },
    right: { style: 'thin', color: { argb: 'FF333333' } },
  };
}

async function createWorkbook({ data, colors = {}, categoryIds, employeeIds, metricKeys, includeShop }) {
  const metrics = METRICS.filter(metric => metric.key === 'projected' || metricKeys?.includes(metric.key));
  const palette = Object.fromEntries(Object.entries(DEFAULT_COLORS).map(([key, fallback]) => [key, colorFromPicker(colors[key], fallback)]));
  const categories = data.categories.filter(category => categoryIds.includes(category.id));
  const employees = data.employees.filter(employee => employeeIds.includes(employee.id));
  if (!metrics.length || !categories.length || (!employees.length && !includeShop)) {
    throw new Error('Hãy chọn ít nhất một ngành hàng, một chỉ số và một nhóm cột.');
  }
  const groups = [...employees.map(employee => ({ id: employee.id, label: `${employee.id} - ${employee.name}`, shop: false }))];
  if (includeShop) groups.push({ id: 'shop', label: data.metadata.shop || 'CỬA HÀNG', shop: true });

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'BI - Sức khỏe siêu thị';
  workbook.created = new Date();
  workbook.calcProperties = { fullCalcOnLoad: true };
  const sheet = workbook.addWorksheet('Theo dõi thi đua', {
    views: [{ state: 'frozen', xSplit: 2, ySplit: 3, showGridLines: false }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9, margins: { left: 0.25, right: 0.25, top: 0.25, bottom: 0.25, header: 0, footer: 0 } },
  });
  sheet.getColumn(1).width = 7;
  sheet.getColumn(2).width = 42;
  groups.forEach((group, groupIndex) => {
    metrics.forEach((metric, metricIndex) => {
      sheet.getColumn(3 + groupIndex * metrics.length + metricIndex).width = metric.width;
    });
  });
  const lastColumn = 2 + groups.length * metrics.length;
  const titleEndColumn = Math.max(3, lastColumn - 1);
  const dateValueColumn = lastColumn === 3 ? 2 : lastColumn;
  const period = data.metadata.period || 'Tháng chưa xác định';
  const shop = (data.metadata.shop || 'Cửa hàng').toLocaleUpperCase('vi');
  if (titleEndColumn > 3) sheet.mergeCells(1, 3, 1, titleEndColumn);
  const title = sheet.getCell(1, 3);
  title.value = `THEO DÕI THI ĐUA NGÀNH HÀNG ${period.toLocaleUpperCase('vi')} - ${shop}`;
  title.font = { name: 'Times New Roman', size: 22, bold: true, color: { argb: 'FFFF0000' } };
  title.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  const reportDate = sheet.getCell(1, dateValueColumn);
  reportDate.value = reportDateValue(data.metadata.reportDate);
  reportDate.numFmt = '"Ngày: "dd/mm/yyyy';
  styleCell(reportDate, { bold: true, color: 'FF0000', size: 11, align: 'right' });
  sheet.getColumn(lastColumn).width = Math.max(22, sheet.getColumn(lastColumn).width);
  sheet.getRow(1).height = 52;

  sheet.mergeCells('A2:A3');
  sheet.getCell('A2').value = 'STT';
  styleCell(sheet.getCell('A2'), { bold: true, fill: 'FFFFFF', size: 12 });
  sheet.getCell('B2').value = 'NHÂN VIÊN';
  sheet.getCell('B3').value = 'NGÀNH HÀNG';
  styleCell(sheet.getCell('B2'), { bold: true, fill: '92D050', size: 13 });
  styleCell(sheet.getCell('B3'), { bold: true, fill: '92D050', size: 13 });
  sheet.getRow(2).height = 40;
  sheet.getRow(3).height = 42;
  groups.forEach((group, index) => {
    const start = 3 + index * metrics.length;
    const end = start + metrics.length - 1;
    if (end > start) sheet.mergeCells(2, start, 2, end);
    const heading = sheet.getCell(2, start);
    heading.value = group.label.toLocaleUpperCase('vi');
    styleCell(heading, { bold: true, fill: 'FFFF00', size: 13 });
    metrics.forEach((metric, metricIndex) => {
      const cell = sheet.getCell(3, start + metricIndex);
      cell.value = metric.label;
      styleCell(cell, { bold: true, fill: 'FFFF00', size: 12 });
    });
  });

  const recordMap = new Map(data.records.map(record => [`${record.categoryId}:${record.employeeId}`, record]));
  categories.forEach((category, index) => {
    const row = sheet.getRow(4 + index);
    row.height = 28;
    row.getCell(1).value = index + 1;
    styleCell(row.getCell(1), { fill: 'FFFAF0', bold: true });
    row.getCell(2).value = category.label;
    styleCell(row.getCell(2), { fill: '92D050', bold: true, italic: true, align: 'left' });
    groups.forEach((group, groupIndex) => {
      const source = group.shop ? category : recordMap.get(`${category.id}:${group.id}`);
      metrics.forEach((metric, metricIndex) => {
        const cell = row.getCell(3 + groupIndex * metrics.length + metricIndex);
        const value = numberOrBlank(source?.[metric.key]);
        cell.value = metric.key === 'projected' && value !== null ? value / 100 : value;
        const high = value !== null && value >= 100;
        styleCell(cell, {
          fill: metric.key === 'projected' && value !== null ? (high ? palette.greenFill : palette.redFill) : 'FFFAF0',
          bold: true,
          color: metric.key === 'projected' && value !== null ? (high ? palette.greenText : palette.redText) : '111111',
          align: 'right',
        });
        cell.numFmt = metric.key === 'projected' ? '0.0%' : '#,##0.00';
      });
    });
  });
  const projectedIndex = metrics.findIndex(metric => metric.key === 'projected');
  groups.forEach((group, groupIndex) => {
    const column = sheet.getColumn(3 + groupIndex * metrics.length + projectedIndex).letter;
    const firstCell = `${column}4`;
    sheet.addConditionalFormatting({
      ref: `${firstCell}:${column}${3 + categories.length}`,
      rules: [
        { type: 'expression', formulae: [`AND(${firstCell}>=1,${firstCell}<>"")`], style: { font: { color: { argb: palette.greenText } }, fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: palette.greenFill }, bgColor: { argb: palette.greenFill } } } },
        { type: 'expression', formulae: [`AND(${firstCell}<1,${firstCell}<>"")`], style: { font: { color: { argb: palette.redText } }, fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: palette.redFill }, bgColor: { argb: palette.redFill } } } },
      ],
    });
  });
  sheet.autoFilter = undefined;
  sheet.printOptions = { horizontalCentered: true };
  sheet.pageSetup.printTitlesRow = '1:3';
  sheet.pageSetup.printArea = `A1:${sheet.getColumn(lastColumn).letter}${3 + categories.length}`;
  return workbook.xlsx.writeBuffer();
}

async function createDashboardWorkbook({ title, shop, period, date, sheets }) {
  if (!Array.isArray(sheets) || sheets.length === 0 || sheets.length > 200) {
    throw new Error('Số bảng trong báo cáo không hợp lệ.');
  }
  const workbook = new ExcelJS.Workbook();
  for (const { name, blocks } of sheets) {
    const sheet = workbook.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 3 }] });
    sheet.mergeCells('A1:F1');
    sheet.getCell('A1').value = `${title} · ${shop}`;
    styleCell(sheet.getCell('A1'), { fill: '083A8D', color: 'FFFFFF', size: 15, bold: true, align: 'left' });
    sheet.getRow(1).height = 29;
    sheet.getCell('A2').value = period;
    sheet.getCell('D2').value = reportDateValue(date);
    sheet.getCell('D2').numFmt = '"Ngày chốt: "dd/mm/yyyy';
    sheet.addRow([]);
    for (const { title: section, headers, rows, percentages = [] } of blocks) {
      if (!Array.isArray(headers) || !Array.isArray(rows) || headers.length < 1 || headers.length > 12) {
        throw new Error('Cột hoặc dòng báo cáo không hợp lệ.');
      }
      const heading = sheet.addRow([section]);
      if (headers.length > 1) sheet.mergeCells(heading.number, 1, heading.number, headers.length);
      styleCell(heading.getCell(1), { fill: '083A8D', color: 'FFFFFF', bold: true, align: 'left' });
      const header = sheet.addRow(headers);
      header.eachCell(cell => styleCell(cell, { fill: 'FFDF69', bold: true, align: 'left' }));
      for (const [index, values] of rows.entries()) {
        const row = sheet.addRow(values.map(value => typeof value === 'string' ? value : numberOrBlank(value)));
        row.eachCell((cell, column) => {
          const numeric = typeof cell.value === 'number';
          if (numeric) cell.numFmt = percentages.includes(column - 1) ? '0.00%'
            : Number.isInteger(cell.value) ? '#,##0' : '#,##0.00';
          styleCell(cell, { fill: index % 2 ? 'EDF5FF' : 'FFFFFF', align: numeric ? 'right' : 'left' });
        });
      }
      sheet.addRow([]);
    }
    for (const column of sheet.columns) column.width = [24, 34, 32, 24, 18, 19][column.number - 1] || 18;
  }
  return workbook.xlsx.writeBuffer();
}

module.exports = { createWorkbook, createDashboardWorkbook, METRICS };
