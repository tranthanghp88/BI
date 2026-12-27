const test = require('node:test');
const assert = require('node:assert/strict');
const { parseObserved, validateRow, classify, safeThresholds } = require('../src/ocr-validator');
const { filterGray, estimateSkew, decimalFromGray, isDarkRgba, normalizeForOcr } = require('../src/ocr-preprocessor');
const { rereadCell } = require('../src/ocr-pipeline');
const { parseExportedCompetition, chooseBestName, cleanMobileHeading, matchCategoryName } = require('../src/parser');
const { verifyCell } = require('../src/ai-verification');

test('validates observed values without using forecasts or filling unreadable values with zero', () => {
  assert.equal(parseObserved('1,086.90', 'number'), 1086.9);
  assert.equal(parseObserved('1.086,90', 'number'), 1086.9);
  assert.equal(parseObserved('11..2', 'number'), null);
  assert.equal(parseObserved('—', 'number'), null);
  assert.equal(parseObserved('0', 'number'), 0);
  assert.equal(parseObserved('NV-62117', 'id'), 'NV-62117');
  assert.equal(parseObserved('29/02/2025', 'date'), null);
  assert.equal(parseObserved('29/02/2024', 'date'), '29/02/2024');
  assert.equal(validateRow({ actual: 5, target: 10, projected: 137.5 }).size, 0);
  assert.equal(validateRow({ actual: 5, target: 10, completion: 49.96 }).size, 0);
  assert.equal(validateRow({ actual: 5, target: 10, completion: 500 }).size, 3);
  assert.equal(classify({ valid:true, value:0, confidence:null }, safeThresholds()), 'review');
  assert.equal(classify({ valid:true, value:0, confidence:97 }, safeThresholds()), 'ok');
});

test('filters only the working image and skips deskew on empty input', () => {
  const data = new Uint8Array(120 * 24).fill(230);
  data[1110] = 60;
  const clean = filterGray(data, 120, 24, 'adaptive');
  assert.equal(data[1110], 60);
  assert.equal(clean[1110], 0);
  assert.equal(estimateSkew(data, 120, 24), 0);
});

test('recovers a lost decimal only when the original pixels show a fractional separator', () => {
  const width = 24, height = 14;
  const gray = new Uint8Array(width * height).fill(255);
  for (const left of [1, 6, 13, 18]) {
    for (let y = 3; y < 11; y++) gray.fill(65, y * width + left, y * width + left + 3);
  }
  gray[10 * width + 10] = 65;
  assert.equal(decimalFromGray(gray, width, height, '7182'), 71.82);
  gray[10 * width + 10] = 255;
  assert.equal(decimalFromGray(gray, width, height, '7182'), null);
});

test('uses only the provided cell for OCR and keeps unavailable confidence null', async () => {
  const box = {left: 10,top:20,width:40,height:12};
  const input = { preprocess: async (captured, variant) => {
    assert.deepEqual(captured, box);
    assert.equal(variant, 'adaptive');
    return 'cropped image';
  } };
  const ocr = { recognize: async (image, options) => {
    assert.equal(image, 'cropped image');
    assert.match(options.tessedit_char_whitelist, /%/);
    return { data: { text: '81.2%', tsv: '' } };
  } };
  assert.deepEqual(await rereadCell(ocr, input, { box, type:'percent' }), {
    raw:'81.2%', value:81.2, confidence:null, variant:'adaptive',
  });
});

