(() => {
  const titles = { people: 'Nhân viên', store: 'Lũy kế siêu thị', realtime: 'Realtime' };
  const columns = {
    people: { id: 'User', name: 'Họ tên', revenue: 'Doanh thu QĐ', target: 'Target cá nhân', projected: '% dự kiến', deferred: 'DT trả chậm', installmentRate: 'Tỷ trọng trả chậm (%)', bill: 'Lượt bill', attachment: 'Bán kèm (%)', note: 'Nhận xét của QL' },
    categories: { name: 'Ngành hàng', unit: 'Đơn vị', target: 'Target ngày', actual: 'Thực hiện', rate: '% HT ngày' },
    monthly: { name: 'Ngành hàng', unit: 'Đơn vị', target: 'Target tháng', actual: 'Lũy kế', projected: '% dự kiến' },
    detail: { id: 'User', name: 'Ngành hàng', basis: 'Kỳ nguồn', target: 'Target', actual: 'Thực hiện', completion: '% HT thực tế', projected: '% dự kiến' },
  };
  const totals = {
    store: { actual: 'Doanh thu QĐ (triệu)', loan: 'DT QĐ khoản vay (triệu)', target: 'Target tháng (triệu)', forecast: 'Doanh thu dự kiến (triệu)', forecastRate: '% HT dự kiến', ssg: 'SSG lũy kế (%)', installment: 'Tỷ trọng trả chậm (%)', growth3m: 'TT vs TB 3 tháng (%)', conversion: 'TLPVTC (%)', profit: '% HT LNQĐ', ebill: '% E bill' },
    realtime: { actual: 'Doanh thu QĐ (triệu)', loan: 'DT QĐ khoản vay (triệu)', target: 'Target ngày (triệu)', forecast: 'Doanh thu dự kiến ngày (triệu)', completion: '% HT target ngày theo ảnh', installment: 'Tỷ trọng trả chậm (%)', growth3m: 'TT vs TB 3 tháng (%)', ssg: 'SSG hôm nay (%)' },
  };
  const shop = $('shopInput');
  shop.maxLength = 100;
  const scanCard = $('dropzone').closest('section');
  scanCard.querySelector('h2').textContent = 'Lấy dữ liệu';
  scanCard.querySelector('.subtle').textContent = 'Tất cả ảnh nguồn · tối đa 30 ảnh mỗi lượt';
  const list = document.createElement('details');
  list.innerHTML = '<summary id="fileList" class="file-list">Chưa chọn ảnh</summary><ul id="scanFiles"></ul>';
  $('fileList').replaceWith(list);
  const ocrSettings = document.createElement('details');
  ocrSettings.innerHTML = '<summary>Cài đặt OCR</summary><form class="ocr-settings">' +
    '<label>Tin cậy để chấp nhận (%) <input type="number" name="accept" min="0" max="100" required></label> ' +
    '<label>Quét lại dưới (%) <input type="number" name="retry" min="0" max="100" required></label> ' +
    '<button type="submit">Lưu ngưỡng</button><output aria-live="polite"></output></form>';
  const ocrForm = ocrSettings.querySelector('form');
  const thresholds = BIOcrReview.settings();
  ocrForm.elements.accept.value = thresholds.accept;
  ocrForm.elements.retry.value = thresholds.retry;
  ocrForm.addEventListener('submit', BIOcrReview.configure);
  scanCard.append(ocrSettings);
  const diagnostics = document.createElement('button');
  diagnostics.type = 'button';
  diagnostics.className = 'link-button';
  diagnostics.textContent = 'Tải log OCR';
  diagnostics.hidden = true;
  scanCard.append(diagnostics);
  const reviewLastScan = document.createElement('button');
  reviewLastScan.type = 'button';
  reviewLastScan.className = 'link-button';
  reviewLastScan.textContent = 'Đối chiếu với ảnh gốc';
  reviewLastScan.hidden = true;
  ocrSettings.append(reviewLastScan);
  scanCard.append($('saveHistoryStatus'));
  $('workspace').hidden = true;
  $('workspace').style.display = 'none';
  const panel = document.createElement('section');
  panel.className = 'dashboard upload-card';
  panel.innerHTML = `
    <h2>Báo cáo tổng quan</h2>
    <label class="overview-choice">Chọn bảng<select id="overviewType">${Object.entries(titles).map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select></label>
    <form novalidate>
      <fieldset data-target-settings><legend>Phân bổ target theo ngày</legend>
        <div class="dashboard-fields">
          <label>Target tháng (triệu)<input name="store_target" data-numeric="decimal" inputmode="decimal"></label>
          <label>Kỳ vọng tháng (%)<input name="expectedPercent" value="120" data-numeric="decimal" inputmode="decimal"></label>
          <label>Trọng số ngày thường<input name="weekdayWeight" value="147" data-numeric="decimal" inputmode="decimal"></label>
          <label>Trọng số T7 và CN<input name="weekendWeight" value="214" data-numeric="decimal" inputmode="decimal"></label>
        </div>
        <p class="status" data-target-preview aria-live="polite"></p>
      </fieldset>
      ${Object.entries(totals).map(([kind, fields]) => `<fieldset data-template="${kind}"><legend>Chỉ số siêu thị</legend><div class="dashboard-fields">${Object.entries(fields).filter(([key]) => kind !== 'store' || key !== 'target').map(([key, label]) => `<label>${kind === 'realtime' && key === 'target' ? 'Target ngày ghi đè (triệu)' : label}<input name="${kind}_${key}" data-numeric="decimal" inputmode="decimal"></label>`).join('')}</div></fieldset>`).join('')}
      <fieldset data-template="realtime"><legend>Thời điểm lấy số</legend><label>Giờ cập nhật<input type="time" name="realtimeTime"></label></fieldset>
      <fieldset data-template="store"><legend>Mục tiêu</legend>
        <div class="dashboard-fields">
          <label><input type="checkbox" name="showDay"> Hiện mục tiêu ngày</label>
          <label><input type="checkbox" name="showWeek"> Hiện mục tiêu tuần</label>
          <label>Doanh thu mục tiêu ngày ghi đè (triệu)<input name="dayGoal" data-numeric="decimal" inputmode="decimal"></label>
          <label>Ngày bắt đầu tuần<input name="weekStart" placeholder="dd/mm/yyyy" inputmode="numeric" maxlength="10"></label>
          <label>Mục tiêu doanh thu tuần<input name="weekGoal"></label>
          <label>Doanh thu bình quân/ngày<input name="weekDaily"></label>
        </div>
      </fieldset>
      ${Object.entries(columns).map(([kind, labels]) => `
        <details data-editor="${kind}"><summary>${{people:'Số liệu nhân viên và nhận xét',categories:'Ngành hàng siêu thị theo ngày',monthly:'Ngành hàng siêu thị lũy kế',detail:'Thi đua theo từng nhân viên'}[kind]}</summary>
          <div class="table-scroll"><table><thead><tr>${Object.values(labels).map(label => `<th scope="col">${label}</th>`).join('')}<th></th></tr></thead><tbody data-rows="${kind}"></tbody></table></div>
          <button type="button" class="button secondary" data-add="${kind}">Thêm dòng</button>
        </details>`).join('')}
      <details data-people-only>
        <summary>Quản lý Ngành hàng</summary>
        <div class="table-scroll"><table><thead><tr><th scope="col">Ngành hàng</th><th scope="col">Nhóm thi đua</th><th scope="col">Hiện trong báo cáo</th></tr></thead>
        <tbody data-competition-list></tbody></table></div>
      </details>
      <label class="overview-choice" data-people-only>Mẫu ảnh
        <select name="peopleLayout"><option value="personal">KPI cá nhân</option><option value="matrix">Theo dõi thi đua ngành hàng</option></select>
      </label>
      <div class="action-buttons"><button class="button primary" type="submit" value="preview">Xem trước</button>
        <button class="button secondary" type="submit" value="png">Tải ảnh</button>
        <button class="button secondary" type="submit" value="excel">Tải Excel</button></div>
      <p class="status" data-overview-status role="status"></p>
      <div class="table-scroll"><canvas hidden aria-label="Xem trước báo cáo"></canvas></div>
    </form>`;
  scanCard.after(panel);
  panel.querySelector('.action-buttons').append($('saveHistoryBtn'));
  const form = panel.querySelector('form');
  const field = name => form.elements.namedItem(name);
  const choice = panel.querySelector('#overviewType');
  const canvas = panel.querySelector('canvas');
  const tbody = kind => panel.querySelector(`[data-rows="${kind}"]`);
  const numericKeys = new Set(['revenue','target','projected','deferred','installmentRate','bill','attachment','actual','rate','completion']);
  const normalizeName = name => name.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
  const pct = value => Number.isFinite(value) ? value / 100 : null;
  const roundAmount = value => Number.isFinite(value) ? Number(value.toFixed(2)) : null;
  const isStaff = id => !/^online$/i.test(id || '');
  let cloudOverview = false;
  const competition = panel.querySelector('[data-competition-list]');
  let categoryAliases = {};
  const categoryLists = ['categories', 'monthlyCategories', 'detail'];
  function renameCategory(snapshot, previous, name) {
    const key = normalizeName(previous), next = normalizeName(name);
    for (const list of categoryLists) {
      const rows = snapshot[list] || [];
      const existing = new Map();
      const rowKey = row => list === 'detail' ? JSON.stringify([row.id, row.basis]) : '';
      if (key !== next) for (const row of rows) {
        if (normalizeName(row.name) === next) existing.set(rowKey(row), row);
      }
      snapshot[list] = rows.filter(row => {
        if (normalizeName(row.name) !== key) return true;
        row.name = name;
        const match = existing.get(rowKey(row));
        if (!match) return true;
        for (const [field, value] of Object.entries(row)) {
          if (match[field] == null || match[field] === '') match[field] = value;
        }
        return false;
      });
    }
    if (key !== next) {
      for (const [alias, label] of Object.entries(snapshot.categoryAliases)) {
        if (normalizeName(label) === key) snapshot.categoryAliases[alias] = name;
      }
      snapshot.categoryAliases[key] = name;
      if (snapshot.categoryGroups[key]) snapshot.categoryGroups[next] = snapshot.categoryGroups[key];
      snapshot.hiddenCategories = [...new Set(snapshot.hiddenCategories.map(item => item === key ? next : item))];
    }
  }
  const categoryGroups = () => Object.fromEntries(Array.from(competition.querySelectorAll('select'), input =>
    [input.dataset.category, input.value]));
  const categoryNames = snapshot => Array.from(new Map(
    [...(snapshot.monthlyCategories || []), ...snapshot.categories, ...snapshot.detail]
      .filter(row => row.name).map(row => [normalizeName(row.name), row.name])
  ).values());

  function showCompetition(snapshot) {
    competition.replaceChildren();
    for (const name of categoryNames(snapshot)) {
      const row = competition.insertRow();
      const label = document.createElement('input');
      label.value = name;
      label.setAttribute('aria-label', `Tên ngành hàng ${name}`);
      label.addEventListener('change', () => {
        const next = label.value.trim();
        if (!next) { label.value = name; return; }
        const latest = capture();
        renameCategory(latest, name, next);
        restore(latest);
      });
      row.insertCell().append(label);
      const input = document.createElement('select');
      input.dataset.category = normalizeName(name);
      input.setAttribute('aria-label', `Nhóm thi đua của ${name}`);
      input.add(new Option('Thi đua thường', 'regular'));
      input.add(new Option('Thi đua vượt trội', 'advanced'));
      input.value = snapshot.categoryGroups?.[input.dataset.category] === 'advanced' ? 'advanced' : 'regular';
      row.insertCell().append(input);
      const visible = document.createElement('input');
      visible.type = 'checkbox';
      visible.dataset.visibleCategory = normalizeName(name);
      visible.checked = !snapshot.hiddenCategories?.includes(visible.dataset.visibleCategory);
      visible.setAttribute('aria-label', `Hiện ngành hàng ${name}`);
      visible.addEventListener('change', () => { canvas.hidden = true; });
      row.insertCell().append(visible);
    }
    if (!competition.rows.length) {
      const cell = competition.insertRow().insertCell();
      cell.colSpan = 2;
      cell.textContent = 'Chưa có ngành hàng thi đua.';
    }
  }
  attachCalendar(field('weekStart'), 'ngày bắt đầu tuần');

  function addRow(kind, item = {}) {
    const row = tbody(kind).insertRow();
    for (const [key, label] of Object.entries(columns[kind])) {
      const input = document.createElement(key === 'basis' ? 'select' : key === 'note' ? 'textarea' : 'input');
      input.dataset.key = key;
      input.setAttribute('aria-label', label);
      if (key === 'basis') {
        input.add(new Option('Theo ngày', 'daily'));
        input.add(new Option('Lũy kế tháng', 'monthly'));
        input.value = item.basis || 'daily';
      } else if (numericKeys.has(key)) {
        input.dataset.numeric = 'decimal';
        input.inputMode = 'decimal';
        input.value = formatInputNumber(item[key]);
      } else {
        input.value = item[key] || '';
        if (key === 'name') input.defaultValue = input.value;
      }
      row.insertCell().append(input);
    }
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'link-button';
    remove.textContent = 'Bỏ dòng';
    remove.onclick = () => {
      row.remove();
      if (kind !== 'people') showCompetition(capture());
    };
    row.insertCell().append(remove);
  }
  function rows(kind) {
    return Array.from(tbody(kind).rows, row => Object.fromEntries(Array.from(row.querySelectorAll('[data-key]'), input => [
      input.dataset.key, input.dataset.numeric ? parseReportNumber(input.value) : input.value.trim(),
    ]))).filter(row => Object.entries(row).some(([key, value]) => key !== 'basis' && value !== '' && value !== null));
  }
  function updateType() {
    for (const section of panel.querySelectorAll('[data-template]')) section.hidden = section.dataset.template !== choice.value;
    panel.querySelector('[data-editor=people]').hidden = choice.value === 'realtime';
    panel.querySelector('[data-editor=categories]').hidden = choice.value === 'people';
    panel.querySelector('[data-editor=monthly]').hidden = choice.value === 'realtime';
    panel.querySelector('[data-target-settings]').hidden = choice.value === 'people';
    for (const element of panel.querySelectorAll('[data-people-only]')) element.hidden = choice.value !== 'people';
    showTargetAllocation();
    canvas.hidden = true;
  }
  choice.addEventListener('change', updateType);
  updateType();
  showCompetition(capture());
  field('peopleLayout').addEventListener('change', () => { canvas.hidden = true; });
  form.addEventListener('change', event => {
    if (event.target.matches('[data-key=name]') && event.target.closest('[data-rows]:not([data-rows=people])')) {
      const previous = event.target.defaultValue;
      const name = event.target.value.trim();
      if (previous && name && previous !== name) {
        const snapshot = capture();
        renameCategory(snapshot, previous, name);
        restore(snapshot);
      } else showCompetition(capture());
    }
  });
  panel.querySelectorAll('[data-add]').forEach(button => button.onclick = () => addRow(button.dataset.add));
  function capture() {
    return { chosen: choice.value, people: rows('people'), categories: rows('categories'), detail: rows('detail'),
      peopleLayout: field('peopleLayout').value, categoryGroups: categoryGroups(),
      categoryAliases: { ...categoryAliases },
      hiddenCategories: Array.from(competition.querySelectorAll('[data-visible-category]:not(:checked)'), item => item.dataset.visibleCategory),
      monthlyCategories: rows('monthly'),
      store: readTotals('store'), realtime: { ...readTotals('realtime'), time: field('realtimeTime').value },
      goals: Object.fromEntries(['dayGoal','weekStart','weekGoal','weekDaily','showDay','showWeek','expectedPercent','weekdayWeight','weekendWeight'].map(key => [
        key, field(key).type === 'checkbox' ? field(key).checked : field(key).value,
      ])) };
  }
  function readTotals(kind) {
    return Object.fromEntries(Object.keys(totals[kind]).map(key => [key, parseReportNumber(field(`${kind}_${key}`).value)]));
  }

  function targetAllocation(target, goals, date) {
    if (!date || !Number.isFinite(target) || target <= 0) return null;
    const expected = parseReportNumber(goals.expectedPercent ?? '120');
    const weekdayWeight = parseReportNumber(goals.weekdayWeight ?? '147');
    const weekendWeight = parseReportNumber(goals.weekendWeight ?? '214');
    if (![expected, weekdayWeight, weekendWeight].every(value => Number.isFinite(value) && value > 0)) return null;
    const [year, month, day] = date.split('-').map(Number);
    const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const firstDay = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const isWeekend = index => [0, 6].includes((firstDay + index - 1) % 7);
    const weekendDays = Array.from({ length: days }, (_, index) => index + 1).filter(isWeekend).length;
    const weekdayDays = days - weekendDays;
    const expectedTotal = target * expected / 100;
    const base = expectedTotal / (weekdayDays * weekdayWeight + weekendDays * weekendWeight);
    const weekday = base * weekdayWeight;
    const weekend = base * weekendWeight;
    const amount = isWeekend(day) ? weekend : weekday;
    return { weekday, weekend, amount };
  }

  function showTargetAllocation() {
    const settings = Object.fromEntries(['expectedPercent', 'weekdayWeight', 'weekendWeight'].map(key => [key, field(key).value]));
    const allocation = targetAllocation(parseReportNumber(field('store_target').value), settings, readReportDate());
    const preview = panel.querySelector('[data-target-preview]');
    const fmt = value => formatInputNumber(Number(value.toFixed(2)));
    preview.textContent = allocation
      ? `Ngày thường ${fmt(allocation.weekday)} tr · T7 và CN ${fmt(allocation.weekend)} tr · Target ngày chốt ${fmt(allocation.amount)} tr`
      : 'Nhập target tháng, kỳ vọng và trọng số hợp lệ để tính target ngày.';
  }
  form.addEventListener('input', showTargetAllocation);
  $('reportDateInput').addEventListener('input', showTargetAllocation);
  function restore(snapshot) {
    categoryAliases = snapshot.categoryAliases || {};
    field('peopleLayout').value = snapshot.peopleLayout === 'matrix' ? 'matrix' : 'personal';
    field('realtimeTime').value = snapshot.realtime?.time || '';
    for (const kind of Object.keys(columns)) {
      tbody(kind).replaceChildren();
      for (const row of snapshot[kind === 'monthly' ? 'monthlyCategories' : kind] || []) addRow(kind, row);
    }
    for (const kind of ['store','realtime']) for (const [key, value] of Object.entries(snapshot[kind] || {})) {
      const input = field(`${kind}_${key}`);
      if (input) input.value = formatInputNumber(value);
    }
    for (const [key, value] of Object.entries(snapshot.goals || {})) {
      const input = field(key);
      if (input?.type === 'checkbox') input.checked = value;
      else if (input) input.value = value;
    }
    if (Object.hasOwn(titles, snapshot.chosen)) choice.value = snapshot.chosen;
    showCompetition(snapshot);
    updateType();
  }
  function merge(result, snapshot) {
    const labelOf = label => Object.hasOwn(snapshot.categoryAliases || {}, normalizeName(label))
      ? snapshot.categoryAliases[normalizeName(label)] : label;
    if (result.kind === 'store' || result.kind === 'realtime') {
      const editable = { ...result.values };
      if (result.kind === 'realtime') delete editable.target;
      if (result.kind === 'realtime' && result.sourceTime) editable.time = result.sourceTime;
      Object.assign(snapshot[result.kind], editable);
      return;
    }
    if (result.kind === 'people') for (const incoming of result.rows) {
      const byName = snapshot.people.filter(person => normalizeName(person.name) === normalizeName(incoming.name));
      const row = (incoming.id && snapshot.people.find(person => person.id === incoming.id)) ||
        (byName.length === 1 && (!incoming.id || !byName[0].id || incoming.id === byName[0].id) ? byName[0] : null);
      if (!row) snapshot.people.push(incoming);
      else for (const [key, value] of Object.entries(incoming)) {
        if (value == null || value === '') continue;
        if (key !== 'name' || !row.name || result.profile && incoming.id === row.id) row[key] = value;
        else if (normalizeName(row.name) === normalizeName(value)) {
          const incomingWords = value.split(/\s+/);
          const accents = word => word.normalize('NFD').match(/\p{M}/gu)?.length || 0;
          row.name = row.name.split(/\s+/).map((word, i) => accents(incomingWords[i] || '') > accents(word)
            ? incomingWords[i] : word).join(' ');
        }
      }
    }
    if (result.kind === 'categories') for (const source of result.rows) {
      const incoming = { ...source, name: labelOf(source.name) };
      const row = snapshot.categories.find(candidate => normalizeName(candidate.name) === normalizeName(incoming.name));
      if (row) Object.assign(row, incoming);
      else snapshot.categories.push(incoming);
    }
    if (result.detail) {
      const { categories, employees, records } = result.detail;
      for (const employee of employees.filter(person => isStaff(person.id) && /^[a-z0-9][a-z0-9_-]{2,19}$/i.test(person.id))) {
        if (!snapshot.people.some(person => person.id === employee.id)) {
          merge({ kind: 'people', rows: [{ id: employee.id, name: employee.name }] }, snapshot);
        }
      }
      for (const record of records) {
        if (!isStaff(record.employeeId) || !/^[a-z0-9][a-z0-9_-]{2,19}$/i.test(record.employeeId)) continue;
        const category = categories.find(item => item.id === record.categoryId);
        if (!category) continue;
        const row = { id: record.employeeId, name: labelOf(category.label), basis: result.kind === 'categories' ? 'daily' : 'monthly',
          target: record.target, actual: record.actual, projected: record.projected, completion: record.completion };
        const previous = snapshot.detail.find(item => item.id === row.id && item.basis === row.basis && normalizeName(item.name) === normalizeName(row.name));
        if (previous) Object.assign(previous, Object.fromEntries(Object.entries(row).filter(([, value]) => value != null)));
        else snapshot.detail.push(row);
      }
      if (result.kind === 'detail') for (const category of categories) {
        const total = { name: labelOf(category.label), target: category.shopTarget,
          actual: category.shopActual, projected: category.shopProjected,
          unit: category.unit === 'quantity' ? 'SL' : category.unit === 'revenue' ? 'triệu' : undefined };
        snapshot.monthlyCategories ||= [];
        const index = snapshot.monthlyCategories.findIndex(row => normalizeName(row.name) === normalizeName(total.name));
        if (index < 0) snapshot.monthlyCategories.push(total);
        else Object.assign(snapshot.monthlyCategories[index], Object.fromEntries(Object.entries(total).filter(([, value]) => value != null)));
      }
    }
  }

  const legacy = { ...BIReportSession };
  let hasOverview = false;
  Object.assign(BIReportSession, {
    snapshot() {
      const overview = capture();
      if (!hasOverview && !overview.people.length && !overview.categories.length && !overview.detail.length &&
          !Object.values(overview.store).some(Number.isFinite) && !Object.values(overview.realtime).some(Number.isFinite)) return legacy.snapshot();
      return { version: 1, overview, data: { metadata: {
        shop: shop.value.trim() || 'Chưa đặt tên', period: titles[choice.value], reportDate: readReportDate() || todayLocalIso(),
      }, categories: [], employees: [], records: [] } };
    },
    open(snapshot) {
      if (!snapshot?.overview) {
        legacy.open(snapshot);
        const old = legacy.dashboardData();
        if (old) {
          const fresh = { people: [], categories: [], detail: [], monthlyCategories: [] };
          merge({ kind: 'detail', detail: old }, fresh);
          restore(fresh);
          hasOverview = true;
        }
        return;
      }
      shop.value = snapshot.data.metadata.shop;
      $('reportDateInput').value = displayDate(snapshot.data.metadata.reportDate);
      restore(snapshot.overview);
      hasOverview = cloudOverview = true;
      setStatus('Đã mở dữ liệu từ lịch sử.');
    },
    download(snapshot) {
      return snapshot?.overview ? createExcel(snapshot.overview, snapshot.data.metadata.shop, snapshot.data.metadata.reportDate).then(blob =>
        downloadBlob(blob, `${titles[snapshot.overview.chosen]}.xlsx`)) : legacy.download(snapshot);
    },
    closeCloudReport() {
      if (cloudOverview) window.location.reload();
      else legacy.closeCloudReport();
    },
  });

  $('scanBtn').removeEventListener('click', scan);
  function applyScannedResults(results) {
    if (!results.length) return;
    const current = capture();
    for (const result of results) merge(result, current);
    restore(current);
    hasOverview = true;
    cloudOverview = false;
  }
  $('scanBtn').addEventListener('click', async () => {
    if (!files.length || scanning) return;
    scanning = true;
    $('scanBtn').disabled = $('imageInput').disabled = true;
    renderFileList();
    const batch = [...files];
    const staged = [];
    const failures = [];
    const warnings = [];
    let read = 0;
    diagnostics.hidden = true;
    reviewLastScan.hidden = true;
    try {
      for (const [index, file] of batch.entries()) {
        setStatus(`Đang đọc ảnh ${index + 1}/${batch.length}…`);
        try {
          const settings = BIOcrReview.settings();
          const result = globalThis.BIWeb ? await BIWeb.scanOverview(file, settings)
            : await (await postReport('/api/scan-revenue', { mode: 'overview', image: await fileToDataUrl(file), settings })).json();
          staged.push({ file, result, index: index + 1 });
          if (result.warning) warnings.push(`${file.name}: ${result.warning}`);
          read++;
        } catch (error) {
          failures.push(`${file.name}: ${error.message}`);
          if (error.message === 'Chưa nhận diện được mẫu ảnh nguồn.') {
            const result = await BIOcrReview.manualEmployee(file).catch(() => null);
            if (result) staged.push({ file, result, index: index + 1 });
          }
        }
      }
      const imported = BIOcrReview.importAutomatically(staged);
      applyScannedResults(imported.results);
      diagnostics.onclick = () => BIOcrReview.downloadDiagnostics(imported.batch, { selected: batch.length, read });
      diagnostics.hidden = false;
      reviewLastScan.onclick = () => BIOcrReview.open(staged, results => {
        applyScannedResults(results);
        if (results.length) document.dispatchEvent(new Event('bi:scan-complete'));
      }, capture().people, { selected: batch.length, read });
      reviewLastScan.hidden = staged.length === 0;
      const conflicting = imported.batch.reduce((count, item) => count + item.cells.filter(cell => cell.conflict).length, 0);
      const issues = [...failures, ...warnings];
      if (conflicting) issues.push(`${conflicting} ô mâu thuẫn cần sửa trong bảng`);
      setStatus(`Đã đọc ${read}/${batch.length} ảnh.${imported.results.length ? ' Đã điền số liệu vào bảng.' : ''}${issues.length ? ' ' + issues.join(' · ') : ''}`, Boolean(issues.length));
      if (imported.results.length) document.dispatchEvent(new Event('bi:scan-complete'));
    } finally {
      scanning = false;
      $('scanBtn').disabled = !files.length;
      $('imageInput').disabled = false;
      renderFileList();
    }
  });
  const section = (title, headers, rows, percentages = []) => ({ title, headers, rows, percentages });
  const divide = (n, d) => Number.isFinite(n) && d > 0 ? n / d : null;
  const rank = value => Number.isFinite(value) ? value : -Infinity;

  function employeeReports(snapshot, people) {
    const labels = categoryNames(snapshot);
    const details = new Map(snapshot.detail.filter(row => row.basis === 'monthly')
      .map(row => [`${row.id}:${normalizeName(row.name)}`, row]));
    const shops = new Map((snapshot.monthlyCategories || []).map(row => [normalizeName(row.name), row]));
    const values = row => [row?.target, row?.actual, pct(row?.projected)];
    const nameOf = person => [person.id, person.name].filter(Boolean).join(' - ');
    const groups = [['regular', 'Thi đua thường'], ['advanced', 'Thi đua vượt trội']];
    const cards = people.map(person => ({ blocks: [
      section(nameOf(person), ['Target QĐ', 'Lũy kế QĐ', '% dự kiến', 'DT trả chậm', '% trả chậm', 'Lượt bill', '% bán kèm'],
        [[person.target, person.revenue, pct(person.projected), person.deferred, pct(person.installmentRate), person.bill, pct(person.attachment)]], [2, 4, 6]),
      ...groups.map(([group, name]) => section(name, ['Ngành hàng', 'Target', 'Lũy kế', '% dự kiến'],
        labels.filter(label => (snapshot.categoryGroups?.[normalizeName(label)] || 'regular') === group)
          .map(label => [label, ...values(person.id ? details.get(`${person.id}:${normalizeName(label)}`) : null)]), [3]))
        .filter(block => block.rows.length),
      ...(person.note ? [section('Nhận xét của QL', ['Nội dung'], [[person.note]])] : []),
    ] }));
    const includeShop = Array.from(shops.values()).some(row => Number.isFinite(row.actual) || Number.isFinite(row.target));
    const headings = people.map(nameOf);
    if (includeShop) headings.push('Tổng siêu thị');
    const headers = ['STT', 'Ngành hàng', ...headings.flatMap(() => ['Target', 'Lũy kế', '% dự kiến'])];
    const matrix = section('Theo dõi thi đua ngành hàng', headers, labels.map((label, index) => {
      const key = normalizeName(label);
      const metrics = people.flatMap(person => values(person.id ? details.get(`${person.id}:${key}`) : null));
      if (includeShop) metrics.push(...values(shops.get(key)));
      return [index + 1, label, ...metrics];
    }), headings.map((_, index) => 4 + index * 3));
    return [
      { name: 'KPI cá nhân', layout: 'personal', cards },
      { name: 'Thi đua ngành hàng', layout: 'matrix', headings, blocks: [matrix] },
    ];
  }

  function buildReport(snapshot, date) {
    const hidden = new Set(snapshot.hiddenCategories || []);
    snapshot = { ...snapshot };
    for (const list of categoryLists) {
      snapshot[list] = (snapshot[list] || []).filter(row => !hidden.has(normalizeName(row.name)));
    }
    const type = snapshot.chosen;
    const people = snapshot.people.filter(person => isStaff(person.id))
      .sort((a, b) => rank(b.revenue) - rank(a.revenue) || a.name.localeCompare(b.name, 'vi'));
    const allocation = targetAllocation(snapshot.store.target, snapshot.goals, date);
    const names = new Map(people.map(person => [person.id, person.name]));
    if (type === 'people') return employeeReports(snapshot, people);
    if (type === 'realtime') {
      const totals = snapshot.realtime;
      const target = totals.target ?? allocation?.amount;
      const revenue = Number.isFinite(totals.actual) ? totals.actual + (totals.loan ?? 0) : null;
      const time = totals.time?.replace(/^(\d{2}):(\d{2})$/, "$1h$2'");
      const daily = snapshot.detail.filter(row => row.basis === 'daily' && isStaff(row.id));
      const blocks = [
        section('Doanh thu realtime', [time ? `Doanh thu tại ${time}` : 'Doanh thu realtime', 'Target ngày', '% HT target ngày', 'Doanh thu dự kiến', 'TT vs TB 3 tháng', 'SSG hôm nay', 'Tỷ trọng trả chậm'],
          [[roundAmount(revenue), roundAmount(target), divide(revenue, target) ?? (target == null ? pct(totals.completion) : null),
            totals.forecast, pct(totals.growth3m), pct(totals.ssg), pct(totals.installment)]], [2, 4, 5, 6]),
        section('Doanh thu ngành hàng realtime', ['Ngành hàng', 'Đơn vị', 'Target ngày', 'Thực hiện', '% HT ngày'],
          snapshot.categories.filter(row => row.target != null || row.actual != null || row.rate != null)
            .map(row => [row.name, row.unit, row.target, row.actual, pct(row.rate)]), [4]),
      ];
      if (daily.length) blocks.push(section('Ngành hàng từng nhân viên theo ngày',
        ['User', 'Nhân viên', 'Ngành hàng', 'Target ngày', 'Thực hiện', '% HT ngày', '% dự kiến'],
        daily.map(row => [row.id, names.get(row.id), row.name, row.target, row.actual, pct(row.completion), pct(row.projected)]), [5, 6]));
      return [{ name: titles.realtime, blocks }];
    }
    const v = snapshot.store;
    const goal = snapshot.goals;
    const blocks = [
      section('Doanh thu lũy kế', ['Doanh thu QĐ', 'DT QĐ khoản vay', 'Target tháng', 'Doanh thu dự kiến', '% HT dự kiến'],
        [[v.actual, v.loan, v.target, v.forecast, pct(v.forecastRate)]], [4]),
      section('Hiệu quả kinh doanh', ['TT vs TB 3 tháng', 'SSG lũy kế', 'Tỷ trọng trả chậm', 'TLPVTC', '% HT LNQĐ', '% E bill'],
        [[pct(v.growth3m), pct(v.ssg), pct(v.installment), pct(v.conversion), pct(v.profit), pct(v.ebill)]], [0,1,2,3,4,5]),
      section('Doanh thu nhân viên siêu thị', ['STT', 'User', 'Họ tên', 'Doanh thu QĐ', 'Doanh thu trả chậm', 'Thi đua NH đạt / không đạt'],
        people.map((person, index) => {
          const relevant = snapshot.detail.filter(row => person.id && row.id === person.id && Number.isFinite(row.projected));
          const measured = relevant.some(row => row.basis === 'monthly') ? relevant.filter(row => row.basis === 'monthly') : relevant;
          const achieved = measured.filter(row => row.projected >= 100).length;
          return [index + 1, person.id, person.name, person.revenue, person.deferred,
            measured.length ? `${achieved} / ${measured.length - achieved}` : null];
        })),
      section('Ngành hàng siêu thị lũy kế', ['Ngành hàng', 'Đơn vị', 'Target tháng', 'Lũy kế', '% dự kiến'],
        (snapshot.monthlyCategories || []).map(row => [row.name, row.unit, row.target, row.actual, pct(row.projected)]), [4]),
    ];
    if (goal.showDay) {
      const amount = parseReportNumber(goal.dayGoal) ?? allocation?.amount;
      blocks.push(section('Mục tiêu ngày', ['Doanh thu', 'Trả chậm (35%)'], [[roundAmount(amount), Number.isFinite(amount) ? roundAmount(amount * 0.35) : null]]));
      blocks.push(section('Mục tiêu ngày theo ngành hàng', ['Ngành hàng', 'Đơn vị', 'Target ngày'],
        snapshot.categories.map(row => [row.name, row.unit, row.target])));
    }
    if (goal.showWeek && (goal.weekGoal.trim() || goal.weekDaily.trim())) {
      const start = parseReportDate(goal.weekStart);
      if (!start) throw new Error('Nhập ngày bắt đầu tuần hợp lệ.');
      const end = new Date(start + 'T00:00:00Z');
      end.setUTCDate(end.getUTCDate() + 6);
      blocks.push(section(`Mục tiêu tuần · ${displayDate(start)} – ${displayDate(end.toISOString().slice(0, 10))}`,
        ['Mục tiêu doanh thu tuần', 'Doanh thu bình quân/ngày'], [[goal.weekGoal, goal.weekDaily]]));
      const [year, month, day] = date.split('-').map(Number);
      const days = new Date(Date.UTC(year, month, 0)).getUTCDate() - day;
      const remaining = Number.isFinite(v.target) && Number.isFinite(v.actual) ? v.target - v.actual : null;
      blocks.push(section('Mục tiêu còn lại đến cuối tháng', ['Cần đạt thêm', 'Số ngày còn lại', 'Bình quân/ngày'],
        [[remaining, days, divide(remaining, days)]]));
    }
    return [{ name: titles.store, blocks }];
  }

  function createExcel(snapshot, name, date) {
    const payload = { title: titles[snapshot.chosen], shop: name, period: '', date, sheets: buildReport(snapshot, date) };
    return globalThis.BIWeb ? BIWeb.exportDashboard(payload) : postReport('/api/export-dashboard', payload).then(response => response.blob());
  }
  function downloadBlob(blob, name) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name.replace(/[<>:"/\\|?*]/g, '-');
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  }
  function drawReport(report, title, store, date) {
    const context = canvas.getContext('2d');
    const personal = report.layout === 'personal';
    const matrix = report.layout === 'matrix';
    const matrixWidths = matrix ? [50, 250, ...report.headings.flatMap(() => [96, 96, 104])] : [];
    const width = personal ? 1920 : matrix ? 60 + matrixWidths.reduce((sum, value) => sum + value, 0) : 1280;
    const margin = 30;
    const content = width - 2 * margin;
    const commands = [];
    let y = 108;
    const paint = (color, x, top, w, h) => commands.push(() => {
      context.fillStyle = color;
      context.fillRect(x, top, w, h);
    });
    const write = (value, x, top, color, size, bold = false) => commands.push(() => {
      context.fillStyle = color;
      context.font = `${bold ? 700 : 400} ${size}px Segoe UI, sans-serif`;
      context.textBaseline = 'top';
      context.fillText(value, x, top);
    });
    function wrap(value, limit, size) {
      context.font = `${size}px Segoe UI, sans-serif`;
      return String(value).split('\n').flatMap(paragraph => {
        const pieces = [''];
        for (const char of paragraph) {
          const last = pieces.length - 1;
          if (pieces[last] && context.measureText(pieces[last] + char).width > limit) pieces.push('');
          pieces[pieces.length - 1] += char;
        }
        return pieces;
      });
    }
    paint('#083a8d', 0, 0, width, 92);
    write(title.toLocaleUpperCase('vi'), margin, 10, '#fff', 25, true);
    write(store, margin, 44, '#ffdf69', 19, true);
    write(displayDate(date), width - 150, 46, '#fff', 18, true);
    paint('#ffcf36', 0, 92, width, 5);
    function drawBlock(block, left, blockWidth) {
      paint('#083a8d', left, y, blockWidth, 31);
      write(block.title, left + 10, y + 4, '#fff', 17, true);
      y += 31;
      const widths = personal && block.headers.length === 4
        ? [0.40, 0.19, 0.19, 0.22].map(ratio => blockWidth * ratio) : undefined;
      drawRows(block, left, blockWidth, widths);
      y += 13;
    }
    function drawRows(block, left, blockWidth, widths = block.headers.map(() => blockWidth / block.headers.length)) {
      let next = left;
      const starts = widths.map(colWidth => { const offset = next; next += colWidth; return offset; });
      const data = block.rows.length ? block.rows : [Array.from({ length: block.headers.length }, (_, i) => i === 0 ? 'Chưa có dữ liệu' : '')];
      [block.headers, ...data].forEach((row, index) => {
        const lines = row.map((value, col) => wrap(Number.isFinite(value)
          ? block.percentages.includes(col) ? formatInputNumber(Number((value * 100).toFixed(2))) + '%' : formatInputNumber(value)
          : value || '—', widths[col] - 20, 15));
        const height = 12 + Math.max(...lines.map(cell => cell.length)) * 20;
        const fill = personal && block.headers.length === 1 ? '#fff2c6' : index === 0 ? '#ffdf69' : index % 2 ? '#fff' : '#e8f1fc';
        paint(fill, left, y, blockWidth, height);
        lines.forEach((cell, col) => {
          const projected = index > 0 && Number.isFinite(row[col]) &&
            ['% dự kiến','% HT target ngày','% HT ngày'].includes(block.headers[col]);
          const color = projected ? row[col] >= 1 ? '#08783f' : '#bd2130' : '#122849';
          if (matrix && col === 1) paint('#d4ecaa', starts[col], y, widths[col], height);
          if (matrix) paint('#a8b6c8', starts[col], y, 1, height);
          cell.forEach((line, i) => write(line, starts[col] + 10, y + 5 + i * 20, color, index === 0 ? 14 : 15, index === 0 || projected));
          if (projected && (personal || block.headers[col] === '% HT target ngày')) {
            const bar = widths[col] - 20;
            paint('#d7e1ee', starts[col] + 10, y + height - 6, bar, 4);
            paint(color, starts[col] + 10, y + height - 6, bar * Math.min(1, Math.max(0, row[col])), 4);
          }
        });
        if (matrix) paint('#a8b6c8', left, y + height - 1, blockWidth, 1);
        y += height;
      });
    }
    if (personal) {
      const cardWidth = (content - 36) / 3;
      for (let i = 0; i < report.cards.length; i += 3) {
        const top = y;
        let bottom = top;
        report.cards.slice(i, i + 3).forEach(({ blocks }, col) => {
          y = top;
          const left = margin + col * (cardWidth + 18);
          for (const [index, block] of blocks.entries()) {
            if (index === 0) {
              const lines = wrap(block.title, cardWidth - 24, 20);
              paint('#083a8d', left, y, cardWidth, 14 + lines.length * 24);
              lines.forEach((line, n) => write(line, left + 10, y + 6 + n * 24, '#ffdf69', 20, true));
              y += 14 + lines.length * 24;
              drawRows(block, left, cardWidth);
              y += 10;
            } else drawBlock(block, left, cardWidth);
          }
          bottom = Math.max(bottom, y);
        });
        y = bottom + 12;
      }
    } else if (matrix) {
      const names = report.headings.map(name => wrap(name, 276, 17));
      const height = 14 + Math.max(1, ...names.map(lines => lines.length)) * 21;
      paint('#d4ecaa', margin, y, 300, height);
      write('Nhân viên', margin + 60, y + 7, '#122849', 17, true);
      names.forEach((lines, index) => {
        const left = margin + 300 + index * 296;
        paint('#ffdf69', left, y, 295, height);
        lines.forEach((line, i) => write(line, left + 10, y + 7 + i * 21, '#122849', 17, true));
      });
      y += height;
      drawRows(report.blocks[0], margin, content, matrixWidths);
    } else {
      for (const block of report.blocks) drawBlock(block, margin, content);
    }
    if (y > 16000 || width > 16000 || width * y > 64000000) {
      throw new Error('Ảnh vượt kích thước tối đa. Chọn tải Excel để lấy toàn bộ bảng.');
    }
    canvas.width = width;
    canvas.height = y + 10;
    context.fillStyle = '#f4f8fd';
    context.fillRect(0, 0, width, canvas.height);
    commands.forEach(command => command());
    canvas.classList.toggle('matrix-canvas', matrix);
    canvas.hidden = false;
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const output = panel.querySelector('[data-overview-status]');
    output.textContent = '';
    try {
      const snapshot = capture();
      const date = readReportDate();
      const name = shop.value.trim();
      if (!date || !name) throw new Error('Nhập tên siêu thị và ngày báo cáo hợp lệ.');
      if (Array.from(form.querySelectorAll('input[data-numeric]')).some(input => !input.closest('[hidden]') && Number.isNaN(parseReportNumber(input.value)))) {
        throw new Error('Kiểm tra ô số. Dùng dấu phẩy cho phần thập phân.');
      }
      if (snapshot.chosen === 'people' && !snapshot.people.length) throw new Error('Chưa có dữ liệu nhân viên.');
      const action = event.submitter?.value;
      if (action === 'excel') downloadBlob(await createExcel(snapshot, name, date), `${titles[snapshot.chosen]} ${name}.xlsx`);
      else {
        const reports = buildReport(snapshot, date);
        const report = snapshot.chosen === 'people' ? reports.find(sheet => sheet.layout === snapshot.peopleLayout) : reports[0];
        const title = report.layout === 'matrix' ? `Theo dõi thi đua ngành hàng · Tháng ${displayDate(date).slice(3)}`
          : snapshot.chosen === 'people' ? report.name : titles[snapshot.chosen];
        drawReport(report, title, name, date);
        if (action === 'png') {
          const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
          if (!blob) throw new Error('Không tạo được ảnh báo cáo.');
          downloadBlob(blob, `${report.name} ${name}.png`);
        }
      }
    } catch (error) { output.textContent = error.message; }
  });
})();
