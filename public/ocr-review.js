(() => {
  const h = (tag, text) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    return element;
  };
  const settingKey = 'bi-ocr-config-v1';
  const regionKey = 'bi-ocr-regions-v1';
  const load = (key, fallback) => {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  };
  const save = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };
  const format = value => value == null ? '' : typeof value === 'number' ? String(value).replace('.', ',') : value;
  const parse = (value, type) => {
    if (globalThis.BIWeb) return BIWeb.parseCell(value, type);
    const source = String(value ?? '').trim();
    if (type === 'text') return /\p{L}/u.test(source) && source.length <= 160 ? source : null;
    if (type === 'id') return /^[a-z0-9][a-z0-9_-]{2,19}$/i.test(source) ? source : null;
    const cleaned = source.replace(/\s*(?:%|tr)\s*$/iu, '').replace(/^[−–—]/, '-').trim();
    if (!/^[+-]?\d[\d.,]*$/.test(cleaned)) return null;
    if (/^[+-]?\d+(?:\.\d+)?$/.test(cleaned)) return Number(cleaned);
    if (/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(cleaned)) return Number(cleaned.replaceAll(',', ''));
    if (/^[+-]?\d{1,3}(?:\.\d{3})+,\d+$/.test(cleaned)) return Number(cleaned.replaceAll('.', '').replace(',', '.'));
    if (/^[+-]?\d+,\d{1,2}$/.test(cleaned)) return Number(cleaned.replace(',', '.'));
    return null;
  };
  function settings() {
    return load(settingKey, { accept: 95, retry: 85 });
  }
  function configure(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const accept = +form.elements.accept.value, retry = +form.elements.retry.value;
    if (![accept, retry].every(Number.isFinite) || retry < 0 || accept > 100 || accept < retry) {
      form.querySelector('output').textContent = 'Ngưỡng phải nằm trong 0–100 và ngưỡng quét lại không vượt ngưỡng chấp nhận.';
      return;
    }
    save(settingKey, { accept, retry });
    form.querySelector('output').textContent = 'Đã lưu cho lần quét tiếp theo.';
  }

  async function manualEmployee(file) {
    const bitmap = await createImageBitmap(file);
    try {
      const row = { id:null, name:null, revenue:null, target:null, projected:null };
      const columns = [['id','Mã NV','id'], ['name','Tên NV','text'], ['revenue','Doanh thu QĐ','number'],
        ['target','Target cá nhân','number'], ['projected','% dự kiến','percent']];
      const cells = columns.map(([key, label, type]) => ({
        key, label, type, path:['rows',0,key], row:'Nhân viên · khoanh ô trên ảnh',
        value:null, valid:false, confidence:null, status:'error', box:null,
      }));
      return { kind:'people', rows:[row], review:{cells, width:bitmap.width, height:bitmap.height, template:'manual-employee'} };
    } finally { bitmap.close(); }
  }

  function applyReviewed(batch) {
    const output = [];
    for (const { result, cells } of batch) {
      const next = structuredClone(result);
      delete next.review;
      const excluded = new Set();
      const excludedIds = new Set();
      const excludedCategories = new Set();
      const idChanges = new Map();
      const categoryIdChanges = new Map();
      for (const cell of cells) {
        const path = cell.path.slice(0, -1);
        const row = path.reduce((item, key) => item[key], next);
        const key = cell.path.at(-1);
        const allowed = cell.checked && cell.value != null && cell.valid && cell.status !== 'error';
        const identity = ['id','name','label'].includes(key);
        if (identity && !allowed) {
          excluded.add(row);
          if (path[0] === 'detail' && ['employees','categories'].includes(path[1])) {
            const original = path.reduce((item, field) => item[field], result);
            (path[1] === 'employees' ? excludedIds : excludedCategories).add(original.id);
          }
        }
        if (allowed && key === 'id' && path[1] === 'employees') idChanges.set(row.id, cell.value);
        if (allowed && key === 'label' && path[1] === 'categories' && row.label !== cell.value) {
          categoryIdChanges.set(row.id, cell.value.toLocaleLowerCase('vi'));
        }
        if (allowed) row[key] = cell.value;
        else if (!identity) delete row[key];
      }
      if (next.rows) next.rows = next.rows.filter(row => !excluded.has(row));
      if (next.detail) {
        const { detail } = next;
        detail.records = detail.records.filter(row => !excludedIds.has(row.employeeId) && !excludedCategories.has(row.categoryId));
        for (const record of detail.records) {
          record.employeeId = idChanges.get(record.employeeId) || record.employeeId;
          record.categoryId = categoryIdChanges.get(record.categoryId) || record.categoryId;
        }
        detail.employees = detail.employees.filter(row => !excluded.has(row));
        detail.categories = detail.categories.filter(row => !excluded.has(row));
        for (const row of detail.categories) row.id = categoryIdChanges.get(row.id) || row.id;
      }
      if (cells.some(cell => cell.checked)) output.push(next);
    }
    return output;
  }

  function metricKey({ result }, cell) {
    const metric = cell.key === 'revenue' && result.employeeRevenueColumn ? 'employeeRevenue' : cell.key;
    return [result.kind, cell.group || cell.row.normalize('NFD').replace(/\p{M}/gu, ''), metric].join('|');
  }

  function importAutomatically(entries) {
    const grouped = new Map();
    const batch = entries.map(({ file, result, index }) => ({
      file, result, index, cells: (result.review?.cells || []).map(cell => ({
        ...cell, checked: cell.valid && cell.value != null && cell.status !== 'error' && !cell.conflict,
      })),
    }));
    for (const entry of batch) for (const cell of entry.cells) {
      if (!cell.checked || !['number','percent'].includes(cell.type)) continue;
      const key = metricKey(entry, cell);
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(cell);
    }
    for (const cells of grouped.values()) {
      if (new Set(cells.map(cell => cell.value)).size < 2) continue;
      for (const cell of cells) Object.assign(cell, { checked: false, conflict: true });
    }
    return { batch, results: applyReviewed(batch) };
  }

  function downloadDiagnostics(batch, scanInfo, apiCalls = 0) {
    const report = {
      version: 1, createdAt: new Date().toISOString(), imagesSelected: scanInfo.selected ?? batch.length,
      imagesRead: scanInfo.read ?? batch.length, apiCalls,
      images: batch.map(({ result, cells, index }, position) => {
        const fields = {};
        for (const cell of cells) {
          const item = fields[cell.key] ||= { total: 0, noValue: 0, recognizedPending: 0, checked: 0,
            noConfidence: 0, noRegion: 0, mismatch: 0, validationError: 0, retryHasValue: 0 };
          item.total++;
          if (cell.value == null) item.noValue++;
          else if (!cell.checked) item.recognizedPending++;
          if (cell.checked) item.checked++;
          if (cell.confidence == null) item.noConfidence++;
          if (!cell.box) item.noRegion++;
          if (cell.conflict) item.mismatch++;
          if (cell.error) item.validationError++;
          if (cell.candidate?.value != null || cell.retry?.value != null) item.retryHasValue++;
        }
        return { imageNumber: index ?? position + 1, template: result.review?.template,
          width: result.review?.width, height: result.review?.height,
          elapsedMs: result.review?.ms, thresholds: result.review?.thresholds, fields };
      }),
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type:'application/json' }));
    const link = h('a');
    link.href = url;
    link.download = 'bi-ocr-log.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function editedConflicts(batch) {
    for (const entry of batch) {
      const records = new Map();
      for (const cell of entry.cells) {
        if (cell.path[0] !== 'detail' || cell.path[1] !== 'records' ||
          !['actual','target','completion'].includes(cell.key) || !cell.checked) continue;
        if (!records.has(cell.path[2])) records.set(cell.path[2], {});
        records.get(cell.path[2])[cell.key] = cell;
      }
      for (const cells of records.values()) {
        const actual = cells.actual?.value, target = cells.target?.value, completion = cells.completion?.value;
        if (![actual,target,completion].every(Number.isFinite) || target <= 0) continue;
        const forecast = actual / target * 100;
        const rounding = .51 + .005 / target * (100 + Math.abs(forecast));
        if (Math.abs(forecast - completion) <= rounding) continue;
        for (const cell of Object.values(cells)) {
          cell.status = 'error';
          cell.checked = false;
          cell.error = 'Thực hiện, target và % hoàn thành chưa khớp';
        }
        return true;
      }
    }
    return false;
  }

  function open(entries, onImport, roster = [], scanInfo = {}) {
    const batch = entries.map(({ file, result, index }) => ({ file, result, index, cells: (result.review?.cells || []).map(cell => ({
      ...cell, checked: cell.status === 'ok', candidate: cell.retry || null,
    })) }));
    const all = batch.flatMap(entry => entry.cells.map(cell => ({ entry, cell })));
    const canonicalName = value => String(value || '').normalize('NFD').replace(/\p{M}/gu, '')
      .replace(/đ/gi, 'd').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const rosterIds = new Map(roster.filter(person => person.id && person.name).map(person => [person.id, person]));
    const rosterNames = new Map();
    for (const person of rosterIds.values()) {
      const name = canonicalName(person.name);
      rosterNames.set(name, [...(rosterNames.get(name) || []), person]);
    }
    for (const { entry, cell } of all) {
      if (!['id','name'].includes(cell.key) ||
        (cell.path[0] !== 'rows' || entry.result.kind !== 'people') && cell.path[1] !== 'employees') continue;
      const row = cell.path.slice(0, -1).reduce((item, key) => item[key], entry.result);
      const known = rosterIds.get(row.id);
      const byName = rosterNames.get(canonicalName(row.name)) || [];
      if (cell.key === 'name' && known && canonicalName(known.name) !== canonicalName(row.name)) {
        if (cell.status !== 'error') cell.status = 'review';
        cell.checked = false;
        cell.conflict = true;
        cell.error ||= 'Tên đang lưu của mã này: ' + known.name;
      } else if (cell.key === 'id' && !known && byName.length && row.id) {
        if (cell.status !== 'error') cell.status = 'review';
        cell.checked = false;
        cell.conflict = true;
        cell.error ||= 'Tên trùng với mã đang lưu: ' + byName.map(person => person.id).join(', ');
      }
    }
    const duplicates = new Map();
    for (const { entry, cell } of all) {
      if (!['number','percent'].includes(cell.type) || cell.value == null) continue;
      const key = metricKey(entry, cell);
      const first = duplicates.get(key);
      if (!first) duplicates.set(key, cell);
      else if (first.value !== cell.value) for (const item of [first, cell]) {
        if (item.status !== 'error') item.status = 'review';
        item.checked = false;
        item.conflict = true;
        item.error ||= 'Khác giá trị ở ảnh khác trong cùng lượt';
      }
    }
    const dialog = h('dialog');
    dialog.className = 'ocr-review-dialog';
    dialog.innerHTML = '<header><h2>Kiểm tra kết quả OCR</h2><button type="button" data-close>Hủy lượt nhập</button></header>' +
      '<p data-count aria-live="polite"></p><div class="ocr-review-tools"><label>Hiển thị <select data-filter><option value="issues">Cần kiểm tra</option><option value="all">Tất cả</option><option value="ok">Đạt</option></select></label> ' +
      '<button type="button" data-diagnostics>Tải log OCR</button> ' +
      '<button type="button" data-retry-all>Quét lại các ô lỗi có vùng ảnh</button> <button type="button" data-approve>Duyệt các ô hợp lệ đang xem</button></div>' +
      '<div class="ocr-review-grid"><div class="table-scroll"><table><thead><tr><th>Dữ liệu nguồn</th><th>Giá trị</th><th>Tin cậy</th><th>Duyệt</th></tr></thead><tbody></tbody></table></div>' +
      '<aside><h3>Đối chiếu ảnh gốc</h3><p data-active>Chọn một ô trong bảng.</p><div class="ocr-region"><img data-original alt="Ảnh báo cáo gốc"><span data-outline></span></div>' +
      '<img data-crop alt="Vùng ảnh gốc của ô đang chọn" hidden><div class="ocr-review-tools">' +
      '<button type="button" data-retry>Quét lại ô</button><button type="button" data-use>Chọn kết quả mới</button>' +
      '<button type="button" data-draw>Khoanh vùng</button><button type="button" data-remember>Lưu vùng</button><button type="button" data-reuse>Dùng vùng đã lưu</button></div>' +
      '<label>Tiền xử lý <select data-variant><option value="adaptive">Ngưỡng thích nghi</option><option value="contrast">Tương phản và làm nét</option><option value="gray">Thang xám</option></select></label>' +
      '<div data-ai hidden><label><input type="checkbox" data-consent> Đồng ý gửi vùng ô đang chọn cho Gemini</label> <button type="button" data-gemini>Xác minh với Gemini</button></div>' +
      '<p data-result role="status"></p></aside></div>' +
      '<footer><p>Chỉ nhập các ô đã duyệt. Bỏ qua ô chưa chắc để giữ dữ liệu hiện có.</p><button type="button" class="button primary" data-import>Nhập ô đã duyệt</button></footer>';
    const q = selector => dialog.querySelector(selector);
    let active, drawing = false, from, busy = false, revision = 0;
    const urls = new Map();
    const gemini = new Map();
    let apiCalls = 0;
    q('[data-diagnostics]').onclick = () => downloadDiagnostics(batch, scanInfo, apiCalls);
    function fileURL(file) {
      if (!urls.has(file)) urls.set(file, URL.createObjectURL(file));
      return urls.get(file);
    }
    const visible = () => all.filter(({ cell }) => q('[data-filter]').value === 'all' ||
      (q('[data-filter]').value === 'ok' ? cell.status === 'ok' : cell.status !== 'ok'));
    const counts = () => {
      const totals = { ok: 0, review: 0, error: 0, checked: 0 };
      for (const { cell } of all) {
        totals[cell.status]++;
        totals.checked += Number(cell.checked);
      }
      const noValue = all.filter(({ cell }) => cell.value == null).length;
      const pending = all.filter(({ cell }) => cell.value != null && !cell.checked).length;
      q('[data-count]').textContent = `${totals.ok} đạt · ${totals.review} nghi ngờ · ${totals.error} lỗi · ${totals.checked} đã duyệt · ${noValue} ô trống · ${pending} ô có giá trị chưa duyệt`;
      q('[data-import]').disabled = busy || totals.checked === 0;
    };
    function render() {
      const rows = document.createDocumentFragment();
      for (const item of visible()) {
        const { entry, cell } = item;
        const row = h('tr');
        row.dataset.state = cell.status;
        const label = h('button', cell.label);
        label.type = 'button';
        label.className = 'link-button';
        label.onclick = () => select(item);
        const title = h('td');
        title.append(label, h('small', cell.row), h('small', entry.file.name));
        if (cell.error) title.append(h('small', cell.error));
        const editable = h('input');
        editable.value = format(cell.value);
        editable.setAttribute('aria-label', cell.label + ' · ' + cell.row);
        editable.onfocus = () => select(item);
        editable.onchange = () => {
          const raw = editable.value.trim();
          const value = ['number','percent'].includes(cell.type) ? parseReportNumber(raw.replace(/%$/, '')) : parse(raw, cell.type);
          if (editable.value.trim() === format(cell.value)) return;
          cell.valid = value !== null && (typeof value !== 'number' || Number.isFinite(value));
          cell.value = cell.valid ? value : null;
          cell.checked = false;
          cell.error = !cell.valid ? 'Giá trị không hợp lệ' : '';
          cell.status = !cell.valid ? 'error' : 'review';
          cell.manual = true;
          cell.conflict = false;
          row.dataset.state = cell.status;
          check.disabled = !cell.valid;
          check.checked = false;
          counts();
        };
        const value = h('td');
        value.append(editable);
        const confidence = h('td', cell.confidence == null ? '—' : Math.round(cell.confidence) + '%');
        const check = h('input');
        check.type = 'checkbox';
        check.setAttribute('aria-label', 'Duyệt ' + cell.label + ' · ' + cell.row);
        check.checked = cell.checked;
        check.disabled = !cell.valid || cell.status === 'error';
        check.onchange = () => { cell.checked = check.checked; counts(); };
        const approve = h('td');
        approve.append(check);
        row.append(title, value, confidence, approve);
        rows.append(row);
      }
      q('tbody').replaceChildren(rows);
      counts();
    }
    function showBox() {
      const outline = q('[data-outline]');
      const box = active?.cell.box;
      const image = q('[data-original]');
      outline.hidden = !box;
      if (!box || !image.naturalWidth) return;
      const dims = active.entry.result.review;
      Object.assign(outline.style, { left: box.left / dims.width * 100 + '%', top: box.top / dims.height * 100 + '%',
        width: box.width / dims.width * 100 + '%', height: box.height / dims.height * 100 + '%' });
    }
    async function cropImage(item) {
      const box = item.cell.box;
      if (!box) return null;
      if (globalThis.BIWeb) return BIWeb.cellImage(item.entry.file, box);
      const bitmap = await createImageBitmap(item.entry.file);
      try {
        const canvas = h('canvas');
        canvas.width = box.width;
        canvas.height = box.height;
        canvas.getContext('2d').drawImage(bitmap, box.left, box.top, box.width, box.height, 0, 0, box.width, box.height);
        return canvas.toDataURL('image/png');
      } finally { bitmap.close(); }
    }
    async function select(item) {
      const id = ++revision;
      active = item;
      drawing = false;
      const { cell, entry } = item;
      q('[data-active]').textContent = cell.label + ' · ' + cell.row +
        (entry.result.review.date ? ' · Ngày nguồn ' + entry.result.review.date : '');
      q('[data-consent]').checked = false;
      const original = q('[data-original]');
      if (original.src !== fileURL(entry.file)) original.src = fileURL(entry.file);
      showBox();
      q('[data-crop]').hidden = true;
      q('[data-result]').textContent = [
        cell.raw ? 'OCR: ' + cell.raw : '',
        cell.candidate ? 'Đọc lại: ' + (format(cell.candidate.value) || 'không đọc được') : '',
      ].filter(Boolean).join(' · ');
      if (!cell.box) return;
      const image = await cropImage(item).catch(() => null);
      if (id === revision && image) {
        q('[data-crop]').src = image;
        q('[data-crop]').hidden = false;
      }
    }
    async function retry(item, variant) {
      if (globalThis.BIWeb) return BIWeb.retryCell(item.entry.file, item.cell, variant);
      return (await postReport('/api/scan-revenue', {
        mode: 'cell', image: await fileToDataUrl(item.entry.file), cell: { type: item.cell.type, box: item.cell.box }, variant,
      })).json();
    }
    async function work(action) {
      if (busy) return;
      busy = true;
      counts();
      try { await action(); }
      catch (error) { q('[data-result]').textContent = error.message; }
      finally { busy = false; counts(); }
    }
    const selectedRetry = async item => {
      if (!item?.cell.box) throw new Error('Chọn hoặc khoanh vùng ô trước khi quét lại.');
      item.cell.candidate = await retry(item, q('[data-variant]').value);
      if (item === active) await select(item);
    };
    q('[data-original]').onload = showBox;
    q('[data-filter]').onchange = render;
    q('[data-approve]').onclick = () => {
      for (const { cell } of visible()) if (cell.valid && cell.status !== 'error' && (!cell.conflict || cell.manual)) cell.checked = true;
      render();
    };
    q('[data-retry]').onclick = () => work(() => selectedRetry(active));
    q('[data-retry-all]').onclick = () => work(async () => {
      const unresolved = all.filter(({ cell }) => cell.status !== 'ok' && !cell.checked && cell.box);
      for (const [index, item] of unresolved.entries()) {
        q('[data-result]').textContent = `Đọc lại ô ${index + 1}/${unresolved.length}…`;
        await selectedRetry(item).catch(() => { item.cell.candidate = null; });
      }
      q('[data-result]').textContent = `Đã quét lại ${unresolved.length} ô. Chọn ô để xem kết quả.`;
    });
    q('[data-use]').onclick = () => {
      if (!active || active.cell.candidate?.value == null) return;
      const { cell } = active;
      cell.value = cell.candidate.value;
      cell.valid = cell.manual = true;
      cell.checked = false;
      cell.status = 'review';
      cell.error = '';
      render();
      select(active);
    };
    q('[data-draw]').onclick = () => {
      if (!active) return;
      drawing = true;
      q('[data-result]').textContent = 'Kéo một hình chữ nhật quanh ô trên ảnh gốc.';
    };
    const original = q('[data-original]');
    original.draggable = false;
    function cursor(event) {
      const bounds = original.getBoundingClientRect();
      const dim = active.entry.result.review;
      return [Math.max(0, Math.min(dim.width, Math.round((event.clientX - bounds.left) / bounds.width * dim.width))),
        Math.max(0, Math.min(dim.height, Math.round((event.clientY - bounds.top) / bounds.height * dim.height)))];
    }
    original.onpointerdown = event => {
      if (!drawing || !active) return;
      from = cursor(event);
      original.setPointerCapture(event.pointerId);
      event.preventDefault();
    };
    original.onpointerup = event => {
      if (!drawing || !from) return;
      const to = cursor(event);
      const box = { left: Math.min(from[0], to[0]), top: Math.min(from[1], to[1]),
        width: Math.abs(from[0] - to[0]), height: Math.abs(from[1] - to[1]) };
      from = null;
      if (box.width < 4 || box.height < 4) return;
      active.cell.box = box;
      active.cell.candidate = null;
      select(active);
    };
    const templateId = () => [active.entry.result.review.template, ...active.cell.path].join('|');
    q('[data-remember]').onclick = () => {
      if (!active?.cell.box) return;
      if (!confirm('Lưu vị trí vùng ảnh cho ô này trên thiết bị?')) return;
      const templates = load(regionKey, {});
      const { width, height } = active.entry.result.review;
      const box = active.cell.box;
      templates[templateId()] = [box.left / width, box.top / height, box.width / width, box.height / height];
      save(regionKey, templates);
      q('[data-result]').textContent = 'Đã lưu vùng. Chỉ dùng lại khi các hàng và cột nằm cùng vị trí.';
    };
    q('[data-reuse]').onclick = () => {
      if (!active) return;
      const rule = load(regionKey, {})[templateId()];
      if (!rule) { q('[data-result]').textContent = 'Chưa có vùng đã lưu cho ô này.'; return; }
      const { width, height } = active.entry.result.review;
      const [left, top, w, h] = rule.map((n, i) => Math.round(n * (i % 2 ? height : width)));
      active.cell.box = { left, top, width: w, height: h };
      select(active);
    };
    if (globalThis.BIWeb) fetch('/api/ocr-verify').then(response => response.ok ? response.json() : null)
      .then(data => { if (data?.enabled) q('[data-ai]').hidden = false; }).catch(() => {});
    q('[data-gemini]').onclick = () => work(async () => {
      const item = active;
      if (!item?.cell.box || !q('[data-consent]').checked || item.cell.status === 'ok' || item.cell.checked) {
        throw new Error('Chọn ô nghi ngờ có vùng ảnh và đồng ý gửi vùng đó.');
      }
      const token = await globalThis.BIAccount?.sessionToken();
      if (!token) throw new Error('Đăng nhập để xác minh bằng Gemini.');
      if (item.cell.box.width * item.cell.box.height > 180000) throw new Error('Khoanh riêng ô cần xác minh.');
      const image = await cropImage(item);
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(item.cell.type + image));
      const key = Array.from(new Uint8Array(digest)).join(',');
      if (!gemini.has(key)) {
        apiCalls++;
        const response = await fetch('/api/ocr-verify', { method: 'POST',
          headers: { 'Content-Type':'application/json', Authorization:'Bearer ' + token },
          body: JSON.stringify({ image, type: item.cell.type, consent: true }) });
        if (!response.ok) throw new Error('Gemini chưa xác minh được ô này.');
        const { value } = await response.json();
        const parsed = value == null ? null : parse(String(value), item.cell.type);
        gemini.set(key, { value: parsed, confidence: null, variant: 'Gemini' });
      }
      item.cell.candidate = gemini.get(key);
      if (item.cell.candidate.value !== item.cell.value) item.cell.conflict = true;
      await select(item);
      q('[data-result]').textContent = 'Gemini: ' + (format(item.cell.candidate.value) || 'không đọc được') + ` · ${apiCalls} lượt gửi.`;
    });
    q('[data-close]').onclick = () => { if (!busy) dialog.close(); };
    dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
    dialog.addEventListener('close', () => {
      for (const url of urls.values()) URL.revokeObjectURL(url);
      dialog.remove();
    });
    q('[data-import]').onclick = () => {
      if (busy) return;
      const approved = new Map();
      for (const { entry, cell } of all) {
        if (!cell.checked || !['number','percent'].includes(cell.type)) continue;
        const key = metricKey(entry, cell);
        if (approved.has(key) && approved.get(key) !== cell.value) {
          q('[data-result]').textContent = 'Hai giá trị đã duyệt khác nhau ở ' + cell.row + ' · ' + cell.label + '. Chỉ duyệt một giá trị.';
          return;
        }
        approved.set(key, cell.value);
      }
      if (editedConflicts(batch)) {
        q('[data-filter]').value = 'issues';
        q('[data-result]').textContent = 'Có số liệu vừa duyệt chưa khớp. Hãy đối chiếu lại các ô tô đỏ.';
        render();
        return;
      }
      onImport(applyReviewed(batch));
      dialog.close();
    };
    if (!visible().length) q('[data-filter]').value = 'all';
    document.body.append(dialog);
    render();
    dialog.showModal();
  }

  globalThis.BIOcrReview = { open, settings, configure, manualEmployee, importAutomatically, downloadDiagnostics };
})();
