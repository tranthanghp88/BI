const $ = id => document.getElementById(id);
const STORAGE_KEY = 'kpi-shop-session-v1';
const MAX_SCAN_IMAGES = 30;
const numberFormat = new Intl.NumberFormat('vi-VN', { useGrouping: 'always', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const percentFormat = new Intl.NumberFormat('vi-VN', { useGrouping: 'always', maximumFractionDigits: 1 });
const inputNumberFormat = new Intl.NumberFormat('vi-VN', { useGrouping: 'always', maximumFractionDigits: 12 });

function parseReportNumber(value) {
  const text = String(value ?? '').trim().replace(/\s*%$/, '');
  if (!text) return null;
  if (/^-?(?:\d+|[1-9]\d{0,2}(?:\.\d{3})+)(?:,\d*)?$/.test(text)) {
    return Number(text.replaceAll('.', '').replace(',', '.'));
  }
  if (/^-?[1-9]\d{0,2}(?:,\d{3})+\.\d+$/.test(text)) {
    return Number(text.replaceAll(',', ''));
  }
  return /^-?\d+\.\d+$/.test(text) ? Number(text) : NaN;
}

function formatInputNumber(value) {
  return Number.isFinite(value) ? inputNumberFormat.format(value) : '';
}

function groupNumberInput(field, event) {
  const original = field.value;
  const start = field.selectionStart;
  const end = field.selectionEnd;
  let value = original;
  const replacement = event.inputType === 'insertFromPaste' || event.inputType === 'insertReplacementText' ||
    (event.data?.length > 1 && event.data === original);
  if (event.data === '.' && !replacement && start > 0 && value[start - 1] === '.') {
    const rest = value.slice(0, start - 1) + value.slice(start);
    if (!rest.includes(',')) value = value.slice(0, start - 1) + ',' + value.slice(start);
    else value = rest;
  } else if (replacement) {
    if (/^-?[1-9]\d{0,2}(?:,\d{3})+\.\d+$/.test(value)) {
      value = value.replaceAll(',', '').replace('.', ',');
    } else if (/^-?\d+\.\d+$/.test(value) && !/^-?[1-9]\d{0,2}\.\d{3}$/.test(value)) {
      value = value.replace('.', ',');
    }
  }
  if (!/^-?[\d.]*(?:,\d*)?$/.test(value)) return;
  const ungrouped = value.replaceAll('.', '');
  const comma = ungrouped.indexOf(',');
  let integer = comma < 0 ? ungrouped : ungrouped.slice(0, comma);
  if (comma >= 0 && (integer === '' || integer === '-')) integer += '0';
  const fraction = comma < 0 ? '' : ungrouped.slice(comma);
  const formatted = integer.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + fraction;
  if (formatted === original) return;
  function remap(position) {
    const remaining = value.slice(position).replaceAll('.', '').length;
    let index = formatted.length;
    let count = remaining;
    while (index > 0 && count > 0) {
      if (formatted[--index] !== '.') count--;
    }
    return index;
  }
  field.value = formatted;
  field.setSelectionRange(remap(start), remap(end), field.selectionDirection);
}

document.addEventListener('input', event => {
  const field = event.target;
  if (field.matches('input[data-numeric]') && !event.isComposing) groupNumberInput(field, event);
}, true);

document.addEventListener('beforeinput', event => {
  const field = event.target;
  if (!field.matches('input[data-numeric]') || event.isComposing || !event.cancelable) return;
  const start = field.selectionStart;
  const end = field.selectionEnd;
  const value = field.value;
  if (event.inputType === 'insertText' && event.data === '.') {
    event.preventDefault();
    const rest = value.slice(0, start) + value.slice(end);
    if (rest.includes(',')) return;
    field.setRangeText(',', start, end, 'end');
    field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ',' }));
    return;
  }
  if (start !== end) return;
  const position = start;
  const backward = event.inputType === 'deleteContentBackward' && value[position - 1] === '.' && /\d/.test(value[position - 2] || '');
  const forward = event.inputType === 'deleteContentForward' && value[position] === '.' && /\d/.test(value[position + 1] || '');
  if (!backward && !forward) return;
  event.preventDefault();
  field.setRangeText('', backward ? position - 2 : position, backward ? position : position + 2, 'start');
  field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: event.inputType }));
}, true);
const employeeNames = new Map();
const DEFAULT_COLORS = { greenFill: '#eaf7ef', greenText: '#00a65a', redFill: '#fdebec', redText: '#e00000' };
let data = null;
let selectedCategories = new Set();
let selectedEmployees = new Set();
let colors = { ...DEFAULT_COLORS };
let currentTab = 'preview';
let files = [];
let scanning = false;
let cloudReportOpen = false;

function todayLocalIso() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function displayDate(iso) {
  return iso.split('-').reverse().join('/');
}

function parseReportDate(value) {
  const text = value.trim();
  function valid(day, month, year) {
    const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
    const date = new Date(iso);
    return year !== '0000' && Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === iso ? iso : null;
  }
  const separated = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (separated) return valid(...separated.slice(1));
  if (!/^\d{6,8}$/.test(text)) return null;
  const rest = text.slice(0, -4);
  const year = text.slice(-4);
  const matches = new Set();
  for (const split of [1, 2]) {
    if (rest.length - split < 1 || rest.length - split > 2) continue;
    const iso = valid(rest.slice(0, split), rest.slice(split), year);
    if (iso) matches.add(iso);
  }
  return matches.size === 1 ? [...matches][0] : null;
}