test('requests fixed Gemini output without an inferred value and rejects extra fields', async () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL9sAAAAASUVORK5CYII=';
  const request = async (url, options) => {
    assert.match(url, /^https:\/\/generativelanguage\.googleapis\.com\//);
    assert.equal(options.headers['x-goog-api-key'], 'test-key');
    const input = JSON.parse(options.body);
    assert.deepEqual(input.generationConfig.responseJsonSchema.required, ['value']);
    assert.equal(input.contents[0].parts[1].inlineData.data, png.split(',')[1]);
    return { ok:true, json:async()=>({candidates:[{content:{parts:[{text:'{"value":null}'}]}}]}) };
  };
  assert.deepEqual(await verifyCell({image:png,type:'number'}, 'test-key', 'gemini-test', request), {value:null});
  await assert.rejects(verifyCell({image:png,type:'number'}, 'test-key', 'gemini-test', async()=>({
    ok:true, json:async()=>({candidates:[{content:{parts:[{text:'{"value":"7","other":"8"}'}]}}]}),
  })), /Invalid verification result/);
});

test('detects dark mode, suppresses light-mode watermarks, and preserves colored text ink', () => {
  // Light-mode 4x1 strip: white bg, light gray watermark (230), orange text (245,158,11), dark charcoal (30)
  const light = new Uint8Array([
    255, 255, 255, 255,
    230, 232, 235, 255,
    245, 158, 11, 255,
    30, 30, 30, 255,
  ]);
  assert.equal(isDarkRgba(light), false);
  const normLight = normalizeForOcr(light);
  assert.equal(normLight.dark, false);
  assert.equal(normLight.gray[0], 255); // background stays white
  assert.equal(normLight.gray[1], 255); // watermark erased to white
  assert.ok(normLight.gray[2] < 25, 'orange text becomes dark ink');
  assert.ok(normLight.gray[3] < 25, 'charcoal text stays dark');

  // Dark-mode 4x1 strip: dark bg (20), dark bg (22), dark bg (24), bright orange text (245,158,11)
  const dark = new Uint8Array([
    20, 22, 26, 255,
    22, 24, 28, 255,
    24, 26, 30, 255,
    245, 158, 11, 255,
  ]);
  assert.equal(isDarkRgba(dark), true);
  const normDark = normalizeForOcr(dark);
  assert.equal(normDark.dark, true);
  assert.equal(normDark.gray[0], 255); // dark background inverted to white
  assert.ok(normDark.gray[3] < 30, 'bright text inverted to dark ink');
});

test('votes across repeated employee names and strips corrupted badges and star icons', () => {
  assert.equal(chooseBestName([
    { text: 'Tran Văn Thắng', confidence: 90 },
    { text: 'Trần Văn Thắng', confidence: 95 },
    { text: 'Trần Văn Thắng', confidence: 96 },
  ]), 'Trần Văn Thắng');
  assert.equal(cleanMobileHeading('Y Tivi TCL Dpr'), 'Tivi TCL');
  assert.equal(cleanMobileHeading('Bảo hiểm NCC Dĩ'), 'Bảo hiểm NCC');
  assert.equal(cleanMobileHeading('Sim | sL'), 'Sim');

  const lines = [
    [16, 275, 18, 'BC Thi đua - Tháng 11/2026 - Lũy kế', 95],
    [123, 225, 80, 'CHƯƠNG TRÌNH', 95],
    [489, 541, 83, 'TARGET', 95],
    [644, 806, 80, '% DỰ KIẾN HOÀN THÀNH', 95],
    [26, 180, 118, '— T11 - Sim [St', 82],
    [420, 445, 120, '63', 96], [533, 566, 120, '128', 97], [827, 866, 120, '59.1%', 95],
    [81, 216, 155, '62117 - Tran Văn Thắng', 88],
    [420, 445, 157, '15', 96], [533, 566, 157, '26', 96], [827, 866, 157, '69.2%', 95],
    [26, 180, 210, 'Y T11 - Tivi TCL [DT', 88],
    [420, 445, 212, '32.94', 96], [533, 566, 212, '31.00', 96], [827, 866, 212, '290.3%', 95],
    [81, 216, 248, '62117 - Trần Văn Thắng', 96],
    [420, 445, 250, '12.93', 96], [533, 566, 250, '5.17', 96], [827, 866, 250, '683.7%', 95],
  ].map(([left, right, top, text, confidence]) => ({ left, right, top, bottom: top + 14, text, confidence }));

  const parsed = parseExportedCompetition(lines, 993);
  assert.equal(parsed.categories[0].label, 'Sim');
  assert.equal(parsed.categories[0].unit, 'quantity');
  assert.equal(parsed.categories[0].target, 128);
  assert.equal(parsed.categories[1].label, 'Tivi TCL');
  assert.equal(parsed.employees[0].name, 'Trần Văn Thắng');
});

