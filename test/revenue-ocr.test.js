const test = require('node:test');
const assert = require('node:assert/strict');
const { parseRevenueCards, parseRealtimeCards } = require('../src/revenue-ocr');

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
