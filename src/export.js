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
  for (const { name, blocks, layout, cards, headings, headingStats, revenueSummary } of sheets) {
    const sheet = workbook.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 3 }] });
    const personal = layout === 'personal';
    const matrix = layout === 'matrix';
    const lastCol = personal ? 23 : Math.max(6, ...blocks.map(block => block.headers.length));
    const titleCol = matrix ? 1 : 1;
    sheet.mergeCells(1, titleCol, 1, lastCol);
    const heading = matrix ? `Theo dõi thi đua ngành hàng · Tháng ${date.slice(5, 7)}/${date.slice(0, 4)}` : layout ? name : title;
    const titleCell = sheet.getCell(1, titleCol);
    titleCell.value = `${heading} · ${shop}`;
    styleCell(titleCell, { fill: '083A8D', color: 'FFFFFF', size: 15, bold: true, align: 'left' });
    sheet.getRow(1).height = 29;
    sheet.getCell('A2').value = period;
    sheet.mergeCells(2, lastCol - 1, 2, lastCol);
    const dateCell = sheet.getCell(2, lastCol - 1);
    dateCell.value = reportDateValue(date);
    dateCell.numFmt = '"Ngày chốt: "dd/mm/yyyy';
    function personalBorders(cell, { left, right, top, bottom }) {
      const edge = strong => ({ style: strong ? 'medium' : 'thin', color: { argb: strong ? 'FF325985' : 'FFD1DEEC' } });
      cell.border = { left: edge(left), right: edge(right), top: edge(top), bottom: edge(bottom) };
    }
    const rankPrefix = r => r === 1 ? '🥇 ' : r === 2 ? '🥈 ' : r === 3 ? '🥉 ' : Number.isFinite(r) ? `#${r} ` : '';
    const matrixStats = matrix ? (headingStats || headings.map((title, idx) => ({
      title, rank: idx + 1, achieved: 0, total: 0, ratio: null, good: true, isShop: title === 'Tổng siêu thị' || title === 'TỔNG SIÊU THỊ',
    }))) : [];
    function matrixBorders(cell, { leftStrong = false, rightStrong = false, topStrong = false, bottomStrong = false } = {}) {
      const edge = strong => ({ style: strong ? 'medium' : 'thin', color: { argb: strong ? 'FF1E4B85' : 'FFBCCBE0' } });
      cell.border = { left: edge(leftStrong), right: edge(rightStrong), top: edge(topStrong), bottom: edge(bottomStrong) };
    }
    function writeBlock(block, top, start, spans = block.headers.map(() => 1), { first = false, last = false, highlight = false, rankNum = null } = {}) {
      const { title: section, headers, rows, percentages = [], accent, actionText } = block;
      const goalPalettes = {
        dayGoal: { head: '0B6E4F', sub: 'D4F2E3', body: 'F2FBF6', subText: '0B5D3B', bodyText: '085C37' },
        weekGoal: { head: '154A96', sub: 'D8E8FC', body: 'F0F6FF', subText: '123C7A', bodyText: '0D3B7A' },
        monthRemain: { head: '9E5008', sub: 'FCE7CA', body: 'FFF8EE', subText: '7A3E06', bodyText: '8A3D04' },
      };
      const goalStyle = goalPalettes[accent] || null;
      if (!Array.isArray(headers) || !Array.isArray(rows) || headers.length < 1 || headers.length > (matrix ? 16384 : 12)) {
        throw new Error('Cột hoặc dòng báo cáo không hợp lệ.');
      }
      const span = spans.reduce((sum, amount) => sum + amount, 0);
      if (!matrix) {
        const badge = !first ? block.badge : null;
        const headRow = top++;
        if (badge?.text && span >= 3) {
          const badgeSpan = personal ? 2 : 1;
          if (span - badgeSpan > 1) sheet.mergeCells(headRow, start, headRow, start + span - badgeSpan - 1);
          if (badgeSpan > 1) sheet.mergeCells(headRow, start + span - badgeSpan, headRow, start + span - 1);
          const heading = sheet.getCell(headRow, start);
          heading.value = section;
          styleCell(heading, {
            fill: personal ? 'DBE9F9' : '083A8D',
            color: personal ? '173C6B' : 'FFFFFF',
            size: 11, bold: true, align: 'left',
          });
          if (personal) personalBorders(heading, { left: true, right: false, top: false });
          const badgeCell = sheet.getCell(headRow, start + span - badgeSpan);
          badgeCell.value = badge.text;
          styleCell(badgeCell, {
            fill: badge.good ? 'DFF4E7' : 'FDE6E8',
            color: badge.good ? '08783F' : 'BD2130',
            size: 11, bold: true, align: 'center',
          });
          if (personal) personalBorders(badgeCell, { left: false, right: true, top: false });
          const headingRow = sheet.getRow(headRow);
          headingRow.height = Math.max(headingRow.height || 0, 24);
        } else {
          if (span > 1) sheet.mergeCells(headRow, start, headRow, start + span - 1);
          const heading = sheet.getCell(headRow, start);
          heading.value = personal && first && Number.isFinite(rankNum) ? `${rankPrefix(rankNum)}${section}` : section;
          styleCell(heading, {
            fill: highlight ? '102D57' : goalStyle ? goalStyle.head : personal && !first ? 'DBE9F9' : '083A8D',
            color: personal ? first ? 'FFDF69' : '173C6B' : 'FFFFFF',
            size: highlight ? 19 : goalStyle ? 14 : first ? 15 : 11, bold: true, align: 'left',
          });
          if (highlight) sheet.getRow(heading.row).height = 34;
          else if (goalStyle) sheet.getRow(heading.row).height = 30;
          if (personal) {
            const headingRow = sheet.getRow(heading.row);
            const lines = Math.max(1, Math.ceil(String(section).length / 70));
            headingRow.height = Math.max(headingRow.height || 0, first ? 9 + lines * 20 : 23);
            personalBorders(heading, { left: true, right: true, top: first });
          }
        }
      }
      const showHeaders = !personal || headers.length !== 1;
      const data = showHeaders ? [headers, ...rows] : rows;
      for (const [index, values] of data.entries()) {
        const header = showHeaders && index === 0;
        const row = sheet.getRow(top + index);
        if (highlight) row.height = header ? 31 : 44;
        else if (goalStyle) row.height = header ? 26 : 38;
        let column = start;
        headers.forEach((label, offset) => {
          const value = values[offset];
          if (spans[offset] > 1) sheet.mergeCells(row.number, column, row.number, column + spans[offset] - 1);
          const cell = row.getCell(column);
          column += spans[offset];
          cell.value = typeof value === 'string' ? value : numberOrBlank(value);
          const numeric = typeof cell.value === 'number';
          if (numeric) cell.numFmt = percentages.includes(offset) ? '0.0%'
            : goalStyle || Number.isInteger(cell.value) ? '#,##0' : '#,##0.0';
          const projected = !header && numeric && ['% dự kiến','% HT','% HT target ngày','% HT Target ngày','% HT Target','% HT ngày'].includes(label);
          const personalThreeTier = projected && ((personal && label === '% dự kiến') || (matrix && label === '% dự kiến') || (revenueSummary === 'realtime' && label === '% HT ngày'));
          const doneGoal = !header && label === 'Còn lại' && (value === 'Đạt' || value === 'Đã về số');
          const ratioMatch = !header && label === 'Thi đua NH' && typeof value === 'string' ? value.match(/^(\d+)\s*\/\s*(\d+)$/) : null;
          const ratio = ratioMatch && Number(ratioMatch[2]) > 0 ? Number(ratioMatch[1]) / Number(ratioMatch[2]) : null;
          const primary = highlight && !header && (offset === 0 || offset === (revenueSummary === 'realtime' ? 2 : 4));
          const personalHeroVal = personal && first && !header && offset <= 2;
          const matrixGroupIdx = matrix && offset >= 2 ? Math.floor((offset - 2) / 3) : -1;
          const matrixSubIdx = matrix && offset >= 2 ? (offset - 2) % 3 : -1;
          const matrixIsShop = matrix && matrixGroupIdx >= 0 && Boolean(matrixStats[matrixGroupIdx]?.isShop);
          const matrixHeatmapFill = matrix && personalThreeTier
            ? (value >= 1 ? 'E4F7EC' : value >= 0.8 ? 'FEF4DD' : 'FDEBEC')
            : null;
          styleCell(cell, {
            fill: highlight ? header ? '204B7B' : 'E8F1FC'
              : goalStyle ? (header ? goalStyle.sub : goalStyle.body)
              : personalHeroVal ? (offset === 0 ? 'E9F2FE' : offset === 1 ? 'EAF7EF' : 'F3F8FF')
              : !showHeaders ? 'FFF6D6'
              : matrixHeatmapFill ? matrixHeatmapFill
              : header ? (matrix && matrixIsShop ? 'DBE9FB' : matrix ? 'FFF2C2' : personal ? 'FBEFC7' : 'FFDF69')
              : matrix && matrixIsShop ? (index % 2 ? 'F4F8FF' : 'E8F1FD')
              : index % 2 ? 'FFFFFF' : (matrix ? 'F2F7FC' : 'EDF5FF'),
            color: highlight && header ? 'FFFFFF'
              : goalStyle ? (header ? goalStyle.subText : goalStyle.bodyText)
              : header && matrix && matrixIsShop ? '0B3A82'
              : personalThreeTier ? (value >= 1 ? '08783F' : value >= 0.8 ? 'B45309' : 'BD2130')
              : projected ? (value >= 1 ? '08783F' : 'BD2130')
              : doneGoal ? '08783F'
              : personalHeroVal && offset === 0 ? '0B3A82'
              : ratio !== null ? (ratio >= 0.5 ? '08783F' : 'BD2130') : '181818',
            size: primary ? 23 : goalStyle ? (header ? 12 : 18) : personalHeroVal ? 14 : highlight ? header ? 12 : 15 : 11,
            bold: highlight || Boolean(goalStyle) || personalHeroVal || header || projected || doneGoal || ratio !== null || (matrix && (offset <= 1 || matrixIsShop)),
            align: (matrix && (header || offset === 0)) ? 'center' : numeric ? 'right' : 'left',
          });
          if (personal) personalBorders(cell, { left: offset === 0, right: offset === headers.length - 1, bottom: last && index === data.length - 1 });
          if (matrix) {
            matrixBorders(cell, {
              leftStrong: offset === 0 || offset === 1 || (offset >= 2 && matrixSubIdx === 0),
              rightStrong: offset === 0 || offset === 1 || (offset >= 2 && matrixSubIdx === 2),
              topStrong: false,
              bottomStrong: header,
            });
          }
          if (personal || matrix) {
            const chars = Math.max(8, (matrix && offset === 1 ? 33 : spans[offset] * 13) - 2);
            const lines = typeof value === 'string' ? value.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / chars)), 0) : 1;
            row.height = Math.max(row.height || 0, 5 + lines * 15);
          }
        });
      }
      let nextTop = top + data.length;
      if (actionText && !matrix) {
        const actRow = sheet.getRow(nextTop++);
        if (span > 1) sheet.mergeCells(actRow.number, start, actRow.number, start + span - 1);
        const actCell = actRow.getCell(start);
        actCell.value = `Hành động tuần:\n${actionText}`;
        styleCell(actCell, { fill: 'FFFFFF', color: '1A3152', size: 11, bold: false, align: 'left' });
        actRow.height = Math.max(36, 18 + actionText.split(/\r?\n/).length * 16);
      }
      return nextTop + (personal ? 0 : 1);
    }
    let top = 4;
    if (personal) {
      for (let i = 0; i < cards.length; i += 3) {
        let bottom = top;
        cards.slice(i, i + 3).forEach(({ blocks, rank: cardRank }, col) => {
          let next = top;
          for (const [index, block] of blocks.entries()) {
            const spans = block.headers.length === 5
              ? (index === 0 ? [2, 2, 1, 1, 1] : [3, 1, 1, 1, 1])
              : block.headers.length === 4 ? [3, 1, 1, 2]
              : block.headers.length === 1 ? [7] : undefined;
            next = writeBlock(block, next, 1 + col * 8, spans, { first: index === 0, last: index === blocks.length - 1, rankNum: index === 0 ? cardRank : null });
          }
          bottom = Math.max(bottom, next);
        });
        sheet.getRow(bottom).height = 14;
        top = bottom + 1;
      }
      sheet.views = [{ state: 'frozen', ySplit: 3, showGridLines: false }];
      for (let col = 1; col <= lastCol; col++) sheet.getColumn(col).width = col % 8 === 0 ? 4 : 14;
    } else if (matrix) {
      // Write subheader & data rows first, then merge A4:A5 (STT) and B4:B5 (Ngành hàng) and add styled group headers + footer row
      const nextAfterData = writeBlock(blocks[0], top + 1, 1);
      sheet.mergeCells(top, 1, top + 1, 1);
      sheet.mergeCells(top, 2, top + 1, 2);
      sheet.getCell(top, 1).value = 'STT';
      styleCell(sheet.getCell(top, 1), { fill: 'FFDF69', color: '122849', bold: true, align: 'center' });
      sheet.getCell(top, 2).value = 'Ngành hàng';
      styleCell(sheet.getCell(top, 2), { fill: 'FFDF69', color: '122849', bold: true, align: 'center' });
      matrixBorders(sheet.getCell(top, 1), { leftStrong: true, rightStrong: true, topStrong: true, bottomStrong: false });
      matrixBorders(sheet.getCell(top + 1, 1), { leftStrong: true, rightStrong: true, topStrong: false, bottomStrong: true });
      matrixBorders(sheet.getCell(top, 2), { leftStrong: true, rightStrong: true, topStrong: true, bottomStrong: false });
      matrixBorders(sheet.getCell(top + 1, 2), { leftStrong: true, rightStrong: true, topStrong: false, bottomStrong: true });

      matrixStats.forEach((item, index) => {
        const col = 3 + index * 3;
        sheet.mergeCells(top, col, top, col + 2);
        const cell = sheet.getCell(top, col);
        const belowAvg = !item.isShop && item.ratio !== null && !item.good;
        cell.value = item.isShop ? item.title : `${rankPrefix(item.rank)}${item.title}`;
        styleCell(cell, {
          fill: item.isShop ? '0B3A82' : belowAvg ? 'FDE2E5' : 'FFDF69',
          color: item.isShop ? 'FFDF69' : belowAvg ? '9F1239' : '122849',
          bold: true, align: 'center',
        });
        for (let k = 0; k < 3; k++) {
          matrixBorders(sheet.getCell(top, col + k), { leftStrong: k === 0, rightStrong: k === 2, topStrong: true, bottomStrong: false });
        }
      });
      sheet.getRow(top).height = 34;

      // Footer row: Tổng đạt NH
      const footRowIdx = nextAfterData - 1;
      const footRow = sheet.getRow(footRowIdx);
      footRow.height = 28;
      sheet.mergeCells(footRowIdx, 1, footRowIdx, 2);
      const lblCell = footRow.getCell(1);
      lblCell.value = 'Tổng đạt NH';
      styleCell(lblCell, { fill: 'FFF2C2', color: '08347A', bold: true, align: 'center' });
      matrixBorders(footRow.getCell(1), { leftStrong: true, rightStrong: false, topStrong: true, bottomStrong: true });
      matrixBorders(footRow.getCell(2), { leftStrong: false, rightStrong: true, topStrong: true, bottomStrong: true });
      matrixStats.forEach((item, index) => {
        const col = 3 + index * 3;
        sheet.mergeCells(footRowIdx, col, footRowIdx, col + 2);
        const pctNum = item.total > 0 ? Math.round((item.achieved / item.total) * 100) : 0;
        const c = footRow.getCell(col);
        c.value = item.total > 0 ? `Đạt ${item.achieved}/${item.total} NH (${pctNum}%)` : '—';
        styleCell(c, {
          fill: item.good ? 'E4F7EC' : 'FDEBEC',
          color: item.good ? '08783F' : 'BD2130',
          bold: true, align: 'center',
        });
        for (let k = 0; k < 3; k++) {
          matrixBorders(footRow.getCell(col + k), { leftStrong: k === 0, rightStrong: k === 2, topStrong: true, bottomStrong: true });
        }
      });
      sheet.views = [{ state: 'frozen', xSplit: 2, ySplit: 5 }];
      for (let col = 1; col <= lastCol; col++) sheet.getColumn(col).width = col === 1 ? 7 : col === 2 ? 34 : 14;
    } else {
      for (const [index, block] of blocks.entries()) top = writeBlock(block, top, 1, undefined, { highlight: Boolean(revenueSummary) && index === 0 });
      for (const column of sheet.columns) column.width = [10, 14, 28, 16, 16, 14, 16, 16, 16][column.number - 1] || 16;
    }
  }
  return workbook.xlsx.writeBuffer();
}

module.exports = { createWorkbook, createDashboardWorkbook, METRICS };