test('routes numeric vs text cells to dedicated eng/vie workers and allows tr suffix on revenue', async () => {
  const box = { left: 10, top: 20, width: 40, height: 12 };
  const input = { preprocess: async () => 'img' };
  let used = '';
  const ocr = {
    recognize: async () => { used = 'main'; return { data: { text: '', tsv: '' } }; },
    eng: {
      recognize: async (_, opts) => {
        used = 'eng:' + opts.tessedit_char_whitelist;
        return { data: { text: '332.8 tr', tsv: '' } };
      },
    },
    vie: {
      recognize: async () => {
        used = 'vie';
        return { data: { text: 'Trần Văn Thắng', tsv: '' } };
      },
    },
  };
  const rev = await rereadCell(ocr, input, { box, type: 'number', key: 'revenue', raw: '332.8 tr' });
  assert.equal(rev.value, 332.8);
  assert.match(used, /^eng:.*tr/);
  const name = await rereadCell(ocr, input, { box, type: 'text', key: 'name' });
  assert.equal(name.value, 'Trần Văn Thắng');
  assert.equal(used, 'vie');
});

test('cleans trailing single-letter OCR badges and matches truncated long categories by ~15-char prefix', () => {
  assert.equal(cleanMobileHeading('Máylocnước D'), 'Máy lọc nước');
  assert.equal(cleanMobileHeading('Máylọocnước'), 'Máy lọc nước');
  assert.equal(cleanMobileHeading('Đồnghồ & Smartwatch b'), 'Đồng hồ & Smartwatch');
  assert.equal(cleanMobileHeading('Pong hd & Smartwatch'), 'Đồng hồ & Smartwatch');
  assert.equal(cleanMobileHeading('Sim+ VAS pĩ'), 'SIM + VAS');
  assert.equal(cleanMobileHeading('Vay tién mit & Mỡ thẻ'), 'Vay tiền mặt & Mở thẻ');
  assert.equal(cleanMobileHeading('4 Điện thoại Oppo'), 'Điện thoại OPPO');
  assert.equal(cleanMobileHeading('Ww TiviTCL'), 'Tivi TCL');
  assert.equal(cleanMobileHeading('Máy lọc nướcDT'), 'Máy lọc nước');
  assert.equal(cleanMobileHeading('CE Samsung DT'), 'CE Samsung');

  const userCategories = [
    'CE Samsung',
    'Tivi TCL',
    'Máy lọc nước',
    'Máy giặt, Máy sấy, Máy rửa chén',
    'Hút bụi / Máy Lọc KK / Hút Ẩm / Tạo Ẩm',
    'Điện thoại OPPO',
    'Điện thoại Vivo & Realme',
    'Bảo hiểm tổng',
    'Bảo hiểm NCC',
    'Điều hòa Inverter công suất lớn 2 chiều',
  ];
  assert.equal(matchCategoryName('Máy giặt, Máy sấy, Máy rửa c', userCategories), 'Máy giặt, Máy sấy, Máy rửa chén');
  assert.equal(matchCategoryName('Máy giặt, Máy sấy, Máy rifac', userCategories), 'Máy giặt, Máy sấy, Máy rửa chén');
  assert.equal(matchCategoryName('Hút bụi / Máy Lọc KK / Hút Ẩm', userCategories), 'Hút bụi / Máy Lọc KK / Hút Ẩm / Tạo Ẩm');
  assert.equal(matchCategoryName('Hút bụi J Máy Loc KK [ Hat Am', userCategories), 'Hút bụi / Máy Lọc KK / Hút Ẩm / Tạo Ẩm');
  assert.equal(matchCategoryName('Điều hòa Inverter công su...', userCategories), 'Điều hòa Inverter công suất lớn 2 chiều');
  assert.equal(matchCategoryName('Điện thoại OPPO', userCategories), 'Điện thoại OPPO');
  assert.equal(matchCategoryName('4 Điện thoại Oppo', userCategories), 'Điện thoại OPPO');
  assert.equal(matchCategoryName('Ww TiviTCL DT', userCategories), 'Tivi TCL');
  assert.equal(matchCategoryName('k Máy lọc nướcDT', userCategories), 'Máy lọc nước');
  assert.equal(matchCategoryName('CE Samsung', userCategories), 'CE Samsung');
  assert.equal(matchCategoryName('Bảo hiểm tổng', userCategories), 'Bảo hiểm tổng');
  assert.equal(matchCategoryName('Ngành hàng hoàn toàn mới', userCategories), 'Ngành hàng hoàn toàn mới');
});

