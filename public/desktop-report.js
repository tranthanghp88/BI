(() => {
  const fields = {
    actual: 'Doanh thu lũy kế (triệu)',
    target: 'Target tháng (triệu)',
    forecast: 'Doanh thu dự kiến (triệu)',
    forecastRate: '% hoàn thành dự kiến',
    loan: 'Doanh thu khoản vay (triệu)',
    growth3m: 'Tăng trưởng so với TB 3 tháng (%)',
    ssg: 'SSG lũy kế (%)',
    conversion: 'TLPVTC lũy kế (%)',
    installment: 'Tỷ trọng trả chậm (%)',
    profit: 'Hoàn thành LNQĐ (%)',
    ebill: 'Tỷ lệ E-bill (%)',
  };
  const goalFields = {
    weekGoal: ['Mục tiêu doanh thu tuần', '≥ 100%'],
    weekDaily: ['Doanh thu bình quân/ngày', 'Tăng 130%'],
    monthRemaining: ['Cần đạt thêm', '2.490 tr'],
    monthDaily: ['Bình quân/ngày', '99,6 tr'],
    monthGoal: ['Mục tiêu doanh thu tháng', '3.364 tr'],
  };
  const realtimeFields = {
    actual: 'DT quy đổi (triệu)',
    loan: 'DT quy đổi khoản vay (triệu)',
    target: 'Target ngày (triệu)',
    growth3m: 'TT vs TB 3 tháng (%)',
    ssg: 'SSG hôm nay (%)',
    installment: 'Tỷ trọng trả chậm (%)',
  };
  const groups = { regular: 'Thi đua thường', advanced: 'Thi đua vượt trội', unassigned: 'Chưa phân loại' };
  const groupStorage = 'bi-kpi-category-groups-v1';
  let savedGroups = new Map();
  try {
    savedGroups = new Map(JSON.parse(localStorage.getItem(groupStorage) || '[]'));
  } catch { /* Use an empty classification if local storage is unavailable. */ }
  const panel = document.createElement('section');
  panel.className = 'dashboard upload-card';
  panel.innerHTML = `
    <div class="section-heading">
      <h2><button class="button secondary" type="button" data-control="toggle" aria-expanded="false">Lập báo cáo</button></h2>
    </div>
    <form id="desktopReportForm" class="hidden" novalidate>
      <div class="dashboard-fields">
        <label>Mẫu báo cáo<select name="reportType"><option value="store">Doanh thu lũy kế</option><option value="realtime">Doanh thu realtime</option><option value="personal">Cá nhân</option></select></label>
      </div>
      <div class="dashboard-fields">
        <label data-period>Kỳ báo cáo<input name="period" placeholder="Tháng 12/2026" required maxlength="40"></label>
        <label data-progress>Tiến độ tháng<input name="progress" placeholder="6/31" maxlength="5" pattern="[0-9]{1,2}/[0-9]{2}"></label>
      </div>
      <section data-store>
        <h3>Doanh thu siêu thị</h3>
        <label class="scope-check hidden"><input name="confirmScope" type="checkbox"> Tôi đã kiểm tra phạm vi và xác nhận số liệu dùng cho siêu thị này.</label>
        <div class="dashboard-fields">${Object.entries(fields).map(([key, label]) =>
          `<label>${label}<input name="${key}" inputmode="decimal" data-numeric="decimal"></label>`).join('')}</div>
      </section>
      <section data-realtime class="hidden">
        <h3>Doanh thu realtime</h3>
        <label class="scope-check hidden"><input name="confirmRealtimeScope" type="checkbox"> Xác nhận ảnh kỳ realtime thuộc siêu thị này.</label>
        <div class="dashboard-fields">
          <label>Giờ đổ báo cáo<input name="realtimeTime" type="time"></label>
          ${Object.entries(realtimeFields).map(([key, label]) => `<label>${label}<input name="realtime_${key}" inputmode="decimal" data-numeric="${key === 'target' ? 'positive' : 'decimal'}"></label>`).join('')}
        </div>
      </section>
      <section data-realtime class="hidden">
        <h3>Doanh thu ngành hàng realtime</h3>
        <p class="dashboard-hint">Ảnh này có % HT ngày. Nhập riêng % dự kiến nếu bạn có số liệu.</p>
        <div class="table-scroll"><table><thead><tr><th>Ngành hàng</th><th>Đơn vị</th><th>Target ngày</th><th>Thực hiện</th><th>% HT ngày</th><th>% dự kiến</th><th></th></tr></thead><tbody data-control="realtimeRows"></tbody></table></div>
        <button class="button secondary dashboard-add" type="button" data-control="addRealtime">Thêm ngành hàng</button>
      </section>
      <section data-staff>
        <h3>Doanh thu nhân viên</h3>
        <div class="action-buttons">
          <button class="button secondary" type="button" data-control="import">Lấy doanh thu từ bảng đã quét</button>
          <button class="button secondary" type="button" data-control="add">Thêm nhân viên</button>
          <label data-employee class="hidden">Target QĐ chung (triệu)<input name="commonTarget" inputmode="decimal" data-numeric="positive"></label>
          <label data-employee class="hidden">Xếp hạng theo <select name="rank"><option value="revenue">Doanh thu quy đổi</option><option value="revenueRate">% hoàn thành target doanh thu</option><option value="bill">Số bill</option></select></label>
        </div>
        <p data-control="kpiStatus" class="status" role="status"></p>
        <div class="table-scroll"><table><thead><tr><th class="dashboard-user">USER</th><th>Nhân viên</th><th data-employee class="hidden">Target QĐ (triệu)</th><th>Lũy kế QĐ (triệu)</th><th data-employee class="hidden">Tổng bill</th><th data-employee class="hidden">Tỷ trọng (%)</th><th data-personal class="hidden">DT trả chậm (triệu)</th><th data-personal class="hidden">Nhận xét của QL</th><th></th></tr></thead><tbody data-control="employees"></tbody></table></div>
      </section>
      <section data-employee class="hidden">
        <h3>Hạng mục ngành hàng thi đua</h3>
        <div class="dashboard-fields">
          <label>Lọc theo hạng mục<select name="categoryGroup"><option value="all">Tất cả</option>${Object.entries(groups).map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select></label>
        </div>
        <div class="table-scroll"><table><thead><tr><th>Ngành hàng</th><th>Hạng mục</th><th class="hidden" data-personal>Target chung từng ngành</th></tr></thead><tbody data-control="categoryRows"></tbody></table></div>
      </section>
      <section data-store>
        <h3>Cơ cấu doanh thu theo ngành hàng</h3>
        <p class="dashboard-hint">Đối chiếu số và đơn vị sau khi lấy dữ liệu. Chỉ tích các ngành có doanh thu không trùng nhau để tính tỷ trọng và vẽ biểu đồ.</p>
        <div class="table-scroll"><table><thead><tr><th>Ngành hàng</th><th>Doanh thu quy đổi (triệu)</th><th>% HT target</th><th>Vẽ biểu đồ</th><th></th></tr></thead><tbody data-control="mixRows"></tbody></table></div>
        <div class="action-buttons dashboard-add">
          <button class="button secondary" type="button" data-control="importMix">Lấy tổng ngành hàng từ bảng đã quét</button>
          <button class="button secondary" type="button" data-control="addMix">Thêm ngành hàng</button>
        </div>
        <p data-control="mixStatus" class="status" role="status"></p>
      </section>
      <section data-store>
        <h3>Mục tiêu tuần và tháng</h3>
        <div class="dashboard-fields">
        <label>Tuần cam kết từ ngày<input name="weekStart" inputmode="numeric" placeholder="dd/mm/yyyy" maxlength="10"></label>
        <label>Tuần cam kết đến ngày<input name="weekEnd" inputmode="numeric" placeholder="dd/mm/yyyy" maxlength="10"></label>
        ${Object.entries(goalFields).map(([key, [label, example]]) =>
          `<label>${label}<input name="${key}" placeholder="${example}" maxlength="42"></label>`).join('')}</div>
      </section>
      <div class="dashboard-fields" data-store>
        <label>Đánh giá<textarea name="assessment" rows="4" maxlength="2000"></textarea></label>
        <label>Hành động<textarea name="actions" rows="4" maxlength="2000"></textarea></label>
      </div>
      <div class="action-buttons">
        <button class="button secondary" type="submit" value="preview">Xem trước báo cáo</button>
        <button class="button primary" type="submit" value="download">Tải ảnh báo cáo</button>
        <button class="button secondary" type="submit" value="excel">Tải Excel</button>
      </div>
      <p data-control="status" class="status" role="status"></p>
      <div class="dashboard-preview"><canvas class="hidden" aria-label="Xem trước báo cáo tổng hợp KPI"></canvas></div>
    </form>`;
  const scanCard = $('dropzone').closest('section');
  scanCard.classList.add('desktop-scan');
  scanCard.querySelector('h2').textContent = 'Lấy dữ liệu';
  scanCard.querySelector('.subtle').textContent = `Tối đa ${MAX_SCAN_IMAGES} ảnh KPI · 12 MB mỗi ảnh`;
  const sourceActions = document.createElement('div');
  sourceActions.className = 'desktop-sources';
  sourceActions.innerHTML = `
    <div class="desktop-source">
      <details><summary id="fileList">Chưa chọn ảnh KPI</summary><ul id="scanFiles"></ul></details>
    </div>
    <div class="desktop-source">
      <label class="button secondary desktop-file-button">Thêm ảnh doanh thu siêu thị
        <input data-source="image" type="file" accept="image/png,image/jpeg,image/webp">
      </label>
      <span data-source="filename">Chưa chọn ảnh doanh thu</span>
      <button class="button secondary" type="button" data-source="ocr">Quét doanh thu</button>
    </div>`;
  $('fileList').remove();
  $('dropzone').before(sourceActions);
  sourceActions.querySelector('.desktop-source').prepend($('dropzone'));
  $('dropzone').replaceChildren('Thêm ảnh doanh thu nhân viên', $('imageInput'));
  $('dropzone').after($('scanBtn'));
  $('imageInput').hidden = false;
  $('dropzone').classList.add('desktop-drop-target');
  $('scanBtn').textContent = 'Quét ảnh';
  sourceActions.insertAdjacentHTML('afterend', `
    <details class="realtime-sources">
      <summary>Ảnh nguồn doanh thu realtime</summary>
      <div class="desktop-sources">
        <div class="desktop-source"><label class="button secondary desktop-file-button">Thêm ảnh tổng realtime<input data-source="realtimeImage" type="file" accept="image/png,image/jpeg,image/webp"></label>
          <span data-source="realtimeImageName">Chưa chọn ảnh</span><button type="button" class="button secondary" data-source="realtimeScan">Quét tổng realtime</button></div>
        <div class="desktop-source"><label class="button secondary desktop-file-button">Thêm ảnh ngành hàng realtime<input data-source="categoryImage" type="file" accept="image/png,image/jpeg,image/webp"></label>
          <span data-source="categoryImageName">Chưa chọn ảnh</span><button type="button" class="button secondary" data-source="categoryScan">Quét ngành hàng realtime</button></div>
      </div>
      <p data-source="realtimeReadStatus" class="status" role="status"></p>
    </details>`);
  $('shopInput').closest('label').firstChild.textContent = 'Tên siêu thị';
  $('reportDateInput').closest('label').firstChild.textContent = 'Ngày chốt số';
  $('status').insertAdjacentHTML('afterend', `
    <p data-source="ocrStatus" class="status" role="status"></p>
    <div class="desktop-scan-result">
      <div id="scanSummary" class="status" aria-live="polite"></div>
      <button id="reviewScanBtn" type="button" class="button secondary hidden" aria-expanded="false" aria-controls="desktopReview">Kiểm tra &amp; sửa OCR</button>
    </div>`);
  const workspace = $('workspace');
  const review = document.createElement('div');
  review.id = 'desktopReview';
  review.className = 'hidden';
  workspace.before(review);
  review.append(workspace);
  scanCard.after(review, panel);
  $('reviewScanBtn').addEventListener('click', () => {
    const showing = review.classList.toggle('hidden') === false;
    $('reviewScanBtn').setAttribute('aria-expanded', String(showing));
    if (showing) {
      setTab('edit');
      review.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  });
  renderFileList();
  updateScanSummary();
  const form = panel.querySelector('form');
  const input = name => form.elements.namedItem(name);
  attachCalendar(input('weekStart'), 'ngày bắt đầu tuần cam kết');
  attachCalendar(input('weekEnd'), 'ngày kết thúc tuần cam kết');
  const control = name => panel.querySelector(`[data-control="${name}"]`);
  const source = name => scanCard.querySelector(`[data-source="${name}"]`);
  control('toggle').setAttribute('aria-controls', form.id);
  const table = control('employees');
  const canvas = panel.querySelector('canvas');
  const format = new Intl.NumberFormat('vi-VN', { useGrouping: 'always', maximumFractionDigits: 2 });
  let kpi;

  function message(name, text, error = false) {
    const output = control(name) || source(name);
    output.textContent = text;
    output.classList.toggle('error', error);
  }

  function numericField(field, kind = 'decimal') {
    field.dataset.numeric = kind;
    field.inputMode = kind === 'integer' ? 'numeric' : 'decimal';
  }

  function readNumeric(field) {
    const value = parseReportNumber(field.value);
    if (value === null || !Number.isFinite(value)) return value;
    if (field.dataset.numeric === 'integer' && (!Number.isSafeInteger(value) || value < 0)) return NaN;
    return field.dataset.numeric === 'positive' && value < 0 ? NaN : value;
  }

  function addEmployee(employee = {}) {
    const row = table.insertRow();
    for (const [key, label] of Object.entries({ id: 'USER', name: 'Tên nhân viên', revenueTarget: 'Target QĐ', revenue: 'Lũy kế QĐ', bill: 'Tổng bill' })) {
      const field = document.createElement('input');
      field.dataset.key = key;
      field.setAttribute('aria-label', label);
      field.value = employee[key] ?? (key === 'revenueTarget' ? input('commonTarget').value : '');
      if (['revenue', 'bill', 'revenueTarget'].includes(key)) {
        numericField(field, key === 'bill' ? 'integer' : key === 'revenueTarget' ? 'positive' : 'decimal');
        field.value = formatInputNumber(employee[key] ?? parseReportNumber(field.value));
      } else {
        field.maxLength = key === 'id' ? 7 : 90;
        if (key === 'id') {
          field.pattern = '[0-9]{4,7}';
          field.inputMode = 'numeric';
        }
      }
      const cell = row.insertCell();
      cell.append(field);
      if (key === 'id') cell.className = 'dashboard-user';
      if (key === 'revenueTarget' || key === 'bill') {
        cell.dataset.employee = '';
        cell.classList.toggle('hidden', input('reportType').value === 'store');
      }
    }
    const rate = row.insertCell();
    rate.dataset.employee = '';
    rate.dataset.rate = '';
    rate.classList.toggle('hidden', input('reportType').value === 'store');
    row.addEventListener('input', () => showEmployeeRate(row));
    showEmployeeRate(row);
    const personalFields = [
      ['deferred', 'DT trả chậm', 'input'],
      ['comment', 'Nhận xét của QL', 'textarea'],
    ];
    for (const [key, label, tag] of personalFields) {
      const field = document.createElement(tag);
      field.dataset.key = key;
      field.setAttribute('aria-label', label);
      if (tag === 'input') {
        numericField(field, 'positive');
      } else {
        field.maxLength = 2000;
        field.rows = 2;
      }
      const cell = row.insertCell();
      cell.dataset.personal = '';
      cell.classList.toggle('hidden', input('reportType').value !== 'personal');
      cell.append(field);
    }
    addRemoveButton(row);
  }

  function showEmployeeRate(row) {
    const revenue = readNumeric(row.querySelector('[data-key="revenue"]'));
    const revenueTarget = readNumeric(row.querySelector('[data-key="revenueTarget"]'));
    const rate = revenueRate({ revenue, revenueTarget });
    row.querySelector('[data-rate]').textContent = rate === null ? '—' : format.format(rate) + '%';
  }

  function addRemoveButton(row) {
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'link-button';
    remove.textContent = 'Xóa';
    remove.addEventListener('click', () => row.remove());
    row.insertCell().append(remove);
  }

  function addMixRow(item = {}) {
    const row = control('mixRows').insertRow();
    const name = document.createElement('input');
    name.setAttribute('aria-label', 'Tên ngành hàng doanh thu');
    name.maxLength = 100;
    name.value = item.name ?? '';
    const revenue = document.createElement('input');
    revenue.setAttribute('aria-label', 'Doanh thu quy đổi ngành hàng');
    numericField(revenue, 'positive');
    revenue.value = formatInputNumber(item.revenue);
    const rate = document.createElement('input');
    rate.setAttribute('aria-label', '% HT target ngành hàng');
    numericField(rate);
    rate.value = formatInputNumber(item.rate);
    const include = document.createElement('input');
    include.type = 'checkbox';
    include.setAttribute('aria-label', 'Đưa ngành vào biểu đồ');
    include.checked = item.include ?? true;
    if (item.categoryId) row.dataset.categoryId = item.categoryId;
    row.insertCell().append(name);
    row.insertCell().append(revenue);
    row.insertCell().append(rate);
    row.insertCell().append(include);
    addRemoveButton(row);
    if (!item.name) name.focus();
  }

  function importMix(current = BIReportSession.dashboardData(), refresh = false) {
    if (!current?.categories.length) return message('mixStatus', 'Hãy quét hoặc mở báo cáo và chọn ngành hàng cần lấy.', true);
    const rows = Array.from(control('mixRows').rows);
    const existing = new Set(rows.map(row => row.cells[0].firstElementChild.value.trim().toLocaleLowerCase('vi')));
    const imported = new Map(rows.filter(row => row.dataset.categoryId).map(row => [row.dataset.categoryId, row]));
    let added = 0;
    let skipped = 0;
    let updated = 0;
    for (const category of current.categories) {
      const revenue = category.shopActual ?? category.actual;
      const target = Number.isFinite(category.shopActual) ? category.shopTarget : category.target;
      if (category.unit === 'quantity' || !Number.isFinite(revenue) || revenue < 0) {
        skipped++;
        continue;
      }
      const name = category.label.trim();
      const key = name.toLocaleLowerCase('vi');
      const rate = target > 0 ? Number((revenue / target * 100).toFixed(2)) : null;
      const row = imported.get(category.id);
      if (row && refresh) {
        row.cells[1].firstElementChild.value = formatInputNumber(revenue);
        row.cells[2].firstElementChild.value = formatInputNumber(rate);
        updated++;
        continue;
      }
      if (!name || row || existing.has(key)) continue;
      addMixRow({ name, revenue, rate, include: false, categoryId: category.id });
      existing.add(key);
      added++;
    }
    message('mixStatus', `Đã thêm ${added} dòng${updated ? `, cập nhật ${updated} dòng` : ''}.${skipped ? ` Bỏ qua ${skipped} nhóm tính theo số lượng hoặc thiếu doanh thu.` : ''} Chọn các dòng dùng cho biểu đồ sau khi đối chiếu số và đơn vị.`);
  }

  function employees() {
    return Array.from(table.rows, row => Object.fromEntries(Array.from(row.querySelectorAll('[data-key]'), field =>
      [field.dataset.key, field.dataset.numeric ? readNumeric(field) : field.value.trim()]))).filter(person =>
      person.id || person.name || person.comment || [person.revenueTarget, person.revenue, person.bill, person.deferred].some(value => value !== null));
  }

  function loadCategoryOptions(categories) {
    const rows = control('categoryRows');
    const targets = new Map(Array.from(rows.rows, row =>
      [row.dataset.category, row.querySelector('input').value]));
    rows.replaceChildren();
    for (const category of categories) {
      const row = rows.insertRow();
      row.dataset.category = category.id;
      row.insertCell().textContent = category.label;
      const group = document.createElement('select');
      group.setAttribute('aria-label', `Hạng mục ${category.label}`);
      for (const [key, label] of Object.entries(groups)) group.add(new Option(label, key));
      const stored = savedGroups.get(category.id);
      group.value = Object.hasOwn(groups, stored) ? stored : 'unassigned';
      group.addEventListener('change', () => {
        savedGroups.set(category.id, group.value);
        try {
          localStorage.setItem(groupStorage, JSON.stringify([...savedGroups]));
        } catch { /* Keep the classification for the current session. */ }
      });
      row.insertCell().append(group);
      const target = document.createElement('input');
      target.setAttribute('aria-label', `Target chung ${category.label}`);
      numericField(target, 'positive');
      target.value = targets.get(category.id) || '';
      const cell = row.insertCell();
      cell.dataset.personal = '';
      cell.classList.toggle('hidden', input('reportType').value !== 'personal');
      cell.append(target);
    }
  }

  const revenueRate = person => person.revenueTarget > 0 && Number.isFinite(person.revenue)
    ? person.revenue / person.revenueTarget * 100 : null;

  function importKpi() {
    const current = BIReportSession.dashboardData();
    if (!current?.employees.length) return message('kpiStatus', 'Hãy quét hoặc mở một báo cáo có nhân viên đã chọn.', true);
    kpi = current;
    loadCategoryOptions(current.categories);
    importMix(current);
    if (!input('period').value) input('period').value = current.metadata.period || '';
    const existing = new Map(employees().filter(person => person.id).map(person => [person.id, person]));
    for (const person of current.employees) {
      if (!existing.has(person.id)) addEmployee(person);
    }
    const rank = input('rank');
    const previous = rank.value;
    rank.querySelectorAll('[data-category]').forEach(option => option.remove());
    for (const category of current.categories) {
      const option = new Option(`% dự kiến · ${category.label}`, `category:${category.id}`);
      option.dataset.category = category.id;
      rank.add(option);
    }
    const firstCategory = rank.querySelector('[data-category]');
    const hasPrevious = Array.from(rank.options).some(option => option.value === previous);
    rank.value = previous === 'revenue' && !employees().some(person => person.revenue !== null) && firstCategory
      ? firstCategory.value : hasPrevious ? previous : 'revenue';
    message('kpiStatus', `Đã lấy ${current.employees.length} nhân viên và ${current.categories.length} ngành hàng đã chọn.`);
  }

  async function scanRevenue() {
    const imageInput = source('image');
    const file = imageInput.files[0];
    if (!file) return message('ocrStatus', 'Hãy chọn ảnh doanh thu.', true);
    if (file.size > 12 * 1024 * 1024) return message('ocrStatus', 'Ảnh doanh thu vượt quá 12 MB.', true);
    const button = source('ocr');
    button.disabled = imageInput.disabled = true;
    message('ocrStatus', 'Đang đọc ảnh doanh thu…');
    try {
      const { values, companyScope } = globalThis.BIWeb
        ? await BIWeb.scanRevenue(file)
        : await (await postReport('/api/scan-revenue', { image: await fileToDataUrl(file) })).json();
      for (const key of Object.keys(fields)) input(key).value = formatInputNumber(values[key]);
      input('progress').value = values.progress ?? '';
      const confirm = input('confirmScope');
      confirm.checked = false;
      confirm.required = true;
      confirm.parentElement.classList.remove('hidden');
      message('ocrStatus', companyScope
        ? 'Ảnh hiển thị “Toàn công ty”. Hãy xác nhận số liệu thuộc đúng siêu thị hoặc dùng ảnh khác.'
        : 'Đã đọc ảnh. Hãy đối chiếu các ô với ảnh gốc trước khi xuất.');
    } catch (error) {
      message('ocrStatus', error.message, true);
    } finally {
      button.disabled = imageInput.disabled = false;
    }
  }

  function addRealtimeCategory(item = {}) {
    const row = control('realtimeRows').insertRow();
    const labels = { name: 'Ngành hàng realtime', unit: 'Đơn vị', target: 'Target ngày ngành hàng', actual: 'Thực hiện ngành hàng', rate: '% HT ngày ngành hàng', projected: '% dự kiến ngành hàng' };
    for (const [key, label] of Object.entries(labels)) {
      const field = document.createElement('input');
      field.setAttribute('aria-label', label);
      if (key === 'name' || key === 'unit') {
        field.value = item[key] || (key === 'unit' ? 'triệu' : '');
      } else {
        numericField(field);
        field.value = formatInputNumber(item[key]);
      }
      row.insertCell().append(field);
    }
    addRemoveButton(row);
  }

  async function readRealtime(mode, imageKey) {
    const imageField = source(imageKey);
    const file = imageField.files[0];
    if (!file) return message('realtimeReadStatus', 'Hãy chọn ảnh nguồn realtime.', true);
    if (file.size > 12 * 1024 * 1024) return message('realtimeReadStatus', 'Ảnh vượt quá 12 MB.', true);
    const buttons = [source('realtimeScan'), source('categoryScan')];
    for (const button of buttons) button.disabled = true;
    imageField.disabled = true;
    message('realtimeReadStatus', 'Đang đọc ảnh realtime…');
    try {
      const result = globalThis.BIWeb ? await BIWeb.scanRevenue(file, mode)
        : await (await postReport('/api/scan-revenue', { image: await fileToDataUrl(file), mode })).json();
      if (mode === 'categories') {
        control('realtimeRows').replaceChildren();
        result.forEach(addRealtimeCategory);
        message('realtimeReadStatus', `Đã đọc ${result.length} ngành hàng. Đối chiếu các ô trước khi xuất.`);
      } else {
        for (const key of Object.keys(realtimeFields)) {
          if (key !== 'target') input(`realtime_${key}`).value = formatInputNumber(result.values[key]);
        }
        const confirm = input('confirmRealtimeScope');
        confirm.required = result.companyScope;
        confirm.checked = false;
        confirm.parentElement.classList.toggle('hidden', !result.companyScope);
        message('realtimeReadStatus', 'Đã đọc ảnh tổng realtime. Nhập Target ngày trong phần Lập báo cáo.');
      }
    } catch (error) {
      message('realtimeReadStatus', error.message, true);
    } finally {
      imageField.disabled = false;
      for (const button of buttons) button.disabled = false;
    }
  }

  function realtimeData() {
    const shop = $('shopInput').value.trim();
    const date = readReportDate();
    if (!shop || !date) throw new Error('Nhập tên siêu thị và ngày chốt số hợp lệ.');
    const values = Object.fromEntries(Object.keys(realtimeFields).map(key => [key, readNumeric(input(`realtime_${key}`))]));
    const time = input('realtimeTime').value || new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).format(new Date());
    const period = `${time.replace(':', 'h')}'`;
    const rows = Array.from(control('realtimeRows').rows, row => {
      const [name, unit, target, actual, rate, projected] = row.querySelectorAll('input');
      return { name: name.value.trim(), unit: unit.value.trim(), target: readNumeric(target), actual: readNumeric(actual),
        rate: readNumeric(rate), projected: readNumeric(projected) };
    }).filter(row => row.name || [row.target, row.actual, row.rate, row.projected].some(Number.isFinite));
    if (rows.some(row => !row.name)) throw new Error('Nhập tên cho từng ngành hàng realtime.');
    if (!Number.isFinite(values.actual)) throw new Error('Quét ảnh tổng realtime hoặc nhập DT quy đổi.');
    const total = values.actual + (values.loan ?? 0);
    const rate = values.target > 0 ? total / values.target * 100 : null;
    return { shop, date: displayDate(date), period, values, total, rate, rows, people: [], progress: '' };
  }

  function reportData(type) {
    if (type === 'realtime') return realtimeData();
    const people = employees();
    if (people.some(person => !person.name)) throw new Error('Nhập tên cho từng dòng nhân viên.');
    const ids = people.map(person => person.id).filter(Boolean);
    if (new Set(ids).size !== ids.length) throw new Error('Mỗi USER chỉ được dùng một lần.');
    const values = Object.fromEntries(Object.keys(fields).map(key => [key, readNumeric(input(key))]));
    const rank = input('rank');
    const categoryOptions = new Map(Array.from(control('categoryRows').rows, row => [
      row.dataset.category, { group: row.querySelector('select').value, commonTarget: readNumeric(row.querySelector('input')) },
    ]));
    const filter = input('categoryGroup').value;
    const categories = (kpi?.categories || []).map(category => ({
      ...category, ...categoryOptions.get(category.id),
    })).filter(category => filter === 'all' || category.group === filter);
    const selectedCategory = rank.selectedOptions[0].dataset.category;
    const importedIds = new Set(kpi?.employees.map(person => person.id));
    const records = new Map();
    for (const row of kpi?.records || []) {
      if (importedIds.has(row.employeeId)) records.set(JSON.stringify([row.employeeId, row.categoryId]), row);
    }
    const record = (person, category) => records.get(JSON.stringify([person.id, category]));
    const score = person => {
      if (type === 'store') return person.revenue;
      if (selectedCategory) return record(person, selectedCategory)?.projected ?? null;
      return rank.value === 'revenueRate' ? revenueRate(person) : person[rank.value];
    };
    people.sort((a, b) => (score(b) ?? -Infinity) - (score(a) ?? -Infinity) || a.name.localeCompare(b.name, 'vi'));
    const mix = type === 'store' ? Array.from(control('mixRows').rows, row => {
      const [name, revenue, rate, include] = row.querySelectorAll('input');
      return { name: name.value.trim(), revenue: readNumeric(revenue), rate: readNumeric(rate), include: include.checked };
    }).filter(item => item.name || Number.isFinite(item.revenue) || Number.isFinite(item.rate)) : [];
    if (mix.some(item => !item.name || !Number.isFinite(item.revenue))) {
      throw new Error('Điền đủ tên và doanh thu cho từng ngành hàng của biểu đồ.');
    }
    if (new Set(mix.map(item => item.name.toLocaleLowerCase('vi'))).size !== mix.length) {
      throw new Error('Mỗi ngành hàng chỉ nên có một dòng doanh thu.');
    }
    mix.sort((a, b) => b.revenue - a.revenue);
    const progress = type === 'personal' ? '' : input('progress').value;
    if (progress) {
      const [elapsed, days] = progress.split('/').map(Number);
      if (days < 28 || days > 31 || elapsed > days) throw new Error('Tiến độ tháng cần hợp lệ, ví dụ 6/31.');
    }
    const shop = $('shopInput').value.trim();
    const period = input('period').value.trim() || $('periodInput').value.trim();
    if (!shop || !period) throw new Error('Nhập tên siêu thị và kỳ báo cáo.');
    const date = readReportDate();
    if (!date) throw new Error('Nhập ngày chốt số hợp lệ theo định dạng dd/mm/yyyy.');
    let weekRange = '';
    if (type === 'store') {
      const start = input('weekStart').value.trim();
      const end = input('weekEnd').value.trim();
      if (start || end) {
        const first = parseReportDate(start);
        const last = parseReportDate(end);
        if (!first || !last) throw new Error('Nhập đủ hai ngày hợp lệ cho tuần cam kết theo định dạng dd/mm/yyyy.');
        if (first > last) throw new Error('Ngày kết thúc tuần cam kết phải từ ngày bắt đầu trở đi.');
        weekRange = `${displayDate(first)} – ${displayDate(last)}`;
      }
    }
    return {
      shop, period, date: displayDate(date), progress,
      values, people, categories, score, record, mix, rankLabel: rank.selectedOptions[0].textContent,
      goals: { weekRange, ...Object.fromEntries(Object.keys(goalFields).map(key => [key, input(key).value.trim()])) },
      assessment: input('assessment').value.trim(), actions: input('actions').value.trim(),
    };
  }

  function categoryMetrics(report, person, category, personal) {
    const source = report.record(person, category.id);
    const target = personal && Number.isFinite(category.commonTarget) ? category.commonTarget : source?.target;
    let projected = source?.projected;
    if (personal && Number.isFinite(category.commonTarget) && target !== source?.target) {
      projected = target > 0 && source?.target > 0 && Number.isFinite(projected)
        ? projected * source.target / target : null;
    }
    return [target, source?.actual, projected];
  }

  const asFraction = value => Number.isFinite(value) ? value / 100 : null;
  const deferredRate = person => person.revenue > 0 && Number.isFinite(person.deferred)
    ? person.deferred / person.revenue * 100 : null;
  const reportTitles = { store: 'Kết quả siêu thị', realtime: 'Doanh thu realtime', employee: 'Doanh thu nhân viên', personal: 'KPI cá nhân' };

  function excelSheets(report, type) {
    const staff = report.people;
    const totals = report.values;
    const summary = (title, headers, rows, percentages = []) => ({ title, headers, rows, percentages });
    if (type === 'realtime') return [{ name: reportTitles.realtime, blocks: [
      summary('Doanh thu realtime', ['Thời điểm', 'DT quy đổi', 'DT khoản vay', 'Tổng doanh thu', 'Target ngày', '% HT Target ngày'],
        [[report.period, totals.actual, totals.loan, report.total, totals.target, asFraction(report.rate)]], [5]),
      summary('Chỉ số theo ảnh nguồn', ['TT vs TB 3 tháng', 'SSG hôm nay', 'Tỷ trọng trả chậm'],
        [[asFraction(totals.growth3m), asFraction(totals.ssg), asFraction(totals.installment)]], [0, 1, 2]),
      summary('Doanh thu ngành hàng realtime', ['Ngành hàng', 'Đơn vị', 'Target ngày', 'Thực hiện', '% HT ngày', '% dự kiến'],
        report.rows.map(row => [row.name, row.unit, row.target, row.actual, asFraction(row.rate), asFraction(row.projected)]), [4, 5]),
    ] }];
    const details = (people, personal) => {
      const blocks = [];
      for (const [group, label] of Object.entries(groups)) {
        const categories = report.categories.filter(category => category.group === group);
        if (!categories.length) continue;
        blocks.push(summary(label, ['USER', 'Nhân viên', 'Ngành hàng', 'Target', 'Lũy kế', '% dự kiến'],
          people.flatMap(person => categories.map(category => {
            const [target, actual, projected] = categoryMetrics(report, person, category, personal);
            return [person.id, person.name, category.label, target, actual, asFraction(projected)];
          })), [5]));
      }
      return blocks;
    };
    if (type === 'store') {
      const mixTotal = report.mix.reduce((sum, item) => item.include ? sum + item.revenue : sum, 0);
      const currency = ['actual', 'target', 'forecast', 'loan'];
      const totalBlocks = [
        summary('Doanh thu toàn siêu thị', ['Chỉ số', 'Giá trị (triệu)'],
          currency.map(key => [fields[key], totals[key]])),
        summary('Hiệu quả kinh doanh', ['Chỉ số', 'Tỷ lệ'],
          Object.entries(fields).filter(([key]) => !currency.includes(key)).map(([key, label]) => [label, asFraction(totals[key])]), [1]),
        summary('Doanh thu theo nhân viên', ['USER', 'Nhân viên', 'Doanh thu quy đổi (triệu)'],
          staff.filter(person => Number.isFinite(person.revenue)).map(person => [person.id, person.name, person.revenue])),
        summary('Doanh thu theo ngành hàng', ['Ngành hàng', 'Doanh thu (triệu)', '% HT target', 'Tỷ trọng biểu đồ'],
          report.mix.map(item => [item.name, item.revenue, asFraction(item.rate),
            item.include && mixTotal > 0 ? item.revenue / mixTotal : null]), [2, 3]),
        summary('Mục tiêu', ['Chỉ tiêu', 'Nội dung'], [['Tuần cam kết', report.goals.weekRange],
          ...Object.entries(goalFields).map(([key, [label]]) => [label, report.goals[key]])]),
        summary('Nhận xét và hành động', ['Đánh giá', 'Hành động'], [[report.assessment, report.actions]]),
      ];
      return [{ name: reportTitles.store, blocks: totalBlocks }];
    }
    if (!staff.length) throw new Error('Nhập hoặc lấy dữ liệu nhân viên từ bảng đã quét.');
    const staffBlock = people => summary('Kết quả nhân viên',
      ['USER', 'Nhân viên', 'Target QĐ (triệu)', 'Lũy kế QĐ (triệu)', 'Tổng bill', 'Tỷ trọng (%)'],
      people.map(person => [person.id, person.name, person.revenueTarget, person.revenue, person.bill,
        asFraction(revenueRate(person))]), [5]);
    if (type === 'employee') return [{ name: reportTitles.employee, blocks: [staffBlock(staff), ...details(staff, false)] }];
    return staff.map((person, index) => ({
      name: `NV ${index + 1}`,
      blocks: [
        staffBlock([person]),
        summary('Trả chậm', ['DT trả chậm (triệu)', 'Tỷ lệ trả chậm'],
          [[person.deferred, asFraction(deferredRate(person))]], [1]),
        ...(person.comment ? [summary('Đánh giá', ['Nhận xét của QL'], [[person.comment]])] : []),
        ...details([person], true),
      ],
    }));
  }

  function render(report, type) {
    const personal = type === 'personal';
    const cardWidth = 420;
    const cardGap = 16;
    const cardsPerRow = Math.max(1, Math.min(report.people.length, 3));
    const margin = personal ? 22 : 36;
    const width = personal ? 2 * margin + cardsPerRow * cardWidth + (cardsPerRow - 1) * cardGap : type === 'store' ? 1536 : 1280;
    const content = width - 2 * margin;
    const navy = '#083a8d';
    const muted = '#475a72';
    const yellow = '#ffcf36';
    const commands = [];
    const ctx = canvas.getContext('2d');
    const text = (value, x, y, size, color = navy, bold = false) => {
      commands.push(() => {
        ctx.fillStyle = color;
        ctx.font = `${bold ? 700 : 400} ${size}px "Segoe UI", sans-serif`;
        ctx.textBaseline = 'top';
        ctx.fillText(value, x, y);
      });
    };
    const rect = (x, y, w, h, color) => commands.push(() => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    });
    const sector = (x, y, radius, start, end, color) => commands.push(() => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.arc(x, y, radius, start, end);
      ctx.closePath();
      ctx.fill();
    });
    function wrap(value, limit, size, bold = false) {
      ctx.font = `${bold ? 700 : 400} ${size}px "Segoe UI", sans-serif`;
      return value.split('\n').flatMap(paragraph => {
        const lines = [];
        let line = '';
        for (const character of paragraph) {
          if (line && ctx.measureText(line + character).width > limit) {
            const lastSpace = line.lastIndexOf(' ');
            lines.push(lastSpace > 0 ? line.slice(0, lastSpace) : line);
            line = (lastSpace > 0 ? line.slice(lastSpace + 1) : '') + character;
          } else {
            line += character;
          }
        }
        lines.push(line);
        return lines;
      });
    }
    const number = (value, unit = '') => Number.isFinite(value) ? format.format(value) + unit : '—';
    const periodWidth = personal ? 140 : 324;
    const headingSize = personal ? 26 : 36;
    const headingStep = personal ? 32 : 42;
    const heading = wrap(report.shop, content - periodWidth - 12, headingSize, true);
    const banner = 93 + headingStep * heading.length;
    commands.push(() => {
      const gradient = ctx.createLinearGradient(0, 0, width, banner);
      gradient.addColorStop(0, '#062961');
      gradient.addColorStop(1, '#0872d5');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, banner);
    });
    const title = { store: 'BÁO CÁO KẾT QUẢ SIÊU THỊ', realtime: 'BÁO CÁO DOANH THU REALTIME', employee: 'BÁO CÁO DOANH THU NHÂN VIÊN', personal: 'ĐÁNH GIÁ KPI CÁ NHÂN' }[type];
    text(title, margin, 15, personal ? 20 : 25, 'white', true);
    heading.forEach((line, index) => text(line, margin, 44 + headingStep * index, headingSize, yellow, true));
    const periodLines = wrap(report.period, periodWidth - 24, personal ? 15 : 19, true);
    rect(width - margin - periodWidth, 18, periodWidth, Math.max(34, 12 + periodLines.length * 22), yellow);
    periodLines.forEach((line, index) => text(line, width - margin - periodWidth + 12, 24 + index * 22, personal ? 15 : 19, '#102440', true));
    const elapsed = report.progress ? report.progress.split('/').map(Number) : [];
    const timing = elapsed.length ? `  •  Tiến độ ${report.progress} ngày (${Math.round(elapsed[0] / elapsed[1] * 100)}%)` : '';
    text(type === 'realtime' ? `Ngày báo cáo ${report.date}` : `Lũy kế đến ${report.date}${timing}`,
      margin, banner - 40, personal ? 15 : 18, 'white');
    rect(0, banner - 6, width, 6, yellow);
    let y = banner + 24;
    const section = label => {
      rect(margin, y, content, 37, navy);
      text(label, margin + 14, y + 7, 19, 'white', true);
      y += 39;
    };
    const medals = [
      ['#ffcf36', '#705107'],
      ['#dce6ef', '#445874'],
      ['#ffd4a6', '#813d13'],
    ];
    function drawTable(labels, widths, rows, withMedals = false, percentageColors = true) {
      const wrappedRows = [labels, ...rows].map((row, index) =>
        row.map((value, col) => wrap(value, widths[col] - 20, index ? 17 : 16, !index)));
      wrappedRows.forEach((row, index) => {
        const height = Math.max(37, Math.max(...row.map(lines => lines.length)) * 21 + 12);
        rect(margin, y, content, height, index ? (index % 2 ? '#fff' : '#e8f1fc') : '#ffdf69');
        let x = margin;
        row.forEach((lines, col) => {
          const value = index && rows[index - 1][col];
          const ratio = /%$/.test(value) ? Number(value.replaceAll('.', '').replace(',', '.').slice(0, -1)) : NaN;
          const color = percentageColors && Number.isFinite(ratio) ? (ratio >= 100 ? '#18704b' : '#ad2235') : navy;
          const badge = withMedals && index && col === 0 ? medals[Number(value) - 1] : null;
          if (badge) {
            const medalY = y + 15;
            const medalX = x;
            commands.push(() => {
              ctx.fillStyle = badge[1];
              ctx.beginPath();
              ctx.moveTo(medalX + 16, medalY + 7);
              ctx.lineTo(medalX + 12, medalY + 18);
              ctx.lineTo(medalX + 19, medalY + 15);
              ctx.lineTo(medalX + 23, medalY + 19);
              ctx.lineTo(medalX + 24, medalY + 8);
              ctx.lineTo(medalX + 27, medalY + 19);
              ctx.lineTo(medalX + 31, medalY + 15);
              ctx.lineTo(medalX + 37, medalY + 18);
              ctx.lineTo(medalX + 32, medalY + 7);
              ctx.closePath();
              ctx.fill();
            });
            sector(x + 24, medalY, 12, 0, 2 * Math.PI, badge[0]);
            text(value, x + 20, medalY - 9, 15, badge[1], true);
          } else {
            lines.forEach((line, i) => text(line, x + 10, y + 7 + i * 21, index ? 17 : 16, color, !index));
          }
          x += widths[col];
        });
        y += height;
      });
      y += 20;
    }

    const personName = person => person.id ? `${person.id} - ${person.name}` : person.name;
    if (type === 'realtime') {
      section('DOANH THU REALTIME');
      const tileWidth = content / 3;
      const rate = report.rate;
      const color = rate >= 100 ? '#18704b' : '#ad2235';
      const tiles = [
        [`Doanh thu tại ${report.period}`, number(report.total, ' triệu'), navy],
        ['Target ngày', number(report.values.target, ' triệu'), navy],
        ['% HT Target ngày', number(rate, '%'), Number.isFinite(rate) ? color : muted],
      ];
      tiles.forEach(([label, value, ink], index) => {
        const x = margin + tileWidth * index;
        rect(x, y, tileWidth - 5, 114, '#fff');
        text(label, x + 15, y + 12, 17, navy, true);
        text(value, x + 15, y + 36, 30, ink, true);
        if (index === 2 && Number.isFinite(rate)) {
          const track = tileWidth - 35;
          rect(x + 15, y + 88, track, 9, '#d4e2f1');
          rect(x + 15, y + 88, track * Math.max(0, Math.min(rate / 100, 1)), 9, color);
        }
      });
      y += 126;
      drawTable(['TT vs TB 3 tháng', 'SSG hôm nay', 'Tỷ trọng trả chậm'], Array(3).fill(tileWidth),
        [['growth3m', 'ssg', 'installment'].map(key => number(report.values[key], '%'))], false, false);
      section('DOANH THU NGÀNH HÀNG REALTIME');
      if (report.rows.length) {
        drawTable(['Ngành hàng', 'Đơn vị', 'Target ngày', 'Thực hiện', '% HT ngày', '% dự kiến'],
          [content - 680, 85, 145, 145, 145, 160],
          report.rows.map(row => [row.name, row.unit, number(row.target), number(row.actual), number(row.rate, '%'), number(row.projected, '%')]));
      } else {
        text('Chưa có dữ liệu ngành hàng realtime.', margin + 12, y + 8, 17, muted);
        y += 40;
      }
    } else if (type === 'store') {
      y = drawStore(y);
    } else if (personal) {
      if (!report.people.length) throw new Error('Nhập hoặc lấy dữ liệu nhân viên từ bảng đã quét.');
      for (let start = 0; start < report.people.length; start += cardsPerRow) {
        const people = report.people.slice(start, start + cardsPerRow);
        const names = people.map(person => wrap(personName(person), cardWidth - 20, 16, true));
        const nameHeight = 12 + Math.max(...names.map(lines => lines.length)) * 21;
        y = Math.max(...people.map((person, index) => drawPersonal(
          person, names[index], nameHeight, margin + index * (cardWidth + cardGap), y,
        ))) + cardGap;
      }
    } else {
      if (!report.people.length) throw new Error('Nhập hoặc lấy dữ liệu nhân viên từ bảng đã quét.');
      section('DOANH THU NHÂN VIÊN');
      wrap(`Xếp theo ${report.rankLabel}`, content, 17).forEach(line => {
        text(line, margin + 10, y + 5, 17, muted);
        y += 23;
      });
      let previous;
      let rank = 0;
      drawTable(
        ['Hạng', 'USER', 'Nhân viên', 'Target QĐ (triệu)', 'Lũy kế QĐ (triệu)', 'Tổng bill', 'Tỷ trọng (%)'],
        [65, 87, 385, 175, 175, 135, content - 1022],
        report.people.map((person, index) => {
          const score = report.score(person);
          if (score !== previous) rank = index + 1;
          previous = score;
          return [score === null ? '—' : String(rank), person.id || '—', person.name, number(person.revenueTarget),
            number(person.revenue), number(person.bill), number(revenueRate(person), '%')];
        }),
        true,
      );
      if (report.categories.length) section('THI ĐUA THEO NGÀNH HÀNG');
      const batches = Object.entries(groups).flatMap(([key, label]) => {
        const selected = report.categories.filter(category => category.group === key);
        const batches = [];
        for (let start = 0; start < selected.length; start += 3) {
          batches.push({ categories: selected.slice(start, start + 3), label: start === 0 ? label : '' });
        }
        return batches;
      });
      for (const { categories, label } of batches) {
        if (label) {
          text(label, margin + 10, y + 5, 17, navy, true);
          y += 29;
        }
        const nameWidth = 300;
        const groupWidth = (content - nameWidth) / categories.length;
        const headings = categories.map(category => wrap(category.label, groupWidth - 24, 17, true));
        const groupHeight = Math.max(36, ...headings.map(lines => lines.length * 21 + 12));
        categories.forEach((category, index) => {
          const x = margin + nameWidth + index * groupWidth;
          rect(x, y, groupWidth - 1, groupHeight, index % 2 ? '#d9ebfc' : '#bfd9f3');
          headings[index].forEach((line, i) => text(line, x + 12, y + 7 + i * 21, 17, navy, true));
        });
        y += groupHeight;
        drawTable(
          ['USER', 'Nhân viên', ...categories.flatMap(() => ['Target', 'Lũy kế', '% dự kiến'])],
          [87, nameWidth - 87, ...categories.flatMap(() => Array(3).fill(groupWidth / 3))],
          report.people.map(person => [person.id || '—', person.name, ...categories.flatMap(category => {
            const row = report.record(person, category.id);
            return [number(row?.target), number(row?.actual), number(row?.projected, '%')];
          })]),
        );
      }
    }
    if (y > 16000) throw new Error('Ảnh quá dài. Hãy giảm số nhân viên hoặc ngành hàng đã chọn.');
    canvas.width = width;
    canvas.height = y + 8;
    canvas.classList.toggle('personal-canvas', personal);
    ctx.fillStyle = '#f4f8fd';
    ctx.fillRect(0, 0, width, canvas.height);
    commands.forEach(draw => draw());
    canvas.classList.remove('hidden');

    function drawPersonal(person, name, nameHeight, left, top) {
      rect(left, top, cardWidth, nameHeight, navy);
      name.forEach((line, index) => text(line, left + 10, top + 5 + index * 21, 16, '#ffdf69', true));
      top += nameHeight;

      function compactTable(labels, widths, rows) {
        for (const [index, row] of [labels, ...rows].entries()) {
          const header = index === 0;
          const lines = row.map((value, col) => wrap(typeof value === 'number' ? number(value, '%') : value,
            widths[col] - 12, 13, header));
          const height = Math.max(24, ...lines.map((cell, col) =>
            cell.length * 17 + (typeof row[col] === 'number' && Number.isFinite(row[col]) ? 13 : 6)));
          rect(left, top, cardWidth, height, header ? '#ffdf69' : index % 2 ? '#fff' : '#e8f1fc');
          let x = left;
          row.forEach((value, col) => {
            const bar = typeof value === 'number' && Number.isFinite(value);
            const color = !bar ? navy : value > 100 ? '#18704b' : value < 100 ? '#ad2235' : '#146cc2';
            lines[col].forEach((line, i) => text(line, x + 6, top + 3 + i * 17, 13, color, header || bar));
            if (bar) {
              const track = widths[col] - 12;
              rect(x + 6, top + height - 8, track, 5, '#d4e2f1');
              rect(x + 6, top + height - 8, track * Math.max(0, Math.min(value, 100)) / 100, 5, color);
            }
            x += widths[col];
          });
          top += height;
        }
      }
      compactTable(
        ['Target QĐ', 'Lũy kế QĐ', '% HT DT', 'DT trả chậm', '% trả chậm'],
        [80, 83, 76, 93, 88],
        [[number(person.revenueTarget), number(person.revenue), number(revenueRate(person), '%'),
          number(person.deferred), number(deferredRate(person), '%')]],
      );
      const subheading = label => {
        top += 6;
        rect(left, top, cardWidth, 24, navy);
        text(label, left + 8, top + 3, 13, 'white', true);
        top += 24;
      };
      for (const [group, label] of Object.entries(groups)) {
        const categories = report.categories.filter(category => category.group === group);
        if (!categories.length) continue;
        subheading(label.toLocaleUpperCase('vi'));
        compactTable(
          ['Ngành hàng', 'Target', 'Lũy kế', '% dự kiến'],
          [172, 66, 66, 116],
          categories.map(category => {
            const [target, actual, projected] = categoryMetrics(report, person, category, true);
            return [category.label, number(target), number(actual), projected ?? NaN];
          }),
        );
      }
      if (!person.comment) return top;
      subheading('NHẬN XÉT CỦA QUẢN LÝ');
      const notes = wrap(person.comment, cardWidth - 16, 13);
      const noteHeight = notes.length * 17 + 11;
      rect(left, top, cardWidth, noteHeight, '#fff4c5');
      notes.forEach((line, index) => text(line, left + 8, top + 5 + index * 17, 13));
      return top + noteHeight;
    }

    function drawStore(top) {
      const gutter = 14;
      const third = (content - 2 * gutter) / 3;
      const half = (content - gutter) / 2;
      const xs = [margin, margin + third + gutter, margin + 2 * (third + gutter)];
      const valueColor = value => value >= 100 ? '#08733b' : value >= 80 ? '#ad6108' : '#b72535';
      const revenues = report.people.filter(person => Number.isFinite(person.revenue));
      const totals = report.values;
      const mixTotal = report.mix.filter(item => item.include).reduce((sum, item) => sum + item.revenue, 0);
      const hasGoals = Object.values(report.goals).some(Boolean);
      if (!Object.values(totals).some(Number.isFinite) && !revenues.length && !report.mix.length &&
          !hasGoals && !report.assessment && !report.actions) {
        throw new Error('Nhập số liệu, mục tiêu hoặc nhận xét để lập báo cáo siêu thị.');
      }

      function card(x, at, w, h, title, bar = yellow) {
        commands.push(() => {
          ctx.beginPath();
          ctx.roundRect(x, at, w, h, 14);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.strokeStyle = '#82b7eb';
          ctx.lineWidth = 1.3;
          ctx.stroke();
          ctx.save();
          ctx.clip();
          ctx.fillStyle = bar;
          ctx.fillRect(x, at, w, 37);
          ctx.restore();
        });
        text(title, x + 14, at + 7, 18, bar === navy ? '#fff' : navy, true);
      }

      function figure(label, value, x, at, w, color = navy, size = 32) {
        text(label, x, at, 15, muted, true);
        wrap(value, w, size, true).forEach((line, i) => text(line, x, at + 22 + i * (size + 4), size, color, true));
      }

      const firstHeight = 154;
      card(xs[0], top, third, firstHeight, 'DOANH THU TOÀN SIÊU THỊ', '#d6ebff');
      figure('Lũy kế quy đổi', number(totals.actual, ' tr'), xs[0] + 16, top + 50, 198, '#b72535', 35);
      const forecastRate = Number.isFinite(totals.forecastRate) ? totals.forecastRate
        : totals.target > 0 && Number.isFinite(totals.forecast) ? totals.forecast / totals.target * 100 : NaN;
      [
        `DT dự kiến: ${number(totals.forecast, ' tr')}`,
        `Target tháng: ${number(totals.target, ' tr')}`,
        `HT dự kiến: ${number(forecastRate, '%')}`,
      ].forEach((line, index) => text(line, xs[0] + 229, top + 47 + index * 26, 17, index === 2 && Number.isFinite(forecastRate) ? valueColor(forecastRate) : navy, true));
      card(xs[1], top, third, firstHeight, 'HIỆU QUẢ KINH DOANH', '#d6ebff');
      [[totals.growth3m, 'TT so với TB 3 tháng'], [totals.ssg, 'SSG lũy kế']].forEach(([value, label], index) => {
        const formatted = (value > 0 ? '+' : '') + number(value, '%');
        figure(label, formatted, xs[1] + 16 + index * (third / 2), top + 50, third / 2 - 24, value < 0 ? '#b72535' : value > 0 ? '#08733b' : navy);
      });
      card(xs[2], top, third, firstHeight, 'HIỆU QUẢ KHÁC', '#d6ebff');
      const extra = [
        ['TLPVTC lũy kế', totals.conversion, '%'], ['Hoàn thành LNQĐ', totals.profit, '%'],
        ['Tỷ lệ E-bill', totals.ebill, '%'], ['Tỷ trọng trả chậm', totals.installment, '%'],
        ['DT quy đổi khoản vay', totals.loan, ' tr'],
      ].filter(([, value], index) => index < 3 || Number.isFinite(value));
      extra.forEach(([label, value, unit], index) =>
        text(`${label}: ${number(value, unit)}`, xs[2] + 16, top + 43 + index * 20, 17, navy, true));
      top += firstHeight + gutter;

      const leftWidth = 2 * third + gutter;
      const employeeRows = revenues.map(person => wrap(personName(person), leftWidth - 285, 18, true));
      const notes = [['Đánh giá', report.assessment], ['Hành động', report.actions]].filter(([, value]) => value)
        .map(([label, value]) => [label, wrap(value, third - 32, 16)]);
      const resultHeight = Math.max(130,
        78 + employeeRows.reduce((sum, lines) => sum + Math.max(36, lines.length * 22 + 12), 0),
        52 + notes.reduce((sum, [, lines]) => sum + 30 + lines.length * 21, 0));
      card(margin, top, leftWidth, resultHeight, 'DOANH THU QUY ĐỔI THEO NHÂN VIÊN', navy);
      card(xs[2], top, third, resultHeight, 'NHẬN XÉT & HÀNH ĐỘNG');
      text('Hạng', margin + 16, top + 45, 15, muted, true);
      text('Nhân viên', margin + 85, top + 45, 15, muted, true);
      text('Doanh thu quy đổi (triệu)', margin + leftWidth - 202, top + 45, 15, muted, true);
      if (!revenues.length) text('Chưa nhập doanh thu nhân viên.', margin + 16, top + 80, 17, muted);
      let rowY = top + 69;
      let previousRevenue;
      let rank = 0;
      employeeRows.forEach((lines, index) => {
        const person = revenues[index];
        if (person.revenue !== previousRevenue) rank = index + 1;
        previousRevenue = person.revenue;
        const h = Math.max(36, lines.length * 22 + 12);
        if (index % 2 === 0) rect(margin + 1, rowY, leftWidth - 2, h, '#edf5ff');
        const badge = medals[rank - 1];
        if (badge) sector(margin + 34, rowY + 17, 12, 0, Math.PI * 2, badge[0]);
        text(String(rank), margin + 29, rowY + 7, 16, badge?.[1] || navy, true);
        lines.forEach((line, i) => text(line, margin + 85, rowY + 6 + i * 22, 18, navy, true));
        text(number(person.revenue), margin + leftWidth - 202, rowY + 6, 20, navy, true);
        rowY += h;
      });
      rowY = top + 46;
      if (!notes.length) text('—', xs[2] + 16, rowY, 16, muted);
      for (const [label, lines] of notes) {
        text(label, xs[2] + 16, rowY, 16, '#0757ad', true);
        lines.forEach((line, i) => text(line, xs[2] + 16, rowY + 24 + i * 21, 16));
        rowY += 30 + lines.length * 21;
      }
      top += resultHeight + gutter;

      const palette = ['#1375dc', '#008f65', '#f7c323', '#e54b5b', '#7555c9', '#48a8d6', '#496479'];
      const items = report.mix.map((item, index) => ({
        ...item, color: palette[index] || `hsl(${index * 137.5 % 360} 60% 48%)`,
        share: item.include && mixTotal > 0 ? item.revenue / mixTotal * 100 : NaN,
        lines: wrap(item.name, 173, 15, true),
      }));
      const middleHeight = Math.max(245, 76 + items.reduce((sum, item) => sum + Math.max(29, item.lines.length * 19 + 8), 0));
      card(xs[0], top, third, middleHeight, 'DOANH THU THEO NGÀNH HÀNG');
      card(xs[1], top, third, middleHeight, 'HIỆU QUẢ KHAI THÁC');
      card(xs[2], top, third, middleHeight, 'CƠ CẤU DOANH THU NGÀNH HÀNG');
      [['Ngành hàng', 12], ['DT (triệu)', 197], ['Tỷ trọng', 293], ['% HT', 389]]
        .forEach(([label, x]) => text(label, xs[0] + x, top + 44, 14, muted, true));
      rowY = top + 65;
      const centerX = xs[2] + 106;
      const centerY = top + 139;
      let angle = -Math.PI / 2;
      let legendY = rowY;
      for (const [index, item] of items.entries()) {
        const h = Math.max(29, item.lines.length * 19 + 8);
        if (index % 2 === 0) rect(xs[0] + 1, rowY, third - 2, h, '#edf5ff');
        item.lines.forEach((line, i) => {
          text(line, xs[0] + 12, rowY + 4 + i * 19, 15, navy, true);
          text(line, xs[1] + 12, rowY + 4 + i * 19, 15);
        });
        text(number(item.revenue), xs[0] + 197, rowY + 4, 15, navy, true);
        text(number(item.share, '%'), xs[0] + 293, rowY + 4, 15);
        text(number(item.rate, '%'), xs[0] + 389, rowY + 4, 15, Number.isFinite(item.rate) ? valueColor(item.rate) : muted, true);
        rect(xs[1] + 196, rowY + 9, 172, 9, '#dce9f7');
        if (Number.isFinite(item.rate)) rect(xs[1] + 196, rowY + 9, 172 * Math.max(0, Math.min(item.rate, 100)) / 100, 9, valueColor(item.rate));
        text(number(item.rate, '%'), xs[1] + 379, rowY + 4, 15, Number.isFinite(item.rate) ? valueColor(item.rate) : muted, true);
        if (item.share > 0) {
          item.lines.forEach((line, i) => text(line, xs[2] + 222, legendY + 4 + i * 19, 15));
          sector(xs[2] + 208, legendY + 12, 6, 0, 2 * Math.PI, item.color);
          text(number(item.share, '%'), xs[2] + 410, legendY + 4, 15, navy, true);
          const end = angle + item.share * Math.PI / 50;
          sector(centerX, centerY, 80, angle, end, item.color);
          angle = end;
          legendY += h;
        }
        rowY += h;
      }
      if (mixTotal > 0) {
        sector(centerX, centerY, 55, 0, 2 * Math.PI, '#fff');
        const total = number(mixTotal, ' tr');
        ctx.font = '700 20px "Segoe UI", sans-serif';
        text(total, centerX - ctx.measureText(total).width / 2, centerY - 18, 20, navy, true);
        text('Đã chọn', centerX - 26, centerY + 8, 14, muted);
      } else {
        text('Chưa chọn ngành có doanh thu để vẽ biểu đồ.', xs[2] + 16, top + 41, 15, muted);
      }
      if (!items.length) {
        text('Chưa nhập doanh thu ngành hàng.', xs[0] + 12, rowY + 4, 15, muted);
        text('Chưa nhập % HT của từng ngành.', xs[1] + 12, rowY + 4, 15, muted);
      }
      top += middleHeight + gutter;

      const goals = report.goals;
      const weekTitle = goals.weekRange ? `MỤC TIÊU TUẦN NÀY · ${goals.weekRange}` : 'MỤC TIÊU TUẦN NÀY';
      const goalHeight = 176;
      card(margin, top, half, goalHeight, weekTitle, navy);
      card(margin + half + gutter, top, half, goalHeight, 'MỤC TIÊU ĐẾN CUỐI THÁNG', '#d6ebff');
      function goalRow(x, metrics) {
        const w = half / metrics.length;
        metrics.forEach(([label, value, color], index) => {
          if (index) rect(x + index * w, top + 56, 1, goalHeight - 75, '#bfd2e9');
          figure(label, value || '—', x + index * w + 16, top + 55, w - 32, color, 27);
        });
      }
      goalRow(margin, [['Doanh thu tuần', goals.weekGoal, '#08733b'], ['Bình quân/ngày', goals.weekDaily, '#08733b']]);
      goalRow(margin + half + gutter, [['Cần đạt thêm', goals.monthRemaining, '#b72535'],
        ['Bình quân/ngày', goals.monthDaily, '#b72535'], ['Mục tiêu tháng', goals.monthGoal, navy]]);
      return top + goalHeight + 12;
    }
  }

  control('toggle').addEventListener('click', () => {
    const hidden = form.classList.toggle('hidden');
    control('toggle').setAttribute('aria-expanded', String(!hidden));
  });
  source('ocr').addEventListener('click', scanRevenue);
  const realtimeSources = [
    ['realtime', 'realtimeImage', 'realtimeScan'],
    ['categories', 'categoryImage', 'categoryScan'],
  ];
  for (const [mode, key, button] of realtimeSources) {
    source(button).addEventListener('click', () => readRealtime(mode, key));
    source(key).addEventListener('change', event => {
      source(`${key}Name`).textContent = event.target.files[0]?.name || 'Chưa chọn ảnh';
    });
  }
  control('addRealtime').addEventListener('click', () => addRealtimeCategory());
  source('image').addEventListener('change', event => {
    source('filename').textContent = event.target.files[0]?.name || 'Chưa chọn ảnh doanh thu';
    message('ocrStatus', '');
  });
  control('import').addEventListener('click', importKpi);
  control('add').addEventListener('click', () => addEmployee());
  control('importMix').addEventListener('click', () => importMix(BIReportSession.dashboardData(), true));
  control('addMix').addEventListener('click', () => addMixRow());
  input('commonTarget').addEventListener('input', event => {
    const value = readNumeric(event.target);
    if (!Number.isFinite(value)) return;
    for (const row of table.rows) {
      row.querySelector('[data-key="revenueTarget"]').value = formatInputNumber(value);
      showEmployeeRate(row);
    }
  });
  input('reportType').addEventListener('change', () => {
    const store = input('reportType').value === 'store';
    const personal = input('reportType').value === 'personal';
    const realtime = input('reportType').value === 'realtime';
    panel.querySelectorAll('[data-store]').forEach(element => element.classList.toggle('hidden', !store));
    panel.querySelectorAll('[data-employee]').forEach(element => element.classList.toggle('hidden', store || realtime));
    panel.querySelectorAll('[data-personal]').forEach(element => element.classList.toggle('hidden', !personal));
    panel.querySelector('[data-progress]').classList.toggle('hidden', personal || realtime);
    panel.querySelector('[data-period]').classList.toggle('hidden', realtime);
    panel.querySelector('[data-staff]').classList.toggle('hidden', realtime);
    panel.querySelectorAll('[data-realtime]').forEach(element => element.classList.toggle('hidden', !realtime));
    canvas.classList.add('hidden');
    message('status', '');
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    try {
      const type = input('reportType').value;
      for (const field of form.querySelectorAll('[data-numeric]')) {
        const value = readNumeric(field);
        field.setCustomValidity(value === null || Number.isFinite(value) ? '' : 'Nhập số hợp lệ, ví dụ 1.000 hoặc 32,82.');
      }
      const invalid = Array.from(form.elements).find(element => element.willValidate &&
        !element.closest('.hidden') && !element.validity.valid);
      if (invalid) {
        invalid.reportValidity();
        return;
      }
      const report = reportData(type);
      const action = event.submitter?.value;
      if (action !== 'excel') render(report, type);
      if (action === 'download' || action === 'excel') {
        const excel = action === 'excel';
        const payload = excel ? {
          title: reportTitles[type], shop: report.shop, period: report.period, date: readReportDate(), sheets: excelSheets(report, type),
        } : null;
        const blob = excel ? (globalThis.BIWeb
          ? await BIWeb.exportDashboard(payload)
          : await (await postReport('/api/export-dashboard', payload)).blob())
          : await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
        if (!blob) throw new Error('Không tạo được ảnh báo cáo.');
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `${reportTitles[type]} ${report.shop} ${report.period}.${excel ? 'xlsx' : 'png'}`.replace(/[<>:"/\\|?*]/g, '-');
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      } else {
        canvas.scrollIntoView({ block: 'nearest' });
      }
      message('status', '');
    } catch (error) {
      message('status', error.message, true);
    }
  });
})();
