const fs = require('node:fs');
const path = require('node:path');

const destination = path.join(__dirname, 'ocr-data');
fs.mkdirSync(destination, { recursive: true });
for (const language of ['eng', 'vie']) {
  const directory = path.dirname(require.resolve(`@tesseract.js-data/${language}`));
  const filename = `${language}.traineddata.gz`;
  fs.copyFileSync(path.join(directory, '4.0.0', filename), path.join(destination, filename));
}