test('colors Thi đua NH green at >= 50% and red below 50% in Excel export', async () => {
  const ExcelJS = require('exceljs');
  const { createDashboardWorkbook } = require('../src/export');
  const buf = await createDashboardWorkbook({
    title: 'Lũy kế siêu thị',
    shop: '1596 PVĐ',
    period: '',
    date: '2026-12-19',
    sheets: [{
      name: 'Lũy kế siêu thị',
      revenueSummary: 'store',
      blocks: [
        { title: 'Doanh thu lũy kế', headers: ['Doanh thu QĐ', 'DT QĐ khoản vay', 'Target tháng', 'Doanh thu dự kiến', '% HT dự kiến'], rows: [[2631, 1459, 3796, 4463, 1.176]], percentages: [4] },
        { title: 'Hiệu quả kinh doanh', headers: ['SSG lũy kế', 'Tỷ trọng trả chậm'], rows: [[0.409, 0.554]], percentages: [0, 1] },
        {
          title: 'Doanh thu nhân viên siêu thị',
          headers: ['STT', 'User', 'Họ tên', 'Doanh thu QĐ', 'Doanh thu trả chậm', 'Thi đua NH'],
          rows: [
            [1, '62051', 'Trần Đại Phước', 479, 315, '10 / 20'],
            [2, '43201', 'Trần Thị Hiền', 486, 310, '9 / 20'],
            [3, '183171', 'Tạ Minh Hùng', 286, 131, '10 / 19'],
            [4, '234459', 'Nguyễn Tuấn Anh', 252, 85, '9 / 19'],
          ],
          percentages: [],
        },
      ],
    }],
  });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const sheet = wb.getWorksheet('Lũy kế siêu thị');
  const colors = [];
  sheet.eachRow(row => {
    const val = row.getCell(6).value;
    if (typeof val === 'string' && /^\d+\s*\/\s*\d+$/.test(val)) {
      colors.push([val, row.getCell(6).font?.color?.argb, row.getCell(6).font?.bold]);
    }
  });
  assert.deepEqual(colors, [
    ['10 / 20', 'FF08783F', true],
    ['9 / 20', 'FFBD2130', true],
    ['10 / 19', 'FF08783F', true],
    ['9 / 19', 'FFBD2130', true],
  ]);
});

