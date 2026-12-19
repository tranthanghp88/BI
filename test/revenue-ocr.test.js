const test = require('node:test');
const assert = require('node:assert/strict');
const { parseRevenueCards, parseRealtimeCards } = require('../src/revenue-ocr');
const { readOverviewImage } = require('../src/overview-ocr');
const { parseExportedCompetition, parseNumber, parsePercent } = require('../src/parser');

test('handles observed decimal commas without dropping decimal digits or accepting malformed grouping', () => {
  assert.equal(parseNumber('17,91'), 17.91);
  assert.equal(parseNumber('1.086,90'), 1086.9);
  assert.equal(parseNumber('1,086.90'), 1086.9);
  assert.equal(parseNumber('1,,086'), null);
  assert.equal(parsePercent('−79,7%'), -79.7);
});

test('recognizes the exported competition grid with OCR damage and ignores the inner progress label', () => {
  const lines = [
    [16, 275, 18, 'BC Thi đua - Tháng 12/2026 - Lily kế'],
    [16, 350, 36, 'Báo cáo lưới - 1 chương trình'],
    [123, 225, 80, 'CHUGNG TRÌNH'],
    [489, 541, 83, 'TARGET'],
    [644, 806, 80, '% DỰ KIẾN HOÀN THÀNH'],
    [26, 180, 118, '− T12 - Bảo hiểm tổng'],
    [420, 445, 120, '10.00'], [533, 566, 120, '50.00'], [827, 866, 120, '55%'],
    [81, 216, 155, '12345 - Nguyễn Văn An'],
    [420, 445, 157, '5.00'], [533, 566, 157, '10.00'],
    [609, 643, 151, '50%'], [827, 866, 157, '137.5%'],
    [81, 220, 196, 'online - Online - 18001060'],
    [420, 445, 197, '2.00'],
  ].map(([left, right, top, text]) => ({ left, right, top, text }));
  const result = parseExportedCompetition(lines, 993);
  assert.equal(result.categories[0].label, 'Bảo hiểm tổng');
  assert.equal(result.records[0].employeeId, '12345');
  assert.equal(result.records[0].projected, 137.5);
  assert.equal(result.records[0].actual, 5);
  assert.equal(result.records[0].target, 10);
  assert.equal(result.records[0].completion, 50);
  assert.equal(result.records.length, 1);
});

test('reads both revenue columns, distinguishes forecast percent, and preserves blanks', () => {
  const left = 'Toàn công ty\nQuỹthờigian:6/31ngày\nDT quy đổi\n1,006\nDT dự kiến\n4,600\nTTvsTB3 thóng\n-4.8%';
  const right = 'DT quy đổi khoản vay\n—\n% HT target DT\n121.2%\nDự kiến - target 3,796\nSSG liyké\n+33.9%\nTỷlệE bill\n2.4%';
  assert.deepEqual(parseRevenueCards(left, right), {
    values: { actual: 1006, forecast: 4600, growth3m: -4.8, forecastRate: 121.2, target: 3796, ssg: 33.9, ebill: 2.4, progress: '6/31' },
    companyScope: true,
  });
  assert.equal(parseRevenueCards(left, right.replace('SSG liyké\n+33.9%', 'ở SSGlũykế\n+65.4%')).values.ssg, 65.4);
});

test('rereads the source card when OCR truncates a thousands group to two digits', async () => {
  const words = [[93, 124, 478, 28, 'DT quy đổi'], [31, 99, 532, 39, '2,34'],
    [93, 120, 671, 36, 'DT dự kiến'], [31, 130, 729, 39, '4,905']];
  const tsv = words.map(([left, width, top, height, text], index) =>
    [5, 1, index + 1, 1, 1, 1, left, top, width, height, 97, text].join('\t')).join('\n');
  const scan = async confirmed => {
    const regions = [];
    const ocr = { recognize: async image => ({ data: {
      tsv: image === 'full' ? tsv : '',
      text: image === 'full' || image === 'left' ? words.map(row => row[4]).join('\n') :
        image === 'right' ? '% HT target DT\n129.2%' : confirmed && image === 'retry-3' ? confirmed : '2,347',
    } }) };
    const result = await readOverviewImage(ocr, { image:'full', width:868, height:1885,
      crop: async (box, scale) => {
        if (box.top === 0) return box.left === 0 ? 'left' : 'right';
        regions.push([box, scale]);
        return `retry-${scale}`;
      },
    });
    assert.deepEqual(regions.map(([, scale]) => scale), [2, 3]);
    assert.ok(regions.every(([box]) => box.top <= 532 && box.top + box.height >= 571 && box.top + box.height < 671));
    assert.equal(result.values.forecast, 4905);
    return result;
  };
  assert.equal((await scan()).values.actual, 2347);
  const conflicting = await scan('2,349');
  assert.equal(conflicting.values.actual, null);
  assert.match(conflicting.warning, /Cần kiểm tra DT quy đổi/);
});