function attachCalendar(field, label) {
  const wrapper = document.createElement('span');
  wrapper.className = 'date-field';
  field.replaceWith(wrapper);
  wrapper.append(field);
  const calendar = document.createElement('span');
  calendar.className = 'date-trigger';
  const picker = document.createElement('input');
  picker.type = 'date';
  picker.setAttribute('aria-label', `Mở lịch chọn ${label}`);
  picker.title = `Chọn ${label}`;
  calendar.append(picker);
  wrapper.append(calendar);

  function normalize() {
    const value = parseReportDate(field.value);
    if (value) field.value = displayDate(value);
    picker.value = value || '';
  }
  field.addEventListener('input', () => {
    if (/^\d{8}$/.test(field.value)) normalize();
  });
  field.addEventListener('blur', normalize);
  field.addEventListener('keydown', event => {
    if (event.key === 'Enter') normalize();
  });
  picker.addEventListener('pointerdown', () => { picker.value = parseReportDate(field.value) || ''; });
  picker.addEventListener('click', event => {
    if (!picker.showPicker) return;
    try {
      picker.showPicker();
      event.preventDefault();
    } catch { /* Fall back to the native input's calendar button. */ }
  });
  picker.addEventListener('change', () => {
    field.value = picker.value ? displayDate(picker.value) : '';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
  });
  normalize();
}

function readReportDate() {
  return parseReportDate($('reportDateInput').value);
}

function validColor(value, fallback) {
  return /^#[0-9a-f]{6}$/i.test(value || '') ? value.toLowerCase() : fallback;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function save() {
  if (!data || cloudReportOpen) return;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ data, colors, employeeNames: [...employeeNames], selectedCategories: [...selectedCategories], selectedEmployees: [...selectedEmployees] })); }
  catch { /* A large scan can exceed browser storage; the current session still works. */ }
}

function setStatus(message, isError = false) {
  $('status').textContent = message;
  $('status').classList.toggle('error', isError);
}

function formatNumber(value) {
  return Number.isFinite(value) ? numberFormat.format(value) : '—';
}

function formatPercent(value) {
  return Number.isFinite(value) ? `${percentFormat.format(value)}%` : '—';
}

function selectedMetrics() {
  return [...new Set([...document.querySelectorAll('.metric:checked')].map(input => input.value).concat('projected'))];
}

function currentSelection() {
  return {
    categories: data.categories.filter(category => selectedCategories.has(category.id)),
    employees: data.employees.filter(employee => selectedEmployees.has(employee.id)),
    metrics: selectedMetrics(),
    includeShop: $('includeShop').checked,
  };
}

function renderList(kind) {
  const category = kind === 'category';
  const source = category ? data.categories : data.employees;
  const selected = category ? selectedCategories : selectedEmployees;
  const query = $(category ? 'categorySearch' : 'employeeSearch').value.trim().toLocaleLowerCase('vi');
  $(category ? 'categoryList' : 'employeeList').innerHTML = source.filter(item => `${item.id} ${item.label || item.name}`.toLocaleLowerCase('vi').includes(query)).map(item => `
    <label class="check-item ${category && !item.hasDetails ? 'collapsed' : ''}">
      <input type="checkbox" data-kind="${kind}" data-id="${escapeHtml(item.id)}" ${selected.has(item.id) ? 'checked' : ''}>
      <input class="text-edit" type="text" title="Bấm để sửa tên" data-edit-kind="${kind}" data-id="${escapeHtml(item.id)}" value="${escapeHtml(category ? item.label : `${item.id} - ${item.name}`)}">
    </label>`).join('');
}

function renderPreview() {
  const { categories, employees, metrics, includeShop } = currentSelection();
  const metricNames = { target: 'TARGET', actual: 'LŨY KẾ', projected: 'HOÀN THÀNH DỰ KIẾN' };
  const groups = [...employees.map(employee => ({ id: employee.id, name: `${employee.id} - ${employee.name}` }))];
  if (includeShop) groups.push({ id: 'shop', name: data.metadata.shop || 'CỬA HÀNG' });
  const records = new Map(data.records.map(record => [`${record.categoryId}:${record.employeeId}`, record]));
  if (!categories.length || !metrics.length || !groups.length) {
    $('previewWrap').innerHTML = '<p class="editor-intro">Chọn ít nhất một ngành hàng, một chỉ số và một nhóm cột để xem bảng.</p>';
    $('imageBtn').disabled = $('exportBtn').disabled = true;
    return;
  }
  $('imageBtn').disabled = $('exportBtn').disabled = false;
  const headGroups = groups.map(group => `<th colspan="${metrics.length}">${escapeHtml(group.name)}</th>`).join('');
  const subheads = groups.map(() => metrics.map(metric => `<th>${metricNames[metric]}</th>`).join('')).join('');
  const body = categories.map((category, index) => {
    const cells = groups.map(group => {
      const source = group.id === 'shop' ? category : records.get(`${category.id}:${group.id}`);
      return metrics.map(metric => {
        const value = source?.[metric];
        const cls = metric === 'projected' && Number.isFinite(value) ? (value >= 100 ? 'good' : 'bad') : !Number.isFinite(value) ? 'missing' : '';
        const style = metric === 'projected' && Number.isFinite(value)
          ? ` style="background:${value >= 100 ? colors.greenFill : colors.redFill};color:${value >= 100 ? colors.greenText : colors.redText}"`
          : '';
        return `<td class="${cls}"${style}>${metric === 'projected' ? formatPercent(value) : formatNumber(value)}</td>`;
      }).join('');
    }).join('');
    return `<tr><td class="index">${index + 1}</td><td class="row-label">${escapeHtml(category.label)}</td>${cells}</tr>`;
  }).join('');
  $('previewWrap').innerHTML = `<table class="preview-table"><thead><tr><th class="index" rowspan="2">STT</th><th class="row-label">NHÂN VIÊN</th>${headGroups}</tr><tr><th class="row-label">NGÀNH HÀNG</th>${subheads}</tr></thead><tbody>${body}</tbody></table>`;
  const collapsed = categories.filter(category => !category.hasDetails);
  $('collapsedNote').classList.toggle('hidden', collapsed.length === 0);
  $('collapsedNote').textContent = `${collapsed.length} ngành hàng trong ảnh đang thu gọn, nên các ô nhân viên của những ngành này để trống. Hãy quét thêm ảnh đã mở rộng hoặc thêm dòng thủ công.`;
  $('selectionNote').textContent = `${categories.length} ngành hàng, ${employees.length} nhân viên${includeShop ? ', có tổng cửa hàng' : ''}`;
}