test('accepts dot as decimal separator and auto-groups thousands in numeric inputs', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const ctx = { document: { getElementById: () => null } };
  vm.runInNewContext(src.slice(0, src.indexOf('document.addEventListener')), ctx);

  assert.equal(ctx.parseReportNumber('92.8'), 92.8);
  assert.equal(ctx.parseReportNumber('92,8'), 92.8);
  assert.equal(ctx.parseReportNumber('0.125'), 0.125);
  assert.equal(ctx.parseReportNumber('1000'), 1000);
  assert.equal(ctx.parseReportNumber('1.000'), 1000);
  assert.equal(ctx.parseReportNumber('1.000,5'), 1000.5);
  assert.equal(ctx.parseReportNumber('1,000.5'), 1000.5);
  assert.equal(ctx.parseReportNumber('30.2%'), 30.2);
  assert.equal(ctx.formatInputNumber(92.8), '92,8');
  assert.equal(ctx.formatInputNumber(1000), '1.000');

  const makeField = value => ({
    value,
    selectionStart: value.length,
    selectionEnd: value.length,
    selectionDirection: 'none',
    setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; },
  });
  const dot = makeField('92.');
  ctx.groupNumberInput(dot, { inputType: 'insertText', data: '.' });
  assert.equal(dot.value, '92,');

  const thousand = makeField('1000');
  ctx.groupNumberInput(thousand, { inputType: 'insertText', data: '0' });
  assert.equal(thousand.value, '1.000');

  const pasted = makeField('92.8');
  ctx.groupNumberInput(pasted, { inputType: 'insertFromPaste', data: '92.8' });
  assert.equal(pasted.value, '92,8');
});

test('actualOnly mode scans only actual/shopActual and skips target/completion/projected audit', async () => {
  const { runOverviewPipeline } = require('../src/ocr-pipeline');
  const tsv = [
    'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext',
    '5\t1\t1\t1\t1\t1\t20\t20\t120\t20\t96\tBC',
    '5\t1\t1\t1\t1\t2\t150\t20\t120\t20\t96\tThi',
    '5\t1\t1\t1\t1\t3\t280\t20\t120\t20\t96\tđua',
    '5\t1\t1\t1\t2\t1\t350\t90\t90\t20\t96\tTHỰC',
    '5\t1\t1\t1\t2\t2\t445\t90\t70\t20\t96\tHIỆN',
    '5\t1\t1\t1\t3\t1\t500\t90\t80\t20\t96\tTARGET',
    '5\t1\t1\t1\t4\t1\t650\t90\t160\t20\t96\tDỰ',
    '5\t1\t1\t1\t4\t2\t820\t90\t80\t20\t96\tKIẾN',
    '5\t1\t1\t1\t5\t1\t30\t160\t180\t20\t96\tT12 - Điện tử',
    '5\t1\t1\t1\t6\t1\t40\t210\t220\t20\t96\tĐMM_HPH_NDS - 1596',
    '5\t1\t1\t1\t7\t1\t380\t210\t55\t20\t96\t210.81',
    '5\t1\t1\t1\t8\t1\t500\t210\t55\t20\t96\t999.99',
    '5\t1\t1\t1\t9\t1\t820\t210\t50\t20\t96\t99.1%',
    '5\t1\t1\t1\t10\t1\t50\t260\t210\t20\t96\t62051 - Trần Đại Phước',
    '5\t1\t1\t1\t11\t1\t380\t260\t55\t20\t96\t116.38',
    '5\t1\t1\t1\t12\t1\t500\t260\t55\t20\t96\t999.99',
    '5\t1\t1\t1\t13\t1\t680\t250\t50\t16\t96\t193.5%',
    '5\t1\t1\t1\t14\t1\t820\t260\t50\t20\t96\t328.2%',
  ].join('\n');
  const ocr = { recognize: async () => ({ data: { tsv, text: 'BC Thi đua\nTHỰC HIỆN TARGET DỰ KIẾN' } }) };
  const result = await runOverviewPipeline(ocr, { image: Buffer.alloc(1), width: 1000, height: 1000 }, { actualOnly: true });
  const keys = new Set(result.review.cells.map(c => c.key));
  assert.deepEqual([...keys].sort(), ['actual', 'id', 'label', 'name', 'shopActual']);
  assert.equal(result.detail.records[0].actual, 116.38);
  assert.equal(result.detail.records[0].target, undefined);
  assert.equal(result.detail.records[0].completion, undefined);
  assert.equal(result.detail.records[0].projected, undefined);
  assert.equal(result.warning, '');
});