test('reads daily realtime cards and leaves unavailable installment share blank', () => {
  const left = 'DT quy đổi\n36\nDT dự kiến ngày\n110\nTTvsTB3thóng\n-79.7%';
  const right = 'DT quy đổi khoản vay\n—\n% HT target ngày\n33.1%\nTarget ngày 108\nSSG hém nay\n-60.3%\nTỷ trọng trả chậm\n—';
  const { values } = parseRealtimeCards(left, right);
  assert.equal(values.actual, 36);
  assert.equal(values.loan, 0);
  assert.equal(values.growth3m, -79.7);
  assert.equal(values.ssg, -60.3);
  assert.equal(values.installment, undefined);
  assert.equal(values.completion, 33.1);
  assert.equal(values.target, 108);
  assert.equal(parseRealtimeCards(left, right.replace('33.1%\n', '').replace('Target ngày 108', 'Target ngày: 1,108 tr')).values.target, 1108);
  assert.equal(parseRealtimeCards(left, right.replace('Target ngày 108', 'Dự kiến - target 3,796')).values.target, undefined);
  const blankPreserved = parseRealtimeCards(left, right.replace('Tỷ trọng trả chậm\n—', 'Tỷ trọng trả chậm\n19.25%'),
    { preserveBlank: true }).values;
  assert.equal(blankPreserved.loan, undefined);
  assert.equal(blankPreserved.installment, 19.25);
  assert.throws(() => parseRealtimeCards(left.replace('dự kiến ngày', 'dự kiến'), right), /ảnh doanh thu realtime/);
});

test('reads the Doanh thu QĐ column separately from loan and installment amounts', async () => {
  const lines = [
    [62, 150, 806, 'NHÂN VIÊN /'], [299, 89, 830, 'DOANH'], [298, 91, 856, 'THU QÐ'],
    [434, 73, 816, 'DT QĐ'], [430, 82, 842, 'KHOẢN'], [450, 44, 866, 'VAY'],
    [674, 82, 828, 'DT TRẢ'], [672, 89, 855, 'GÓP QĐ'],
    [74, 149, 930, 'Nguyễn Văn An'], [355, 40, 952, '590'], [505, 12, 952, '0'], [724, 39, 952, '393'],
    [73, 94, 970, 'id: 66794'], [450, 232, 1050, '1-1 / Tổng 1 dòng'],
  ];
  const scan = async includeRevenue => {
    const words = includeRevenue ? lines : lines.filter((_, index) => index !== 1 && index !== 2);
    const tsv = words.map(([left, width, top, text], index) =>
      [5, 1, index + 1, 1, 1, 1, left, top, width, 18, 98, text].join('\t')).join('\n');
    const ocr = { recognize: async () => ({ data: { tsv, text: words.map(row => row[3]).join('\n') } }) };
    return readOverviewImage(ocr, { width: 868, height: 1200 });
  };
  const full = await scan(true);
  assert.equal(full.employeeRevenueColumn, true);
  assert.equal(full.rows[0].revenue, 590);
  assert.equal(full.rows[0].deferred, 393);
  const cropped = await scan(false);
  assert.equal(cropped.employeeRevenueColumn, false);
  assert.equal(cropped.rows[0].revenue, undefined);
  assert.equal(cropped.rows[0].deferred, 393);
});
