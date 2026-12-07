const test = require('node:test');
const assert = require('node:assert/strict');
const { parseRevenueCards } = require('../src/revenue-ocr');

test('reads both revenue columns, distinguishes forecast percent, and preserves blanks', () => {
  const left = 'Toàn công ty\nQuỹthờigian:6/31ngày\nDT quy đổi\n1,006\nDT dự kiến\n4,600\nTTvsTB3 thóng\n-4.8%';
  const right = 'DT quy đổi khoản vay\n—\n% HT target DT\n121.2%\nDự kiến - target 3,796\nSSG liyké\n+33.9%\nTỷlệE bill\n2.4%';
  assert.deepEqual(parseRevenueCards(left, right), {
    values: { actual: 1006, forecast: 4600, growth3m: -4.8, forecastRate: 121.2, target: 3796, ssg: 33.9, ebill: 2.4, progress: '6/31' },
    companyScope: true,
  });
});
