const test = require('node:test');
const assert = require('node:assert/strict');
const { parseRevenueCards, parseRealtimeCards } = require('../src/revenue-ocr');
const { parseExportedCompetition } = require('../src/parser');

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
  ].map(([left, right, top, text]) => ({ left, right, top, text }));
  const result = parseExportedCompetition(lines, 993);
  assert.equal(result.categories[0].label, 'Bảo hiểm tổng');
  assert.equal(result.records[0].employeeId, '12345');
  assert.equal(result.records[0].projected, 137.5);
  assert.equal(result.records[0].actual, 5);
  assert.equal(result.records[0].target, 10);
});

test('reads both revenue columns, distinguishes forecast percent, and preserves blanks', () => {
  const left = 'Toàn công ty\nQuỹthờigian:6/31ngày\nDT quy đổi\n1,006\nDT dự kiến\n4,600\nTTvsTB3 thóng\n-4.8%';
  const right = 'DT quy đổi khoản vay\n—\n% HT target DT\n121.2%\nDự kiến - target 3,796\nSSG liyké\n+33.9%\nTỷlệE bill\n2.4%';
  assert.deepEqual(parseRevenueCards(left, right), {
    values: { actual: 1006, forecast: 4600, growth3m: -4.8, forecastRate: 121.2, target: 3796, ssg: 33.9, ebill: 2.4, progress: '6/31' },
    companyScope: true,
  });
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
  assert.equal(values.target, undefined);
  assert.throws(() => parseRealtimeCards(left.replace('dự kiến ngày', 'dự kiến'), right), /ảnh doanh thu realtime/);
});
