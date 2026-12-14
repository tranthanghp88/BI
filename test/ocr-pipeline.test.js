const test = require('node:test');
const assert = require('node:assert/strict');
const { parseObserved, validateRow, classify, safeThresholds } = require('../src/ocr-validator');
const { filterGray, estimateSkew, decimalFromGray } = require('../src/ocr-preprocessor');
const { rereadCell } = require('../src/ocr-pipeline');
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
