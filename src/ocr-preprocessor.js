function grayscale(data) {
  return Uint8Array.from({ length: data.length / 4 }, (_, i) => Math.round(
    data[i * 4] * 0.2126 + data[i * 4 + 1] * 0.7152 + data[i * 4 + 2] * 0.0722));
}

function isDarkRgba(data) {
  const pixels = data.length / 4;
  if (!pixels) return false;
  const step = Math.max(1, Math.floor(pixels / 16000));
  let sampled = 0, dark = 0;
  for (let i = 0; i < pixels; i += step) {
    const o = i * 4;
    const lum = data[o] * 0.2126 + data[o + 1] * 0.7152 + data[o + 2] * 0.0722;
    if (lum < 128) dark++;
    sampled++;
  }
  return sampled > 0 && dark / sampled > 0.55;
}

function inkGrayscale(data, dark = false) {
  const length = data.length / 4;
  const out = new Uint8Array(length);
  if (dark) {
    for (let i = 0; i < length; i++) {
      const o = i * 4;
      const mx = Math.max(data[o], data[o + 1], data[o + 2]);
      out[i] = 255 - mx;
    }
  } else {
    for (let i = 0; i < length; i++) {
      const o = i * 4;
      out[i] = Math.min(data[o], data[o + 1], data[o + 2]);
    }
  }
  return out;
}

const LIGHT_LUT = Uint8Array.from({ length: 256 }, (_, v) =>
  v >= 224 ? 255 : Math.round(Math.pow(v / 224, 1.65) * 255));
const DARK_LUT = Uint8Array.from({ length: 256 }, (_, v) =>
  v >= 210 ? 255 : Math.round(v * 255 / 210));

function stretchInk(gray, dark = false) {
  const lut = dark ? DARK_LUT : LIGHT_LUT;
  const out = new Uint8Array(gray.length);
  for (let i = 0; i < gray.length; i++) out[i] = lut[gray[i]];
  return out;
}

function normalizeForOcr(data, options = {}) {
  const dark = typeof options.dark === 'boolean' ? options.dark : isDarkRgba(data);
  const rawInk = inkGrayscale(data, dark);
  const gray = stretchInk(rawInk, dark);
  return { gray, dark };
}

function estimateSkew(gray, width, height) {
  if (width < 90 || height < 20) return 0;
  const points = [];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 2; x < width - 2; x += 2) if (gray[y * width + x] < 145) points.push([x, y]);
  }
  if (points.length < 28 || points.length > width * height * 0.23) return 0;
  function energy(angle) {
    const bins = new Uint32Array(height + Math.ceil(width * 0.12) + 2);
    const slope = Math.tan(angle * Math.PI / 180);
    for (const [x, y] of points) bins[Math.round(y - (x - width / 2) * slope + width * 0.06)]++;
    return bins.reduce((sum, count) => sum + count * count, 0);
  }
  const baseline = energy(0);
  let best = { angle: 0, score: baseline };
  for (const angle of [-6, -4, -2, 2, 4, 6]) {
    const score = energy(angle);
    if (score > best.score) best = { angle, score };
  }
  return best.score > baseline * 1.18 ? best.angle : 0;
}

function filterGray(gray, width, height, variant) {
  if (variant === 'gray') return gray;
  if (variant === 'adaptive') {
    const stride = width + 1;
    const sums = new Uint32Array(stride * (height + 1));
    for (let y = 1; y <= height; y++) {
      let row = 0;
      for (let x = 1; x <= width; x++) {
        row += gray[(y - 1) * width + x - 1];
        sums[y * stride + x] = row + sums[(y - 1) * stride + x];
      }
    }
    return gray.map((value, i) => {
      const x = i % width, y = Math.floor(i / width);
      const left = Math.max(0, x - 11), right = Math.min(width, x + 12);
      const top = Math.max(0, y - 11), bottom = Math.min(height, y + 12);
      const sum = sums[bottom * stride + right] - sums[bottom * stride + left] -
        sums[top * stride + right] + sums[top * stride + left];
      return value < sum / ((right - left) * (bottom - top)) - 12 ? 0 : 255;
    });
  }
  return gray.map((value, i) => {
    const x = i % width, y = Math.floor(i / width);
    if (x === 0 || x === width - 1 || y === 0 || y === height - 1) return value;
    const neighbors = [gray[i - 1], gray[i + 1], gray[i - width], gray[i + width]];
    const mean = neighbors.reduce((sum, item) => sum + item, 0) / 4;
    const cleaned = neighbors.every(item => item > 240) && value > 175 ? mean : value;
    return Math.min(255, Math.max(0, Math.round((cleaned - 135) * 1.33 + 135 + (cleaned - mean) * 0.35)));
  });
}

function decimalFromGray(gray, width, height, digits) {
  if (!/^\d{3,}$/.test(digits)) return null;
  const positions = [175, 185, 195].map(threshold => {
    const runs = [];
    for (let x = 0; x < width; x++) {
      let top = height, bottom = -1;
      for (let y = 0; y < height; y++) {
        if (gray[y * width + x] >= threshold) continue;
        top = Math.min(top, y);
        bottom = y;
      }
      if (bottom < 0) continue;
      const last = runs.at(-1);
      if (last?.right === x - 1) {
        last.right = x;
        last.top = Math.min(last.top, top);
        last.bottom = Math.max(last.bottom, bottom);
      } else runs.push({ left: x, right: x, top, bottom });
    }
    if (runs.length !== digits.length + 1) return -1;
    const cap = Math.min(...runs.map(run => run.top));
    const baseline = Math.max(...runs.map(run => run.bottom));
    const capHeight = baseline - cap;
    if (capHeight < 5) return -1;
    const maxDotW = Math.max(1, Math.round(capHeight * 0.25));
    const maxDotH = Math.max(2, Math.round(capHeight * 0.30));
    const isDot = run => run.right - run.left <= maxDotW && run.bottom - run.top <= maxDotH && run.top >= baseline - maxDotH;
    const index = runs.findIndex(isDot);
    return index >= 1 && index < digits.length && runs.filter(isDot).length === 1 ? index : -1;
  });
  const dot = positions.find(index => index >= 1 && positions.filter(position => position === index).length >= 2);
  return dot === undefined || digits.length - dot > 2 ? null : Number(digits.slice(0, dot) + '.' + digits.slice(dot));
}

module.exports = { grayscale, isDarkRgba, inkGrayscale, stretchInk, normalizeForOcr, estimateSkew, filterGray, decimalFromGray };