function renderEditor() {
  const { categories, employees } = currentSelection();
  const categoryById = new Map(data.categories.map(item => [item.id, item]));
  const employeeById = new Map(data.employees.map(item => [item.id, item]));
  const catIds = new Set(categories.map(item => item.id));
  const empIds = new Set(employees.map(item => item.id));
  const records = data.records.filter(record => catIds.has(record.categoryId) && empIds.has(record.employeeId));
  $('editBody').innerHTML = records.map(record => {
    const key = `${record.categoryId}|${record.employeeId}`;
    const numberInput = (field, label) => `<input inputmode="decimal" data-numeric="decimal" aria-label="${label}" data-record="${escapeHtml(key)}" data-field="${field}" value="${formatInputNumber(record[field])}">`;
    return `<tr class="${record.issues?.length ? 'flagged' : ''}"><td>${escapeHtml(categoryById.get(record.categoryId)?.label)}</td><td>${escapeHtml(employeeById.get(record.employeeId)?.name)}<br><small>${escapeHtml(record.employeeId)}</small></td><td>${numberInput('target', 'Target')}</td><td>${numberInput('actual', 'Lũy kế')}</td><td>${numberInput('projected', 'Hoàn thành dự kiến (%)')}</td><td class="issue-text">${escapeHtml(record.issues?.join(', ') || '—')}</td></tr>`;
  }).join('') || '<tr><td colspan="6">Chưa có dòng nhân viên trong phần đã chọn.</td></tr>';
  $('addCategory').innerHTML = data.categories.map(category => `<option value="${escapeHtml(category.id)}">${escapeHtml(category.label)}</option>`).join('');
}

function render() {
  if (!data) return;
  $('workspace').classList.remove('hidden');
  $('statCategories').textContent = data.categories.length;
  $('statEmployees').textContent = data.employees.length;
  const issues = data.records.filter(record => record.issues?.length).length;
  $('statIssues').textContent = issues;
  $('issueBadge').textContent = issues || '';
  updateScanSummary();
  $('statCollapsed').textContent = data.categories.filter(category => !category.hasDetails).length;
  $('periodInput').value = data.metadata.period || '';
  $('shopInput').value = data.metadata.shop || '';
  $('capturedInput').value = data.metadata.capturedAt || '';
  $('reportDateInput').value = displayDate(data.metadata.reportDate || todayLocalIso());
  document.querySelectorAll('[data-color]').forEach(input => { input.value = colors[input.dataset.color]; });
  renderList('category');
  renderList('employee');
  renderPreview();
  renderEditor();
  save();
}

function setTab(tab) {
  currentTab = tab;
  $('previewTab').classList.toggle('active', tab === 'preview');
  $('editTab').classList.toggle('active', tab === 'edit');
  $('previewPanel').classList.toggle('hidden', tab !== 'preview');
  $('editPanel').classList.toggle('hidden', tab !== 'edit');
}

async function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function postReport(url, input) {
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
  if (!response.ok) throw new Error((await response.json()).error || 'Không xử lý được báo cáo.');
  return response;
}

async function scanLocal(batch) {
  const scans = [];
  const chunkSize = 3;
  for (let start = 0; start < batch.length; start += chunkSize) {
    const group = batch.slice(start, start + chunkSize);
    setStatus(`Đang quét ảnh ${start + 1}–${start + group.length} / ${batch.length}…`);
    const images = await Promise.all(group.map(async file => ({ name: file.name, data: await fileToDataUrl(file) })));
    const response = await postReport('/api/scan', { images, returnScans: true });
    scans.push(...await response.json());
  }
  return (await postReport('/api/merge-scans', { scans })).json();
}

async function scan() {
  if (!files.length || scanning) return;
  const typedShop = $('shopInput').value.trim();
  const reportDate = readReportDate() || data?.metadata.reportDate || todayLocalIso();
  const batch = [...files];
  let completed = false;
  scanning = true;
  $('scanBtn').disabled = true;
  $('imageInput').disabled = true;
  renderFileList();
  setStatus(`Đang quét ${batch.length} ảnh. Ảnh dài có thể mất khoảng một phút...`);
  try {
    let result;
    if (globalThis.BIWeb) {
      result = await BIWeb.scan(batch);
    } else {
      result = await scanLocal(batch);
    }
    cloudReportOpen = false;
    data = result;
    for (const employee of data.employees) {
      if (employeeNames.has(employee.id)) {
        employee.name = employeeNames.get(employee.id);
        delete employee.reviewName;
      }
    }
    data.metadata.shop = typedShop || data.metadata.shop;
    data.metadata.reportDate = reportDate;
    data.metadata.scanImageCount = batch.length;
    selectedCategories = new Set(data.categories.map(item => item.id));
    selectedEmployees = new Set(data.employees.map(item => item.id));
    render();
    completed = true;
    setStatus($('scanSummary') ? 'Đã quét xong ảnh KPI.' : `Đã đọc ${data.categories.length} ngành hàng và ${data.records.length} dòng nhân viên. Kiểm tra các ô được đánh dấu trước khi xuất.`);
    if (!$('scanSummary')) $('workspace').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) { setStatus(error.message, true); }
  finally {
    scanning = false;
    $('imageInput').disabled = false;
    $('scanBtn').disabled = files.length === 0;
    renderFileList();
  }
  if (completed) document.dispatchEvent(new Event('bi:scan-complete'));
}

