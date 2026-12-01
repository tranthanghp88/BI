const ExcelJS = require('exceljs');

async function imageLayout(bytes) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes);
  const sheet = workbook.worksheets[0];
  const merges = new Map(sheet.model.merges.map(range => {
    const [start, end] = range.split(':').map(address => sheet.getCell(address));
    return [start.address, { cols: end.col - start.col + 1, rows: end.row - start.row + 1 }];
  }));
  const widths = Array.from({ length: sheet.columnCount }, (_, index) => Math.round((sheet.getColumn(index + 1).width || 12) * 7 + 5));
  const heights = Array.from({ length: sheet.rowCount }, (_, index) => Math.ceil((sheet.getRow(index + 1).height || 20) * 4 / 3));
  const cells = [];
  for (let row = 1; row <= heights.length; row++) {
    for (let col = 1; col <= widths.length; col++) {
      const cell = sheet.getCell(row, col);
      if (cell.master !== cell) continue;
      let text = cell.text;
      if (cell.value instanceof Date) {
        text = 'Ngày: ' + cell.value.toISOString().slice(0, 10).split('-').reverse().join('/');
      } else if (typeof cell.value === 'number') {
        text = cell.numFmt === '0.0%'
          ? new Intl.NumberFormat('vi-VN', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(cell.value)
          : cell.numFmt === '#,##0.00'
            ? new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cell.value)
            : cell.text;
      }
      cells.push({
        row: row - 1, col: col - 1, ...(merges.get(cell.address) || { rows: 1, cols: 1 }),
        text, fill: cell.fill?.fgColor?.argb, color: cell.font?.color?.argb,
        font: cell.font?.name, size: cell.font?.size, bold: cell.font?.bold, italic: cell.font?.italic,
        align: cell.alignment?.horizontal, border: Boolean(cell.border?.top),
      });
    }
  }
  return { widths, heights, cells };
}

module.exports = { imageLayout };