function renderWorkbookImage({ widths, heights, cells }) {
  const offsets = sizes => sizes.reduce((points, size) => [...points, points.at(-1) + size], [0]);
  const xs = offsets(widths);
  const ys = offsets(heights);
  const width = xs.at(-1);
  const height = ys.at(-1);
  const scale = Math.min(2, 16000 / width, 16000 / height, Math.sqrt(32_000_000 / (width * height)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không tạo được ảnh bảng.');
  ctx.scale(scale, scale);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  for (const cell of cells) {
    const x = xs[cell.col], y = ys[cell.row];
    const w = xs[cell.col + cell.cols] - x, h = ys[cell.row + cell.rows] - y;
    if (cell.fill) {
      ctx.fillStyle = '#' + cell.fill.slice(-6);
      ctx.fillRect(x, y, w, h);
    }
    if (cell.border) {
      ctx.strokeStyle = '#333333';
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }
    if (!cell.text) continue;
    ctx.fillStyle = cell.color ? '#' + cell.color.slice(-6) : '#181818';
    const lines = cell.text.split('\n');
    let size = (cell.size || 11) * 4 / 3;
    const font = () => `${cell.italic ? 'italic ' : ''}${cell.bold ? 'bold ' : ''}${size}px "${cell.font || 'Times New Roman'}"`;
    ctx.font = font();
    const longest = Math.max(...lines.map(line => ctx.measureText(line).width), 1);
    size *= Math.min(1, (w - 12) / longest, (h - 6) / (lines.length * size * 1.2));
    ctx.font = font();
    ctx.textAlign = ['left', 'right'].includes(cell.align) ? cell.align : 'center';
    ctx.textBaseline = 'middle';
    const tx = ctx.textAlign === 'left' ? x + 6 : ctx.textAlign === 'right' ? x + w - 6 : x + w / 2;
    lines.forEach((line, index) => ctx.fillText(line, tx, y + h / 2 + (index - (lines.length - 1) / 2) * size * 1.2));
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Không tạo được file PNG.')), 'image/png');
  });
}

function reportFilename({ shop, period }, asImage = false) {
  const safeName = value => value.replace(/[<>:"/\\|?*\x00-\x1f]+/g, '-').trim().replace(/[. ]+$/, '');
  const month = (period || 'chưa xác định').replace(/^tháng\s+/i, '');
  return `Sức khỏe siêu thị ${safeName(shop || 'chưa đặt tên')} tháng ${safeName(month)}.${asImage ? 'png' : 'xlsx'}`;
}

async function downloadReport(input, asImage = false) {
  const filename = reportFilename(input.data.metadata, asImage);
  let output;
  if (globalThis.BIWeb) {
    output = await BIWeb.export(input, asImage);
  } else {
    const response = await postReport(asImage ? '/api/export-image' : '/api/export', input);
    output = await (asImage ? response.json() : response.blob());
  }
  const blob = asImage ? await renderWorkbookImage(output) : output;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

async function exportReport(asImage = false) {
  if (!data) return;
  data.metadata.shop = $('shopInput').value.trim();
  data.metadata.period = $('periodInput').value.trim();
  const reportDate = readReportDate();
  if (!reportDate) return setStatus('Nhập ngày hợp lệ theo định dạng dd/mm/yyyy.', true);
  data.metadata.reportDate = reportDate;
  $('imageBtn').disabled = $('exportBtn').disabled = true;
  try {
    const input = { data, colors, categoryIds: [...selectedCategories], employeeIds: [...selectedEmployees], metricKeys: selectedMetrics(), includeShop: $('includeShop').checked };
    await downloadReport(input, asImage);
    setStatus(asImage ? 'Đã tạo ảnh toàn bảng.' : 'Đã tạo file Excel theo các mục bạn chọn.');
  } catch (error) { setStatus(error.message, true); }
  finally { $('imageBtn').disabled = $('exportBtn').disabled = false; }
}

function updateScanSummary() {
  const summary = $('scanSummary');
  if (!summary || !data) return;
  const issues = data.records.filter(record => record.issues?.length).length;
  const count = data.metadata.scanImageCount;
  summary.textContent = [count && `${count} ảnh`, `${data.categories.length} ngành hàng`,
    `${data.employees.length} nhân viên`, `${issues} dòng cần kiểm tra`].filter(Boolean).join(' · ');
  $('reviewScanBtn').classList.remove('hidden');
}

function renderFileList() {
  const list = $('scanFiles');
  $('fileList').textContent = files.length ? (list ? `Xem ${files.length} ảnh đã chọn`
    : `${files.length} ảnh: ${files.map(file => file.name).join(', ')}`) : 'Chưa chọn ảnh';
  if (!list) return;
  list.replaceChildren();
  files.forEach((file, index) => {
    const row = document.createElement('li');
    const label = document.createElement('span');
    label.textContent = file.name;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'link-button';
    remove.textContent = 'Bỏ ảnh';
    remove.setAttribute('aria-label', `Bỏ ảnh ${file.name}`);
    remove.disabled = scanning;
    remove.addEventListener('click', () => {
      if (scanning) return;
      files.splice(index, 1);
      $('scanBtn').disabled = !files.length;
      renderFileList();
      setStatus('');
    });
    row.append(label, remove);
    list.append(row);
  });
  if (!files.length) list.parentElement.open = false;
}

function addImages(incoming) {
  if (scanning) return;
  const key = file => JSON.stringify([file.name, file.size, file.lastModified]);
  const next = new Map(files.map(file => [key(file), file]));
  for (const file of incoming) {
    if (!/\.(png|jpe?g|webp)$/i.test(file.name)) return setStatus('Hãy chọn ảnh PNG, JPG hoặc WebP.', true);
    if (file.size > 12 * 1024 * 1024) return setStatus(`Ảnh ${file.name} vượt quá 12 MB.`, true);
    next.set(key(file), file);
  }
  if (next.size > MAX_SCAN_IMAGES) return setStatus(`Bạn có thể quét tối đa ${MAX_SCAN_IMAGES} ảnh mỗi lần.`, true);
  files = [...next.values()];
  renderFileList();
  $('scanBtn').disabled = !files.length;
  if (incoming.length) setStatus('');
}

$('reportImageGuideBtn').addEventListener('click', () => $('reportImageGuide').showModal());
const shopDataPanel = $('shopDataPanel');
const shopCode = $('shopCode');
const shopName = $('shopName');
const shopCloseHour = $('shopCloseHour');
const shopDataStatus = $('shopDataStatus');
const reportShopCode = $('reportShopCode');
let shopAccount;
let savedShops;
let shopRequest = 0;
let shopLookup;
let editingShopCode;
let activeShopCode = '';
let activeShopName = '';
let activeShopCloseHour = '22:00';
const normalizeShopCode = value => value.normalize('NFKC').trim().toUpperCase();
const normalizeCloseHour = value => ['21:00', '21:30', '22:00'].includes(value) ? value : '22:00';
const formatCloseHourLabel = value => ({ '21:00': '8h – 21h', '21:30': '8h – 21h30', '22:00': '8h – 22h' }[normalizeCloseHour(value)]);
const LAST_SHOP_STORAGE = 'bi-last-shop-code-v1:';
function readLastShopCode(owner) {
  if (!owner) return '';
  try { return normalizeShopCode(localStorage.getItem(LAST_SHOP_STORAGE + owner) || ''); } catch { return ''; }
}
function writeLastShopCode(owner, code) {
  if (!owner) return;
  const normalized = normalizeShopCode(code || '');
  try {
    if (normalized) localStorage.setItem(LAST_SHOP_STORAGE + owner, normalized);
    else localStorage.removeItem(LAST_SHOP_STORAGE + owner);
  } catch { /* Ignore storage quota / private mode failures. */ }
}
globalThis.BIGetShopCloseHour = () => activeShopCloseHour;
globalThis.BIGetActiveShop = () => ({ code: activeShopCode, name: activeShopName, closeHour: activeShopCloseHour });

function setActiveShopState(code, name, closeHour) {
  const nextCode = normalizeShopCode(code || '');
  const nextName = String(name || '').trim();
  const nextClose = normalizeCloseHour(closeHour);
  if (nextCode === activeShopCode && nextName === activeShopName && nextClose === activeShopCloseHour) return;
  const prevCode = activeShopCode;
  activeShopCode = nextCode;
  activeShopName = nextName;
  activeShopCloseHour = nextClose;
  document.dispatchEvent(new CustomEvent('bi:shop-changed', {
    detail: { code: nextCode, prevCode, name: nextName, closeHour: nextClose },
  }));
}

function selectSavedShop(code, info) {
  if (!shopAccount || !info || $('saveShop').disabled) return;
  const closeHour = normalizeCloseHour(info.closeHour);
  reportShopCode.value = code;
  showShopName(info.name);
  setActiveShopState(code, info.name, closeHour);
  writeLastShopCode(shopAccount, code);
  shopDataPanel.close();
}

function renderSavedShops() {
  const body = $('savedShopRows');
  body.replaceChildren();
  if (!savedShops?.size) {
    const cell = body.insertRow().insertCell();
    cell.colSpan = 4;
    cell.textContent = savedShops ? 'Chưa lưu siêu thị nào.' : 'Đang tải danh sách…';
    return;
  }
  for (const [code, info] of savedShops) {
    const { name, closeHour } = info;
    const row = body.insertRow();
    row.className = code === activeShopCode ? 'saved-shop-row active-shop-row' : 'saved-shop-row';
    row.title = 'Bấm để chọn siêu thị này';
    row.addEventListener('click', event => {
      if (event.target.closest('.shop-actions')) return;
      selectSavedShop(code, info);
    });
    const codeCell = row.insertCell();
    const pickBtn = document.createElement('button');
    pickBtn.type = 'button';
    pickBtn.className = 'link-button shop-pick-code';
    pickBtn.textContent = code;
    pickBtn.title = `Chọn siêu thị ${code} - ${name}`;
    codeCell.append(pickBtn);
    row.insertCell().textContent = name;
    row.insertCell().textContent = formatCloseHourLabel(closeHour);
    const actions = row.insertCell();
    actions.className = 'shop-actions';
    for (const [label, action] of [['Sửa', () => {
      if ($('saveShop').disabled) return;
      editingShopCode = code;
      shopCode.value = code;
      shopName.value = name;
      shopCloseHour.value = normalizeCloseHour(closeHour);
      shopName.focus();
    }], ['Xóa', async () => {
      if ($('saveShop').disabled || !confirm(`Xóa siêu thị ${name} khỏi danh sách của bạn?`)) return;
      if (!await updateSavedShops(shops => shops.delete(code))) return;
      if (editingShopCode === code) { editingShopCode = undefined; shopCode.value = shopName.value = ''; shopCloseHour.value = '22:00'; }
      if (normalizeShopCode(reportShopCode.value) === code) { reportShopCode.value = ''; showShopName(''); setActiveShopState('', '', '22:00'); writeLastShopCode(shopAccount, ''); }
      else if (readLastShopCode(shopAccount) === code) { writeLastShopCode(shopAccount, ''); }
      shopDataStatus.textContent = 'Đã xóa siêu thị.';
    }]]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'link-button';
      button.textContent = label;
      button.onclick = action;
      actions.append(button);
    }
  }
}

async function updateSavedShops(change) {
  const request = ++shopRequest;
  const owner = shopAccount;
  setShopDataBusy(true);
  shopDataStatus.textContent = 'Đang lưu…';
  try {
    const rows = await BIAccount.readShops(owner);
    if (request !== shopRequest || !shopDataPanel.open) return false;
    const updated = new Map((rows || []).map(({ code, name, closeHour, lastUsed }) => [code, { name, closeHour: normalizeCloseHour(closeHour), ...(lastUsed ? { lastUsed: true } : {}) }]));
    change(updated);
    const shops = Array.from(updated, ([code, { name, closeHour, lastUsed }]) => ({ code, name, closeHour: normalizeCloseHour(closeHour), ...(lastUsed ? { lastUsed: true } : {}) }));
    await BIAccount.saveShops(owner, shops);
    if (request !== shopRequest || !shopDataPanel.open) return false;
    savedShops = updated;
    shopLookup = Promise.resolve(shops);
    renderSavedShops();
    return true;
  } catch (error) {
    if (request === shopRequest) shopDataStatus.textContent = error.message || 'Chưa lưu được danh sách. Hãy thử lại.';
    return false;
  } finally {
    if (request === shopRequest) setShopDataBusy(false);
  }
}

function showShopName(name) {
  $('shopInput').value = name;
  $('shopInput').dispatchEvent(new Event('input', { bubbles: true }));
}

reportShopCode.addEventListener('input', async () => {
  const owner = shopAccount;
  const code = normalizeShopCode(reportShopCode.value);
  showShopName('');
  if (!owner) { setActiveShopState('', '', '22:00'); return; }
  if (!code) { setActiveShopState('', '', '22:00'); writeLastShopCode(owner, ''); return; }
  try {
    shopLookup ??= BIAccount.readShops(owner);
    const rows = await shopLookup;
    if (owner === shopAccount && code === normalizeShopCode(reportShopCode.value)) {
      const match = (rows || []).find(shop => shop.code === code);
      showShopName(match?.name || '');
      setActiveShopState(match?.name ? match.code : '', match?.name || '', match?.closeHour || '22:00');
      reportShopCode.title = match?.name ? '' : 'Mã kho chưa có trong danh sách của bạn.';
      if (match?.name) writeLastShopCode(owner, match.code);
    }
  } catch {
    if (owner === shopAccount) {
      shopLookup = undefined;
      reportShopCode.title = 'Chưa tải được danh sách siêu thị.';
    }
  }
});

function setShopDataBusy(busy) {
  for (const id of ['shopCode', 'shopName', 'shopCloseHour', 'saveShop']) {
    const el = $(id);
    if (el) el.disabled = busy;
  }
}

function syncShopLock() {
  const loggedIn = Boolean(shopAccount);
  reportShopCode.disabled = !loggedIn;
  $('shopInput').readOnly = loggedIn;
  $('shopInput').placeholder = loggedIn ? 'Tự điền theo Mã kho' : 'Nhập tên siêu thị';
  $('shopDataBtn').classList.toggle('hidden', !loggedIn);
}
syncShopLock();

async function restoreLastShop(owner) {
  if (!owner) return;
  const cachedCode = readLastShopCode(owner);
  if (cachedCode && !reportShopCode.value.trim()) reportShopCode.value = cachedCode;
  try {
    shopLookup ??= BIAccount.readShops(owner);
    const rows = await shopLookup;
    if (owner !== shopAccount || !Array.isArray(rows) || !rows.length) return;
    const currentCode = normalizeShopCode(reportShopCode.value);
    const targetCode = currentCode || cachedCode || rows.find(shop => shop.lastUsed)?.code || (rows.length === 1 ? rows[0].code : '');
    if (!targetCode) return;
    if (currentCode && currentCode !== cachedCode) return;
    const match = rows.find(shop => shop.code === targetCode);
    if (!match) return;
    reportShopCode.value = match.code;
    showShopName(match.name || '');
    setActiveShopState(match.code, match.name || '', match.closeHour || '22:00');
    reportShopCode.title = '';
    writeLastShopCode(owner, match.code);
  } catch {
    if (owner === shopAccount) shopLookup = undefined;
  }
}

document.addEventListener('bi:account-changed', event => {
  if (event.detail === shopAccount) return;
  shopAccount = event.detail;
  shopLookup = undefined;
  reportShopCode.value = '';
  if (shopAccount) showShopName('');
  setActiveShopState('', '', '22:00');
  shopRequest++;
  savedShops = undefined;
  syncShopLock();
  shopDataPanel.close();
  if (shopAccount) restoreLastShop(shopAccount);
});

$('shopDataBtn').addEventListener('click', async () => {
  const request = ++shopRequest;
  shopCode.value = shopName.value = '';
  shopCloseHour.value = '22:00';
  editingShopCode = undefined;
  shopDataStatus.textContent = 'Đang tải danh sách…';
  savedShops = undefined;
  renderSavedShops();
  setShopDataBusy(true);
  shopDataPanel.showModal();
  try {
    const rows = await BIAccount.readShops(shopAccount);
    if (request !== shopRequest || !shopDataPanel.open) return;
    if (rows !== null && !Array.isArray(rows)) throw new Error('Danh sách không hợp lệ.');
    savedShops = new Map((rows || []).map(({ code, name, closeHour }) => [code, { name, closeHour: normalizeCloseHour(closeHour) }]));
    renderSavedShops();
    shopDataStatus.textContent = '';
    setShopDataBusy(false);
    shopCode.focus();
  } catch {
    if (request === shopRequest) {
      $('savedShopRows').replaceChildren();
      shopDataStatus.textContent = 'Chưa tải được danh sách. Đóng rồi mở lại để thử lại.';
    }
  }
});

shopCode.addEventListener('input', () => {
  if (!editingShopCode) {
    const existing = savedShops?.get(normalizeShopCode(shopCode.value));
    shopName.value = existing?.name || '';
    shopCloseHour.value = normalizeCloseHour(existing?.closeHour);
  }
  shopDataStatus.textContent = '';
});

$('shopDataForm').addEventListener('submit', async event => {
  event.preventDefault();
  if (!shopAccount || !savedShops || $('saveShop').disabled) return;
  const code = normalizeShopCode(shopCode.value);
  if (!code) { shopCode.focus(); return; }
  const name = shopName.value.trim();
  const closeHour = normalizeCloseHour(shopCloseHour.value);
  if (!name) {
    shopDataStatus.textContent = 'Nhập tên siêu thị để lưu.';
    shopName.focus();
    return;
  }
  let renamedFrom = null;
  const previous = editingShopCode;
  if (!await updateSavedShops(shops => {
    if (previous && previous !== code) {
      if (shops.has(code)) throw new Error('Mã kho này đã được dùng.');
      shops.delete(previous);
    }
    for (const item of shops.values()) delete item.lastUsed;
    shops.set(code, { name, closeHour, lastUsed: true });
  })) return;
  if (previous && previous !== code) renamedFrom = previous;
  if (renamedFrom) {
    document.dispatchEvent(new CustomEvent('bi:shop-renamed', { detail: { from: renamedFrom, to: code } }));
  }
  reportShopCode.value = code;
  showShopName(name);
  setActiveShopState(code, name, closeHour);
  writeLastShopCode(shopAccount, code);
  shopDataPanel.close();
});

$('imageInput').addEventListener('change', event => {
  addImages([...event.target.files]);
  event.target.value = '';
});
for (const eventName of ['dragenter', 'dragover']) $('dropzone').addEventListener(eventName, event => { event.preventDefault(); $('dropzone').classList.add('dragging'); });
for (const eventName of ['dragleave', 'drop']) $('dropzone').addEventListener(eventName, event => { event.preventDefault(); $('dropzone').classList.remove('dragging'); });
$('dropzone').addEventListener('drop', event => {
  addImages([...event.dataTransfer.files]);
});
$('resetBtn').addEventListener('click', () => {
  try {
    localStorage.removeItem(STORAGE_KEY);
    window.location.reload();
  } catch {
    setStatus('Không xóa được phiên đã lưu. Hãy kiểm tra quyền lưu trữ của trình duyệt.', true);
  }
});
$('scanBtn').addEventListener('click', scan);
$('exportBtn').addEventListener('click', () => exportReport());
$('imageBtn').addEventListener('click', () => exportReport(true));
$('previewTab').addEventListener('click', () => setTab('preview'));
$('editTab').addEventListener('click', () => setTab('edit'));
$('categorySearch').addEventListener('input', () => renderList('category'));
$('employeeSearch').addEventListener('input', () => renderList('employee'));
$('includeShop').addEventListener('change', () => { renderPreview(); save(); });
document.querySelectorAll('.metric').forEach(input => input.addEventListener('change', () => { renderPreview(); save(); }));
attachCalendar($('reportDateInput'), 'ngày chốt số');
for (const id of ['shopInput', 'reportDateInput']) {
  const syncField = () => {
    if (!data) return;
    if (id === 'shopInput') data.metadata.shop = $(id).value.trim();
    else if (readReportDate()) data.metadata.reportDate = readReportDate();
    renderPreview(); save();
  };
  $(id).addEventListener('input', syncField);
  $(id).addEventListener('change', syncField);
}
document.querySelectorAll('[data-color]').forEach(input => input.addEventListener('input', () => {
  colors[input.dataset.color] = validColor(input.value, DEFAULT_COLORS[input.dataset.color]);
  if (data) { renderPreview(); save(); }
}));
document.querySelectorAll('.metadata input').forEach(input => input.addEventListener('change', () => {
  data.metadata[{ periodInput: 'period', capturedInput: 'capturedAt' }[input.id]] = input.value.trim();
  renderPreview(); save();
}));
document.querySelectorAll('[data-action]').forEach(button => button.addEventListener('click', () => {
  if (!data) return;
  const category = button.dataset.action === 'all-categories';
  if (category) selectedCategories = new Set(data.categories.map(item => item.id));
  else selectedEmployees = new Set(data.employees.map(item => item.id));
  render();
}));
document.addEventListener('change', event => {
  const checkbox = event.target.closest('[data-kind]');
  if (checkbox && data) {
    const selected = checkbox.dataset.kind === 'category' ? selectedCategories : selectedEmployees;
    checkbox.checked ? selected.add(checkbox.dataset.id) : selected.delete(checkbox.dataset.id);
    renderPreview(); renderEditor(); save();
  }
  const label = event.target.closest('[data-edit-kind]');
  if (label && data) {
    if (label.dataset.editKind === 'category') data.categories.find(item => item.id === label.dataset.id).label = label.value.trim();
    else {
      const employee = data.employees.find(item => item.id === label.dataset.id);
      employee.name = label.value.replace(new RegExp(`^${employee.id}\\s*-\\s*`), '').trim();
      if (employee.name) employeeNames.set(employee.id, employee.name);
      else employeeNames.delete(employee.id);
      delete employee.reviewName;
      renderList('employee');
    }
    renderPreview(); renderEditor(); save();
  }
  const cell = event.target.closest('[data-record]');
  if (cell && data) {
    const record = data.records.find(item => `${item.categoryId}|${item.employeeId}` === cell.dataset.record);
    const value = parseReportNumber(cell.value);
    if (value !== null && !Number.isFinite(value)) {
      cell.value = formatInputNumber(record[cell.dataset.field]);
      return setStatus('Nhập số theo dạng 1.000 hoặc 32,82.', true);
    }
    record[cell.dataset.field] = value;
    record.issues = [];
    if (record.actual === null) record.issues.push('Thiếu lũy kế');
    if (record.actual !== 0 && record.target === null) record.issues.push('Thiếu target');
    if (record.target !== null && record.projected === null) record.issues.push('Thiếu tỷ lệ dự kiến');
    renderPreview(); renderEditor();
    const issues = data.records.filter(item => item.issues?.length).length;
    $('statIssues').textContent = issues; $('issueBadge').textContent = issues || '';
    updateScanSummary();
    save();
  }
});
$('addRowBtn').addEventListener('click', () => {
  if (!data) return;
  const categoryId = $('addCategory').value;
  const employeeId = $('addEmployeeId').value.trim();
  const name = $('addEmployeeName').value.trim();
  if (!categoryId || !/^\d{4,7}$/.test(employeeId) || (!name && !data.employees.some(item => item.id === employeeId))) return setStatus('Nhập mã NV gồm 4 đến 7 chữ số và tên nhân viên.', true);
  const values = { target: parseReportNumber($('addTarget').value), actual: parseReportNumber($('addActual').value), projected: parseReportNumber($('addProjected').value) };
  if (Object.values(values).some(value => value !== null && !Number.isFinite(value))) return setStatus('Nhập số theo dạng 1.000 hoặc 32,82.', true);
  let employee = data.employees.find(item => item.id === employeeId);
  if (!employee) { employee = { id: employeeId, name }; data.employees.push(employee); }
  const record = data.records.find(item => item.categoryId === categoryId && item.employeeId === employeeId);
  const result = record || { categoryId, employeeId, issues: [] };
  Object.assign(result, values);
  if (!record) data.records.push(result);
  data.categories.find(item => item.id === categoryId).hasDetails = true;
  selectedEmployees.add(employeeId);
  render();
  setStatus('Đã thêm hoặc cập nhật dòng nhân viên.');
});
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
  for (const [id, name] of saved?.employeeNames || []) employeeNames.set(id, name);
  if (saved?.data?.categories && saved?.data?.records) {
    data = saved.data;
    colors = Object.fromEntries(Object.entries(DEFAULT_COLORS).map(([key, fallback]) => [key, validColor(saved.colors?.[key], fallback)]));
    data.metadata.reportDate ||= todayLocalIso();
    selectedCategories = new Set(saved.selectedCategories || data.categories.map(item => item.id));
    selectedEmployees = new Set(saved.selectedEmployees || data.employees.map(item => item.id));
    render();
    setStatus('Đã mở lại dữ liệu lần quét trước trên trình duyệt này.');
  }
} catch { /* Ignore invalid browser storage. */ }
let autoReportDateIso = todayLocalIso();
if (!data) $('reportDateInput').value = displayDate(autoReportDateIso);
function syncReportDateOnNewDay() {
  const nowIso = todayLocalIso();
  if (nowIso === autoReportDateIso) return;
  const input = $('reportDateInput');
  if (input && (!input.value.trim() || parseReportDate(input.value) === autoReportDateIso)) {
    input.value = displayDate(nowIso);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  autoReportDateIso = nowIso;
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') syncReportDateOnNewDay();
});
window.addEventListener('focus', syncReportDateOnNewDay);

globalThis.BIReportSession = {
  dashboardData() {
    if (!data || scanning) return null;
    return {
      metadata: { shop: $('shopInput').value.trim(), period: $('periodInput').value.trim(), reportDate: readReportDate() },
      categories: data.categories.filter(item => selectedCategories.has(item.id)),
      employees: data.employees.filter(item => selectedEmployees.has(item.id)),
      records: data.records,
    };
  },
  filename: reportFilename,
  download(snapshot) {
    return downloadReport({
      ...snapshot,
      categoryIds: snapshot.data.categories.map(item => item.id),
      employeeIds: snapshot.data.employees.map(item => item.id),
    });
  },
  snapshot() {
    if (!data || scanning) throw new Error('Hãy quét xong ảnh trước khi lưu báo cáo.');
    const reportDate = readReportDate();
    if (!reportDate) throw new Error('Nhập ngày hợp lệ theo định dạng dd/mm/yyyy.');
    const categories = data.categories.filter(item => selectedCategories.has(item.id));
    const employees = data.employees.filter(item => selectedEmployees.has(item.id));
    const includeShop = $('includeShop').checked;
    if (!categories.length || (!employees.length && !includeShop)) throw new Error('Chọn ngành hàng và cột cần lưu báo cáo.');
    return {
      version: 1,
      data: {
        metadata: { ...data.metadata, shop: $('shopInput').value.trim() || 'Chưa đặt tên', period: $('periodInput').value.trim(), reportDate },
        categories,
        employees,
        records: data.records.filter(item => selectedCategories.has(item.categoryId) && selectedEmployees.has(item.employeeId)),
      },
      colors,
      metricKeys: selectedMetrics(),
      includeShop,
    };
  },
  open(snapshot) {
    if (scanning) throw new Error('Hãy chờ phiên quét hiện tại hoàn tất.');
    if (snapshot?.version !== 1 || !snapshot.data?.metadata ||
        !['categories', 'employees', 'records'].every(key => Array.isArray(snapshot.data[key]))) {
      throw new Error('Không đọc được báo cáo đã lưu.');
    }
    cloudReportOpen = true;
    data = snapshot.data;
    selectedCategories = new Set(data.categories.map(item => item.id));
    selectedEmployees = new Set(data.employees.map(item => item.id));
    colors = Object.fromEntries(Object.entries(DEFAULT_COLORS).map(([key, fallback]) => [key, validColor(snapshot.colors?.[key], fallback)]));
    $('includeShop').checked = snapshot.includeShop !== false;
    for (const metric of document.querySelectorAll('.metric')) {
      metric.checked = metric.value === 'projected' || (snapshot.metricKeys || []).includes(metric.value);
    }
    render();
    setTab('preview');
    if ($('desktopReview')) {
      $('desktopReview').classList.remove('hidden');
      $('reviewScanBtn').setAttribute('aria-expanded', 'true');
    }
    $('workspace').scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
  closeCloudReport() {
    if (cloudReportOpen) window.location.reload();
  },
};
