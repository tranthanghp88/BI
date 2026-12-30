(() => {
  const titles = { store: 'Lũy kế siêu thị', people: 'Nhân viên', realtime: 'Realtime' };
  const columns = {
    people: { id: 'User', name: 'Họ tên', revenue: 'Doanh thu QĐ', target: 'Target cá nhân', projected: '% HT Target', deferred: 'DT trả chậm', installmentRate: 'Tỷ trọng trả chậm (%)', bill: 'Lượt bill', attachment: 'Bán kèm (%)', note: 'Nhận xét của QL' },
    categories: { name: 'Ngành hàng', unit: 'Đơn vị', target: 'Target ngày', actual: 'Thực hiện', rate: '% HT ngày' },
    monthly: { name: 'Ngành hàng', unit: 'Đơn vị', target: 'Target tháng', actual: 'Lũy kế', projected: '% dự kiến' },
    detail: { id: 'User', name: 'Ngành hàng', basis: 'Kỳ nguồn', target: 'Target', actual: 'Thực hiện', completion: '% HT thực tế', projected: '% dự kiến' },
  };
  const totals = {
    store: { actual: 'Doanh thu QĐ (triệu)', loan: 'DT QĐ khoản vay (triệu)', target: 'Target tháng (triệu)', forecast: 'Doanh thu dự kiến (triệu)', forecastRate: '% HT dự kiến', ssg: 'SSG lũy kế (%)', installment: 'Tỷ trọng trả chậm (%)', growth3m: 'TT vs TB 3 tháng (%)', conversion: 'TLPVTC (%)', profit: '% HT LNQĐ', ebill: '% E bill' },
    realtime: { actual: 'Doanh thu QĐ (triệu)', loan: 'DT QĐ khoản vay (triệu)', target: 'Target ngày (triệu)', forecast: 'DT dự kiến ngày (triệu)', completion: '% HT Target ngày', installment: 'Tỷ trọng trả chậm (%)', growth3m: 'TT vs TB 3 tháng (%)', ssg: 'SSG hôm nay (%)' },
  };
  const hiddenStoreMetrics = new Set(['growth3m','conversion','profit','ebill']);
  const hiddenRealtimeMetrics = new Set(['growth3m']);
  const hiddenPeopleCols = new Set(['bill', 'attachment']);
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
    <form novalidate>
      <div class="overview-selectors">
        <label class="overview-choice">Chọn bảng<select id="overviewType">${Object.entries(titles).map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select></label>
        <label class="overview-choice" data-layout-choice>Mẫu ảnh
          <select name="peopleLayout"><option value="personal">KPI cá nhân</option><option value="matrix">Theo dõi thi đua ngành hàng</option></select>
        </label>
      </div>
      <fieldset data-target-settings><legend><span class="summary-title">Phân bổ target theo ngày</span><span class="ocr-alert-badge" data-alert-badge hidden></span></legend>
        <div class="dashboard-fields">
          <label data-template="store">Target tháng (triệu)<input name="store_target" data-numeric="decimal" inputmode="decimal"></label>
          <label data-template="realtime">Target tháng (triệu, nhập tay)<input name="realtime_monthlyTarget" data-numeric="decimal" inputmode="decimal"></label>
          <input type="hidden" name="expectedPercent" value="120">
          <input type="hidden" name="weekdayWeight" value="147">
          <input type="hidden" name="weekendWeight" value="214">
          <label data-template="store" data-day-allocation>Target ngày (triệu)<input name="dayGoal" data-numeric="decimal" inputmode="decimal"></label>
          <label data-template="realtime" data-day-allocation>Target ngày (triệu)<input name="realtime_target" data-numeric="decimal" inputmode="decimal"></label>
        </div>
        <p class="status" data-target-preview data-day-allocation aria-live="polite"></p>
      </fieldset>
      ${Object.entries(totals).map(([kind, fields]) => `<fieldset data-template="${kind}"><legend><span class="summary-title">Chỉ số siêu thị</span><span class="ocr-alert-badge" data-alert-badge hidden></span></legend><div class="dashboard-fields">${Object.entries(fields).filter(([key]) => key !== 'target').map(([key, label]) => `<label${(kind === 'store' && hiddenStoreMetrics.has(key)) || (kind === 'realtime' && hiddenRealtimeMetrics.has(key)) ? ' hidden' : ''}>${label}<input name="${kind}_${key}" data-numeric="decimal" inputmode="decimal"></label>`).join('')}</div></fieldset>`).join('')}
      <fieldset data-template="realtime"><legend>Thời điểm lấy số</legend><label>Giờ cập nhật<input type="time" name="realtimeTime"></label></fieldset>
      <fieldset data-template="store"><legend>Mục tiêu</legend>
        <div class="dashboard-fields">
          <label class="check-field"><input type="checkbox" name="showDay"> Hiện mục tiêu ngày</label>
          <label class="check-field" data-goal-fields="day" hidden><input type="checkbox" name="showDayCategories"> Hiện mục tiêu ngày theo ngành hàng</label>
          <label class="check-field"><input type="checkbox" name="showWeek"> Hiện mục tiêu tuần</label>
        </div>
        <div class="dashboard-fields" data-goal-fields="week" hidden>
          <label>Ngày bắt đầu tuần<input name="weekStart" placeholder="dd/mm/yyyy" inputmode="numeric" maxlength="10"></label>
          <label>Mục tiêu doanh thu tuần<input name="weekGoal"></label>
          <label>Doanh thu bình quân/ngày<input name="weekDaily"></label>
          <label class="week-action-field">Hành động tuần<textarea name="weekAction" rows="2" placeholder="Nhập hành động tuần (có thể xuống dòng nhiều ý)..."></textarea></label>
        </div>
      </fieldset>
      ${Object.entries(columns).map(([kind, labels]) => `
        <details data-editor="${kind}"><summary><span class="summary-title">${{people:'Số liệu nhân viên và nhận xét',categories:'Ngành hàng siêu thị theo ngày',monthly:'Ngành hàng siêu thị lũy kế',detail:'Thi đua theo từng nhân viên'}[kind]}</span><span class="ocr-alert-badge" data-alert-badge hidden></span></summary>
          <div class="ocr-alert-summary-bar" data-alert-bar hidden><span data-alert-summary></span><button type="button" class="link-button" data-alert-next>Tới ô cần kiểm tra</button></div>
          ${kind === 'detail' ? '<div class="detail-filters"><label>Lọc User<select data-detail-filter="user"><option value="">Tất cả nhân viên</option></select></label><label>Lọc Ngành hàng<select data-detail-filter="category"><option value="">Tất cả ngành hàng</option></select></label><button type="button" class="link-button" data-detail-filter-clear hidden>Xóa lọc</button><span class="subtle" data-detail-filter-count></span></div>' : ''}
          <div class="table-scroll"><table><thead><tr>${Object.entries(labels).map(([key, label]) => `<th scope="col" data-col="${key}"${(kind === 'monthly' && key === 'unit') || (kind === 'people' && hiddenPeopleCols.has(key)) ? ' hidden' : ''}>${label}</th>`).join('')}<th></th></tr></thead><tbody data-rows="${kind}"></tbody></table></div>
          <button type="button" class="button secondary" data-add="${kind}">Thêm dòng</button>
        </details>`).join('')}
      <details data-people-only data-guest-categories>
        <summary>Quản lý Ngành hàng</summary>
        <div class="table-scroll"><table><thead><tr><th scope="col">Ngành hàng</th><th scope="col">Hiện trong báo cáo</th></tr></thead>
        <tbody data-competition-list></tbody></table></div>
      </details>
      <div class="action-buttons"><button class="button primary" type="submit" value="preview">Xem trước</button>
        <button class="button secondary" type="submit" value="png">Tải ảnh</button>
        <button class="button secondary" type="submit" value="excel">Tải Excel</button>
        <button class="button secondary" type="button" data-monthly-summary hidden>Tổng hợp tháng (Excel)</button></div>
      <p class="status" data-overview-status role="status"></p>
      <div class="table-scroll"><canvas hidden aria-label="Xem trước báo cáo"></canvas></div>
    </form>`;
  scanCard.after(panel);
  const rosterDialog = document.createElement('dialog');
  rosterDialog.id = 'rosterDialog';
  rosterDialog.className = 'roster-dialog dashboard';
  rosterDialog.setAttribute('aria-labelledby', 'rosterDialogTitle');
  rosterDialog.innerHTML = `
    <div class="guide-heading roster-dialog-heading">
      <div class="roster-dialog-head-main">
        <h2 id="rosterDialogTitle">Danh sách nhân viên và ngành hàng hiển thị</h2>
        <div class="roster-shop-picker">
          <label>Siêu thị thiết lập
            <select data-roster-shop-select aria-label="Chọn siêu thị để thiết lập danh sách NV và NH"></select>
          </label>
          <span class="roster-shop-badge" data-roster-shop-badge></span>
        </div>
      </div>
      <form method="dialog"><button class="button secondary" type="submit">Đóng</button></form>
    </div>
    <div class="roster-body" data-roster>
      <div class="roster-toolbar">
        <label class="check-field"><input type="checkbox" name="useRoster"> Lọc theo danh sách nhập tay</label>
        <label class="roster-default-target">Target siêu thị (triệu)
          <input name="rosterStoreTarget" data-numeric="decimal" inputmode="decimal" placeholder="Nhập Target tháng siêu thị">
        </label>
        <label class="roster-default-target">Tỉ trọng target (%)
          <input name="rosterExpectedPercent" data-numeric="decimal" inputmode="decimal" value="120" placeholder="120">
        </label>
        <label class="roster-default-target">Target cá nhân chung (triệu)
          <input name="rosterDefaultTarget" data-numeric="decimal" inputmode="decimal" placeholder="Nhập 1 lần tự điền tất cả NV">
        </label>
      </div>
      <details class="roster-subpanel" open>
        <summary>Danh sách NV</summary>
        <div class="roster-person-head"><span>Mã NV (User)</span><span>Họ tên</span><span>Target cá nhân</span><span></span><span></span></div>
        <div data-roster-people></div>
      </details>
      <details class="roster-subpanel" open data-roster-matrix-panel>
        <summary>Danh sách NH &amp; Phân bổ Target theo NV</summary>
        <div class="roster-matrix-bar">
          <span class="roster-matrix-hint">Nhập Target ST và Target từng NV · Bấm Chia đều để tự chia đều Target ST cho tất cả NV · Hỗ trợ dán từ Excel (Ctrl+V).</span>
          <div class="roster-matrix-tools">
            <select class="roster-copy-select" data-matrix-copy-shop aria-label="Copy tên ngành hàng từ kho khác" hidden></select>
            <button type="button" class="button secondary roster-mini-btn" data-matrix-add-cat>+ Thêm NH</button>
            <button type="button" class="button secondary roster-mini-btn" data-matrix-divide-all>Chia đều tất cả theo Target ST</button>
            <button type="button" class="button secondary roster-mini-btn" data-matrix-clear-overrides>Xóa target NV</button>
          </div>
        </div>
        <div class="roster-matrix-scroll">
          <table class="roster-matrix-table">
            <thead data-roster-matrix-head></thead>
            <tbody data-roster-categories></tbody>
          </table>
        </div>
      </details>
      <div class="roster-actions">
        <button type="button" class="button primary" data-save-roster>Lưu danh sách</button>
        <p role="status" data-roster-status></p>
      </div>
    </div>`;
  panel.after(rosterDialog);
  panel.querySelector('.action-buttons').append($('saveHistoryBtn'));
  const form = panel.querySelector('form');
  const field = name => form.elements.namedItem(name) || rosterDialog.querySelector(`[name="${name}"]`);
  const dayGoal = field('dayGoal');
  const realtimeTarget = field('realtime_target');
  const realtimeMonth = field('realtime_monthlyTarget');
  let realtimeSourceTarget = null;
  const choice = panel.querySelector('#overviewType');
  const canvas = panel.querySelector('canvas');
  const tbody = kind => panel.querySelector(`[data-rows="${kind}"]`);
  const numericKeys = new Set(['revenue','target','projected','deferred','installmentRate','bill','attachment','actual','rate','completion']);
  const normalizeName = name => String(name || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
  const compactCategory = name => normalizeName(name).replace(/[^a-z0-9]/g, '');
  function editDistance(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 0; i < a.length; i++) {
      const next = [i + 1];
      for (let j = 0; j < b.length; j++) {
        next.push(Math.min(next[j] + 1, row[j + 1] + 1, row[j] + Number(a[i] !== b[j])));
      }
      row = next;
    }
    return row[b.length];
  }
  function cleanCategoryNoise(rawLabel) {
    let label = String(rawLabel || '').trim();
    for (let pass = 0; pass < 2; pass++) {
      label = label
        .replace(/^[^\p{L}\p{N}]+/gu, '')
        .replace(/^(?!T\d{1,2}\s*-)(?:\d\s+|(?:[Ww][wrfv]?|[Ff]r|[Yy]|Ñ|[★☆*•●])\s+)/u, '')
        .trim();
    }
    label = label
      .replace(/(?<=[\p{Ll}])(?:DT|SL)\s*$/u, '')
      .replace(/\s*[|[\](]?\s*(?:DT|ĐT|D7|Dr|D1|BT|QT|0T|Dĩ|Di|pĩ|pi|Dpr|opt|SL|St|SI|5L|OT|oT|5T|pr|pt|bt|br|bor|or|b7|57|of)\s*[\])|]*$/i, '')
      .replace(/\s+[|[\](]?\s*[DbBptos]\s*[\])|]*$/, '')
      .replace(/[|.\u2026\]]+$/, '')
      .trim();
    return label;
  }
  function matchCategoryName(rawLabel, candidates) {
    const raw = String(rawLabel || '').trim();
    if (!raw || !candidates?.length) return cleanCategoryNoise(raw) || raw;
    const clean = value => normalizeName(value).replace(/[.\u2026]+$/, '').trim();
    const unique = [];
    const seen = new Set();
    for (const item of candidates) {
      const name = String(item || '').trim();
      const key = clean(name);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      unique.push({ name, clean: key, comp: compactCategory(key) });
    }
    const tryMatch = text => {
      const sClean = clean(text);
      const sComp = compactCategory(sClean);
      if (!sComp) return null;
      const exact = unique.find(c => c.clean === sClean || c.comp === sComp);
      if (exact) return exact.name;
      const prefixMatches = unique.filter(c => {
        if (sClean.length >= 12 && c.clean.startsWith(sClean)) return true;
        if (sComp.length >= 10 && c.comp.startsWith(sComp)) return true;
        if (sClean.length >= 15 && c.clean.length >= 15 && c.clean.slice(0, 15) === sClean.slice(0, 15)) return true;
        if (sComp.length >= 12 && c.comp.length >= 12 && c.comp.slice(0, 12) === sComp.slice(0, 12)) return true;
        if (c.comp.length >= 10 && sComp.startsWith(c.comp) && sComp.length - c.comp.length <= 2) return true;
        return false;
      });
      if (prefixMatches.length === 1) return prefixMatches[0].name;
      if (sComp.length >= 10) {
        const len = Math.min(15, sComp.length);
        const maxDist = len >= 12 ? 2 : 1;
        const scored = unique
          .filter(c => c.comp.length >= len)
          .map(c => ({ name: c.name, dist: editDistance(sComp.slice(0, len), c.comp.slice(0, len)) }))
          .filter(item => item.dist <= maxDist)
          .sort((a, b) => a.dist - b.dist);
        if (scored.length === 1 || (scored.length > 1 && scored[0].dist < scored[1].dist)) return scored[0].name;
      }
      return null;
    };
    const direct = tryMatch(raw);
    if (direct) return direct;
    const cleaned = cleanCategoryNoise(raw);
    if (cleaned && cleaned !== raw) {
      const byCleaned = tryMatch(cleaned);
      if (byCleaned) return byCleaned;
    }
    const base = cleaned || raw;
    const variants = new Set();
    const noTrail = base
      .replace(/(?<=[\p{Ll}])(?:DT|SL)\s*$/u, '')
      .replace(/\s+(?:DT|ĐT|SL|D7|Dr|D1|BT|QT|0T|[A-Za-z])\s*$/i, '').trim();
    if (noTrail && noTrail !== base) variants.add(noTrail);
    const noLead = base.replace(/^[^\s]{1,2}\s+(?=[\p{L}])/u, '').trim();
    if (noLead && noLead !== base) variants.add(noLead);
    const noBoth = noLead
      .replace(/(?<=[\p{Ll}])(?:DT|SL)\s*$/u, '')
      .replace(/\s+(?:DT|ĐT|SL|D7|Dr|D1|BT|QT|0T|[A-Za-z])\s*$/i, '').trim();
    if (noBoth && noBoth !== noLead) variants.add(noBoth);
    for (const variant of variants) {
      const matched = tryMatch(variant);
      if (matched) return matched;
    }
    return cleaned || raw;
  }
  function suspiciousCategoryReason(name, knownRosterNames = []) {
    const text = String(name || '').trim();
    if (!text) return '';
    if (knownRosterNames.length) {
      const key = normalizeName(text);
      if (knownRosterNames.some(item => normalizeName(item) === key)) return '';
    }
    if (/^\d+\s+/.test(text)) return `Tên ngành hàng "${text}" có số lạ ở đầu (nghi do icon ngôi sao OCR).`;
    if (/^(?:[Ww][wrfv]?|[Ff]r|Ñ|[★☆*•●|[\]()])\s+/u.test(text)) return `Tên ngành hàng "${text}" có ký tự lạ ở đầu (nghi do icon ngôi sao OCR).`;
    if (/(?<=[\p{Ll}])(?:DT|SL)\s*$/u.test(text) || /\s+(?:DT|ĐT|SL|D7|Dr|D1|BT|QT|0T|Dĩ|pĩ|Dpr)\s*$/i.test(text) || /\s+[DbBptos]\s*$/.test(text)) {
      return `Tên ngành hàng "${text}" có thể vẫn dính ký tự DT/SL ở cuối.`;
    }
    if (/[\p{Ll}][A-Z]{2,}/u.test(text) && !/\b(?:iPhone|iPad|MacBook|SmartTV|eBill|eSIM)\b/i.test(text)) {
      return `Tên ngành hàng "${text}" bị dính chữ hoa/thường bất thường — cần kiểm tra lại.`;
    }
    if (/[|[\]{}<>~^_=\\]/.test(text)) {
      return `Tên ngành hàng "${text}" chứa ký tự lạ từ OCR — cần kiểm tra lại.`;
    }
    return '';
  }
  const pct = value => Number.isFinite(value) ? value / 100 : null;
  const roundAmount = value => Number.isFinite(value) ? Number(value.toFixed(2)) : null;
  const parseCloseHourNumber = value => ({ '21:00': 21, '21:30': 21.5, '22:00': 22 }[value] ?? 22);
  function monthlyProjectionFactor(date = readReportDate(), storeActual = null, storeForecast = null) {
    const act = Number.isFinite(storeActual) ? storeActual : parseReportNumber(field('store_actual')?.value || '');
    const fc = Number.isFinite(storeForecast) ? storeForecast : parseReportNumber(field('store_forecast')?.value || '');
    if (Number.isFinite(act) && act > 0 && Number.isFinite(fc) && fc > 0) return fc / act;
    if (!date) return null;
    const [year, month, day] = date.split('-').map(Number);
    if (!year || !month || !day) return null;
    if (day === 1) return 1;
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return daysInMonth / (day - 1);
  }
  function realtimeLinearFactor(timeText = field('realtimeTime')?.value, closeHour = globalThis.BIGetShopCloseHour?.()) {
    const match = String(timeText || '').trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!match) return null;
    const openH = 8;
    const closeH = parseCloseHourNumber(closeHour);
    const totalH = closeH - openH;
    const elapsedH = Number(match[1]) + Number(match[2]) / 60 - openH;
    if (totalH <= 0 || elapsedH <= 0) return null;
    return totalH / Math.min(elapsedH, totalH);
  }
  function realtimeProjectionFactor(timeText = field('realtimeTime')?.value, closeHour = globalThis.BIGetShopCloseHour?.(), rtActual = null, rtForecast = null) {
    const act = Number.isFinite(rtActual) ? rtActual : parseReportNumber(field('realtime_actual')?.value || '');
    const fc = Number.isFinite(rtForecast) ? rtForecast : parseReportNumber(field('realtime_forecast')?.value || '');
    if (Number.isFinite(act) && act > 0 && Number.isFinite(fc) && fc > 0) return fc / act;
    return realtimeLinearFactor(timeText, closeHour);
  }
  function activeProjectionFactor(mode = choice.value, date = readReportDate(), timeText = field('realtimeTime')?.value, context = {}) {
    return mode === 'realtime'
      ? realtimeProjectionFactor(timeText, undefined, context.rtActual, context.rtForecast)
      : monthlyProjectionFactor(date, context.storeActual, context.storeForecast);
  }
  const calcActualPercent = (actual, target) =>
    Number.isFinite(actual) && Number.isFinite(target) && target > 0
      ? Number(((actual / target) * 100).toFixed(1))
      : null;
  function calcProjectedPercent(actual, target, mode = choice.value, date = readReportDate(), timeText = field('realtimeTime')?.value, context = {}) {
    if (!Number.isFinite(actual) || !Number.isFinite(target) || target <= 0) return null;
    const factor = activeProjectionFactor(mode, date, timeText, context);
    if (!Number.isFinite(factor)) return null;
    return Number((((actual * factor) / target) * 100).toFixed(1));
  }
  const isStaff = id => !/^online$/i.test(id || '');
  let cloudOverview = false;
  const competition = panel.querySelector('[data-competition-list]');
  let categoryAliases = {};
  const rosterStorage = 'bi-manual-roster-v3:';
  const legacyRosterStorage = 'bi-manual-roster-v2:';
  let rosterOwner = null;
  let rosterShopCode = '';
  let rosterShopName = '';
  let editingRosterShopCode = '';
  let rosterShopChoices = [];
  let rosterStore = null;
  let defaultBoundShop = '';
  let roster = [];
  let rosterCategories = [];
  let rosterStoreTarget = null;
  let rosterExpectedPercent = 120;
  let rosterEnabled = false;
  let rosterLocal;
  let rosterEdited = false;
  let rosterVersion = 0;
  const rosterDialogBtn = $('rosterDialogBtn');
  const rosterEditor = rosterDialog.querySelector('[data-roster]');
  const rosterShopSelect = rosterDialog.querySelector('[data-roster-shop-select]');
  const rosterShopBadge = rosterDialog.querySelector('[data-roster-shop-badge]');
  const rosterStatus = rosterEditor.querySelector('[data-roster-status]');
  const rosterSave = rosterEditor.querySelector('[data-save-roster]');
  const rosterStoreTargetInput = field('rosterStoreTarget');
  const rosterExpectedPercentInput = field('rosterExpectedPercent');
  const rosterDefaultTarget = field('rosterDefaultTarget');
  const rosterPeopleList = rosterEditor.querySelector('[data-roster-people]');
  const rosterMatrixHead = rosterEditor.querySelector('[data-roster-matrix-head]');
  const rosterCategoryList = rosterEditor.querySelector('[data-roster-categories]');
  const rosterMatrixCopySelect = rosterEditor.querySelector('[data-matrix-copy-shop]');
  const rosterMatrixAddBtn = rosterEditor.querySelector('[data-matrix-add-cat]');
  const rosterMatrixDivideAllBtn = rosterEditor.querySelector('[data-matrix-divide-all]');
  const rosterMatrixClearBtn = rosterEditor.querySelector('[data-matrix-clear-overrides]');
  function draftRosterPeople() {
    const people = [];
    const seen = new Set();
    for (const row of rosterPeopleList.children) {
      const id = row.querySelector('[data-roster-id]')?.value.trim() || '';
      const name = row.querySelector('[data-roster-name]')?.value.trim() || '';
      if (!id) continue;
      const key = id.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      people.push({ id, name, key });
    }
    const lastWordCounts = new Map();
    for (const p of people) {
      const parts = p.name.split(/\s+/).filter(Boolean);
      const last = parts.at(-1)?.toLowerCase() || '';
      if (last) lastWordCounts.set(last, (lastWordCounts.get(last) || 0) + 1);
    }
    return people.map(p => {
      const parts = p.name.split(/\s+/).filter(Boolean);
      const last = parts.at(-1) || '';
      const short = !parts.length ? p.id : (lastWordCounts.get(last.toLowerCase()) > 1 && parts.length >= 2 ? parts.slice(-2).join(' ') : last);
      return { ...p, short };
    });
  }
  function lookupByPerson(byPerson, personId) {
    if (!byPerson || !personId) return null;
    const targetKey = String(personId).trim().toLowerCase();
    for (const [key, val] of Object.entries(byPerson)) {
      if (key.trim().toLowerCase() === targetKey) return val;
    }
    return null;
  }
  function resolveCategoryPersonalTarget(cat, personId) {
    if (!cat) return null;
    const specific = lookupByPerson(cat.byPerson, personId);
    if (Number.isFinite(specific) && specific >= 0) return specific;
    return Number.isFinite(cat.personalTarget) && cat.personalTarget >= 0 ? cat.personalTarget : null;
  }
  function addRosterPerson(item = {}, after, { defaultTarget = null, syncMatrix = true } = {}) {
    const row = document.createElement('div');
    row.className = 'roster-person-row';
    const id = document.createElement('input');
    id.dataset.rosterId = '';
    id.value = item.id || '';
    id.dataset.prevId = (item.id || '').trim();
    id.placeholder = 'Mã NV (62117)';
    id.setAttribute('aria-label', 'Mã NV nhập tay');
    id.addEventListener('change', () => {
      const prev = (id.dataset.prevId || '').trim();
      const next = id.value.trim();
      if (prev && next && prev.toLowerCase() !== next.toLowerCase()) migrateMatrixPersonId(prev, next);
      id.dataset.prevId = next;
      rebuildMatrixColumns();
    });
    const name = document.createElement('input');
    name.dataset.rosterName = '';
    name.value = item.name || '';
    name.placeholder = 'Họ tên nhân viên';
    name.setAttribute('aria-label', 'Họ tên nhân viên nhập tay');
    name.addEventListener('change', () => rebuildMatrixColumns());
    const target = document.createElement('input');
    target.dataset.rosterTarget = '';
    target.dataset.numeric = 'decimal';
    target.inputMode = 'decimal';
    if (Number.isFinite(item.target)) {
      target.value = formatInputNumber(item.target);
      if (Number.isFinite(defaultTarget) && item.target !== defaultTarget) target.dataset.manual = 'true';
    } else if (rosterDefaultTarget?.value.trim()) {
      target.value = rosterDefaultTarget.value.trim();
    }
    target.placeholder = 'Target cá nhân';
    target.setAttribute('aria-label', 'Target cá nhân nhập tay');
    target.addEventListener('input', () => {
      const value = target.value.trim();
      const shared = rosterDefaultTarget?.value.trim() || '';
      if (value && value !== shared) target.dataset.manual = 'true';
      else delete target.dataset.manual;
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.className = 'roster-remove';
    remove.setAttribute('aria-label', 'Bỏ nhân viên');
    remove.onclick = () => {
      rosterEdited = true;
      row.remove();
      if (!rosterPeopleList.children.length) addRosterPerson({}, null, { syncMatrix: false }).focus();
      rebuildMatrixColumns();
    };
    const add = document.createElement('button');
    add.type = 'button';
    add.textContent = '+';
    add.className = 'roster-add';
    add.setAttribute('aria-label', 'Thêm nhân viên');
    add.onclick = () => {
      rosterEdited = true;
      addRosterPerson({}, row, { syncMatrix: false }).focus();
      rebuildMatrixColumns();
    };
    row.append(id, name, target, add, remove);
    if (after) after.after(row);
    else rosterPeopleList.append(row);
    if (syncMatrix) rebuildMatrixColumns();
    return id;
  }
  rosterDefaultTarget.addEventListener('input', () => {
    const shared = rosterDefaultTarget.value.trim();
    for (const input of rosterPeopleList.querySelectorAll('[data-roster-target]')) {
      if (input.dataset.manual === 'true') continue;
      input.value = shared;
    }
  });
  rosterExpectedPercentInput.addEventListener('input', () => {
    if (normalizeShopCodeKey(editingRosterShopCode) !== normalizeShopCodeKey(rosterShopCode)) return;
    const val = parseReportNumber(rosterExpectedPercentInput.value);
    if (Number.isFinite(val) && val > 0) {
      field('expectedPercent').value = formatInputNumber(val);
      showTargetAllocation();
      recalculateDerivedFields();
    }
  });
  function renderMatrixHeader(people = draftRosterPeople()) {
    const tr = document.createElement('tr');
    const makeTh = (text, className, title) => {
      const th = document.createElement('th');
      th.scope = 'col';
      if (className) th.className = className;
      if (title) th.title = title;
      th.textContent = text;
      return th;
    };
    tr.append(
      makeTh('Ngành hàng', 'sticky-col'),
      makeTh('Target ST', 'num-col'),
    );
    if (people.length) {
      for (const p of people) {
        const th = document.createElement('th');
        th.scope = 'col';
        th.className = 'emp-col';
        th.title = [p.id, p.name].filter(Boolean).join(' - ');
        const label = document.createElement('span');
        label.textContent = p.short;
        const sub = document.createElement('small');
        sub.textContent = p.id;
        th.append(label, sub);
        tr.append(th);
      }
    } else {
      tr.append(makeTh('Nhân viên', 'emp-empty-col', 'Nhập Mã NV ở mục Danh sách NV để hiện cột từng nhân viên'));
    }
    tr.append(
      makeTh('Tổng NV / ST', 'num-col sum-col'),
      makeTh('Nhanh', 'act-col'),
    );
    rosterMatrixHead.replaceChildren(tr);
  }
  function updateMatrixRowSummary(tr) {
    const shopVal = parseReportNumber(tr.querySelector('[data-roster-cat-shop]')?.value || '');
    const empInputs = Array.from(tr.querySelectorAll('[data-roster-cat-emp]'));
    let sum = 0;
    let anyVal = false;
    for (const input of empInputs) {
      const raw = input.value.trim();
      input.classList.toggle('is-custom', Boolean(raw));
      const num = raw ? parseReportNumber(raw) : null;
      if (Number.isFinite(num)) { sum += num; anyVal = true; }
    }
    const sumCell = tr.querySelector('[data-matrix-sum]');
    if (!sumCell) return;
    sumCell.classList.remove('is-ok', 'is-warn', 'is-over');
    if (!empInputs.length) {
      sumCell.textContent = '—';
      sumCell.title = 'Thêm nhân viên ở mục Danh sách NV để phân bổ';
      return;
    }
    const roundedSum = Number(sum.toFixed(2));
    if (Number.isFinite(shopVal) && shopVal > 0) {
      sumCell.textContent = `${formatInputNumber(roundedSum)} / ${formatInputNumber(shopVal)}`;
      const diff = Number((roundedSum - shopVal).toFixed(2));
      if (Math.abs(diff) <= 1) {
        sumCell.classList.add('is-ok');
        sumCell.title = 'Khớp Target siêu thị';
      } else if (diff < 0) {
        sumCell.classList.add('is-warn');
        sumCell.title = `Thiếu ${formatInputNumber(Math.abs(diff))} so với Target siêu thị`;
      } else {
        sumCell.classList.add('is-over');
        sumCell.title = `Dư ${formatInputNumber(diff)} so với Target siêu thị`;
      }
    } else {
      sumCell.textContent = anyVal ? formatInputNumber(roundedSum) : '—';
      sumCell.title = '';
    }
  }
  function divideMatrixRowEvenly(tr) {
    const empInputs = Array.from(tr.querySelectorAll('[data-roster-cat-emp]'));
    const shopVal = parseReportNumber(tr.querySelector('[data-roster-cat-shop]')?.value || '');
    if (!empInputs.length || !Number.isFinite(shopVal) || shopVal < 0) return;
    const each = Number((shopVal / empInputs.length).toFixed(1));
    const formatted = formatInputNumber(each);
    for (const input of empInputs) input.value = formatted;
    tr._byPersonExtra = {};
    tr._legacyPersonalTarget = null;
    rosterEdited = true;
    updateMatrixRowSummary(tr);
  }
  function addRosterCategory(item = {}, after, people = draftRosterPeople()) {
    const tr = document.createElement('tr');
    tr._byPersonExtra = {};
    tr._legacyPersonalTarget = Number.isFinite(item.personalTarget) ? item.personalTarget : null;
    const visibleKeys = new Set(people.map(p => p.key));
    if (item.byPerson && typeof item.byPerson === 'object') {
      for (const [k, v] of Object.entries(item.byPerson)) {
        if (!visibleKeys.has(k.trim().toLowerCase()) && v !== '' && v != null) tr._byPersonExtra[k] = v;
      }
    }
    const nameTd = document.createElement('td');
    nameTd.className = 'sticky-col';
    const nameWrap = document.createElement('div');
    nameWrap.className = 'matrix-cat-cell';
    const name = document.createElement('input');
    name.dataset.rosterCatName = '';
    name.value = item.name || '';
    name.placeholder = 'Tên ngành hàng';
    name.setAttribute('aria-label', 'Tên ngành hàng nhập tay');
    const add = document.createElement('button');
    add.type = 'button';
    add.textContent = '+';
    add.className = 'roster-add';
    add.title = 'Thêm ngành hàng bên dưới';
    add.setAttribute('aria-label', 'Thêm ngành hàng');
    add.onclick = () => {
      rosterEdited = true;
      addRosterCategory({}, tr).focus();
    };
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.className = 'roster-remove';
    remove.title = 'Xóa ngành hàng này';
    remove.setAttribute('aria-label', 'Bỏ ngành hàng');
    remove.onclick = () => {
      rosterEdited = true;
      tr.remove();
      if (!rosterCategoryList.children.length) addRosterCategory().focus();
    };
    nameWrap.append(name, add, remove);
    nameTd.append(nameWrap);

    const shopTd = document.createElement('td');
    shopTd.className = 'num-col';
    const shopTarget = document.createElement('input');
    shopTarget.dataset.rosterCatShop = '';
    shopTarget.dataset.numeric = 'decimal';
    shopTarget.inputMode = 'decimal';
    shopTarget.value = typeof item.shopTargetText === 'string' ? item.shopTargetText : formatInputNumber(item.shopTarget);
    shopTarget.placeholder = 'Target ST';
    shopTarget.setAttribute('aria-label', 'Target siêu thị ngành hàng');
    shopTarget.addEventListener('input', () => updateMatrixRowSummary(tr));
    shopTd.append(shopTarget);

    tr.append(nameTd, shopTd);

    if (people.length) {
      for (const p of people) {
        const td = document.createElement('td');
        td.className = 'emp-col';
        const input = document.createElement('input');
        input.dataset.rosterCatEmp = p.id;
        input.dataset.numeric = 'decimal';
        input.inputMode = 'decimal';
        const rawOverride = lookupByPerson(item.byPerson, p.id);
        const initialVal = rawOverride != null ? rawOverride : (Number.isFinite(item.personalTarget) ? item.personalTarget : null);
        input.value = typeof initialVal === 'string' ? initialVal : formatInputNumber(initialVal);
        input.placeholder = '—';
        input.setAttribute('aria-label', `Target ${item.name || 'ngành hàng'} cho ${p.name || p.id}`);
        input.addEventListener('input', () => {
          tr._legacyPersonalTarget = null;
          updateMatrixRowSummary(tr);
        });
        td.append(input);
        tr.append(td);
      }
    } else {
      const emptyTd = document.createElement('td');
      emptyTd.className = 'emp-empty-cell';
      emptyTd.textContent = '—';
      tr.append(emptyTd);
    }

    const sumTd = document.createElement('td');
    sumTd.className = 'num-col sum-col';
    sumTd.dataset.matrixSum = '';
    tr.append(sumTd);

    const actTd = document.createElement('td');
    actTd.className = 'act-col';
    const divideBtn = document.createElement('button');
    divideBtn.type = 'button';
    divideBtn.className = 'roster-divide-btn';
    divideBtn.textContent = 'Chia đều';
    divideBtn.title = 'Chia đều Target ST cho tất cả nhân viên';
    divideBtn.onclick = () => divideMatrixRowEvenly(tr);
    actTd.append(divideBtn);
    tr.append(actTd);

    if (after) after.after(tr);
    else rosterCategoryList.append(tr);
    updateMatrixRowSummary(tr);
    return name;
  }
  function readDraftCategoriesFromDom() {
    return Array.from(rosterCategoryList.children).map(tr => {
      const byPerson = { ...(tr._byPersonExtra || {}) };
      for (const input of tr.querySelectorAll('[data-roster-cat-emp]')) {
        const empId = input.dataset.rosterCatEmp;
        const val = input.value.trim();
        if (empId && val) byPerson[empId] = val;
      }
      return {
        name: tr.querySelector('[data-roster-cat-name]')?.value || '',
        shopTargetText: tr.querySelector('[data-roster-cat-shop]')?.value || '',
        ...(Number.isFinite(tr._legacyPersonalTarget) && !tr.querySelectorAll('[data-roster-cat-emp]').length
          ? { personalTarget: tr._legacyPersonalTarget } : {}),
        byPerson,
      };
    });
  }
  function migrateMatrixPersonId(prevId, nextId) {
    const prevKey = prevId.trim().toLowerCase();
    for (const tr of rosterCategoryList.children) {
      const input = Array.from(tr.querySelectorAll('[data-roster-cat-emp]'))
        .find(el => (el.dataset.rosterCatEmp || '').trim().toLowerCase() === prevKey);
      if (input) input.dataset.rosterCatEmp = nextId;
      if (tr._byPersonExtra) {
        for (const [k, v] of Object.entries(tr._byPersonExtra)) {
          if (k.trim().toLowerCase() === prevKey) {
            delete tr._byPersonExtra[k];
            tr._byPersonExtra[nextId] = v;
          }
        }
      }
    }
  }
  function rebuildMatrixColumns() {
    const people = draftRosterPeople();
    const draft = readDraftCategoriesFromDom();
    renderMatrixHeader(people);
    rosterCategoryList.replaceChildren();
    if (draft.length) {
      for (const item of draft) addRosterCategory(item, null, people);
    } else if (rosterOwner) {
      addRosterCategory({}, null, people);
    }
  }
  rosterMatrixCopySelect.addEventListener('change', () => {
    const sourceCode = rosterMatrixCopySelect.value;
    rosterMatrixCopySelect.value = '';
    if (!sourceCode) return;
    const sourceRoster = sourceCode === '__DEFAULT__'
      ? rosterStore?.default
      : rosterStore?.byShop?.[sourceCode];
    const sourceCats = (sourceRoster?.categories || []).map(c => c.name).filter(Boolean);
    if (!sourceCats.length) return;
    const people = draftRosterPeople();
    renderMatrixHeader(people);
    rosterCategoryList.replaceChildren();
    for (const catName of sourceCats) addRosterCategory({ name: catName }, null, people);
    rosterEdited = true;
    const sourceLabel = sourceCode === '__DEFAULT__' ? (defaultBoundShop ? `kho ${defaultBoundShop}` : 'danh sách cũ') : `kho ${sourceCode}`;
    rosterStatus.textContent = `Đã sao chép ${sourceCats.length} ngành hàng từ ${sourceLabel} (chỉ tên NH). Nhập Target rồi bấm Lưu danh sách.`;
  });
  rosterMatrixAddBtn.onclick = () => {
    rosterEdited = true;
    addRosterCategory().focus();
  };
  rosterMatrixDivideAllBtn.onclick = () => {
    for (const tr of rosterCategoryList.children) divideMatrixRowEvenly(tr);
  };
  rosterMatrixClearBtn.onclick = () => {
    for (const tr of rosterCategoryList.children) {
      for (const input of tr.querySelectorAll('[data-roster-cat-emp]')) input.value = '';
      tr._byPersonExtra = {};
      tr._legacyPersonalTarget = null;
      updateMatrixRowSummary(tr);
    }
    rosterEdited = true;
  };
  rosterCategoryList.addEventListener('paste', event => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    const text = event.clipboardData?.getData('text/plain') || '';
    if (!text.includes('\t') && !text.includes('\n')) return;
    const tr = target.closest('tr');
    if (!tr) return;
    const rowInputs = row => Array.from(row.querySelectorAll('input'));
    const startCol = rowInputs(tr).indexOf(target);
    if (startCol < 0) return;
    event.preventDefault();
    const lines = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');
    const people = draftRosterPeople();
    let rowIndex = Array.from(rosterCategoryList.children).indexOf(tr);
    for (const line of lines) {
      let currentTr = rosterCategoryList.children[rowIndex];
      if (!currentTr) {
        addRosterCategory({}, null, people);
        currentTr = rosterCategoryList.children[rowIndex];
      }
      const inputs = rowInputs(currentTr);
      const cells = line.split('\t');
      for (let c = 0; c < cells.length && startCol + c < inputs.length; c++) {
        const input = inputs[startCol + c];
        const raw = cells[c].trim();
        if (input.dataset.numeric) {
          if (!raw) input.value = '';
          else {
            const parsed = parseReportNumber(raw);
            input.value = Number.isFinite(parsed) ? formatInputNumber(parsed) : raw;
          }
        } else {
          input.value = raw;
        }
      }
      updateMatrixRowSummary(currentTr);
      rowIndex++;
    }
    rosterEdited = true;
  });
  function rosterData(value) {
    if (!Array.isArray(value?.rows) || !Array.isArray(value?.categories) ||
      (value.storeTarget != null && !Number.isFinite(value.storeTarget)) ||
      (value.expectedPercent != null && (!Number.isFinite(value.expectedPercent) || value.expectedPercent <= 0)) ||
      !value.rows.every(person => typeof person?.id === 'string' && typeof person.name === 'string' &&
        (person.target == null || Number.isFinite(person.target))) ||
      !value.categories.every(item => typeof item?.name === 'string' &&
        (item.shopTarget == null || Number.isFinite(item.shopTarget)) &&
        (item.personalTarget == null || Number.isFinite(item.personalTarget)) &&
        (item.byPerson == null || (typeof item.byPerson === 'object' && !Array.isArray(item.byPerson) &&
          Object.values(item.byPerson).every(v => Number.isFinite(v) && v >= 0))))) return null;
    return {
      ...(Number.isFinite(value.storeTarget) ? { storeTarget: value.storeTarget } : {}),
      ...(Number.isFinite(value.expectedPercent) && value.expectedPercent > 0 ? { expectedPercent: value.expectedPercent } : {}),
      rows: value.rows.map(({ id, name, target }) => ({ id, name, ...(Number.isFinite(target) ? { target } : {}) })),
      categories: value.categories.map(({ name, shopTarget, personalTarget, byPerson }) => {
        const cleanByPerson = byPerson && typeof byPerson === 'object'
          ? Object.fromEntries(Object.entries(byPerson)
            .map(([k, v]) => [String(k).trim(), v])
            .filter(([k, v]) => k && Number.isFinite(v) && v >= 0))
          : null;
        return {
          name,
          ...(Number.isFinite(shopTarget) ? { shopTarget } : {}),
          ...(Number.isFinite(personalTarget) ? { personalTarget } : {}),
          ...(cleanByPerson && Object.keys(cleanByPerson).length ? { byPerson: cleanByPerson } : {}),
        };
      }),
      enabled: value.enabled === true,
    };
  }

  function emptyRoster() {
    return { expectedPercent: 120, rows: [], categories: [], enabled: false };
  }

  function normalizeShopCodeKey(code) {
    return String(code || '').normalize('NFKC').trim().toUpperCase();
  }

  function normalizeRosterStore(value) {
    if (!value || typeof value !== 'object') return null;
    if (value.version === 2 && value.byShop && typeof value.byShop === 'object' && !Array.isArray(value.byShop)) {
      const byShop = {};
      for (const [code, entry] of Object.entries(value.byShop)) {
        const key = normalizeShopCodeKey(code);
        const parsed = rosterData(entry);
        if (key && parsed) byShop[key] = parsed;
      }
      const fallback = value.default ? rosterData(value.default) : null;
      return { version: 2, byShop, ...(fallback ? { default: fallback } : {}) };
    }
    const legacy = rosterData(value);
    if (legacy) return { version: 2, byShop: {}, default: legacy };
    return null;
  }

  function resolveShopRoster(store, shopCode) {
    if (!store) return emptyRoster();
    const key = normalizeShopCodeKey(shopCode);
    if (key && store.byShop?.[key]) return store.byShop[key];
    if (store.default && !Object.keys(store.byShop || {}).length) {
      if (key && !defaultBoundShop) defaultBoundShop = key;
      if (!key || key === defaultBoundShop) return store.default;
    }
    return emptyRoster();
  }

  function hasAnyStoreData(store) {
    if (!store) return false;
    const check = item => Boolean(item && (item.rows?.length || item.categories?.length || Number.isFinite(item.storeTarget)));
    return check(store.default) || Object.values(store.byShop || {}).some(check);
  }

  function readStoredRoster() {
    try {
      const storedV3 = JSON.parse(localStorage.getItem(rosterStorage + rosterOwner) || 'null');
      const parsedV3 = normalizeRosterStore(storedV3);
      if (parsedV3) return { store: parsedV3, sync: storedV3.sync };
      const storedV2 = JSON.parse(localStorage.getItem(legacyRosterStorage + rosterOwner) || 'null');
      const parsedV2 = normalizeRosterStore(storedV2);
      return parsedV2 ? { store: parsedV2, sync: storedV2.sync } : null;
    } catch { return null; }
  }

  function cacheRoster(store, sync) {
    rosterStore = store;
    rosterLocal = { store, sync };
    try {
      localStorage.setItem(rosterStorage + rosterOwner, JSON.stringify({ ...store, sync }));
      return true;
    } catch { return false; }
  }

  function refreshCopyShopOptions() {
    if (!rosterMatrixCopySelect) return;
    const current = normalizeShopCodeKey(editingRosterShopCode || rosterShopCode);
    const nameByCode = new Map(rosterShopChoices.map(s => [normalizeShopCodeKey(s.code), s.name]));
    const others = Object.entries(rosterStore?.byShop || {})
      .filter(([code, entry]) => code !== current && entry?.categories?.length > 0)
      .sort((a, b) => a[0].localeCompare(b[0]));
    rosterMatrixCopySelect.replaceChildren(new Option('Copy tên NH từ kho khác…', ''));
    if (rosterStore?.default?.categories?.length && !Object.keys(rosterStore?.byShop || {}).length && defaultBoundShop && defaultBoundShop !== current) {
      rosterMatrixCopySelect.add(new Option(`Kho ${defaultBoundShop} (${rosterStore.default.categories.length} NH)`, '__DEFAULT__'));
    }
    for (const [code, entry] of others) {
      const shopNameText = nameByCode.get(code);
      rosterMatrixCopySelect.add(new Option(`Kho ${code}${shopNameText ? ' · ' + shopNameText : ''} (${entry.categories.length} NH)`, code));
    }
    rosterMatrixCopySelect.hidden = rosterMatrixCopySelect.options.length <= 1;
  }

  function populateRosterShopSelect() {
    if (!rosterShopSelect) return;
    const byCode = new Map();
    for (const item of rosterShopChoices) {
      const code = normalizeShopCodeKey(item?.code);
      if (code) byCode.set(code, String(item.name || '').trim());
    }
    const activeCode = normalizeShopCodeKey(rosterShopCode);
    if (activeCode && !byCode.has(activeCode)) byCode.set(activeCode, rosterShopName || '');
    for (const code of Object.keys(rosterStore?.byShop || {})) {
      if (!byCode.has(code)) byCode.set(code, '');
    }
    const sorted = [...byCode.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    rosterShopSelect.replaceChildren();
    if (!sorted.length) {
      rosterShopSelect.add(new Option('Chưa có siêu thị — Thêm trong Nhập Data Siêu thị', ''));
      rosterShopSelect.disabled = true;
      editingRosterShopCode = '';
    } else {
      rosterShopSelect.disabled = false;
      for (const [code, name] of sorted) {
        const saved = rosterStore?.byShop?.[code] || (code === defaultBoundShop ? rosterStore?.default : null);
        const tag = saved && (saved.rows?.length || saved.categories?.length)
          ? ` (${saved.rows?.length || 0} NV, ${saved.categories?.length || 0} NH)`
          : '';
        rosterShopSelect.add(new Option(`${code}${name ? ' — ' + name : ''}${tag}`, code));
      }
      const target = byCode.has(normalizeShopCodeKey(editingRosterShopCode))
        ? normalizeShopCodeKey(editingRosterShopCode)
        : (byCode.has(activeCode) ? activeCode : sorted[0][0]);
      editingRosterShopCode = target;
      rosterShopSelect.value = target;
    }
  }

  async function refreshRosterShopChoices() {
    if (!rosterOwner || !globalThis.BIAccount?.readShops) return;
    const owner = rosterOwner;
    try {
      const rows = await BIAccount.readShops(owner);
      if (owner !== rosterOwner || !Array.isArray(rows)) return;
      rosterShopChoices = rows.map(s => ({ code: normalizeShopCodeKey(s.code), name: String(s.name || '').trim() })).filter(s => s.code);
      const prevEditing = editingRosterShopCode;
      populateRosterShopSelect();
      if (editingRosterShopCode && editingRosterShopCode !== prevEditing && !rosterEdited) {
        renderRosterForm(resolveShopRoster(rosterStore, editingRosterShopCode));
      }
      updateRosterShopUi();
    } catch { /* Keep cached shop choices if offline. */ }
  }

  function updateRosterShopUi() {
    const loggedIn = Boolean(rosterOwner);
    rosterDialogBtn?.classList.toggle('hidden', !loggedIn);
    const activeCode = normalizeShopCodeKey(rosterShopCode);
    if (rosterDialogBtn) {
      if (activeCode) {
        const summary = (roster.length || rosterCategories.length)
          ? ` (${activeCode} · ${roster.length} NV, ${rosterCategories.length} NH)`
          : ` (Kho ${activeCode})`;
        rosterDialogBtn.textContent = `Danh sách NV & NH${summary}`;
      } else {
        rosterDialogBtn.textContent = 'Danh sách NV & NH hiển thị';
      }
    }
    populateRosterShopSelect();
    const editCode = normalizeShopCodeKey(editingRosterShopCode);
    if (rosterShopBadge) {
      rosterShopBadge.classList.toggle('is-missing', !editCode);
      if (!editCode) {
        rosterShopBadge.textContent = 'Chưa có siêu thị nào — Hãy thêm siêu thị trong "Nhập Data Siêu thị" trước.';
      } else if (editCode === activeCode) {
        rosterShopBadge.textContent = 'Đang chọn ở màn hình chính';
      } else {
        rosterShopBadge.textContent = `Lưu riêng cho kho ${editCode} (sẽ tự áp dụng khi chọn kho ${editCode} ngoài màn hình chính)`;
      }
    }
    refreshCopyShopOptions();
  }

  function rosterLookup() {
    const byId = new Map();
    const byName = new Map();
    for (const person of roster) {
      if (!person.id) continue;
      byId.set(person.id.toLowerCase(), person);
      const key = normalizeName(person.name);
      if (key) byName.set(key, [...(byName.get(key) || []), person]);
    }
    return { byId, byName };
  }

  function rosterCategoryLookup() {
    const map = new Map();
    for (const item of rosterCategories) {
      if (!item.name) continue;
      map.set(normalizeName(item.name), item);
    }
    return map;
  }

  function applyRosterToData(snapshot, { overwriteTarget = false, includeMissing = false } = {}) {
    let changed = false;
    const mode = snapshot.chosen || choice.value;
    if (Number.isFinite(rosterStoreTarget)) {
      snapshot.store ||= {};
      snapshot.realtime ||= {};
      if (overwriteTarget || snapshot.store.target == null) {
        if (snapshot.store.target !== rosterStoreTarget) { snapshot.store.target = rosterStoreTarget; changed = true; }
      }
      if (overwriteTarget || snapshot.realtime.monthlyTarget == null) {
        if (snapshot.realtime.monthlyTarget !== rosterStoreTarget) { snapshot.realtime.monthlyTarget = rosterStoreTarget; changed = true; }
      }
    }
    if (roster.length) {
      const { byId, byName } = rosterLookup();
      for (const person of snapshot.people) {
        let entry = person.id ? byId.get(person.id.toLowerCase()) : null;
        if (!entry && !person.id && person.name) {
          const matches = byName.get(normalizeName(person.name)) || [];
          if (matches.length === 1) entry = matches[0];
        }
        if (!entry) continue;
        if (person.id !== entry.id) { person.id = entry.id; changed = true; }
        if (person.name !== entry.name) { person.name = entry.name; changed = true; }
        if (Number.isFinite(entry.target) && (overwriteTarget || person.target == null)) {
          if (person.target !== entry.target) { person.target = entry.target; changed = true; }
        }
        const projected = calcActualPercent(person.revenue, person.target);
        if (projected !== null && person.projected !== projected) {
          person.projected = projected;
          changed = true;
        }
      }
      if (rosterEnabled && (includeMissing || snapshot.people.length > 0)) {
        const byLower = new Map(snapshot.people.filter(p => p.id).map(p => [p.id.toLowerCase(), p]));
        const next = roster.map(entry => {
          const existing = byLower.get(entry.id.toLowerCase());
          const target = Number.isFinite(entry.target) && (overwriteTarget || existing?.target == null)
            ? entry.target : (existing?.target ?? null);
          const revenue = existing?.revenue ?? null;
          const projected = calcActualPercent(revenue, target) ?? existing?.projected ?? null;
          return { ...existing, id: entry.id, name: entry.name, target, projected };
        });
        if (JSON.stringify(next) !== JSON.stringify(snapshot.people)) {
          snapshot.people = next;
          changed = true;
        }
      }
    }
    if (rosterCategories.length) {
      const catByKey = rosterCategoryLookup();
      const rosterCatNames = rosterCategories.map(item => item.name);
      const ctx = { storeActual: snapshot.store?.actual, storeForecast: snapshot.store?.forecast, rtActual: snapshot.realtime?.actual, rtForecast: snapshot.realtime?.forecast };
      for (const row of snapshot.monthlyCategories || []) {
        const resolved = matchCategoryName(row.name, rosterCatNames);
        const cat = catByKey.get(normalizeName(resolved));
        if (!cat) continue;
        if (row.name !== cat.name) { row.name = cat.name; changed = true; }
        if (Number.isFinite(cat.shopTarget) && (overwriteTarget || row.target == null)) {
          if (row.target !== cat.shopTarget) { row.target = cat.shopTarget; changed = true; }
        }
        const projected = calcProjectedPercent(row.actual, row.target, 'store', readReportDate(), undefined, ctx);
        if (projected !== null && row.projected !== projected) { row.projected = projected; changed = true; }
      }
      for (const row of snapshot.detail || []) {
        const resolved = matchCategoryName(row.name, rosterCatNames);
        const cat = catByKey.get(normalizeName(resolved));
        if (!cat) continue;
        if (row.name !== cat.name) { row.name = cat.name; changed = true; }
        const personalTarget = resolveCategoryPersonalTarget(cat, row.id);
        if (Number.isFinite(personalTarget) && (overwriteTarget || row.target == null)) {
          if (row.target !== personalTarget) { row.target = personalTarget; changed = true; }
        }
        const completion = calcActualPercent(row.actual, row.target);
        if (completion !== null && row.completion !== completion) { row.completion = completion; changed = true; }
        const rowMode = row.basis === 'daily' || mode === 'realtime' ? 'realtime' : 'store';
        const projected = calcProjectedPercent(row.actual, row.target, rowMode, readReportDate(), snapshot.realtime?.time, ctx);
        if (projected !== null && row.projected !== projected) { row.projected = projected; changed = true; }
      }
    }
    return changed;
  }

  function applyRoster(data) {
    roster = data?.rows ?? [];
    rosterCategories = data?.categories ?? [];
    rosterStoreTarget = Number.isFinite(data?.storeTarget) ? data.storeTarget : null;
    rosterExpectedPercent = Number.isFinite(data?.expectedPercent) && data.expectedPercent > 0 ? data.expectedPercent : 120;
    rosterEnabled = data?.enabled === true;
    field('expectedPercent').value = formatInputNumber(rosterExpectedPercent);
    canvas.hidden = true;
  }

  function renderRosterForm(data) {
    const peopleRows = data?.rows ?? [];
    const catRows = data?.categories ?? [];
    const stTarget = Number.isFinite(data?.storeTarget) ? data.storeTarget : null;
    const expPct = Number.isFinite(data?.expectedPercent) && data.expectedPercent > 0 ? data.expectedPercent : 120;
    field('useRoster').checked = data?.enabled === true;
    rosterStoreTargetInput.value = formatInputNumber(stTarget);
    rosterExpectedPercentInput.value = formatInputNumber(expPct);
    const targetCounts = new Map();
    for (const person of peopleRows) {
      if (Number.isFinite(person.target)) targetCounts.set(person.target, (targetCounts.get(person.target) || 0) + 1);
    }
    const commonTarget = [...targetCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    rosterDefaultTarget.value = formatInputNumber(commonTarget);
    rosterPeopleList.replaceChildren();
    rosterCategoryList.replaceChildren();
    if (rosterOwner) {
      for (const person of peopleRows) addRosterPerson(person, null, { defaultTarget: commonTarget, syncMatrix: false });
      if (!peopleRows.length) addRosterPerson({}, null, { syncMatrix: false });
      const people = draftRosterPeople();
      renderMatrixHeader(people);
      for (const item of catRows) addRosterCategory(item, null, people);
      if (!catRows.length) addRosterCategory({}, null, people);
    } else {
      rosterMatrixHead.replaceChildren();
    }
  }

  function renderRoster(data, { overwriteStoreTarget = false, updateForm = true } = {}) {
    applyRoster(data);
    if (updateForm) renderRosterForm(data);
    if (overwriteStoreTarget) {
      field('store_target').value = formatInputNumber(rosterStoreTarget);
      realtimeMonth.value = formatInputNumber(rosterStoreTarget);
    } else if (Number.isFinite(rosterStoreTarget)) {
      if (!field('store_target').value.trim()) field('store_target').value = formatInputNumber(rosterStoreTarget);
      if (!realtimeMonth.value.trim()) realtimeMonth.value = formatInputNumber(rosterStoreTarget);
    }
    updateRosterShopUi();
    showTargetAllocation();
    recalculateDerivedFields();
  }

  function clearReportWorkspace() {
    categoryAliases = {};
    realtimeSourceTarget = null;
    hasOverview = false;
    cloudOverview = false;
    for (const kind of Object.keys(columns)) tbody(kind).replaceChildren();
    for (const kind of ['store', 'realtime']) {
      for (const key of Object.keys(totals[kind])) {
        const input = field(`${kind}_${key}`);
        if (input) { input.value = ''; delete input.dataset.automatic; }
      }
    }
    realtimeMonth.value = '';
    field('realtimeTime').value = '';
    dayGoal.value = '';
    delete dayGoal.dataset.automatic;
    realtimeTarget.value = '';
    delete realtimeTarget.dataset.automatic;
    field('weekGoal').value = '';
    field('weekDaily').value = '';
    if (field('weekAction')) field('weekAction').value = '';
    if (field('showDayCategories')) field('showDayCategories').checked = false;
    canvas.hidden = true;
    const output = panel.querySelector('[data-overview-status]');
    if (output) output.textContent = '';
    detailUserFilter.value = '';
    detailCategoryFilter.value = '';
    clearOcrFlags();
    showCompetition(capture());
    refreshDetailFilters();
  }

  async function syncRoster() {
    if (!rosterOwner || rosterEdited || rosterSave.disabled) return;
    const owner = rosterOwner;
    const version = rosterVersion;
    const local = rosterLocal;
    rosterSave.disabled = true;
    rosterStatus.textContent = 'Đang tải danh sách theo tài khoản…';
    try {
      const raw = await BIAccount.readRoster(owner);
      if (version !== rosterVersion) return;
      if (rosterEdited) {
        rosterStatus.textContent = 'Bấm Lưu danh sách để đồng bộ các chỉnh sửa.';
        return;
      }
      const remote = normalizeRosterStore(raw);
      if (raw !== null && !remote) throw new Error('Danh sách đã lưu không hợp lệ.');
      const hasLocalData = hasAnyStoreData(local?.store);
      if (remote) {
        const matches = JSON.stringify(remote) === JSON.stringify(local?.store);
        if (!matches && (local?.sync === 'pending' || (!local?.sync && hasLocalData))) {
          rosterStatus.textContent = 'Danh sách trên thiết bị khác bản tài khoản. Bấm Lưu danh sách nếu muốn cập nhật tài khoản bằng bản này.';
          return;
        }
        cacheRoster(remote, 'cloud');
        if (!matches) {
          const sameAsActive = !rosterDialog.open || normalizeShopCodeKey(editingRosterShopCode) === normalizeShopCodeKey(rosterShopCode);
          renderRoster(resolveShopRoster(remote, rosterShopCode), { updateForm: sameAsActive });
          if (!sameAsActive) renderRosterForm(resolveShopRoster(remote, editingRosterShopCode));
          const latest = capture();
          if (applyRosterToData(latest, { overwriteTarget: false })) restore(latest);
        } else {
          updateRosterShopUi();
        }
        rosterStatus.textContent = 'Đã tải danh sách từ tài khoản.';
      } else if (local?.sync !== 'cloud' && (hasLocalData || local?.sync === 'pending')) {
        await BIAccount.saveRoster(owner, local.store);
        if (version !== rosterVersion) return;
        cacheRoster(local.store, 'cloud');
        rosterStatus.textContent = 'Đã đồng bộ danh sách cũ vào tài khoản.';
      } else {
        rosterStatus.textContent = hasLocalData ? 'Bấm Lưu danh sách để đồng bộ lại bản trên thiết bị.' : '';
      }
    } catch {
      if (version === rosterVersion) rosterStatus.textContent = 'Chưa tải được danh sách từ tài khoản. Mở lại mục này để thử lại.';
    } finally {
      if (version === rosterVersion) rosterSave.disabled = false;
    }
  }

  rosterEditor.addEventListener('input', () => { rosterEdited = true; });
  rosterShopSelect?.addEventListener('change', () => {
    const nextCode = normalizeShopCodeKey(rosterShopSelect.value);
    if (nextCode === normalizeShopCodeKey(editingRosterShopCode)) return;
    if (rosterEdited && !confirm(`Bạn có chỉnh sửa chưa lưu ở kho ${editingRosterShopCode || 'hiện tại'}. Đổi sang kho ${nextCode} sẽ bỏ thay đổi chưa lưu. Tiếp tục?`)) {
      rosterShopSelect.value = editingRosterShopCode;
      return;
    }
    editingRosterShopCode = nextCode;
    rosterEdited = false;
    renderRosterForm(resolveShopRoster(rosterStore, editingRosterShopCode));
    rosterStatus.textContent = '';
    updateRosterShopUi();
  });
  rosterDialogBtn?.addEventListener('click', () => {
    if (!rosterOwner) return;
    const active = globalThis.BIGetActiveShop?.();
    if (active) { rosterShopCode = active.code || ''; rosterShopName = active.name || ''; }
    editingRosterShopCode = normalizeShopCodeKey(rosterShopCode) || editingRosterShopCode;
    rosterEdited = false;
    updateRosterShopUi();
    renderRosterForm(resolveShopRoster(rosterStore, editingRosterShopCode));
    rosterStatus.textContent = '';
    rosterDialog.showModal();
    refreshRosterShopChoices();
    syncRoster();
  });
  rosterDialog.addEventListener('close', () => {
    rosterEdited = false;
    editingRosterShopCode = normalizeShopCodeKey(rosterShopCode);
    updateRosterShopUi();
  });
  window.addEventListener('focus', () => { if (rosterDialog.open) syncRoster(); });
  window.addEventListener('online', syncRoster);
  document.addEventListener('bi:account-changed', event => {
    if (event.detail === rosterOwner) return;
    rosterOwner = event.detail;
    rosterVersion++;
    rosterEdited = false;
    rosterLocal = rosterOwner ? readStoredRoster() : null;
    rosterStore = rosterLocal?.store || null;
    rosterShopChoices = [];
    defaultBoundShop = '';
    const active = globalThis.BIGetActiveShop?.();
    rosterShopCode = active?.code || '';
    rosterShopName = active?.name || '';
    editingRosterShopCode = normalizeShopCodeKey(rosterShopCode);
    if (!rosterOwner && rosterDialog.open) rosterDialog.close();
    rosterSave.disabled = false;
    renderRoster(resolveShopRoster(rosterStore, rosterShopCode));
    rosterStatus.textContent = '';
    updateType();
    queueMicrotask(() => {
      syncRoster();
      refreshRosterShopChoices();
    });
  });
  document.addEventListener('bi:shop-renamed', async event => {
    const from = normalizeShopCodeKey(event.detail?.from);
    const to = normalizeShopCodeKey(event.detail?.to);
    if (!rosterOwner || !from || !to || from === to || !rosterStore?.byShop?.[from]) return;
    const nextByShop = { ...rosterStore.byShop, [to]: rosterStore.byShop[from] };
    delete nextByShop[from];
    const nextStore = { version: 2, byShop: nextByShop, ...(rosterStore.default ? { default: rosterStore.default } : {}) };
    cacheRoster(nextStore, 'pending');
    try {
      await BIAccount.saveRoster(rosterOwner, nextStore);
      cacheRoster(nextStore, 'cloud');
    } catch { /* Will retry on next save. */ }
    updateRosterShopUi();
  });
  rosterSave.onclick = async () => {
    if (!rosterOwner || rosterSave.disabled) return;
    const entries = [];
    const ids = new Set();
    for (const [index, row] of Array.from(rosterPeopleList.children).entries()) {
      const id = row.querySelector('[data-roster-id]').value.trim();
      const name = row.querySelector('[data-roster-name]').value.trim();
      const targetText = row.querySelector('[data-roster-target]').value.trim();
      if (!id && !name && !targetText) continue;
      if (!/^[a-z0-9][a-z0-9_-]{2,19}$/i.test(id) || !name || ids.has(id.toLowerCase())) {
        rosterStatus.textContent = `Dòng ${index + 1} cần mã NV duy nhất và họ tên.`;
        return;
      }
      const target = targetText ? parseReportNumber(targetText) : null;
      if (targetText && (!Number.isFinite(target) || target < 0)) {
        rosterStatus.textContent = `Dòng ${index + 1} có Target cá nhân không hợp lệ.`;
        return;
      }
      ids.add(id.toLowerCase());
      entries.push({ id, name, ...(Number.isFinite(target) ? { target } : {}) });
    }
    const storeTargetText = rosterStoreTargetInput.value.trim();
    const storeTarget = storeTargetText ? parseReportNumber(storeTargetText) : null;
    if (storeTargetText && (!Number.isFinite(storeTarget) || storeTarget < 0)) {
      rosterStatus.textContent = 'Target siêu thị không hợp lệ.';
      return;
    }
    const expectedText = rosterExpectedPercentInput.value.trim();
    const expectedPercent = expectedText ? parseReportNumber(expectedText) : 120;
    if (!Number.isFinite(expectedPercent) || expectedPercent <= 0) {
      rosterStatus.textContent = 'Tỉ trọng target (%) phải lớn hơn 0.';
      return;
    }
    const categories = [];
    for (const [index, row] of Array.from(rosterCategoryList.children).entries()) {
      const name = row.querySelector('[data-roster-cat-name]').value.trim();
      const shopText = row.querySelector('[data-roster-cat-shop]').value.trim();
      const empInputs = Array.from(row.querySelectorAll('[data-roster-cat-emp]'));
      const hasEmpValue = empInputs.some(input => input.value.trim() !== '');
      if (!name && !shopText && !hasEmpValue) continue;
      if (!name) {
        rosterStatus.textContent = `Dòng NH ${index + 1} cần tên ngành hàng.`;
        return;
      }
      const shopTarget = shopText ? parseReportNumber(shopText) : null;
      if (shopText && (!Number.isFinite(shopTarget) || shopTarget < 0)) {
        rosterStatus.textContent = `Dòng NH ${index + 1} có Target siêu thị không hợp lệ.`;
        return;
      }
      const byPerson = {};
      for (const input of empInputs) {
        const empId = (input.dataset.rosterCatEmp || '').trim();
        const empText = input.value.trim();
        if (!empId || !empText || !ids.has(empId.toLowerCase())) continue;
        const empTarget = parseReportNumber(empText);
        if (!Number.isFinite(empTarget) || empTarget < 0) {
          rosterStatus.textContent = `Dòng NH ${index + 1} (${name}) có Target của NV ${empId} không hợp lệ.`;
          return;
        }
        byPerson[empId] = empTarget;
      }
      const fallbackPersonal = !empInputs.length && Number.isFinite(row._legacyPersonalTarget) ? row._legacyPersonalTarget : null;
      categories.push({
        name,
        ...(Number.isFinite(shopTarget) ? { shopTarget } : {}),
        ...(Number.isFinite(fallbackPersonal) ? { personalTarget: fallbackPersonal } : {}),
        ...(Object.keys(byPerson).length ? { byPerson } : {}),
      });
    }
    if (new Set(categories.map(item => normalizeName(item.name))).size !== categories.length) {
      rosterStatus.textContent = 'Danh sách NH có tên bị trùng.';
      return;
    }
    if (field('useRoster').checked && (!entries.length || !categories.length)) {
      rosterStatus.textContent = 'Nhập ít nhất một nhân viên và một ngành hàng để bật bộ lọc.';
      return;
    }
    const shopCode = normalizeShopCodeKey(editingRosterShopCode || rosterShopSelect?.value || rosterShopCode || globalThis.BIGetActiveShop?.().code);
    if (!shopCode) {
      rosterStatus.textContent = 'Chưa có siêu thị nào được chọn. Hãy thêm siêu thị trong "Nhập Data Siêu thị" trước.';
      return;
    }
    const owner = rosterOwner;
    const version = rosterVersion;
    const isActiveMainShop = shopCode === normalizeShopCodeKey(rosterShopCode);
    const shopData = {
      ...(Number.isFinite(storeTarget) ? { storeTarget } : {}),
      expectedPercent,
      rows: entries,
      categories,
      enabled: field('useRoster').checked,
    };
    const nextByShop = { ...(rosterStore?.byShop || {}) };
    if (rosterStore?.default && defaultBoundShop && defaultBoundShop !== shopCode && !nextByShop[defaultBoundShop]) {
      nextByShop[defaultBoundShop] = rosterStore.default;
    }
    nextByShop[shopCode] = shopData;
    const nextStore = { version: 2, byShop: nextByShop };
    const saved = cacheRoster(nextStore, 'pending');
    if (isActiveMainShop) {
      applyRoster(shopData);
      const latest = capture();
      latest.goals.expectedPercent = formatInputNumber(expectedPercent);
      if (applyRosterToData(latest, { overwriteTarget: true, includeMissing: shopData.enabled })) {
        restore(latest);
      }
      showTargetAllocation();
      recalculateDerivedFields();
    }
    updateRosterShopUi();
    rosterEdited = false;
    rosterSave.disabled = true;
    rosterStatus.textContent = `Đang đồng bộ danh sách kho ${shopCode}…`;
    try {
      const remoteRaw = await BIAccount.readRoster(owner).catch(() => null);
      const remoteStore = normalizeRosterStore(remoteRaw);
      const mergedStore = {
        version: 2,
        byShop: { ...(remoteStore?.byShop || {}), ...(nextStore.byShop || {}), [shopCode]: shopData },
      };
      await BIAccount.saveRoster(owner, mergedStore);
      if (version !== rosterVersion) return;
      cacheRoster(mergedStore, 'cloud');
      updateRosterShopUi();
      rosterStatus.textContent = shopData.enabled
        ? `Đã đồng bộ danh sách kho ${shopCode} (${entries.length} NV, ${categories.length} NH).`
        : `Đã đồng bộ danh sách kho ${shopCode}. Bộ lọc đang tắt.`;
    } catch {
      if (version === rosterVersion) rosterStatus.textContent = saved
        ? `Đã lưu kho ${shopCode} trên thiết bị. Bấm Lưu danh sách để thử đồng bộ lại.`
        : 'Đã áp dụng trong phiên này. Bấm Lưu danh sách để thử lưu lại.';
    } finally {
      if (version === rosterVersion) rosterSave.disabled = false;
    }
  };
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
      snapshot.hiddenCategories = [...new Set(snapshot.hiddenCategories.map(item => item === key ? next : item))];
    }
  }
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
    if (kind === 'people' && item.revenueFromTable) row.dataset.revenueFromTable = 'true';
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
      const cell = row.insertCell();
      cell.dataset.col = key;
      cell.hidden = (kind === 'monthly' && key === 'unit') ||
        (kind === 'people' && (hiddenPeopleCols.has(key) || (choice.value === 'realtime' && !realtimePeopleCols.has(key))));
      if (kind === 'people' && key === 'projected') {
        const wrap = document.createElement('span');
        wrap.className = 'percent-input';
        const unit = document.createElement('span');
        unit.textContent = '%';
        wrap.append(input, unit);
        cell.append(wrap);
      } else {
        cell.append(input);
      }
    }
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'link-button';
    remove.textContent = 'Bỏ dòng';
    remove.onclick = () => {
      row.remove();
      if (kind === 'detail') refreshDetailFilters();
      if (kind !== 'people') showCompetition(capture());
      refreshOcrAlertBadges();
    };
    row.insertCell().append(remove);
    if (kind === 'detail') refreshDetailFilters();
  }
  function rows(kind) {
    return Array.from(tbody(kind).rows, row => {
      const values = Object.fromEntries(Array.from(row.querySelectorAll('[data-key]'), input => [
        input.dataset.key, input.dataset.numeric ? parseReportNumber(input.value) : input.value.trim(),
      ]));
      if (row.dataset.revenueFromTable && Number.isFinite(values.revenue)) values.revenueFromTable = true;
      return values;
    }).filter(row => Object.entries(row).some(([key, value]) => key !== 'basis' && value !== '' && value !== null));
  }
  const realtimePeopleCols = new Set(['id', 'name', 'revenue', 'deferred', 'installmentRate']);
  const layoutChoice = panel.querySelector('[data-layout-choice]');
  const detailUserFilter = panel.querySelector('[data-detail-filter="user"]');
  const detailCategoryFilter = panel.querySelector('[data-detail-filter="category"]');
  const detailFilterClear = panel.querySelector('[data-detail-filter-clear]');
  const detailFilterCount = panel.querySelector('[data-detail-filter-count]');
  function applyDetailFilters() {
    const userVal = detailUserFilter.value;
    const catVal = detailCategoryFilter.value;
    const allRows = Array.from(tbody('detail').rows);
    let shown = 0;
    for (const tr of allRows) {
      const rowUser = (tr.querySelector('[data-key="id"]')?.value || '').trim().toLowerCase();
      const rowCat = normalizeName(tr.querySelector('[data-key="name"]')?.value || '');
      const visible = (!userVal || rowUser === userVal) && (!catVal || rowCat === catVal);
      tr.hidden = !visible;
      if (visible) shown++;
    }
    const active = Boolean(userVal || catVal);
    detailFilterClear.hidden = !active;
    detailFilterCount.textContent = allRows.length
      ? active ? `Đang hiện ${shown}/${allRows.length} dòng` : `${allRows.length} dòng`
      : '';
  }
  function refreshDetailFilters() {
    const prevUser = detailUserFilter.value;
    const prevCat = detailCategoryFilter.value;
    const nameById = new Map();
    for (const p of roster) if (p.id && p.name) nameById.set(p.id.toLowerCase(), p.name);
    for (const tr of tbody('people').rows) {
      const id = tr.querySelector('[data-key="id"]')?.value.trim();
      const name = tr.querySelector('[data-key="name"]')?.value.trim();
      if (id && name && !nameById.has(id.toLowerCase())) nameById.set(id.toLowerCase(), name);
    }
    const users = new Map();
    const cats = new Map();
    for (const tr of tbody('detail').rows) {
      const id = tr.querySelector('[data-key="id"]')?.value.trim();
      if (id) {
        const key = id.toLowerCase();
        if (!users.has(key)) users.set(key, nameById.has(key) ? `${id} - ${nameById.get(key)}` : id);
      }
      const cat = tr.querySelector('[data-key="name"]')?.value.trim();
      if (cat) {
        const key = normalizeName(cat);
        if (!cats.has(key)) cats.set(key, cat);
      }
    }
    detailUserFilter.replaceChildren(new Option('Tất cả nhân viên', ''));
    for (const [key, label] of [...users.entries()].sort((a, b) => a[1].localeCompare(b[1], 'vi'))) {
      detailUserFilter.add(new Option(label, key));
    }
    detailUserFilter.value = users.has(prevUser) ? prevUser : '';
    detailCategoryFilter.replaceChildren(new Option('Tất cả ngành hàng', ''));
    for (const [key, label] of [...cats.entries()].sort((a, b) => a[1].localeCompare(b[1], 'vi'))) {
      detailCategoryFilter.add(new Option(label, key));
    }
    detailCategoryFilter.value = cats.has(prevCat) ? prevCat : '';
    applyDetailFilters();
  }
  detailUserFilter.addEventListener('change', applyDetailFilters);
  detailCategoryFilter.addEventListener('change', applyDetailFilters);
  detailFilterClear.addEventListener('click', () => {
    detailUserFilter.value = '';
    detailCategoryFilter.value = '';
    applyDetailFilters();
  });

  function recalculateStoreMetrics() {
    const date = readReportDate();
    const storeActual = parseReportNumber(field('store_actual').value);
    const storeTargetVal = parseReportNumber(field('store_target').value);
    const storeForecastInput = field('store_forecast');
    const storeForecastRateInput = field('store_forecastRate');
    if (Number.isFinite(storeActual) && (storeForecastInput.dataset.automatic === 'true' || !storeForecastInput.value.trim())) {
      const fallbackFactor = date ? (() => {
        const [y, m, d] = date.split('-').map(Number);
        return y && m && d > 1 ? new Date(Date.UTC(y, m, 0)).getUTCDate() / (d - 1) : null;
      })() : null;
      if (Number.isFinite(fallbackFactor)) {
        storeForecastInput.value = formatInputNumber(roundAmount(storeActual * fallbackFactor));
        storeForecastInput.dataset.automatic = 'true';
      }
    }
    const storeForecastVal = parseReportNumber(storeForecastInput.value);
    const storeRate = Number.isFinite(storeForecastVal) && Number.isFinite(storeTargetVal) && storeTargetVal > 0
      ? Number(((storeForecastVal / storeTargetVal) * 100).toFixed(1))
      : calcProjectedPercent(storeActual, storeTargetVal, 'store', date);
    if (storeRate !== null) {
      storeForecastRateInput.value = formatInputNumber(storeRate);
      storeForecastRateInput.dataset.automatic = 'true';
    }

    const rtActual = parseReportNumber(field('realtime_actual').value);
    const rtTargetVal = parseReportNumber(realtimeTarget.value);
    const rtForecastInput = field('realtime_forecast');
    const rtCompInput = field('realtime_completion');
    if (Number.isFinite(rtActual) && (rtForecastInput.dataset.automatic === 'true' || !rtForecastInput.value.trim())) {
      const rFactor = realtimeLinearFactor(field('realtimeTime')?.value);
      if (Number.isFinite(rFactor)) {
        rtForecastInput.value = formatInputNumber(roundAmount(rtActual * rFactor));
        rtForecastInput.dataset.automatic = 'true';
      }
    }
    const rtActualRate = calcActualPercent(rtActual, rtTargetVal);
    if (rtActualRate !== null) {
      rtCompInput.value = formatInputNumber(rtActualRate);
      rtCompInput.dataset.automatic = 'true';
    }
  }

  function recalculateDerivedFields() {
    recalculateStoreMetrics();
    const mode = choice.value;
    for (const tr of tbody('people').rows) {
      const rev = parseReportNumber(tr.querySelector('[data-key="revenue"]')?.value || '');
      const tgt = parseReportNumber(tr.querySelector('[data-key="target"]')?.value || '');
      const projInput = tr.querySelector('[data-key="projected"]');
      const autoProj = calcActualPercent(rev, tgt);
      if (projInput && autoProj !== null) projInput.value = formatInputNumber(autoProj);
    }
    for (const tr of tbody('monthly').rows) {
      const act = parseReportNumber(tr.querySelector('[data-key="actual"]')?.value || '');
      const tgt = parseReportNumber(tr.querySelector('[data-key="target"]')?.value || '');
      const projInput = tr.querySelector('[data-key="projected"]');
      const autoProj = calcProjectedPercent(act, tgt, 'store');
      if (projInput && autoProj !== null) projInput.value = formatInputNumber(autoProj);
    }
    for (const tr of tbody('detail').rows) {
      const act = parseReportNumber(tr.querySelector('[data-key="actual"]')?.value || '');
      const tgt = parseReportNumber(tr.querySelector('[data-key="target"]')?.value || '');
      const basis = tr.querySelector('[data-key="basis"]')?.value || 'monthly';
      const compInput = tr.querySelector('[data-key="completion"]');
      const projInput = tr.querySelector('[data-key="projected"]');
      const autoComp = calcActualPercent(act, tgt);
      if (compInput && autoComp !== null) compInput.value = formatInputNumber(autoComp);
      const rowMode = basis === 'daily' || mode === 'realtime' ? 'realtime' : 'store';
      const autoProj = calcProjectedPercent(act, tgt, rowMode);
      if (projInput && autoProj !== null) projInput.value = formatInputNumber(autoProj);
    }
  }

  function updateType() {
    const isRealtime = choice.value === 'realtime';
    for (const section of panel.querySelectorAll('[data-template]')) section.hidden = section.dataset.template !== choice.value;
    const peopleEditor = panel.querySelector('[data-editor=people]');
    peopleEditor.hidden = false;
    const peopleSummaryTitle = peopleEditor.querySelector(':scope > summary .summary-title');
    if (peopleSummaryTitle) peopleSummaryTitle.textContent = isRealtime ? 'Doanh thu nhân viên trong ngày' : 'Số liệu nhân viên và nhận xét';
    for (const cell of peopleEditor.querySelectorAll('[data-col]')) {
      cell.hidden = hiddenPeopleCols.has(cell.dataset.col) || (isRealtime && !realtimePeopleCols.has(cell.dataset.col));
    }
    panel.querySelector('[data-editor=categories]').hidden = !isRealtime;
    panel.querySelector('[data-editor=monthly]').hidden = isRealtime;
    panel.querySelector('[data-target-settings]').hidden = choice.value === 'people';
    for (const element of panel.querySelectorAll('[data-people-only]')) element.hidden = choice.value !== 'people';
    const hasLayouts = choice.value === 'people';
    layoutChoice.hidden = !hasLayouts;
    field('peopleLayout').disabled = !hasLayouts;
    panel.querySelector('[data-guest-categories]').hidden = Boolean(rosterOwner) || choice.value !== 'people';
    const monthlyBtn = panel.querySelector('[data-monthly-summary]');
    if (monthlyBtn) monthlyBtn.hidden = !rosterOwner;
    updateGoalFields();
    showTargetAllocation();
    recalculateDerivedFields();
    refreshOcrAlertBadges();
    canvas.hidden = true;
  }
  choice.addEventListener('change', updateType);
  updateType();
  showCompetition(capture());
  field('peopleLayout').addEventListener('change', () => { canvas.hidden = true; });
  const storeLoanInput = field('store_loan');
  const realtimeLoanInput = field('realtime_loan');
  for (const input of [storeLoanInput, realtimeLoanInput]) {
    if (input) input.addEventListener('input', () => { delete input.dataset.automatic; });
  }
  function syncLoanFromPeople() {
    const peopleRows = rows('people').filter(person => isStaff(person.id) && Number.isFinite(person.deferred));
    if (!peopleRows.length) return;
    const total = roundAmount(peopleRows.reduce((sum, person) => sum + person.deferred, 0));
    const formatted = formatInputNumber(total);
    for (const input of [storeLoanInput, realtimeLoanInput]) {
      if (!input) continue;
      const activeKind = input === realtimeLoanInput ? 'realtime' : 'store';
      if (input.dataset.automatic === 'true' || (!input.value.trim() && (choice.value === activeKind || choice.value === 'people'))) {
        input.value = formatted;
        input.dataset.automatic = 'true';
      }
    }
  }
  for (const input of [field('store_forecast'), field('realtime_forecast')]) {
    if (input) input.addEventListener('input', () => { delete input.dataset.automatic; recalculateDerivedFields(); });
  }
  for (const name of ['store_actual', 'store_target', 'realtime_actual', 'realtime_monthlyTarget', 'realtime_target', 'realtimeTime']) {
    const input = field(name);
    if (input) input.addEventListener('input', () => {
      if (name === 'store_actual' && !field('store_forecast').value.trim()) field('store_forecast').dataset.automatic = 'true';
      if ((name === 'realtime_actual' || name === 'realtimeTime') && !field('realtime_forecast').value.trim()) field('realtime_forecast').dataset.automatic = 'true';
      recalculateDerivedFields();
    });
  }
  document.addEventListener('bi:shop-changed', event => {
    const detail = event.detail || {};
    const nextCode = normalizeShopCodeKey(detail.code);
    const prevCode = normalizeShopCodeKey(detail.prevCode);
    const switchedShop = Boolean(prevCode && nextCode !== prevCode);
    rosterShopCode = nextCode;
    rosterShopName = detail.name || '';
    if (!rosterDialog.open) editingRosterShopCode = nextCode;
    if (switchedShop) clearReportWorkspace();
    if (rosterOwner) {
      if (!rosterDialog.open) rosterEdited = false;
      renderRoster(resolveShopRoster(rosterStore, rosterShopCode), {
        overwriteStoreTarget: switchedShop,
        updateForm: !rosterDialog.open,
      });
      if (!rosterDialog.open) rosterStatus.textContent = '';
    } else {
      updateRosterShopUi();
      recalculateDerivedFields();
    }
  });
  tbody('people').addEventListener('input', event => {
    const tr = event.target.closest('tr');
    if (event.target.dataset.key === 'revenue') delete tr.dataset.revenueFromTable;
    if (event.target.dataset.key === 'deferred') syncLoanFromPeople();
    if (event.target.dataset.key === 'revenue' || event.target.dataset.key === 'target') {
      const rev = parseReportNumber(tr.querySelector('[data-key="revenue"]')?.value || '');
      const tgt = parseReportNumber(tr.querySelector('[data-key="target"]')?.value || '');
      const projInput = tr.querySelector('[data-key="projected"]');
      const autoProj = calcActualPercent(rev, tgt);
      if (projInput && autoProj !== null) projInput.value = formatInputNumber(autoProj);
    }
    if (event.target.dataset.key === 'id' || event.target.dataset.key === 'name') refreshDetailFilters();
  });
  tbody('monthly').addEventListener('input', event => {
    const tr = event.target.closest('tr');
    if (event.target.dataset.key === 'actual' || event.target.dataset.key === 'target') {
      const act = parseReportNumber(tr.querySelector('[data-key="actual"]')?.value || '');
      const tgt = parseReportNumber(tr.querySelector('[data-key="target"]')?.value || '');
      const projInput = tr.querySelector('[data-key="projected"]');
      const autoProj = calcProjectedPercent(act, tgt, 'store');
      if (projInput && autoProj !== null) projInput.value = formatInputNumber(autoProj);
    }
  });
  tbody('detail').addEventListener('input', event => {
    const tr = event.target.closest('tr');
    if (event.target.dataset.key === 'actual' || event.target.dataset.key === 'target' || event.target.dataset.key === 'basis') {
      const act = parseReportNumber(tr.querySelector('[data-key="actual"]')?.value || '');
      const tgt = parseReportNumber(tr.querySelector('[data-key="target"]')?.value || '');
      const basis = tr.querySelector('[data-key="basis"]')?.value || 'monthly';
      const compInput = tr.querySelector('[data-key="completion"]');
      const projInput = tr.querySelector('[data-key="projected"]');
      const autoComp = calcActualPercent(act, tgt);
      if (compInput && autoComp !== null) compInput.value = formatInputNumber(autoComp);
      const rowMode = basis === 'daily' || choice.value === 'realtime' ? 'realtime' : 'store';
      const autoProj = calcProjectedPercent(act, tgt, rowMode);
      if (projInput && autoProj !== null) projInput.value = formatInputNumber(autoProj);
    }
    if (event.target.dataset.key === 'id' || event.target.dataset.key === 'name') refreshDetailFilters();
  });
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
  panel.querySelectorAll('[data-add]').forEach(button => button.onclick = () => {
    const kind = button.dataset.add;
    if (kind === 'detail') {
      const prefill = { basis: choice.value === 'realtime' ? 'daily' : 'monthly' };
      if (detailUserFilter.value) {
        const match = roster.find(p => p.id.toLowerCase() === detailUserFilter.value);
        prefill.id = match?.id || detailUserFilter.value;
      }
      if (detailCategoryFilter.value) {
        const opt = detailCategoryFilter.selectedOptions[0];
        if (opt?.value) prefill.name = opt.textContent;
      }
      addRow(kind, prefill);
    } else addRow(kind);
  });
  function capture() {
    const realtime = readTotals('realtime');
    if (realtimeTarget.dataset.automatic) realtime.target = null;
    return { chosen: choice.value, people: rows('people'), categories: rows('categories'), detail: rows('detail'),
      peopleLayout: field('peopleLayout').value,
      categoryAliases: { ...categoryAliases },
      hiddenCategories: Array.from(competition.querySelectorAll('[data-visible-category]:not(:checked)'), item => item.dataset.visibleCategory),
      monthlyCategories: rows('monthly'),
      store: readTotals('store'), realtime: { ...realtime, monthlyTarget: parseReportNumber(realtimeMonth.value),
        sourceTarget: realtimeSourceTarget, time: field('realtimeTime').value },
      goals: Object.fromEntries(['dayGoal','weekStart','weekGoal','weekDaily','weekAction','showDay','showDayCategories','showWeek','expectedPercent','weekdayWeight','weekendWeight'].map(key => [
        key, key === 'dayGoal' && dayGoal.dataset.automatic ? '' : field(key).type === 'checkbox' ? field(key).checked : field(key).value,
      ])) };
  }
  function readTotals(kind) {
    return Object.fromEntries(Object.keys(totals[kind]).map(key => [key, parseReportNumber(field(`${kind}_${key}`).value)]));
  }

  function realtimeMonthlyTarget(snapshot) {
    return Object.hasOwn(snapshot.realtime ?? {}, 'monthlyTarget') ? snapshot.realtime.monthlyTarget :
      snapshot.chosen === 'realtime' ? snapshot.store?.target : null;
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
    const weekday = Math.round(base * weekdayWeight);
    const weekend = Math.round(base * weekendWeight);
    const amount = isWeekend(day) ? weekend : weekday;
    return { weekday, weekend, amount };
  }

  function updateGoalFields() {
    const dayCatField = panel.querySelector('[data-goal-fields="day"]');
    if (dayCatField) {
      dayCatField.hidden = !(choice.value === 'store' && field('showDay').checked);
      for (const control of dayCatField.querySelectorAll('input')) control.disabled = dayCatField.hidden;
    }
    const weekFields = panel.querySelector('[data-goal-fields="week"]');
    weekFields.hidden = !field('showWeek').checked;
    for (const control of weekFields.querySelectorAll('input, textarea, button')) control.disabled = weekFields.hidden;
    const weekly = choice.value === 'store' && field('showWeek').checked;
    for (const element of panel.querySelectorAll('[data-day-allocation]')) {
      element.hidden = weekly || Boolean(element.dataset.template && element.dataset.template !== choice.value);
      const control = element.querySelector('input');
      if (control) control.disabled = weekly;
    }
  }

  function showTargetAllocation(event) {
    const settings = Object.fromEntries(['expectedPercent', 'weekdayWeight', 'weekendWeight'].map(key => [key, field(key).value]));
    const date = readReportDate();
    const storeTarget = parseReportNumber(field('store_target').value);
    const monthTarget = parseReportNumber(realtimeMonth.value);
    const storeAllocation = targetAllocation(storeTarget, settings, date);
    const realtimeAllocation = targetAllocation(monthTarget, settings, date);
    const isRealtime = choice.value === 'realtime';
    const allocation = isRealtime ? realtimeAllocation : storeAllocation;
    const preview = panel.querySelector('[data-target-preview]');
    const fmt = value => formatInputNumber(Math.round(value));
    for (const [input, amount] of [[dayGoal, storeAllocation?.amount], [realtimeTarget, realtimeAllocation?.amount ?? realtimeSourceTarget]]) {
      if (event?.target === input || (input.value.trim() && !input.dataset.automatic)) continue;
      input.value = formatInputNumber(Number.isFinite(amount) ? Math.round(amount) : null);
      input.dataset.automatic = 'true';
    }
    preview.textContent = allocation
      ? `Ngày thường ${fmt(allocation.weekday)} tr · T7 và CN ${fmt(allocation.weekend)} tr · Target ngày chốt ${fmt(allocation.amount)} tr`
      : (isRealtime ? monthTarget : storeTarget) > 0
        ? 'Kiểm tra ngày báo cáo, kỳ vọng và trọng số để tính target ngày.'
        : isRealtime ? 'Nhập Target tháng để tự tính target ngày.' : 'Quét ảnh Lũy kế siêu thị hoặc nhập Target tháng để tự tính target ngày.';
  }
  for (const input of [dayGoal, realtimeTarget]) {
    input.addEventListener('input', () => { delete input.dataset.automatic; });
    input.addEventListener('change', () => showTargetAllocation());
  }
  for (const [name, other] of [['showDay','showWeek'], ['showWeek','showDay']]) {
    field(name).addEventListener('change', () => {
      if (field(name).checked) field(other).checked = false;
      updateGoalFields();
    });
  }
  form.addEventListener('input', showTargetAllocation);
  $('reportDateInput').addEventListener('input', () => {
    showTargetAllocation();
    field('store_forecast').dataset.automatic = 'true';
    recalculateDerivedFields();
  });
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
    realtimeMonth.value = formatInputNumber(realtimeMonthlyTarget(snapshot));
    for (const [key, value] of Object.entries(snapshot.goals || {})) {
      const input = field(key);
      if (input?.type === 'checkbox') input.checked = value;
      else if (input) input.value = value;
    }
    dayGoal.value = snapshot.goals?.dayGoal ?? '';
    delete dayGoal.dataset.automatic;
    realtimeTarget.value = formatInputNumber(snapshot.realtime?.target);
    delete realtimeTarget.dataset.automatic;
    realtimeSourceTarget = snapshot.realtime?.sourceTarget ?? null;
    if (field('showDay').checked) field('showWeek').checked = false;
    if (Object.hasOwn(titles, snapshot.chosen)) choice.value = snapshot.chosen;
    showCompetition(snapshot);
    refreshDetailFilters();
    updateType();
  }
  function merge(result, snapshot) {
    const knownCategories = [
      ...rosterCategories.map(item => item.name),
      ...categoryNames(snapshot),
    ];
    const labelOf = label => {
      const aliasKey = normalizeName(label);
      if (Object.hasOwn(snapshot.categoryAliases || {}, aliasKey)) return snapshot.categoryAliases[aliasKey];
      return matchCategoryName(label, knownCategories);
    };
    if (result.kind === 'store' || result.kind === 'realtime') {
      const editable = { ...result.values };
      if (result.kind === 'realtime') {
        editable.sourceTarget = editable.target ?? null;
        delete editable.target;
        delete editable.monthlyTarget;
        if (Number.isFinite(rosterStoreTarget)) editable.monthlyTarget = rosterStoreTarget;
        if (result.sourceTime) editable.time = result.sourceTime;
        if (!Number.isFinite(editable.loan) || editable.loan === 0) delete editable.loan;
      } else {
        delete editable.loan;
        if (Number.isFinite(rosterStoreTarget)) editable.target = rosterStoreTarget;
      }
      Object.assign(snapshot[result.kind], editable);
      if (result.kind === 'store') {
        const rate = Number.isFinite(snapshot.store.forecast) && Number.isFinite(snapshot.store.target) && snapshot.store.target > 0
          ? Number(((snapshot.store.forecast / snapshot.store.target) * 100).toFixed(1))
          : calcProjectedPercent(snapshot.store.actual, snapshot.store.target, 'store');
        if (rate !== null) snapshot.store.forecastRate = rate;
      } else {
        const alloc = targetAllocation(realtimeMonthlyTarget(snapshot), snapshot.goals, readReportDate());
        const dayTgt = snapshot.realtime.target ?? alloc?.amount ?? snapshot.realtime.sourceTarget;
        const rate = calcActualPercent(snapshot.realtime.actual, dayTgt);
        if (rate !== null) snapshot.realtime.completion = rate;
      }
      return;
    }
    if (result.kind === 'people') {
      const { byId: rosterById, byName: rosterByName } = rosterLookup();
      const allowedScanKeys = new Set(['id', 'name', 'revenue', 'deferred', 'installmentRate']);
      for (const incoming of result.rows) {
        const tableRevenue = result.employeeRevenueColumn && Number.isFinite(incoming.revenue);
        let rosterEntry = incoming.id ? rosterById.get(incoming.id.toLowerCase()) : null;
        if (!rosterEntry && !incoming.id && incoming.name) {
          const matches = rosterByName.get(normalizeName(incoming.name)) || [];
          if (matches.length === 1) rosterEntry = matches[0];
        }
        const resolvedId = rosterEntry?.id || incoming.id || '';
        const resolvedName = rosterEntry?.name || incoming.name || '';
        const byName = snapshot.people.filter(person => normalizeName(person.name) === normalizeName(resolvedName));
        const row = (resolvedId && snapshot.people.find(person => person.id?.toLowerCase() === resolvedId.toLowerCase())) ||
          (byName.length === 1 && (!resolvedId || !byName[0].id || resolvedId.toLowerCase() === byName[0].id.toLowerCase()) ? byName[0] : null);
        const filtered = Object.fromEntries(Object.entries(incoming).filter(([key]) =>
          allowedScanKeys.has(key) || (key === 'target' && !Number.isFinite(rosterEntry?.target))));
        if (!row) {
          const created = { ...filtered };
          if (resolvedId) created.id = resolvedId;
          if (resolvedName) created.name = resolvedName;
          if (Number.isFinite(rosterEntry?.target)) created.target = rosterEntry.target;
          const autoProj = calcActualPercent(created.revenue, created.target);
          if (autoProj !== null) created.projected = autoProj;
          if (tableRevenue) created.revenueFromTable = true;
          snapshot.people.push(created);
          continue;
        }
        if (tableRevenue) row.revenueFromTable = true;
        if (resolvedId && !row.id) row.id = resolvedId;
        for (const [key, value] of Object.entries(filtered)) {
          if (value == null || value === '' || (key === 'revenue' && row.revenueFromTable && !tableRevenue)) continue;
          if (key === 'name') {
            if (rosterEntry?.name) row.name = rosterEntry.name;
            else if (!row.name || result.profile && incoming.id === row.id) row.name = value;
            else if (normalizeName(row.name) === normalizeName(value)) {
              const incomingWords = value.split(/\s+/);
              const accents = word => (word.normalize('NFD').match(/\p{M}/gu)?.length || 0) + (word.match(/[đĐ]/g)?.length || 0);
              row.name = row.name.split(/\s+/).map((word, i) => accents(incomingWords[i] || '') > accents(word)
                ? incomingWords[i] : word).join(' ');
            }
          } else {
            row[key] = value;
          }
        }
        if (rosterEntry) {
          row.id = rosterEntry.id;
          row.name = rosterEntry.name;
          if (Number.isFinite(rosterEntry.target) && row.target == null) row.target = rosterEntry.target;
        }
        const autoProj = calcActualPercent(row.revenue, row.target);
        if (autoProj !== null) row.projected = autoProj;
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
      const catByKey = rosterCategoryLookup();
      for (const employee of employees.filter(person => isStaff(person.id) && /^[a-z0-9][a-z0-9_-]{2,19}$/i.test(person.id))) {
        if (!snapshot.people.some(person => person.id?.toLowerCase() === employee.id.toLowerCase())) {
          merge({ kind: 'people', rows: [{ id: employee.id, name: employee.name }] }, snapshot);
        }
      }
      for (const record of records) {
        if (!isStaff(record.employeeId) || !/^[a-z0-9][a-z0-9_-]{2,19}$/i.test(record.employeeId)) continue;
        const category = categories.find(item => item.id === record.categoryId);
        if (!category) continue;
        const resolvedLabel = labelOf(category.label);
        const rosterCat = catByKey.get(normalizeName(resolvedLabel));
        const basis = result.kind === 'categories' ? 'daily' : 'monthly';
        const rowMode = basis === 'daily' || (snapshot.chosen || choice.value) === 'realtime' ? 'realtime' : 'store';
        const previous = snapshot.detail.find(item => item.id?.toLowerCase() === record.employeeId.toLowerCase() && item.basis === basis && normalizeName(item.name) === normalizeName(resolvedLabel));
        const rosterPersonalTarget = resolveCategoryPersonalTarget(rosterCat, record.employeeId);
        const target = Number.isFinite(rosterPersonalTarget)
          ? (previous?.target ?? rosterPersonalTarget)
          : (previous?.target ?? record.target ?? null);
        const actual = record.actual ?? previous?.actual ?? null;
        const ctx = { storeActual: snapshot.store?.actual, storeForecast: snapshot.store?.forecast, rtActual: snapshot.realtime?.actual, rtForecast: snapshot.realtime?.forecast };
        const completion = calcActualPercent(actual, target);
        const projected = calcProjectedPercent(actual, target, rowMode, readReportDate(), snapshot.realtime?.time, ctx);
        const row = { id: record.employeeId, name: resolvedLabel, basis, target, actual, completion, projected };
        if (previous) Object.assign(previous, Object.fromEntries(Object.entries(row).filter(([, value]) => value != null)));
        else snapshot.detail.push(row);
      }
      if (result.kind === 'detail') for (const category of categories) {
        const resolvedLabel = labelOf(category.label);
        const rosterCat = catByKey.get(normalizeName(resolvedLabel));
        snapshot.monthlyCategories ||= [];
        const index = snapshot.monthlyCategories.findIndex(row => normalizeName(row.name) === normalizeName(resolvedLabel));
        const previous = index >= 0 ? snapshot.monthlyCategories[index] : null;
        const scannedTarget = category.shopTarget ?? (category.shopTop == null ? category.target : null);
        const target = Number.isFinite(rosterCat?.shopTarget)
          ? (previous?.target ?? rosterCat.shopTarget)
          : (previous?.target ?? scannedTarget ?? null);
        const actual = category.shopActual ?? previous?.actual ?? null;
        const ctx = { storeActual: snapshot.store?.actual, storeForecast: snapshot.store?.forecast };
        const projected = calcProjectedPercent(actual, target, 'store', readReportDate(), undefined, ctx);
        const total = {
          name: resolvedLabel, target, actual, projected,
          unit: category.unit === 'quantity' ? 'SL' : category.unit === 'revenue' ? 'triệu' : undefined,
        };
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
    async exportMonthlySummary(monthYm) {
      const prevIsoDate = iso => {
        const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return iso;
        const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
        d.setUTCDate(d.getUTCDate() - 1);
        return d.toISOString().slice(0, 10);
      };
      const cumulativeMonthOf = iso => prevIsoDate(iso).slice(0, 7);
      const dateIso = readReportDate() || todayLocalIso();
      const ym = /^\d{4}-\d{2}$/.test(String(monthYm || '')) ? monthYm : cumulativeMonthOf(dateIso);
      const activeShop = shop.value.trim();
      const savedRows = globalThis.BIAccount?.listMonthlyStoreReports
        ? await BIAccount.listMonthlyStoreReports(ym, activeShop)
        : [];
      const dayMap = new Map();
      let resolvedShop = activeShop;
      const toDayEntry = (ov, date, fallbackShop) => {
        if (!resolvedShop && fallbackShop) resolvedShop = fallbackShop;
        const copy = structuredClone(ov);
        const hidden = new Set(copy.hiddenCategories || []);
        if (roster.length || rosterCategories.length) applyRosterToData(copy, { overwriteTarget: false, includeMissing: false });
        const rosterNames = rosterCategories.map(item => item.name);
        const permittedCats = new Set(rosterNames.map(normalizeName));
        const allowedEmpIds = new Set(roster.map(p => p.id.toLowerCase()));
        const resolveCat = name => rosterNames.length ? matchCategoryName(name, rosterNames) : name;
        const storeTarget = copy.store?.target ?? rosterStoreTarget;
        const alloc = targetAllocation(storeTarget, copy.goals || {}, prevIsoDate(date));
        const dayTarget = parseReportNumber(copy.goals?.dayGoal) ?? alloc?.amount ?? null;
        let peopleList = (copy.people || []).filter(p => isStaff(p.id));
        if (rosterEnabled && allowedEmpIds.size) {
          peopleList = peopleList.filter(p => p.id && allowedEmpIds.has(p.id.toLowerCase()));
        }
        let monthlyCats = (copy.monthlyCategories || [])
          .map(c => ({ ...c, name: resolveCat(c.name) }))
          .filter(c => !hidden.has(normalizeName(c.name)));
        if (rosterEnabled && permittedCats.size) {
          monthlyCats = monthlyCats.filter(c => permittedCats.has(normalizeName(c.name)));
        }
        let detailRows = (copy.detail || [])
          .filter(d => isStaff(d.id))
          .map(d => ({ ...d, name: resolveCat(d.name) }))
          .filter(d => !hidden.has(normalizeName(d.name)));
        if (rosterEnabled) {
          if (allowedEmpIds.size) detailRows = detailRows.filter(d => d.id && allowedEmpIds.has(d.id.toLowerCase()));
          if (permittedCats.size) detailRows = detailRows.filter(d => permittedCats.has(normalizeName(d.name)));
        }
        return {
          date,
          dayTarget: Number.isFinite(dayTarget) ? Math.round(dayTarget) : null,
          store: copy.store || {},
          people: peopleList,
          monthlyCategories: monthlyCats,
          detail: detailRows,
        };
      };
      for (const row of savedRows) {
        const ov = row.snapshot?.overview;
        const d = String(row.report_date || '').slice(0, 10);
        if (!ov || !d) continue;
        dayMap.set(d, toDayEntry(ov, d, row.shop));
      }
      // Include current on-screen Lũy kế siêu thị draft ONLY if it has actual scanned/entered sales data
      // (ignore pre-filled store.target from Roster so an empty PC screen never overwrites cloud data saved from mobile!).
      const current = capture();
      const hasCurrentStoreData = Number.isFinite(current.store?.actual) ||
        Number.isFinite(current.store?.loan) ||
        Number.isFinite(current.store?.forecast) ||
        current.people.some(p => Number.isFinite(p.revenue) || Number.isFinite(p.deferred)) ||
        current.monthlyCategories.some(c => Number.isFinite(c.actual)) ||
        current.detail.some(d => (d.basis === 'monthly' || !d.basis) && Number.isFinite(d.actual));
      if (current.chosen === 'store' && hasCurrentStoreData && cumulativeMonthOf(dateIso) === ym) {
        dayMap.set(dateIso, toDayEntry(current, dateIso, activeShop));
      }
      const days = [...dayMap.values()].sort((a, b) => a.date.localeCompare(b.date));
      if (!days.length) {
        throw new Error(`Chưa có dữ liệu bảng Lũy kế siêu thị nào trong tháng ${ym.slice(5, 7)}/${ym.slice(0, 4)}.`);
      }
      const finalShop = resolvedShop || 'Siêu thị';
      const payload = {
        shop: finalShop,
        month: ym,
        targetMonth: rosterStoreTarget ?? days[days.length - 1].store?.target ?? null,
        days,
        roster,
        rosterCategories,
        rosterEnabled,
      };
      const blob = await createDailySummaryExcel(payload);
      downloadBlob(blob, `Tong-hop-ngay_${finalShop}_${ym.slice(5, 7)}-${ym.slice(0, 4)}.xlsx`);
      const salesDates = days.map(d => {
        const s = prevIsoDate(d.date);
        const parts = s.split('-');
        return parts.length === 3 ? `${parts[2]}/${parts[1]}` : s;
      });
      return { count: days.length, salesDates };
    },
    closeCloudReport() {
      if (cloudOverview) window.location.reload();
      else legacy.closeCloudReport();
    },
  });

  $('scanBtn').removeEventListener('click', scan);
  function applyScannedResults(results) {
    if (!results.length) return '';
    const current = capture();
    for (const result of results) merge(result, current);
    const source = results.filter(result => result.installmentColumn);
    let warning = '';
    const autoLoanTargets = [];
    if (source.length) {
      const amounts = new Map();
      const expected = new Set(source.map(result => result.installmentColumn.totalRows).filter(Number.isFinite));
      let complete = source.every(result => result.rows.length === result.installmentColumn.rowCount);
      for (const { rows } of source) for (const { id, deferred } of rows) {
        if (!id || !Number.isFinite(deferred) || (amounts.has(id) && amounts.get(id) !== deferred)) complete = false;
        else amounts.set(id, deferred);
      }
      if ((!complete || (expected.size === 1 && !expected.has(amounts.size))) && current.people.length) {
        for (const person of current.people) {
          if (person.id && isStaff(person.id) && Number.isFinite(person.deferred) && !amounts.has(person.id)) {
            amounts.set(person.id, person.deferred);
          }
        }
        if (expected.size === 1 && expected.has(amounts.size)) complete = true;
      }
      if (amounts.size) {
        const loanTotal = roundAmount([...amounts.values()].reduce((sum, amount) => sum + amount, 0));
        const hasStoreCard = results.some(result => result.kind === 'store');
        const hasRealtimeCard = results.some(result => result.kind === 'realtime');
        if (hasStoreCard && !hasRealtimeCard) {
          current.store.loan = loanTotal;
          autoLoanTargets.push(storeLoanInput);
        } else if (hasRealtimeCard && !hasStoreCard) {
          current.realtime.loan = loanTotal;
          autoLoanTargets.push(realtimeLoanInput);
        } else if (hasStoreCard && hasRealtimeCard) {
          current.store.loan = loanTotal;
          current.realtime.loan = loanTotal;
          autoLoanTargets.push(storeLoanInput, realtimeLoanInput);
        } else if (current.chosen === 'realtime') {
          current.realtime.loan = loanTotal;
          autoLoanTargets.push(realtimeLoanInput);
        } else if (current.chosen === 'store') {
          current.store.loan = loanTotal;
          autoLoanTargets.push(storeLoanInput);
        } else {
          current.store.loan = loanTotal;
          current.realtime.loan = loanTotal;
          autoLoanTargets.push(storeLoanInput, realtimeLoanInput);
        }
        if (!complete || (expected.size && !(expected.size === 1 && expected.has(amounts.size)))) {
          const expectedCount = expected.size === 1 ? [...expected][0] : null;
          warning = expectedCount
            ? `Chưa đủ số liệu cột DT Trả góp QĐ (${amounts.size}/${expectedCount} dòng) khi tính DT QĐ khoản vay.`
            : 'Chưa đủ số liệu cột DT Trả góp QĐ để xác nhận đủ DT QĐ khoản vay.';
        }
      } else {
        warning = 'Chưa đủ số liệu cột DT Trả góp QĐ để cập nhật DT QĐ khoản vay.';
      }
    }
    applyRosterToData(current, { overwriteTarget: false, includeMissing: false });
    restore(current);
    if (!Number.isFinite(current.store?.forecast)) field('store_forecast').dataset.automatic = 'true';
    else delete field('store_forecast').dataset.automatic;
    if (!Number.isFinite(current.realtime?.forecast)) field('realtime_forecast').dataset.automatic = 'true';
    else delete field('realtime_forecast').dataset.automatic;
    recalculateDerivedFields();
    for (const input of autoLoanTargets) {
      if (input) input.dataset.automatic = 'true';
    }
    if (results.some(result => result.kind === 'people' || result.detail?.employees.length)) {
      panel.querySelector('[data-editor="people"]').open = true;
    }
    hasOverview = true;
    cloudOverview = false;
    return warning;
  }
  function clearOcrFlags() {
    for (const el of panel.querySelectorAll('.ocr-cell-flagged')) {
      el.classList.remove('ocr-cell-flagged');
      delete el.dataset.ocrFlag;
      el.removeAttribute('title');
      for (const ctrl of el.querySelectorAll('input, select, textarea')) {
        if (ctrl.dataset.ocrFlagTitle) {
          ctrl.removeAttribute('title');
          delete ctrl.dataset.ocrFlagTitle;
        }
      }
    }
    refreshOcrAlertBadges();
  }
  function flagInputElement(input, reason) {
    if (!input) return;
    const host = input.closest('td, label');
    if (!host) return;
    const prev = host.dataset.ocrFlag || '';
    const next = prev && !prev.includes(reason) ? `${prev} · ${reason}` : reason;
    host.classList.add('ocr-cell-flagged');
    host.dataset.ocrFlag = next;
    host.title = next;
    input.title = next;
    input.dataset.ocrFlagTitle = '1';
  }
  function clearFlagForInput(input) {
    const host = input?.closest?.('.ocr-cell-flagged');
    if (!host) return;
    host.classList.remove('ocr-cell-flagged');
    delete host.dataset.ocrFlag;
    host.removeAttribute('title');
    if (input.dataset.ocrFlagTitle) {
      input.removeAttribute('title');
      delete input.dataset.ocrFlagTitle;
    }
    refreshOcrAlertBadges();
  }
  function refreshOcrAlertBadges() {
    const sections = [
      ...panel.querySelectorAll('details[data-editor]'),
      ...panel.querySelectorAll('fieldset[data-template]'),
      ...panel.querySelectorAll('fieldset[data-target-settings]'),
    ];
    for (const sec of sections) {
      const badge = sec.querySelector(':scope > summary [data-alert-badge], :scope > legend [data-alert-badge]');
      if (!badge) continue;
      const flagged = Array.from(sec.querySelectorAll('.ocr-cell-flagged')).filter(el => !el.hidden && !el.closest('[hidden]'));
      if (flagged.length) {
        badge.innerHTML = `<span class="ocr-alert-dot"></span><span>${flagged.length} cần kiểm tra</span>`;
        badge.hidden = false;
        badge.title = 'Bấm để tới ô cần kiểm tra';
      } else {
        badge.hidden = true;
        badge.textContent = '';
      }
      const bar = sec.querySelector(':scope > [data-alert-bar]');
      if (bar) {
        if (flagged.length) {
          bar.hidden = false;
          const summary = bar.querySelector('[data-alert-summary]');
          const firstReason = flagged[0].dataset.ocrFlag || 'Có ô OCR mâu thuẫn hoặc cần kiểm tra.';
          if (summary) summary.textContent = `Có ${flagged.length} ô cần kiểm tra (${firstReason})`;
        } else {
          bar.hidden = true;
        }
      }
    }
  }
  function focusNextFlagged(container) {
    if (!container) return;
    if (container.tagName === 'DETAILS') container.open = true;
    const flagged = Array.from(container.querySelectorAll('.ocr-cell-flagged')).filter(el => !el.hidden && !el.closest('[hidden]'));
    if (!flagged.length) return;
    const idx = Number(container.dataset.alertCursor || 0) % flagged.length;
    container.dataset.alertCursor = String(idx + 1);
    const target = flagged[idx];
    const input = target.querySelector('input, select, textarea') || target;
    target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    if (typeof input.focus === 'function') input.focus({ preventScroll: true });
  }
  panel.addEventListener('click', event => {
    const badge = event.target.closest('[data-alert-badge]');
    if (badge) {
      event.preventDefault();
      event.stopPropagation();
      focusNextFlagged(badge.closest('details, fieldset'));
      return;
    }
    const nextBtn = event.target.closest('[data-alert-next]');
    if (nextBtn) {
      focusNextFlagged(nextBtn.closest('details, fieldset'));
    }
  });
  panel.addEventListener('input', event => {
    if (event.target.matches('input, select, textarea')) clearFlagForInput(event.target);
  });
  panel.addEventListener('change', event => {
    if (event.target.matches('input, select, textarea')) clearFlagForInput(event.target);
  });
  function flagSuspiciousCategoriesInTables() {
    const rosterCatNames = rosterCategories.map(c => c.name);
    for (const kind of ['monthly', 'categories', 'detail']) {
      for (const tr of tbody(kind).rows) {
        const nameInput = tr.querySelector('[data-key="name"]');
        if (!nameInput || !nameInput.value.trim()) continue;
        const reason = suspiciousCategoryReason(nameInput.value, rosterCatNames);
        if (reason) flagInputElement(nameInput, reason);
      }
    }
  }
  function applyOcrFlags(batch, ignoredKeys = new Set()) {
    clearOcrFlags();
    const snap = capture();
    const knownCategories = [...rosterCategories.map(c => c.name), ...categoryNames(snap)];
    const resolveCatKey = label => {
      const aliasKey = normalizeName(label);
      if (Object.hasOwn(categoryAliases, aliasKey)) return normalizeName(categoryAliases[aliasKey]);
      return normalizeName(matchCategoryName(label, knownCategories));
    };
    const { byId: rosterById, byName: rosterByName } = rosterLookup();
    const allowedEmpIds = new Set(roster.map(p => p.id.toLowerCase()));
    const allowedCatKeys = new Set(rosterCategories.map(c => normalizeName(c.name)));
    // Collect conflicting values per metric so tooltip shows concrete numbers.
    const conflictValues = new Map();
    for (const entry of batch) {
      for (const cell of entry.cells || []) {
        if (!cell.conflict || ignoredKeys.has(cell.key)) continue;
        const metric = cell.key === 'revenue' && entry.result.employeeRevenueColumn ? 'employeeRevenue' : cell.key;
        const mKey = [entry.result.kind, cell.group || String(cell.row || '').normalize('NFD').replace(/\p{M}/gu, ''), metric].join('|');
        if (!conflictValues.has(mKey)) conflictValues.set(mKey, new Set());
        if (cell.value != null) conflictValues.get(mKey).add(typeof cell.value === 'number' ? formatInputNumber(cell.value) : String(cell.value));
      }
    }
    const findRow = (kind, predicate) => Array.from(tbody(kind).rows).find(predicate);
    const valOf = (tr, key) => tr.querySelector(`[data-key="${key}"]`)?.value?.trim() || '';
    const matchCatRow = (kind, rawLabel, ckey) => {
      const rawNorm = normalizeName(rawLabel || '');
      return findRow(kind, row => {
        const cur = normalizeName(valOf(row, 'name'));
        return cur === ckey || (rawNorm && cur === rawNorm);
      });
    };
    const flaggedItems = [];
    const recordFlag = (input, reason, desc) => {
      if (!input) return false;
      flagInputElement(input, reason);
      if (desc && !flaggedItems.includes(desc)) flaggedItems.push(desc);
      return true;
    };
    let activeConflicts = 0;
    const seenConflicts = new Set();
    for (const entry of batch) {
      const res = entry.result;
      for (const cell of entry.cells || []) {
        if (ignoredKeys.has(cell.key)) continue;
        const needsFlag = Boolean(cell.conflict || cell.error || cell.status === 'error');
        if (!needsFlag) continue;
        const metric = cell.key === 'revenue' && res.employeeRevenueColumn ? 'employeeRevenue' : cell.key;
        const mKey = [res.kind, cell.group || String(cell.row || '').normalize('NFD').replace(/\p{M}/gu, ''), metric].join('|');
        const vals = conflictValues.get(mKey);
        const reason = cell.conflict
          ? `Mâu thuẫn giữa các ảnh${vals?.size ? `: ${[...vals].join(' vs ')}` : ''}`
          : (cell.error || 'Không đọc chắc chắn giá trị trên ảnh — cần kiểm tra lại');
        const p = cell.path || [];
        let matched = false;
        let skippedByRoster = false;
        const desc = [cell.row, cell.label].filter(Boolean).join(' / ');
        if ((res.kind === 'store' || res.kind === 'realtime') && p[0] === 'values') {
          if (cell.value == null && !cell.error && !cell.conflict && ['loan', 'installment', 'ssg'].includes(cell.key)) continue;
          const input = field(`${res.kind}_${cell.key}`);
          if (input && !input.closest('[hidden]') && (cell.conflict || input.dataset.automatic !== 'true')) {
            matched = recordFlag(input, reason, desc);
          }
        } else if (res.kind === 'people' && p[0] === 'rows') {
          const src = res.rows?.[p[1]];
          if (src) {
            let sid = String(src.id || '').toLowerCase();
            const sname = normalizeName(src.name || '');
            if (!sid && sname) {
              const byRoster = rosterByName.get(sname) || [];
              if (byRoster.length === 1) sid = byRoster[0].id.toLowerCase();
            }
            if (rosterEnabled && allowedEmpIds.size && sid && !allowedEmpIds.has(sid)) {
              skippedByRoster = true;
            } else if (!((cell.key === 'name' || cell.key === 'id') && sid && rosterById.has(sid))) {
              const tr = findRow('people', row =>
                (sid && valOf(row, 'id').toLowerCase() === sid) ||
                (sname && normalizeName(valOf(row, 'name')) === sname));
              if (tr) matched = recordFlag(tr.querySelector(`[data-key="${cell.key}"]`), reason, desc);
            }
          }
        } else if (res.kind === 'categories' && p[0] === 'rows') {
          const src = res.rows?.[p[1]];
          if (src) {
            const ckey = resolveCatKey(src.name);
            if (rosterEnabled && allowedCatKeys.size && !allowedCatKeys.has(ckey)) {
              skippedByRoster = true;
            } else if (!(cell.key === 'name' && allowedCatKeys.has(ckey))) {
              const tr = matchCatRow('categories', src.name, ckey);
              if (tr) matched = recordFlag(tr.querySelector(`[data-key="${cell.key}"]`), reason, desc);
            }
          }
        } else if (p[0] === 'detail' && res.detail) {
          if (p[1] === 'employees') {
            const emp = res.detail.employees?.[p[2]];
            if (emp) {
              const sid = String(emp.id || '').toLowerCase();
              if (rosterEnabled && allowedEmpIds.size && sid && !allowedEmpIds.has(sid)) {
                skippedByRoster = true;
              } else if (!((cell.key === 'name' || cell.key === 'id') && sid && rosterById.has(sid))) {
                const tr = findRow('people', row => sid && valOf(row, 'id').toLowerCase() === sid);
                if (tr) matched = recordFlag(tr.querySelector(`[data-key="${cell.key}"]`), reason, desc);
              }
            }
          } else if (p[1] === 'categories') {
            const cat = res.detail.categories?.[p[2]];
            if (cat) {
              const ckey = resolveCatKey(cat.label);
              const tableKind = res.kind === 'categories' ? 'categories' : 'monthly';
              if (rosterEnabled && allowedCatKeys.size && !allowedCatKeys.has(ckey)) {
                skippedByRoster = true;
              } else if (!(cell.key === 'label' && allowedCatKeys.has(ckey))) {
                const col = cell.key === 'shopActual' ? 'actual' : cell.key === 'shopTarget' ? 'target' : cell.key === 'label' ? 'name' : cell.key;
                const tr = matchCatRow(tableKind, cat.label, ckey);
                if (tr) matched = recordFlag(tr.querySelector(`[data-key="${col}"]`), reason, desc);
              }
            }
          } else if (p[1] === 'records') {
            const rec = res.detail.records?.[p[2]];
            if (rec) {
              const cat = res.detail.categories?.find(c => c.id === rec.categoryId);
              const rawLabel = cat?.label || rec.categoryId || '';
              const ckey = resolveCatKey(rawLabel);
              const rawNorm = normalizeName(rawLabel);
              const sid = String(rec.employeeId || '').toLowerCase();
              if (rosterEnabled && ((allowedEmpIds.size && !allowedEmpIds.has(sid)) || (allowedCatKeys.size && !allowedCatKeys.has(ckey)))) {
                skippedByRoster = true;
              } else {
                const basis = res.kind === 'categories' ? 'daily' : 'monthly';
                const tr = findRow('detail', row => {
                  if (valOf(row, 'id').toLowerCase() !== sid || valOf(row, 'basis') !== basis) return false;
                  const cur = normalizeName(valOf(row, 'name'));
                  return cur === ckey || (rawNorm && cur === rawNorm);
                });
                if (tr) matched = recordFlag(tr.querySelector(`[data-key="${cell.key}"]`), reason, desc);
              }
            }
          }
        }
        if (cell.conflict && !skippedByRoster && !seenConflicts.has(mKey)) {
          seenConflicts.add(mKey);
          activeConflicts++;
          if (!matched && desc && !flaggedItems.includes(desc)) flaggedItems.push(desc);
        }
      }
    }
    flagSuspiciousCategoriesInTables();
    refreshOcrAlertBadges();
    // Auto-open any visible editor table that has flagged cells so the user immediately sees the red dots.
    for (const sec of panel.querySelectorAll('details[data-editor]')) {
      if (sec.hidden) continue;
      const hasFlagged = Array.from(sec.querySelectorAll('.ocr-cell-flagged')).some(el => !el.hidden && !el.closest('[hidden]'));
      if (hasFlagged) sec.open = true;
    }
    return { activeConflicts, flaggedItems };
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
          const settings = { ...BIOcrReview.settings(), actualOnly: true, hasStoreTarget: Number.isFinite(rosterStoreTarget) };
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
      const loanWarning = applyScannedResults(imported.results);
      diagnostics.onclick = () => BIOcrReview.downloadDiagnostics(imported.batch, { selected: batch.length, read });
      diagnostics.hidden = false;
      reviewLastScan.onclick = () => BIOcrReview.open(staged, results => {
        applyScannedResults(results);
        clearOcrFlags();
        flagSuspiciousCategoriesInTables();
        refreshOcrAlertBadges();
        if (results.length) document.dispatchEvent(new Event('bi:scan-complete'));
      }, capture().people, { selected: batch.length, read });
      reviewLastScan.hidden = staged.length === 0;
      const ignoredConflictKeys = new Set(['completion', 'projected', 'shopProjected', 'bill', 'attachment']);
      const hasRosterCatTarget = rosterCategories.some(c =>
        Number.isFinite(c.shopTarget) || Number.isFinite(c.personalTarget) ||
        (c.byPerson && Object.values(c.byPerson).some(Number.isFinite)));
      if (Number.isFinite(rosterStoreTarget) || hasRosterCatTarget) {
        ignoredConflictKeys.add('target');
        ignoredConflictKeys.add('shopTarget');
      }
      const { activeConflicts, flaggedItems } = applyOcrFlags(imported.batch, ignoredConflictKeys);
      const flaggedVisible = Array.from(panel.querySelectorAll('.ocr-cell-flagged')).filter(el => !el.hidden && !el.closest('[hidden]')).length;
      const issues = [...failures, ...warnings, ...(loanWarning ? [loanWarning] : [])];
      if (activeConflicts) {
        const preview = flaggedItems.slice(0, 2).join('; ');
        issues.push(`${activeConflicts} ô mâu thuẫn cần kiểm tra${preview ? ` (${preview}${flaggedItems.length > 2 ? '…' : ''})` : ''}`);
      } else if (flaggedVisible) {
        issues.push(`Đã đánh dấu chấm đỏ ${flaggedVisible} ô cần kiểm tra`);
      }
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
  const byShopCompletion = (a, b) => rank(b?.projected) - rank(a?.projected) || 0;

  function employeeReports(snapshot, people) {
    const labels = snapshot.manualCategoryNames || categoryNames(snapshot);
    const details = new Map(snapshot.detail.filter(row => row.basis === 'monthly')
      .map(row => [`${String(row.id || '').toLowerCase()}:${normalizeName(row.name)}`, row]));
    const shops = new Map((snapshot.monthlyCategories || []).map(row => [normalizeName(row.name), row]));
    const catByKey = rosterCategoryLookup();
    const values = row => [row?.target, row?.actual, pct(row?.projected)];
    const detailValues = (personId, label) => {
      const key = normalizeName(label);
      const row = personId ? details.get(`${String(personId).toLowerCase()}:${key}`) : null;
      if (row) return values(row);
      const cat = catByKey.get(key);
      const fallbackTarget = personId ? resolveCategoryPersonalTarget(cat, personId) : null;
      return [fallbackTarget, null, null];
    };
    const remainingLabel = (target, actual) => Number.isFinite(target) && Number.isFinite(actual)
      ? (target > 0 && actual >= target ? 'Đạt' : roundAmount(target - actual))
      : null;
    const nameOf = person => [person.id, person.name].filter(Boolean).join(' - ');
    const achievedCountFor = personId => labels.filter(label => {
      const [, , proj] = detailValues(personId, label);
      return Number.isFinite(proj) && proj >= 1;
    }).length;
    // Personal KPI: rank by Doanh thu QĐ descending
    const peopleByRevenue = [...people].sort((a, b) =>
      rank(b.revenue) - rank(a.revenue)
      || achievedCountFor(b.id) - achievedCountFor(a.id)
      || String(a.name || '').localeCompare(String(b.name || ''), 'vi'),
    );
    const cards = peopleByRevenue.map((person, cardIndex) => {
      const catEntries = labels.map((label, origIdx) => {
        const [target, actual, projected] = detailValues(person.id, label);
        return { label, origIdx, target, actual, remaining: remainingLabel(target, actual), projected };
      });
      catEntries.sort((a, b) =>
        rank(b.projected) - rank(a.projected)
        || rank(divide(b.actual, b.target)) - rank(divide(a.actual, a.target))
        || a.origIdx - b.origIdx,
      );
      const achievedCount = catEntries.filter(item => Number.isFinite(item.projected) && item.projected >= 1).length;
      const achievedGood = labels.length ? achievedCount / labels.length >= 0.5 : (Number.isFinite(person.projected) ? person.projected >= 100 : true);
      const catBlock = labels.length
        ? Object.assign(
            section('Thi đua ngành hàng', ['Ngành hàng', 'Target', 'Lũy kế', 'Còn lại', '% dự kiến'],
              catEntries.map(item => [item.label, item.target, item.actual, item.remaining, item.projected]), [4]),
            { badge: { text: `Đạt ${achievedCount}/${labels.length} NH`, good: achievedCount / labels.length >= 0.5 } },
          )
        : null;
      return {
        rank: cardIndex + 1,
        achievedGood,
        blocks: [
          section(nameOf(person), ['Target QĐ', 'Lũy kế QĐ', '% HT Target', 'DT trả chậm', 'Tỉ trọng trả chậm'],
            [[person.target, person.revenue, pct(person.projected), person.deferred, pct(person.installmentRate)]], [2, 4]),
          ...(catBlock ? [catBlock] : []),
          ...(person.note ? [section('Nhận xét của QL', ['Nội dung'], [[person.note]])] : []),
        ],
      };
    });
    // Matrix: rank employees left-to-right by achieved NH count descending, tie-breaking by Doanh thu QĐ descending
    const peopleByAchieved = [...people].sort((a, b) =>
      achievedCountFor(b.id) - achievedCountFor(a.id)
      || rank(b.revenue) - rank(a.revenue)
      || String(a.name || '').localeCompare(String(b.name || ''), 'vi'),
    );
    const includeShop = Array.from(shops.values()).some(row => Number.isFinite(row.actual) || Number.isFinite(row.target));
    const orderedLabels = [...labels].sort((a, b) => byShopCompletion(shops.get(normalizeName(a)), shops.get(normalizeName(b))));
    const headingStats = peopleByAchieved.map((person, index) => {
      const achieved = achievedCountFor(person.id);
      const total = orderedLabels.length;
      const ratio = total > 0 ? achieved / total : null;
      return { title: nameOf(person), rank: index + 1, achieved, total, ratio, good: ratio !== null ? ratio >= 0.5 : true, isShop: false };
    });
    if (includeShop) {
      const shopAchieved = orderedLabels.filter(label => {
        const row = shops.get(normalizeName(label));
        return Number.isFinite(row?.projected) && row.projected >= 100;
      }).length;
      const total = orderedLabels.length;
      const ratio = total > 0 ? shopAchieved / total : null;
      headingStats.push({ title: 'TỔNG SIÊU THỊ', rank: null, achieved: shopAchieved, total, ratio, good: ratio !== null ? ratio >= 0.5 : true, isShop: true });
    }
    const headings = headingStats.map(item => item.title);
    const headers = ['STT', 'Ngành hàng', ...headings.flatMap(() => ['Target', 'Lũy kế', '% dự kiến'])];
    const matrix = section('Theo dõi thi đua ngành hàng', headers, orderedLabels.map((label, index) => {
      const key = normalizeName(label);
      const metrics = peopleByAchieved.flatMap(person => detailValues(person.id, label));
      if (includeShop) metrics.push(...values(shops.get(key)));
      return [index + 1, label, ...metrics];
    }), headings.map((_, index) => 4 + index * 3));
    return [
      { name: 'KPI cá nhân', layout: 'personal', cards },
      { name: 'Thi đua ngành hàng', layout: 'matrix', headings, headingStats, blocks: [matrix] },
    ];
  }

  function buildReport(snapshot, date) {
    const allCompetitionRows = snapshot.detail;
    const hidden = new Set(snapshot.hiddenCategories || []);
    snapshot = { ...snapshot };
    for (const list of categoryLists) {
      snapshot[list] = (snapshot[list] || []).filter(row => !hidden.has(normalizeName(row.name)));
    }
    if (rosterEnabled) {
      const allowedIds = new Set(roster.map(person => person.id.toLowerCase()));
      const rosterNames = rosterCategories.map(item => item.name);
      const permitted = new Set(rosterNames.map(normalizeName));
      const resolveRoster = name => matchCategoryName(name, rosterNames);
      snapshot.manualCategoryNames = rosterCategories.filter(item => !hidden.has(normalizeName(item.name))).map(item => item.name);
      const existing = new Map(snapshot.people.map(person => [person.id.toLowerCase(), person]));
      const catByKey = rosterCategoryLookup();
      const ctx = { storeActual: snapshot.store?.actual, storeForecast: snapshot.store?.forecast, rtActual: snapshot.realtime?.actual, rtForecast: snapshot.realtime?.forecast };
      snapshot.people = roster.map(person => {
        const scanned = existing.get(person.id.toLowerCase());
        const target = scanned?.target ?? person.target ?? null;
        const revenue = scanned?.revenue ?? null;
        const projected = calcActualPercent(revenue, target) ?? scanned?.projected ?? null;
        return { ...scanned, id: person.id, name: person.name, target, projected };
      });
      snapshot.detail = snapshot.detail
        .map(row => {
          const resolvedName = resolveRoster(row.name);
          const cat = catByKey.get(normalizeName(resolvedName));
          const target = row.target ?? resolveCategoryPersonalTarget(cat, row.id) ?? null;
          const completion = calcActualPercent(row.actual, target) ?? row.completion ?? null;
          const rowMode = row.basis === 'daily' || snapshot.chosen === 'realtime' ? 'realtime' : 'store';
          const projected = calcProjectedPercent(row.actual, target, rowMode, date, snapshot.realtime?.time, ctx) ?? row.projected ?? null;
          return { ...row, name: resolvedName, target, completion, projected };
        })
        .filter(row => allowedIds.has(row.id.toLowerCase()) && permitted.has(normalizeName(row.name)));
      for (const list of ['categories','monthlyCategories']) {
        snapshot[list] = snapshot[list]
          .map(row => {
            const resolvedName = resolveRoster(row.name);
            const cat = catByKey.get(normalizeName(resolvedName));
            if (list !== 'monthlyCategories') return { ...row, name: resolvedName };
            const target = row.target ?? cat?.shopTarget ?? null;
            const projected = calcProjectedPercent(row.actual, target, 'store', date, undefined, ctx) ?? row.projected ?? null;
            return { ...row, name: resolvedName, target, projected };
          })
          .filter(row => permitted.has(normalizeName(row.name)));
      }
    }
    const type = snapshot.chosen;
    const people = snapshot.people.filter(person => isStaff(person.id));
    if (type === 'store' || type === 'realtime' || !rosterEnabled) people.sort((a, b) => rank(b.revenue) - rank(a.revenue) || a.name.localeCompare(b.name, 'vi'));
    const allocation = targetAllocation(type === 'realtime' ? realtimeMonthlyTarget(snapshot) : snapshot.store.target, snapshot.goals, date);
    const names = new Map(people.map(person => [person.id, person.name]));
    if (type === 'people') return employeeReports(snapshot, people);
    if (type === 'realtime') {
      const totals = snapshot.realtime;
      const rawTarget = totals.target ?? allocation?.amount ?? totals.sourceTarget;
      const target = Number.isFinite(rawTarget) ? Math.round(rawTarget) : null;
      const revenue = totals.actual;
      const rFactor = realtimeLinearFactor(totals.time);
      const forecast = totals.forecast ?? (Number.isFinite(revenue) && Number.isFinite(rFactor) ? roundAmount(revenue * rFactor) : null);
      const dayRate = divide(revenue, target) ?? (target == null ? pct(totals.completion) : null);
      const time = totals.time?.replace(/^(\d{2}):(\d{2})$/, "$1h$2'");
      const daily = snapshot.detail.filter(row => row.basis === 'daily' && isStaff(row.id));
      const realtimeCats = snapshot.categories
        .filter(row => row.target != null || row.actual != null || row.rate != null)
        .sort((a, b) => rank(b.rate) - rank(a.rate) || rank(b.actual) - rank(a.actual) || String(a.name || '').localeCompare(String(b.name || ''), 'vi'));
      const achievedRealtimeCats = realtimeCats.filter(row => Number.isFinite(row.rate) && row.rate >= 100).length;
      const blocks = [
        section('Doanh thu realtime', [time ? `Doanh thu tại ${time}` : 'Doanh thu realtime', 'Target ngày', '% HT Target ngày', 'Doanh thu dự kiến', 'DT QĐ khoản vay', 'SSG hôm nay', 'Tỷ trọng trả chậm'],
          [[roundAmount(revenue), roundAmount(target), dayRate,
            forecast, roundAmount(totals.loan), pct(totals.ssg), pct(totals.installment)]], [2, 5, 6]),
        Object.assign(
          section('Doanh thu nhân viên trong ngày', ['STT', 'User', 'Họ tên', 'Doanh thu QĐ', 'DT Trả góp QĐ', 'Tỉ trọng trả góp'],
            people.map((person, index) => [index + 1, person.id, person.name, person.revenue, person.deferred, pct(person.installmentRate)]), [5]),
          { realtimePeople: true },
        ),
        Object.assign(
          section('Doanh thu ngành hàng realtime', ['STT', 'Ngành hàng', 'Target ngày', 'Thực hiện', '% HT ngày'],
            realtimeCats.map((row, index) => [index + 1, row.name, row.target, row.actual, pct(row.rate)]), [4]),
          {
            realtimeCats: true,
            ...(realtimeCats.length ? {
              badge: {
                text: `Đạt ${achievedRealtimeCats}/${realtimeCats.length} NH`,
                good: achievedRealtimeCats / realtimeCats.length >= 0.5,
              },
            } : {}),
          },
        ),
      ];
      if (daily.length) blocks.push(section('Ngành hàng từng nhân viên theo ngày',
        ['User', 'Nhân viên', 'Ngành hàng', 'Target ngày', 'Thực hiện', '% HT ngày', '% dự kiến'],
        daily.map(row => [row.id, names.get(row.id), row.name, row.target, row.actual, pct(row.completion), pct(row.projected)]), [5, 6]));
      return [{ name: titles.realtime, blocks, revenueSummary: 'realtime', realtimeTime: time || '' }];
    }
    const v = snapshot.store;
    const goal = snapshot.goals;
    const storeTarget = v.target ?? rosterStoreTarget;
    const mFactor = monthlyProjectionFactor(date);
    const storeForecast = v.forecast ?? (Number.isFinite(v.actual) && Number.isFinite(mFactor) ? roundAmount(v.actual * mFactor) : null);
    const storeForecastRate = divide(storeForecast, storeTarget) ?? pct(v.forecastRate);
    const monthlyCategories = [...snapshot.monthlyCategories].sort(byShopCompletion);
    const trackedCategories = new Set((rosterCategories.length ? rosterCategories.map(item => item.name) : categoryNames(snapshot)).map(normalizeName));
    const achievedByEmployee = new Map();
    const competitionRows = rosterEnabled ? snapshot.detail : allCompetitionRows;
    for (const row of competitionRows) {
      const key = normalizeName(row.name);
      if (!row.id || row.basis !== 'monthly' || !trackedCategories.has(key) || rank(row.projected) < 100) continue;
      const id = row.id.toLowerCase();
      if (!achievedByEmployee.has(id)) achievedByEmployee.set(id, new Set());
      achievedByEmployee.get(id).add(key);
    }
    const achievedMonthlyCats = monthlyCategories.filter(row => Number.isFinite(row.projected) && row.projected >= 100).length;
    const blocks = [
      section('Doanh thu lũy kế', ['Doanh thu QĐ', 'DT QĐ khoản vay', 'Target tháng', 'Doanh thu dự kiến', '% HT dự kiến'],
        [[v.actual, v.loan, storeTarget, storeForecast, storeForecastRate]], [4]),
      section('Hiệu quả kinh doanh', ['SSG lũy kế', 'Tỷ trọng trả chậm'], [[pct(v.ssg), pct(v.installment)]], [0, 1]),
      section('Doanh thu nhân viên siêu thị', ['STT', 'User', 'Họ tên', 'Target cá nhân', 'Doanh thu QĐ', 'Còn lại', 'DT trả chậm', 'Tỷ trọng trả chậm', 'Thi đua NH'],
        people.map((person, index) => {
          const achieved = achievedByEmployee.get(person.id?.toLowerCase())?.size ?? 0;
          const remaining = Number.isFinite(person.target) && Number.isFinite(person.revenue)
            ? (person.target > 0 && person.revenue >= person.target ? 'Đạt' : roundAmount(person.target - person.revenue))
            : null;
          return [index + 1, person.id, person.name, person.target, person.revenue, remaining, person.deferred, pct(person.installmentRate),
            trackedCategories.size ? `${achieved} / ${trackedCategories.size}` : null];
        }), [7]),
      Object.assign(
        section('Ngành hàng siêu thị lũy kế', ['STT', 'Ngành hàng', 'Target tháng', 'Lũy kế', 'Còn lại', '% HT', '% dự kiến'],
          monthlyCategories.map((row, index) => {
            const remaining = Number.isFinite(row.target) && Number.isFinite(row.actual)
              ? (row.target > 0 && row.actual >= row.target ? 'Đạt' : roundAmount(row.target - row.actual))
              : null;
            return [index + 1, row.name, row.target, row.actual, remaining, divide(row.actual, row.target), pct(row.projected)];
          }), [5, 6]),
        monthlyCategories.length ? {
          badge: {
            text: `Đạt ${achievedMonthlyCats}/${monthlyCategories.length} NH`,
            good: achievedMonthlyCats / monthlyCategories.length >= 0.5,
          },
        } : {},
      ),
    ];
    if (goal.showDay) {
      const rawAmount = parseReportNumber(goal.dayGoal) ?? allocation?.amount;
      const amount = Number.isFinite(rawAmount) ? Math.round(rawAmount) : null;
      blocks.push(Object.assign(
        section('Mục tiêu ngày', ['Doanh thu', 'Doanh thu trả chậm'], [[amount, '35% doanh thu thực']]),
        { accent: 'dayGoal' },
      ));
      if (goal.showDayCategories) {
        const [year, month] = date.split('-').map(Number);
        const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
        const categoryGoals = monthlyCategories.filter(row => Number.isFinite(row.target));
        if (categoryGoals.length) blocks.push(section('Mục tiêu ngày theo ngành hàng', ['STT', 'Ngành hàng', 'Target NH/ngày'],
          categoryGoals.map((row, index) => [index + 1, row.name, roundAmount(row.target / daysInMonth)])));
      }
    }
    const weekGoalText = String(goal.weekGoal || '').trim();
    const weekDailyText = String(goal.weekDaily || '').trim();
    const weekActionText = String(goal.weekAction || '').trim();
    if (goal.showWeek && (weekGoalText || weekDailyText || weekActionText)) {
      const start = parseReportDate(goal.weekStart);
      if (!start) throw new Error('Nhập ngày bắt đầu tuần hợp lệ.');
      const end = new Date(start + 'T00:00:00Z');
      end.setUTCDate(end.getUTCDate() + 6);
      const weekHeaders = [];
      const weekValues = [];
      if (weekGoalText) { weekHeaders.push('Mục tiêu doanh thu tuần'); weekValues.push(weekGoalText); }
      if (weekDailyText) { weekHeaders.push('Doanh thu bình quân/ngày'); weekValues.push(weekDailyText); }
      if (!weekHeaders.length) { weekHeaders.push('Hành động tuần'); weekValues.push(weekActionText); }
      blocks.push(Object.assign(
        section(`Mục tiêu tuần · ${displayDate(start)} – ${displayDate(end.toISOString().slice(0, 10))}`,
          weekHeaders, [weekValues]),
        { accent: 'weekGoal', ...(weekActionText && (weekGoalText || weekDailyText) ? { actionText: weekActionText } : {}) },
      ));
    }
    return [{ name: titles.store, blocks, revenueSummary: 'store' }];
  }

  function createExcel(snapshot, name, date) {
    const payload = { title: titles[snapshot.chosen], shop: name, period: '', date, sheets: buildReport(snapshot, date) };
    return globalThis.BIWeb ? BIWeb.exportDashboard(payload) : postReport('/api/export-dashboard', payload).then(response => response.blob());
  }
  function createDailySummaryExcel(payload) {
    return globalThis.BIWeb ? BIWeb.exportDailySummary(payload) : postReport('/api/export-daily-summary', payload).then(response => response.blob());
  }
  panel.querySelector('[data-monthly-summary]')?.addEventListener('click', async event => {
    const btn = event.currentTarget;
    const output = panel.querySelector('[data-overview-status]');
    btn.disabled = true;
    output.textContent = 'Đang tổng hợp dữ liệu tháng và tạo file Excel…';
    try {
      const dateIso = readReportDate() || todayLocalIso();
      const d = new Date(dateIso + 'T00:00:00Z');
      d.setUTCDate(d.getUTCDate() - 1);
      const ym = d.toISOString().slice(0, 7);
      const info = await BIReportSession.exportMonthlySummary(ym);
      const count = typeof info === 'number' ? info : info.count;
      const dates = typeof info === 'object' && info?.salesDates?.length ? `: ${info.salesDates.join(', ')}` : '';
      output.textContent = `Đã tạo file Excel tổng hợp tháng ${ym.slice(5, 7)}/${ym.slice(0, 4)} (${count} ngày bán${dates}).`;
    } catch (error) {
      output.textContent = error.message || 'Không tạo được file Excel tổng hợp tháng.';
    } finally {
      btn.disabled = false;
    }
  });
  function downloadBlob(blob, name) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name.replace(/[<>:"/\\|?*]/g, '-');
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  }

  const revenueSummaryHeight = 321;
  const realtimeHeroHeight = 336;

  function drawRealtimeHero(context, left, top, width, blocks) {
    const [summary] = blocks;
    const [values] = summary.rows;
    const [actual, target, rate, forecast, loan, ssg, installment] = values;
    const hero = 248, height = realtimeHeroHeight;
    const fmtNum = v => Number.isFinite(v) ? formatInputNumber(roundAmount(v)) : '—';
    const fmtPct = v => Number.isFinite(v) ? formatInputNumber(Number((v * 100).toFixed(1))) + '%' : '—';
    const paint = (color, x, y, w, h) => { context.fillStyle = color; context.fillRect(x, y, w, h); };
    function roundPath(x, y, w, h, radius) {
      context.beginPath();
      context.roundRect(x, y, w, h, radius);
    }
    function text(value, x, y, size, color, weight = 600, limit) {
      context.fillStyle = color;
      context.font = `${weight} ${size}px Segoe UI, sans-serif`;
      context.textBaseline = 'top';
      if (limit) context.fillText(value, x, y, limit);
      else context.fillText(value, x, y);
      return Math.min(context.measureText(value).width, limit ?? Infinity);
    }

    context.save();
    roundPath(left, top, width, height, 18);
    context.clip();
    paint('#fff', left, top, width, height);

    // Theme 2: Xanh BI - Vàng gradient hero
    const shade = context.createLinearGradient(left, top, left + width, top + hero);
    shade.addColorStop(0, '#08347a');
    shade.addColorStop(1, '#1558b3');
    paint(shade, left, top, width, hero);
    paint('#ffcf36', left, top, 8, hero);

    // Left column: Kicker + giant Doanh thu QĐ + gap pill
    const col1X = left + 38;
    const col2X = left + width * 0.44;
    const col3X = left + width - 278;

    text('DOANH THU QĐ HÔM NAY', col1X, top + 28, 15, '#cfe4ff', 700);
    const actualStr = fmtNum(actual);
    const numW = text(actualStr, col1X, top + 58, 72, '#ffffff', 800, col2X - col1X - 135);
    if (actualStr !== '—') text('triệu đồng', col1X + numW + 12, top + 102, 20, '#cde2ff', 600);

    // Gap / Exceeded pill
    if (Number.isFinite(actual) && Number.isFinite(target) && target > 0) {
      const diff = roundAmount(target - actual);
      const achieved = diff <= 0;
      const gapText = achieved
        ? (diff < 0 ? `✓ Đã vượt Target ngày (+${formatInputNumber(Math.abs(diff))} triệu)` : '✓ Đã đạt 100% Target ngày')
        : `⚡ Còn thiếu ${formatInputNumber(diff)} triệu để chạm Target ngày`;
      context.save();
      context.font = '700 15px Segoe UI, sans-serif';
      const tw = Math.min(context.measureText(gapText).width, col2X - col1X - 54);
      const pw = tw + 28;
      const ph = 34;
      const py = top + 180;
      roundPath(col1X, py, pw, ph, 17);
      context.fillStyle = achieved ? 'rgba(74, 222, 128, 0.20)' : 'rgba(255, 211, 105, 0.18)';
      context.fill();
      context.strokeStyle = achieved ? 'rgba(74, 222, 128, 0.58)' : 'rgba(255, 211, 105, 0.55)';
      context.lineWidth = 1.2;
      context.stroke();
      context.fillStyle = achieved ? '#9bf7be' : '#ffe28a';
      context.textBaseline = 'middle';
      context.fillText(gapText, col1X + 14, py + ph / 2, pw - 28);
      context.restore();
    }

    // Middle column: 2 glass cards (Target ngày + Doanh thu dự kiến cuối ngày)
    paint('rgba(255, 255, 255, 0.18)', col2X - 24, top + 28, 1, hero - 56);
    const midW = col3X - col2X - 24;
    const drawGlassCard = (bx, by, bw, bh, label, val, chipText, chipTier) => {
      context.save();
      roundPath(bx, by, bw, bh, 12);
      context.fillStyle = 'rgba(255, 255, 255, 0.10)';
      context.fill();
      context.strokeStyle = 'rgba(255, 255, 255, 0.20)';
      context.lineWidth = 1;
      context.stroke();
      text(label, bx + 16, by + 12, 14, '#cde2ff', 600, bw - 32);
      const vStr = fmtNum(val);
      const limitW = chipText ? bw - 148 : bw - 82;
      const vw = text(vStr, bx + 16, by + 36, 33, '#ffffff', 800, limitW);
      if (vStr !== '—') text('triệu', bx + 16 + vw + 8, by + 51, 15, '#cde2ff', 600);
      if (chipText) {
        context.font = '800 14px Segoe UI, sans-serif';
        const cw = context.measureText(chipText).width + 20;
        const ch = 26;
        const cx = bx + bw - cw - 14;
        const cy = by + 43;
        roundPath(cx, cy, cw, ch, 13);
        context.fillStyle = chipTier === 'green' ? 'rgba(74, 222, 128, 0.22)' : chipTier === 'amber' ? 'rgba(251, 191, 36, 0.22)' : 'rgba(251, 113, 133, 0.24)';
        context.fill();
        context.strokeStyle = chipTier === 'green' ? 'rgba(74, 222, 128, 0.55)' : chipTier === 'amber' ? 'rgba(251, 191, 36, 0.58)' : 'rgba(251, 113, 133, 0.58)';
        context.lineWidth = 1;
        context.stroke();
        context.fillStyle = chipTier === 'green' ? '#8bf5b7' : chipTier === 'amber' ? '#fde68a' : '#fecdd3';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(chipText, cx + cw / 2, cy + ch / 2);
      }
      context.restore();
    };
    const forecastRatio = Number.isFinite(forecast) && Number.isFinite(target) && target > 0 ? forecast / target : null;
    const forecastChip = Number.isFinite(forecastRatio) ? fmtPct(forecastRatio) : '';
    const forecastTier = forecastRatio >= 1 ? 'green' : forecastRatio >= 0.8 ? 'amber' : 'red';
    drawGlassCard(col2X, top + 28, midW, 88, 'Target ngày', target, '', '');
    drawGlassCard(col2X, top + 132, midW, 88, 'Doanh thu dự kiến cuối ngày', forecast, forecastChip, forecastTier);

    // Right column: Donut chart box for % HT ngày
    const boxW = 246, boxH = 192, boxY = top + 28;
    context.save();
    roundPath(col3X, boxY, boxW, boxH, 16);
    context.fillStyle = 'rgba(255, 255, 255, 0.10)';
    context.fill();
    context.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    context.lineWidth = 1;
    context.stroke();

    const cx = col3X + boxW / 2;
    const cy = boxY + 84;
    const radius = 58;
    const ringW = 13;
    context.beginPath();
    context.arc(cx, cy, radius, 0, Math.PI * 2);
    context.strokeStyle = 'rgba(255, 255, 255, 0.17)';
    context.lineWidth = ringW;
    context.stroke();

    const ringColor = !Number.isFinite(rate) ? '#cfe4ff'
      : rate >= 1 ? '#4ade80' : rate >= 0.8 ? '#fbbf24' : '#ff8a95';
    if (Number.isFinite(rate) && rate > 0) {
      context.beginPath();
      context.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + Math.min(1, rate) * Math.PI * 2);
      context.strokeStyle = ringColor;
      context.lineWidth = ringW;
      context.lineCap = 'round';
      context.stroke();
    }
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = ringColor;
    context.font = '800 28px Segoe UI, sans-serif';
    context.fillText(fmtPct(rate), cx, cy - 8, radius * 1.7);
    context.fillStyle = '#d6e7ff';
    context.font = '700 11.5px Segoe UI, sans-serif';
    context.fillText('% HT NGÀY', cx, cy + 18, radius * 1.7);
    context.fillStyle = '#d0e4ff';
    context.font = '600 13.5px Segoe UI, sans-serif';
    const cap = `${fmtNum(actual)} / ${fmtNum(target)} triệu`;
    context.fillText(cap, cx, boxY + boxH - 18, boxW - 20);
    context.restore();

    // Bottom 3 sub-metrics strip
    const subItems = [
      ['DT QĐ khoản vay', Number.isFinite(loan) ? `${fmtNum(loan)} tr` : '—', '#122849'],
      ['SSG hôm nay', Number.isFinite(ssg) ? `${ssg > 0 ? '+' : ''}${fmtPct(ssg)}` : '—', !Number.isFinite(ssg) ? '#122849' : ssg > 0 ? '#08783f' : ssg < 0 ? '#bd2130' : '#122849'],
      ['Tỷ trọng trả chậm', fmtPct(installment), !Number.isFinite(installment) ? '#122849' : installment >= 0.5 ? '#08783f' : '#122849'],
    ];
    const subW = width / 3;
    subItems.forEach(([label, val, color], idx) => {
      const sx = left + idx * subW;
      if (idx) paint('#dde7f2', sx, top + hero + 16, 1, height - hero - 32);
      context.save();
      context.textBaseline = 'middle';
      context.fillStyle = '#526985';
      context.font = '700 15px Segoe UI, sans-serif';
      context.fillText(label, sx + 28, top + hero + (height - hero) / 2, subW * 0.52);
      context.textAlign = 'right';
      context.fillStyle = color;
      context.font = '800 24px Segoe UI, sans-serif';
      context.fillText(val, sx + subW - 28, top + hero + (height - hero) / 2, subW * 0.44);
      context.restore();
    });

    context.restore();
    roundPath(left + 0.75, top + 0.75, width - 1.5, height - 1.5, 18);
    context.strokeStyle = '#c4d5e8';
    context.lineWidth = 1.5;
    context.stroke();
  }

  function drawRevenueSummary(context, left, top, width, kind, blocks) {
    const realtime = kind === 'realtime';
    const [summary, efficiency] = blocks;
    const [values] = summary.rows;
    const [actual, first, second, forecast, fifth, sixth, seventh] = values;
    const target = realtime ? first : second;
    const rate = realtime ? second : fifth;
    const notes = realtime ? [
      ['DT QĐ khoản vay', fifth, 'money'], ['SSG hôm nay', sixth, 'trend'], ['Tỷ trọng trả chậm', seventh, 'percent'],
    ] : [
      ['DT QĐ khoản vay', first, 'money'], ['SSG lũy kế', efficiency.rows[0][0], 'trend'], ['Tỷ trọng trả chậm', efficiency.rows[0][1], 'percent'],
    ];
    const hero = 230, height = revenueSummaryHeight;
    const primary = left + 42, middle = left + width * 0.42;
    const progress = left + width - 318;
    const ink = '#d5e5fc';
    const paint = (color, x, y, w, h) => { context.fillStyle = color; context.fillRect(x, y, w, h); };
    function roundPath(x, y, w, h, radius) {
      context.beginPath();
      context.roundRect(x, y, w, h, radius);
    }
    function text(value, x, y, size, color, weight = 600, limit) {
      context.fillStyle = color;
      context.font = `${weight} ${size}px Segoe UI, sans-serif`;
      context.textBaseline = 'top';
      if (limit) context.fillText(value, x, y, limit);
      else context.fillText(value, x, y);
      return Math.min(context.measureText(value).width, limit ?? Infinity);
    }
    function money(value, x, y, size, unit, limit) {
      const amount = formatInputNumber(roundAmount(value));
      const amountWidth = text(amount || '—', x, y, size, '#fff', 700, limit);
      if (amount) text(unit, x + amountWidth + 10, y + size * 0.53, size > 40 ? 20 : 16, ink);
    }
    const percent = value => Number.isFinite(value) ? formatInputNumber(roundAmount(value * 100)) + '%' : '—';

    context.save();
    roundPath(left, top, width, height, 18);
    context.clip();
    paint('#fff', left, top, width, height);
    const shade = context.createLinearGradient(left, top, left + width, top + hero);
    shade.addColorStop(0, realtime ? '#092753' : '#102748');
    shade.addColorStop(1, realtime ? '#104580' : '#19417a');
    paint(shade, left, top, width, hero);
    paint(realtime ? '#57ddcf' : '#8caefc', left, top, 7, hero);
    text(summary.title, primary, top + 31, 32, '#fff', 700);
    text(realtime && summary.headers[0] !== summary.title ? summary.headers[0] : 'Doanh thu quy đổi', primary, top + 83, 16, ink);
    money(actual, primary, top + 110, 74, 'triệu đồng', middle - primary - 116);

    paint('#52729b', middle, top + 41, 1, 146);
    text(realtime ? 'Target ngày' : 'Target tháng', middle + 27, top + 51, 16, ink);
    money(target, middle + 27, top + 73, 31, 'triệu', progress - middle - 98);
    text('Doanh thu dự kiến', middle + 27, top + 125, 16, ink);
    money(forecast, middle + 27, top + 147, 31, 'triệu', progress - middle - 98);

    roundPath(progress, top + 42, 281, 142, 14);
    context.fillStyle = '#ffffff12';
    context.fill();
    context.strokeStyle = '#6b8bb0';
    context.lineWidth = 1;
    context.stroke();
    text(realtime ? '% HT Target ngày' : '% hoàn thành dự kiến', progress + 22, top + 64, 16, ink);
    const progressColor = !Number.isFinite(rate) ? ink : rate >= 1 ? '#81f1c1' : '#ffb9bf';
    text(percent(rate), progress + 22, top + 91, 46, progressColor, 700, 236);
    roundPath(progress + 22, top + 157, 237, 7, 3.5);
    context.fillStyle = '#597ca5';
    context.fill();
    if (rate > 0) {
      roundPath(progress + 22, top + 157, 237 * Math.min(1, rate), 7, 3.5);
      context.fillStyle = progressColor;
      context.fill();
    }

    const columnWidth = (width - 70) / notes.length;
    notes.forEach(([label, value, unit], index) => {
      const x = left + 36 + index * columnWidth;
      if (index) paint('#dce6f3', x - 15, top + hero + 18, 1, 55);
      text(label, x, top + hero + 20, 16, '#4b6383');
      const amount = formatInputNumber(roundAmount(value));
      const name = unit === 'money' ? amount ? `${amount} triệu` : '—' : `${unit === 'trend' && value > 0 ? '+' : ''}${percent(value)}`;
      const color = unit !== 'trend' ? '#172f54' : value < 0 ? '#a23648' : value > 0 ? '#06704b' : '#172f54';
      text(name, x, top + hero + 45, 24, color, 700, columnWidth - 30);
    });
    context.restore();
    roundPath(left + 0.5, top + 0.5, width - 1, height - 1, 18);
    context.strokeStyle = '#cfdced';
    context.lineWidth = 1;
    context.stroke();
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
    const write = (value, x, top, color, size, bold = false, limit) => commands.push(() => {
      context.fillStyle = color;
      context.font = `${bold ? 700 : 400} ${size}px Segoe UI, sans-serif`;
      context.textBaseline = 'top';
      if (limit) context.fillText(value, x, top, limit);
      else context.fillText(value, x, top);
    });
    function wrap(value, limit, size, bold = false) {
      context.font = `${bold ? 700 : 400} ${size}px Segoe UI, sans-serif`;
      return String(value).split('\n').flatMap(paragraph => {
        const pieces = [''];
        for (const char of paragraph) {
          const last = pieces.length - 1;
          if (pieces[last] && context.measureText(pieces[last] + char).width > limit) {
            if (personal && char === ' ') {
              pieces.push('');
              continue;
            }
            const space = personal ? pieces[last].trimEnd().lastIndexOf(' ') : -1;
            if (space > 0 && !pieces[last].endsWith(' ')) {
              pieces.push(pieces[last].slice(space + 1));
              pieces[last] = pieces[last].slice(0, space);
            } else pieces.push('');
          }
          pieces[pieces.length - 1] += char;
        }
        return pieces;
      });
    }
    if (report.revenueSummary === 'realtime') {
      write(store, margin, 22, '#0d274d', 24, true, width - 380);
      const dateStr = displayDate(date);
      const pillText = report.realtimeTime ? `REALTIME · ${report.realtimeTime}` : 'REALTIME';
      commands.push(() => {
        context.save();
        context.font = '700 17px Segoe UI, sans-serif';
        context.fillStyle = '#466080';
        context.textAlign = 'right';
        context.textBaseline = 'middle';
        context.fillText(dateStr, width - margin, 36);
        const dateW = context.measureText(dateStr).width;
        context.font = '800 14px Segoe UI, sans-serif';
        const pillTextW = context.measureText(pillText).width;
        const pw = pillTextW + 38;
        const ph = 30;
        const px = width - margin - dateW - 14 - pw;
        const py = 21;
        context.beginPath();
        context.roundRect(px, py, pw, ph, 15);
        context.fillStyle = '#fdebec';
        context.fill();
        context.strokeStyle = '#f4aeb5';
        context.lineWidth = 1.5;
        context.stroke();
        context.beginPath();
        context.arc(px + 15, py + ph / 2, 4.5, 0, Math.PI * 2);
        context.fillStyle = '#e11d48';
        context.fill();
        context.fillStyle = '#bd2130';
        context.textAlign = 'left';
        context.fillText(pillText, px + 26, py + ph / 2);
        context.restore();
      });
      y = 70;
    } else if (report.revenueSummary) {
      write(store, margin, 25, '#122749', 23, true, width - 200);
      write(displayDate(date), width - 143, 28, '#4b6383', 17, true);
      y = 73;
    } else if (matrix) {
      commands.push(() => {
        const grad = context.createLinearGradient(0, 0, width, 96);
        grad.addColorStop(0, '#08347a');
        grad.addColorStop(1, '#1558b3');
        context.fillStyle = grad;
        context.fillRect(0, 0, width, 96);
        context.fillStyle = '#ffcf36';
        context.fillRect(0, 96, width, 5);
        context.fillStyle = '#ffffff';
        context.font = '800 24px Segoe UI, sans-serif';
        context.textBaseline = 'top';
        context.fillText(title.toLocaleUpperCase('vi'), margin, 14, width - 480);
        context.fillStyle = '#ffdf69';
        context.font = '700 18px Segoe UI, sans-serif';
        context.fillText(store, margin, 50, width - 480);
        context.fillStyle = '#ffffff';
        context.font = '700 17px Segoe UI, sans-serif';
        context.textAlign = 'right';
        context.fillText(`Ngày chốt: ${displayDate(date)}`, width - margin, 16);
        const legend = [
          { text: '< 80% Cần đẩy', bg: '#fdebec', bd: '#ef9aa4', fg: '#bd2130' },
          { text: '80–99% Cận đích', bg: '#fef4dd', bd: '#f3c46b', fg: '#b45309' },
          { text: '≥ 100% Đạt', bg: '#e4f7ec', bd: '#7fd0a0', fg: '#08783f' },
        ];
        let rx = width - margin;
        context.font = '700 13px Segoe UI, sans-serif';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        for (const item of legend) {
          const pw = context.measureText(item.text).width + 20;
          const ph = 24;
          rx -= pw;
          context.beginPath();
          context.roundRect(rx, 50, pw, ph, 12);
          context.fillStyle = item.bg;
          context.fill();
          context.strokeStyle = item.bd;
          context.lineWidth = 1.2;
          context.stroke();
          context.fillStyle = item.fg;
          context.fillText(item.text, rx + pw / 2, 50 + ph / 2);
          rx -= 8;
        }
        context.textAlign = 'left';
      });
      y = 114;
    } else {
      paint('#083a8d', 0, 0, width, 92);
      write(title.toLocaleUpperCase('vi'), margin, 10, '#fff', 25, true);
      write(store, margin, 44, '#ffdf69', 19, true);
      write(displayDate(date), width - 150, 46, '#fff', 18, true);
      paint('#ffcf36', 0, 92, width, 5);
    }
    function drawVectorMedal(ctx, cx, cy, rankNum, isGood) {
      ctx.save();
      if (rankNum >= 1 && rankNum <= 3) {
        const p = rankNum === 1
          ? { ribL: '#dc2626', ribR: '#b91c1c', rim: '#b45309', outer: '#f59e0b', inner: '#fde047', txt: '#78350f' }
          : rankNum === 2
            ? { ribL: '#2563eb', ribR: '#1d4ed8', rim: '#475569', outer: '#94a3b8', inner: '#e2e8f0', txt: '#1e293b' }
            : { ribL: '#0d9488', ribR: '#0f766e', rim: '#7c2d12', outer: '#d97706', inner: '#fdba74', txt: '#7c2d12' };
        // Ribbons
        ctx.beginPath();
        ctx.moveTo(cx - 10, cy - 18); ctx.lineTo(cx - 3, cy - 18); ctx.lineTo(cx + 1, cy - 5); ctx.lineTo(cx - 5, cy - 5);
        ctx.closePath(); ctx.fillStyle = p.ribL; ctx.fill();
        ctx.beginPath();
        ctx.moveTo(cx + 10, cy - 18); ctx.lineTo(cx + 3, cy - 18); ctx.lineTo(cx - 1, cy - 5); ctx.lineTo(cx + 5, cy - 5);
        ctx.closePath(); ctx.fillStyle = p.ribR; ctx.fill();
        // Outer coin
        ctx.beginPath();
        ctx.arc(cx, cy + 4, 13.5, 0, Math.PI * 2);
        ctx.fillStyle = p.outer; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = p.rim; ctx.stroke();
        // Inner coin
        ctx.beginPath();
        ctx.arc(cx, cy + 4, 10.2, 0, Math.PI * 2);
        ctx.fillStyle = p.inner; ctx.fill();
        ctx.lineWidth = 1; ctx.strokeStyle = p.outer; ctx.stroke();
        // Rank number
        ctx.fillStyle = p.txt;
        ctx.font = '900 15px Segoe UI, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(rankNum), cx, cy + 4.8);
      } else {
        const label = `#${rankNum}`;
        ctx.font = '800 14.5px Segoe UI, sans-serif';
        const tw = ctx.measureText(label).width;
        const pw = Math.max(34, tw + 14);
        const ph = 30;
        ctx.beginPath();
        ctx.roundRect(cx - pw / 2, cy - ph / 2 + 2, pw, ph, ph / 2);
        ctx.fillStyle = isGood ? '#e4f7ec' : '#fdebec';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = isGood ? '#16a34a' : '#dc2626';
        ctx.stroke();
        ctx.fillStyle = isGood ? '#08783f' : '#bd2130';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(label, cx, cy + 2.5);
      }
      ctx.restore();
    }
    function blockColumnWidths(headers, blockWidth) {
      if (headers[0] !== 'STT') return headers.map(() => blockWidth / headers.length);
      const weights = headers.map(label => {
        if (label === 'STT') return 0.45;
        if (label === 'Ngành hàng') return 2.55;
        if (label === 'Họ tên') return headers.length >= 9 ? 1.85 : 2.15;
        if (label === 'User') return 0.85;
        if (label === 'Target cá nhân') return 1.05;
        if (label === 'Còn lại') return 0.95;
        if (label === 'Tỷ trọng trả chậm') return 1.15;
        if (label === 'Thi đua NH') return 1.0;
        return 1.05;
      });
      const total = weights.reduce((sum, w) => sum + w, 0);
      return weights.map(w => (blockWidth * w) / total);
    }
    function drawGoalCard(block, left, blockWidth) {
      const top = y;
      const [values] = block.rows;
      const headers = block.headers;
      const actionLines = block.actionText
        ? block.actionText.split(/\r?\n/).map(line => line.trim()).filter(Boolean).flatMap(line => wrap(`• ${line.replace(/^[•\-*]\s*/, '')}`, blockWidth - 78, 16, false))
        : [];
      const actionBoxH = actionLines.length ? (42 + actionLines.length * 23 + 14) : 0;
      const metricH = 104;
      const cardHeight = 44 + metricH + (actionBoxH ? actionBoxH + 14 : 0);
      const themes = {
        dayGoal: { g0: '#0b5d3b', g1: '#138252', bg: '#f2fbf6', div: '#bfe3ce', lbl: '#2d5a43', val0: '#085c37', val1: '#0f3d75', unit: '#476859', border: '#138252' },
        weekGoal: { g0: '#103b78', g1: '#1f62bd', bg: '#f0f6ff', div: '#bdd4f4', lbl: '#274a7a', val0: '#0d3b7a', val1: '#0b5d3b', unit: '#49678e', border: '#1f62bd' },
        monthRemain: { g0: '#8a4606', g1: '#c46a12', bg: '#fff8ee', div: '#eed1a8', lbl: '#734214', val0: '#8a3d04', val1: '#0d3b7a', unit: '#7a5938', border: '#c46a12' },
      };
      const theme = themes[block.accent] || themes.dayGoal;
      commands.push(() => {
        context.save();
        context.beginPath();
        context.roundRect(left, top, blockWidth, cardHeight, 14);
        context.clip();
        const headerGrad = context.createLinearGradient(left, top, left + blockWidth, top + 44);
        headerGrad.addColorStop(0, theme.g0);
        headerGrad.addColorStop(1, theme.g1);
        context.fillStyle = headerGrad;
        context.fillRect(left, top, blockWidth, 44);
        context.fillStyle = '#ffcf36';
        context.fillRect(left, top, 8, cardHeight);
        context.fillStyle = theme.bg;
        context.fillRect(left + 8, top + 44, blockWidth - 8, cardHeight - 44);
        context.fillStyle = '#ffffff';
        context.font = '700 20px Segoe UI, sans-serif';
        context.textBaseline = 'top';
        context.fillText(block.title.toLocaleUpperCase('vi'), left + 24, top + 11, blockWidth - 40);
        const colW = (blockWidth - 48) / Math.max(1, headers.length);
        headers.forEach((label, idx) => {
          const x = left + 28 + idx * colW;
          if (idx > 0) {
            context.fillStyle = theme.div;
            context.fillRect(x - 16, top + 58, 2, 74);
          }
          context.fillStyle = theme.lbl;
          context.font = '700 16px Segoe UI, sans-serif';
          context.fillText(label, x, top + 56, colW - 24);
          const raw = values?.[idx];
          const isNumericVal = Number.isFinite(raw);
          const formatted = isNumericVal ? formatInputNumber(roundAmount(raw)) : (String(raw ?? '').trim() || '—');
          const unitText = isNumericVal ? (block.units?.[idx] ?? 'triệu') : '';
          const isLongText = !isNumericVal && formatted.length > 12;
          context.fillStyle = idx === 0 ? theme.val0 : theme.val1;
          context.font = `700 ${isLongText ? 28 : 38}px Segoe UI, sans-serif`;
          const numLimit = unitText ? colW - 102 : colW - 28;
          context.fillText(formatted, x, top + (isLongText ? 89 : 83), numLimit);
          if (unitText) {
            const numW = Math.min(context.measureText(formatted).width, numLimit);
            context.fillStyle = theme.unit;
            context.font = '600 18px Segoe UI, sans-serif';
            context.fillText(unitText, x + numW + 10, top + 101);
          }
        });
        if (actionLines.length) {
          const ax = left + 26;
          const ay = top + 44 + metricH;
          const aw = blockWidth - 44;
          context.beginPath();
          context.roundRect(ax, ay, aw, actionBoxH, 10);
          context.fillStyle = '#ffffff';
          context.fill();
          context.strokeStyle = theme.div;
          context.lineWidth = 1.5;
          context.stroke();
          context.fillStyle = '#ffcf36';
          context.fillRect(ax, ay + 1, 5, actionBoxH - 2);
          context.fillStyle = '#124285';
          context.font = '800 14px Segoe UI, sans-serif';
          context.textBaseline = 'top';
          context.fillText('HÀNH ĐỘNG TUẦN', ax + 16, ay + 11);
          context.fillStyle = '#1a3152';
          context.font = '500 16px Segoe UI, sans-serif';
          actionLines.forEach((line, li) => context.fillText(line, ax + 16, ay + 36 + li * 23, aw - 28));
        }
        context.restore();
        context.beginPath();
        context.roundRect(left + 1, top + 1, blockWidth - 2, cardHeight - 2, 14);
        context.strokeStyle = theme.border;
        context.lineWidth = 2;
        context.stroke();
      });
      y += cardHeight + 16;
    }
    function drawRealtimeTableCard(block, left, blockWidth) {
      const cardTop = y;
      const cardCmds = [];
      const headerH = 44;
      const theadH = 38;
      const isPeople = Boolean(block.realtimePeople);
      const isCats = Boolean(block.realtimeCats);
      const widths = isPeople
        ? [0.6, 1.0, 2.5, 1.85, 1.35, 1.45].map(w => blockWidth * w / 8.75)
        : isCats
          ? [0.55, 3.3, 1.25, 1.25, 2.05].map(w => blockWidth * w / 8.4)
          : blockColumnWidths(block.headers, blockWidth);
      let cursorX = left;
      const starts = widths.map(w => { const x = cursorX; cursorX += w; return x; });
      const maxRev = isPeople ? Math.max(0, ...block.rows.map(r => Number.isFinite(r[3]) ? r[3] : 0)) : 0;

      // Section Header (BI Blue gradient + gold bottom stripe + optional badge on Categories)
      cardCmds.push(() => {
        const grad = context.createLinearGradient(left, cardTop, left + blockWidth, cardTop);
        grad.addColorStop(0, '#083a8d');
        grad.addColorStop(1, '#1656b0');
        context.fillStyle = grad;
        context.fillRect(left, cardTop, blockWidth, headerH - 3);
        context.fillStyle = '#ffcf36';
        context.fillRect(left, cardTop + headerH - 3, blockWidth, 3);
        context.fillStyle = '#ffffff';
        context.font = '800 18px Segoe UI, sans-serif';
        context.textBaseline = 'middle';
        context.fillText(block.title, left + 18, cardTop + (headerH - 3) / 2);
        if (block.badge?.text) {
          context.save();
          context.font = '800 14px Segoe UI, sans-serif';
          const tw = context.measureText(block.badge.text).width;
          const pw = tw + 24;
          const ph = 26;
          const px = left + blockWidth - pw - 14;
          const py = cardTop + (headerH - 3 - ph) / 2;
          context.beginPath();
          context.roundRect(px, py, pw, ph, 13);
          context.fillStyle = block.badge.good ? '#e4f7ec' : '#fdebec';
          context.fill();
          context.strokeStyle = block.badge.good ? '#8bd4a8' : '#f2a9b1';
          context.lineWidth = 1.2;
          context.stroke();
          context.fillStyle = block.badge.good ? '#08783f' : '#bd2130';
          context.textAlign = 'center';
          context.textBaseline = 'middle';
          context.fillText(block.badge.text, px + pw / 2, py + ph / 2);
          context.restore();
        }
      });
      y += headerH;

      // Table Header row
      const thTop = y;
      cardCmds.push(() => {
        context.fillStyle = '#fff2c2';
        context.fillRect(left, thTop, blockWidth, theadH);
        context.fillStyle = '#e4d49b';
        context.fillRect(left, thTop + theadH - 1.5, blockWidth, 1.5);
        block.headers.forEach((label, col) => {
          context.save();
          context.fillStyle = '#132c4c';
          context.font = '800 14.5px Segoe UI, sans-serif';
          context.textBaseline = 'middle';
          const rightAligned = (isPeople && col >= 3) || (isCats && (col === 2 || col === 3));
          const centerAligned = col === 0;
          if (centerAligned) {
            context.textAlign = 'center';
            context.fillText(label, starts[col] + widths[col] / 2, thTop + theadH / 2, widths[col] - 10);
          } else if (rightAligned) {
            context.textAlign = 'right';
            context.fillText(label, starts[col] + widths[col] - 14, thTop + theadH / 2, widths[col] - 20);
          } else {
            context.fillText(label, starts[col] + 14, thTop + theadH / 2, widths[col] - 20);
          }
          context.restore();
        });
      });
      y += theadH;

      const dataRows = block.rows.length ? block.rows : [Array.from({ length: block.headers.length }, (_, i) => i === 0 ? '' : i === 1 ? 'Chưa có dữ liệu' : '')];
      dataRows.forEach((row, rIdx) => {
        const isLast = rIdx === dataRows.length - 1;
        const isZeroPeople = isPeople && block.rows.length > 0 && (row[3] === 0 || row[3] == null);
        const isZeroCat = isCats && block.rows.length > 0 && ((row[3] === 0 && (row[4] === 0 || row[4] == null)) || row[4] === 0);
        const nameCol = isPeople ? 2 : isCats ? 1 : -1;
        const nameLines = nameCol >= 0 ? wrap(row[nameCol] || '—', widths[nameCol] - 26, 15.5, rIdx < 3 && isPeople) : [''];
        const rowH = Math.max(isPeople || isCats ? 48 : 38, 18 + nameLines.length * 21) + (isLast ? 4 : 0);
        const rowTop = y;
        const bg = (isZeroPeople || isZeroCat) ? '#fff7f7' : (rIdx % 2 === 1 ? '#f2f7fc' : '#ffffff');

        cardCmds.push(() => {
          context.fillStyle = bg;
          context.fillRect(left, rowTop, blockWidth, rowH);
          if (!isLast) {
            context.fillStyle = '#e6eef7';
            context.fillRect(left, rowTop + rowH - 1, blockWidth, 1);
          }
          const midY = rowTop + rowH / 2;

          block.headers.forEach((label, col) => {
            const val = row[col];
            context.save();
            if (isPeople && col === 0 && Number.isFinite(val)) {
              const cx = starts[col] + widths[col] / 2;
              const style = val === 1 ? { bg: '#ffe066', bd: '#f6c431', fg: '#7a4f00' }
                : val === 2 ? { bg: '#dde5ee', bd: '#b6c5d6', fg: '#33465d' }
                : val === 3 ? { bg: '#f6d5b8', bd: '#e0aa7a', fg: '#7c3f14' }
                : { bg: '#e8eef6', bd: '#d2deec', fg: '#365070' };
              context.beginPath();
              context.arc(cx, midY, 13.5, 0, Math.PI * 2);
              context.fillStyle = style.bg;
              context.fill();
              context.strokeStyle = style.bd;
              context.lineWidth = 1.6;
              context.stroke();
              context.fillStyle = style.fg;
              context.font = '800 13.5px Segoe UI, sans-serif';
              context.textAlign = 'center';
              context.textBaseline = 'middle';
              context.fillText(String(val), cx, midY + 0.5);
            } else if (isPeople && col === 3) {
              if (val === 0) {
                const tag = 'Chưa có số';
                context.font = '700 12.5px Segoe UI, sans-serif';
                const tw = context.measureText(tag).width + 18;
                const th = 24;
                const tx = starts[col] + widths[col] - 14 - tw;
                const ty = midY - th / 2;
                context.beginPath();
                context.roundRect(tx, ty, tw, th, 7);
                context.fillStyle = '#fdebec';
                context.fill();
                context.strokeStyle = '#f2a9b1';
                context.lineWidth = 1;
                context.stroke();
                context.fillStyle = '#bd2130';
                context.textAlign = 'center';
                context.textBaseline = 'middle';
                context.fillText(tag, tx + tw / 2, midY);
              } else if (Number.isFinite(val)) {
                const bx = starts[col] + 14;
                const bw = widths[col] - 28;
                context.fillStyle = '#122849';
                context.font = '800 15.5px Segoe UI, sans-serif';
                context.textAlign = 'right';
                context.textBaseline = 'top';
                context.fillText(formatInputNumber(val), bx + bw, rowTop + 7, bw);
                const by = rowTop + rowH - 14;
                context.beginPath();
                context.roundRect(bx, by, bw, 6, 3);
                context.fillStyle = '#e3ecf5';
                context.fill();
                if (maxRev > 0 && val > 0) {
                  const fw = Math.max(6, bw * Math.min(1, val / maxRev));
                  const grad = context.createLinearGradient(bx, by, bx + fw, by);
                  grad.addColorStop(0, '#1d74d8');
                  grad.addColorStop(1, '#0ea5a4');
                  context.beginPath();
                  context.roundRect(bx, by, fw, 6, 3);
                  context.fillStyle = grad;
                  context.fill();
                }
              } else {
                context.fillStyle = '#7a8ea8';
                context.font = '600 15px Segoe UI, sans-serif';
                context.textAlign = 'right';
                context.textBaseline = 'middle';
                context.fillText('—', starts[col] + widths[col] - 14, midY);
              }
            } else if (isPeople && col === 5) {
              const str = Number.isFinite(val) ? formatInputNumber(Number((val * 100).toFixed(1))) + '%' : '—';
              context.fillStyle = !Number.isFinite(val) ? '#7a8ea8' : val >= 0.5 ? '#08783f' : val >= 0.3 ? '#1a3b68' : '#bd2130';
              context.font = `${Number.isFinite(val) ? 800 : 600} 15px Segoe UI, sans-serif`;
              context.textAlign = 'right';
              context.textBaseline = 'middle';
              context.fillText(str, starts[col] + widths[col] - 14, midY, widths[col] - 20);
            } else if (isCats && col === 4) {
              const bx = starts[col] + 14;
              const bw = widths[col] - 28;
              if (Number.isFinite(val)) {
                const tierColor = val >= 1 ? '#08783f' : val >= 0.8 ? '#b45309' : '#bd2130';
                const g0 = val >= 1 ? '#16a34a' : val >= 0.8 ? '#f59e0b' : '#ef4444';
                const g1 = val >= 1 ? '#08783f' : val >= 0.8 ? '#d97706' : '#bd2130';
                context.fillStyle = tierColor;
                context.font = '800 15px Segoe UI, sans-serif';
                context.textBaseline = 'top';
                context.fillText(formatInputNumber(Number((val * 100).toFixed(1))) + '%', bx, rowTop + 7, bw - 42);
                if (val >= 1) {
                  context.textAlign = 'right';
                  context.font = '800 13.5px Segoe UI, sans-serif';
                  context.fillText('Đạt', bx + bw, rowTop + 8);
                }
                const by = rowTop + rowH - 14;
                context.beginPath();
                context.roundRect(bx, by, bw, 7, 3.5);
                context.fillStyle = '#dfe8f3';
                context.fill();
                if (val > 0) {
                  const fw = Math.max(7, bw * Math.min(1, val));
                  const grad = context.createLinearGradient(bx, by, bx + fw, by);
                  grad.addColorStop(0, g0);
                  grad.addColorStop(1, g1);
                  context.beginPath();
                  context.roundRect(bx, by, fw, 7, 3.5);
                  context.fillStyle = grad;
                  context.fill();
                }
              } else {
                context.fillStyle = '#7a8ea8';
                context.font = '600 15px Segoe UI, sans-serif';
                context.textBaseline = 'middle';
                context.fillText('—', bx, midY);
              }
            } else if (col === nameCol) {
              const boldName = (isPeople && rIdx < 3) || (isCats && Number.isFinite(row[4]) && row[4] >= 1);
              context.fillStyle = (isZeroPeople || isZeroCat) ? '#7a4249' : '#122849';
              context.font = `${boldName ? 700 : 500} 15.5px Segoe UI, sans-serif`;
              context.textBaseline = 'top';
              const textBlockH = nameLines.length * 21;
              const startY = rowTop + (rowH - textBlockH) / 2;
              nameLines.forEach((line, li) => context.fillText(line, starts[col] + 14, startY + li * 21, widths[col] - 24));
            } else {
              const textVal = Number.isFinite(val)
                ? (block.percentages.includes(col) ? formatInputNumber(Number((val * 100).toFixed(1))) + '%' : formatInputNumber(val))
                : (val || '—');
              const rightAligned = (isPeople && col >= 3) || (isCats && (col === 2 || col === 3));
              const centerAligned = col === 0;
              const boldVal = isCats && col === 3 && Number.isFinite(row[4]) && row[4] >= 1;
              context.fillStyle = (isZeroPeople || isZeroCat) ? '#7a4249' : '#122849';
              context.font = `${boldVal ? 800 : 500} 15px Segoe UI, sans-serif`;
              context.textBaseline = 'middle';
              if (centerAligned) {
                context.textAlign = 'center';
                context.fillText(String(textVal), starts[col] + widths[col] / 2, midY, widths[col] - 10);
              } else if (rightAligned) {
                context.textAlign = 'right';
                context.fillText(String(textVal), starts[col] + widths[col] - 14, midY, widths[col] - 20);
              } else {
                context.fillText(String(textVal), starts[col] + 14, midY, widths[col] - 20);
              }
            }
            context.restore();
          });
        });
        y += rowH;
      });

      const cardH = y - cardTop;
      commands.push(() => {
        context.save();
        context.beginPath();
        context.roundRect(left, cardTop, blockWidth, cardH, 14);
        context.clip();
        context.fillStyle = '#ffffff';
        context.fillRect(left, cardTop, blockWidth, cardH);
        cardCmds.forEach(fn => fn());
        context.restore();
        context.save();
        context.beginPath();
        context.roundRect(left + 0.75, cardTop + 0.75, blockWidth - 1.5, cardH - 1.5, 14);
        context.strokeStyle = '#c9d8ea';
        context.lineWidth = 1.5;
        context.stroke();
        context.restore();
      });
      y += 18;
    }

    function drawBlock(block, left, blockWidth) {
      if (['dayGoal', 'weekGoal', 'monthRemain'].includes(block.accent)) return drawGoalCard(block, left, blockWidth);
      if (block.realtimePeople || block.realtimeCats) return drawRealtimeTableCard(block, left, blockWidth);
      const cardTop = y;
      const cardCmds = [];
      const headH = 42;
      const theadH = 38;
      const widths = blockColumnWidths(block.headers, blockWidth);
      let cursorX = left;
      const starts = widths.map(w => { const x = cursorX; cursorX += w; return x; });
      const centerCols = new Set(['STT', 'Thi đua NH']);
      const leftCols = new Set(['User', 'Họ tên', 'Ngành hàng', 'Nhân viên', 'Nội dung']);
      const alignOf = label => centerCols.has(label) ? 'center' : leftCols.has(label) ? 'left' : 'right';

      // Rounded-card gradient header + gold bottom accent + optional pill badge
      cardCmds.push(() => {
        const grad = context.createLinearGradient(left, cardTop, left + blockWidth, cardTop);
        grad.addColorStop(0, '#08347a');
        grad.addColorStop(1, '#1558b3');
        context.fillStyle = grad;
        context.fillRect(left, cardTop, blockWidth, headH - 3);
        context.fillStyle = '#ffcf36';
        context.fillRect(left, cardTop + headH - 3, blockWidth, 3);
        context.fillStyle = '#ffffff';
        context.font = '800 17.5px Segoe UI, sans-serif';
        context.textAlign = 'left';
        context.textBaseline = 'middle';
        context.fillText(block.title, left + 16, cardTop + (headH - 3) / 2);
        if (block.badge?.text) {
          context.save();
          context.font = '800 13.5px Segoe UI, sans-serif';
          const tw = context.measureText(block.badge.text).width;
          const pw = tw + 24;
          const ph = 25;
          const px = left + blockWidth - pw - 12;
          const py = cardTop + (headH - 3 - ph) / 2;
          context.beginPath();
          context.roundRect(px, py, pw, ph, ph / 2);
          context.fillStyle = block.badge.good ? '#e4f7ec' : '#fdebec';
          context.fill();
          context.strokeStyle = block.badge.good ? '#7fd0a0' : '#ef9aa4';
          context.lineWidth = 1.2;
          context.stroke();
          context.fillStyle = block.badge.good ? '#08783f' : '#bd2130';
          context.textAlign = 'center';
          context.textBaseline = 'middle';
          context.fillText(block.badge.text, px + pw / 2, py + ph / 2);
          context.restore();
        }
      });
      y += headH;

      // Table column headers
      const thTop = y;
      cardCmds.push(() => {
        context.fillStyle = '#ffdf69';
        context.fillRect(left, thTop, blockWidth, theadH);
        context.fillStyle = '#dfc878';
        context.fillRect(left, thTop + theadH - 1.5, blockWidth, 1.5);
        block.headers.forEach((label, col) => {
          context.save();
          context.fillStyle = '#122849';
          context.font = '800 14px Segoe UI, sans-serif';
          context.textBaseline = 'middle';
          const align = alignOf(label);
          if (align === 'center') {
            context.textAlign = 'center';
            context.fillText(label, starts[col] + widths[col] / 2, thTop + theadH / 2, widths[col] - 10);
          } else if (align === 'right') {
            context.textAlign = 'right';
            context.fillText(label, starts[col] + widths[col] - 12, thTop + theadH / 2, widths[col] - 18);
          } else {
            context.textAlign = 'left';
            context.fillText(label, starts[col] + 12, thTop + theadH / 2, widths[col] - 18);
          }
          context.restore();
        });
      });
      y += theadH;

      // Data rows
      const dataRows = block.rows.length
        ? block.rows
        : [Array.from({ length: block.headers.length }, (_, i) => i === (block.headers[0] === 'STT' ? 1 : 0) ? 'Chưa có dữ liệu' : '')];
      dataRows.forEach((row, rIdx) => {
        const isLast = rIdx === dataRows.length - 1;
        const wrappedCells = row.map((val, col) => {
          const label = Number.isFinite(val)
            ? (block.percentages.includes(col) ? formatInputNumber(Number((val * 100).toFixed(2))) + '%' : formatInputNumber(val))
            : (val || '—');
          return wrap(label, Math.max(24, widths[col] - 20), 14.5, false);
        });
        const maxLines = Math.max(1, ...wrappedCells.map(lines => lines.length));
        const rowH = Math.max(40, 16 + maxLines * 20) + (isLast ? 4 : 0);
        const rowTop = y;
        const fill = rIdx % 2 === 1 ? '#f2f7fc' : '#ffffff';

        cardCmds.push(() => {
          context.fillStyle = fill;
          context.fillRect(left, rowTop, blockWidth, rowH);
          if (!isLast) {
            context.fillStyle = '#e4ecf6';
            context.fillRect(left, rowTop + rowH - 1, blockWidth, 1);
          }
          const midY = rowTop + rowH / 2;
          block.headers.forEach((hdr, col) => {
            const val = row[col];
            const isProjected = Number.isFinite(val) && ['% dự kiến', '% HT', '% HT target ngày', '% HT Target ngày', '% HT Target', '% HT ngày'].includes(hdr);
            const isDoneGoal = hdr === 'Còn lại' && (val === 'Đạt' || val === 'Đã về số');
            const ratioMatch = hdr === 'Thi đua NH' && typeof val === 'string' ? val.match(/^(\d+)\s*\/\s*(\d+)$/) : null;
            const ratio = ratioMatch && Number(ratioMatch[2]) > 0 ? Number(ratioMatch[1]) / Number(ratioMatch[2]) : null;
            const isHighlight = isProjected || isDoneGoal || ratio !== null;
            const color = isProjected ? (val >= 1 ? '#08783f' : '#bd2130')
              : isDoneGoal ? '#08783f'
              : ratio !== null ? (ratio >= 0.5 ? '#08783f' : '#bd2130')
              : (hdr === 'STT' ? '#4a607a' : '#122849');
            const bold = isHighlight || (hdr === 'Doanh thu QĐ' && Number.isFinite(val)) || (hdr === 'Họ tên' && rIdx < 2);
            const align = alignOf(hdr);
            const lines = wrappedCells[col];
            context.save();
            context.fillStyle = color;
            context.font = `${bold ? 700 : 500} 14.5px Segoe UI, sans-serif`;
            if (lines.length === 1) {
              context.textBaseline = 'middle';
              if (align === 'center') {
                context.textAlign = 'center';
                context.fillText(lines[0], starts[col] + widths[col] / 2, midY, widths[col] - 12);
              } else if (align === 'right') {
                context.textAlign = 'right';
                context.fillText(lines[0], starts[col] + widths[col] - 12, midY, widths[col] - 18);
              } else {
                context.textAlign = 'left';
                context.fillText(lines[0], starts[col] + 12, midY, widths[col] - 18);
              }
            } else {
              context.textBaseline = 'top';
              const textStartY = rowTop + (rowH - lines.length * 20) / 2;
              lines.forEach((line, li) => {
                if (align === 'center') {
                  context.textAlign = 'center';
                  context.fillText(line, starts[col] + widths[col] / 2, textStartY + li * 20, widths[col] - 12);
                } else if (align === 'right') {
                  context.textAlign = 'right';
                  context.fillText(line, starts[col] + widths[col] - 12, textStartY + li * 20, widths[col] - 18);
                } else {
                  context.textAlign = 'left';
                  context.fillText(line, starts[col] + 12, textStartY + li * 20, widths[col] - 18);
                }
              });
            }
            context.restore();
          });
        });
        y += rowH;
      });

      const cardH = y - cardTop;
      commands.push(() => {
        context.save();
        context.beginPath();
        context.roundRect(left, cardTop, blockWidth, cardH, 14);
        context.clip();
        context.fillStyle = '#ffffff';
        context.fillRect(left, cardTop, blockWidth, cardH);
        cardCmds.forEach(fn => fn());
        context.restore();
        context.save();
        context.beginPath();
        context.roundRect(left + 0.75, cardTop + 0.75, blockWidth - 1.5, cardH - 1.5, 14);
        context.strokeStyle = '#c9d8ea';
        context.lineWidth = 1.5;
        context.stroke();
        context.restore();
      });
      y += 18;
    }
    function drawPersonalHero(block, left, cardWidth, targetQueue) {
      const top = y;
      const heroHeight = 166;
      const [values] = block.rows;
      const [targetVal, actualVal, htRate, deferredVal, instRate] = values || [];
      const isGood = Number.isFinite(htRate) ? htRate >= 1 : true;
      const fmtNum = v => Number.isFinite(v) ? formatInputNumber(roundAmount(v)) : '—';
      const fmtPct = v => Number.isFinite(v) ? formatInputNumber(Number((v * 100).toFixed(1))) + '%' : '—';
      targetQueue.push(() => {
        const bgGrad = context.createLinearGradient(left, top, left, top + heroHeight);
        bgGrad.addColorStop(0, '#f3f8ff');
        bgGrad.addColorStop(1, '#ffffff');
        context.fillStyle = bgGrad;
        context.fillRect(left, top, cardWidth, heroHeight);
        context.fillStyle = '#d5e2f0';
        context.fillRect(left, top + heroHeight - 1, cardWidth, 1);

        // Donut chart for % HT Target
        const cx = left + 78;
        const cy = top + heroHeight / 2;
        const radius = 50;
        const ringWidth = 12;
        context.beginPath();
        context.arc(cx, cy, radius, 0, Math.PI * 2);
        context.fillStyle = '#ffffff';
        context.fill();
        context.lineWidth = ringWidth;
        context.strokeStyle = '#e2ebf5';
        context.stroke();

        if (Number.isFinite(htRate) && htRate > 0) {
          const sweep = Math.min(1, htRate) * Math.PI * 2;
          const arcGrad = context.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
          if (htRate >= 1) {
            arcGrad.addColorStop(0, '#16a34a');
            arcGrad.addColorStop(1, '#08783f');
          } else {
            arcGrad.addColorStop(0, '#ef4444');
            arcGrad.addColorStop(1, '#bd2130');
          }
          context.save();
          context.beginPath();
          context.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + sweep);
          context.strokeStyle = arcGrad;
          context.lineWidth = ringWidth;
          context.lineCap = 'round';
          context.stroke();
          context.restore();
        }
        context.save();
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillStyle = Number.isFinite(htRate) ? (isGood ? '#08783f' : '#bd2130') : '#546982';
        context.font = '800 22px Segoe UI, sans-serif';
        context.fillText(fmtPct(htRate), cx, cy - 8, radius * 1.65);
        context.fillStyle = '#546982';
        context.font = '700 10.5px Segoe UI, sans-serif';
        context.fillText('% HT TARGET', cx, cy + 15, radius * 1.7);
        context.restore();

        // Right KPI boxes: Target QĐ + Lũy kế QĐ (top), DT trả chậm + Tỉ trọng trả chậm (bottom)
        const rx = left + 150;
        const rw = cardWidth - 168;
        const boxGap = 12;
        const halfW = (rw - boxGap) / 2;

        const drawPillBox = (x, by, bw, bh, fill, stroke, kicker, valStr, valColor, unitStr) => {
          context.save();
          context.beginPath();
          context.roundRect(x, by, bw, bh, 10);
          context.fillStyle = fill;
          context.fill();
          context.lineWidth = 1.5;
          context.strokeStyle = stroke;
          context.stroke();
          context.textBaseline = 'top';
          context.fillStyle = '#3f5878';
          context.font = '700 12.5px Segoe UI, sans-serif';
          context.fillText(kicker, x + 12, by + 10, bw - 24);
          context.fillStyle = valColor;
          context.font = '800 26px Segoe UI, sans-serif';
          const numLimit = unitStr ? bw - 52 : bw - 24;
          context.fillText(valStr, x + 12, by + 32, numLimit);
          if (unitStr && valStr !== '—') {
            const numW = Math.min(context.measureText(valStr).width, numLimit);
            context.fillStyle = '#5a718e';
            context.font = '600 13px Segoe UI, sans-serif';
            context.fillText(unitStr, x + 12 + numW + 5, by + 44);
          }
          context.restore();
        };

        drawPillBox(rx, top + 16, halfW, 74, '#e9f2fe', '#9dc0ee', 'Target QĐ', fmtNum(targetVal), '#0b3a82', 'tr');
        drawPillBox(
          rx + halfW + boxGap, top + 16, halfW, 74,
          isGood ? '#eaf7ef' : '#fef1f2',
          isGood ? '#9bd4b2' : '#f0b4bb',
          'Lũy kế QĐ', fmtNum(actualVal),
          isGood ? '#08783f' : '#bd2130', 'tr',
        );

        const drawSubMetric = (x, by, bw, bh, label, valStr) => {
          context.save();
          context.beginPath();
          context.roundRect(x, by, bw, bh, 8);
          context.fillStyle = '#f8fafd';
          context.fill();
          context.lineWidth = 1;
          context.strokeStyle = '#dbe4ef';
          context.stroke();
          context.textBaseline = 'middle';
          context.fillStyle = '#546982';
          context.font = '600 12px Segoe UI, sans-serif';
          context.fillText(label, x + 10, by + bh / 2, bw * 0.56);
          context.textAlign = 'right';
          context.fillStyle = '#122849';
          context.font = '800 15.5px Segoe UI, sans-serif';
          context.fillText(valStr, x + bw - 10, by + bh / 2, bw * 0.42);
          context.restore();
        };

        const defStr = Number.isFinite(deferredVal) ? `${fmtNum(deferredVal)} tr` : '—';
        drawSubMetric(rx, top + 102, halfW, 46, 'DT trả chậm', defStr);
        drawSubMetric(rx + halfW + boxGap, top + 102, halfW, 46, 'Tỉ trọng trả chậm', fmtPct(instRate));
      });
      y += heroHeight;
    }

    function drawRows(block, left, blockWidth, widths = block.headers.map(() => blockWidth / block.headers.length), showHeaders = true, targetQueue = commands) {
      let next = left;
      const starts = widths.map(colWidth => { const offset = next; next += colWidth; return offset; });
      const data = block.rows.length ? block.rows : [Array.from({ length: block.headers.length }, (_, i) => i === 0 ? 'Chưa có dữ liệu' : '')];
      const rows = showHeaders ? [block.headers, ...data] : data;
      const paintTo = (color, x, top, w, h) => targetQueue.push(() => {
        context.fillStyle = color;
        context.fillRect(x, top, w, h);
      });
      const writeTo = (value, x, top, color, size, bold = false, limit) => targetQueue.push(() => {
        context.fillStyle = color;
        context.font = `${bold ? 700 : 400} ${size}px Segoe UI, sans-serif`;
        context.textBaseline = 'top';
        if (limit) context.fillText(value, x, top, limit);
        else context.fillText(value, x, top);
      });
      rows.forEach((row, index) => {
        const header = showHeaders && index === 0;
        const isLastRow = index === rows.length - 1;
        const projected = col => !header && Number.isFinite(row[col]) &&
          ['% dự kiến','% HT','% HT target ngày','% HT Target ngày','% HT Target','% HT ngày'].includes(block.headers[col]);
        const doneGoal = col => !header && block.headers[col] === 'Còn lại' && (row[col] === 'Đạt' || row[col] === 'Đã về số');
        const competitionRatio = col => {
          if (header || block.headers[col] !== 'Thi đua NH' || typeof row[col] !== 'string') return null;
          const match = row[col].match(/^(\d+)\s*\/\s*(\d+)$/);
          if (!match) return null;
          const total = Number(match[2]);
          return total > 0 ? Number(match[1]) / total : null;
        };
        const lines = row.map((value, col) => {
          const label = Number.isFinite(value)
            ? block.percentages.includes(col) ? formatInputNumber(Number((value * 100).toFixed(2))) + '%' : formatInputNumber(value)
            : value || '—';
          return wrap(label, widths[col] - 20, personal && header ? 14 : 15, personal && (header || projected(col)));
        });
        const hasPersonalBar = personal && !header && row.some((_, col) => projected(col));
        const bottomExtra = personal && isLastRow ? 14 : 0;
        const height = (hasPersonalBar ? 22 : 12) + Math.max(...lines.map(cell => cell.length)) * 20 + bottomExtra;
        const fill = !showHeaders ? '#fff6d6' : header ? personal ? '#fbefc7' : '#ffdf69' : index % 2 ? '#fff' : '#edf5ff';
        paintTo(fill, left, y, blockWidth, height);
        lines.forEach((cell, col) => {
          const isProjected = projected(col);
          const isDoneGoal = doneGoal(col);
          const ratio = competitionRatio(col);
          const highlight = isProjected || isDoneGoal || ratio !== null;
          const threeTier = personal && isProjected;
          const color = threeTier
            ? (row[col] >= 1 ? '#08783f' : row[col] >= 0.8 ? '#b45309' : '#bd2130')
            : isProjected ? (row[col] >= 1 ? '#08783f' : '#bd2130')
            : isDoneGoal ? '#08783f'
            : ratio !== null ? (ratio >= 0.5 ? '#08783f' : '#bd2130') : '#122849';
          if (matrix && col === 1) paintTo('#d4ecaa', starts[col], y, widths[col], height);
          if (matrix || personal && col > 0) paintTo(matrix ? '#a8b6c8' : '#dde6f0', starts[col], y, 1, height);
          const textTop = y + (hasPersonalBar ? 7 : 5);
          cell.forEach((line, i) => writeTo(line, starts[col] + 10, textTop + i * 20, color, header ? 14 : 15, header || highlight));
          if (isProjected && (personal || ['% HT target ngày', '% HT Target ngày'].includes(block.headers[col]))) {
            const bx = starts[col] + 10;
            const bw = widths[col] - 20;
            const bh = personal ? 7 : 4;
            const by = personal ? y + height - bottomExtra - 13 : y + height - 6;
            const pctFill = Math.min(1, Math.max(0, row[col]));
            const fw = pctFill > 0 ? Math.max(personal ? 6 : 2, bw * pctFill) : 0;
            const g0 = threeTier ? (row[col] >= 1 ? '#16a34a' : row[col] >= 0.8 ? '#f59e0b' : '#ef4444') : color;
            const g1 = threeTier ? (row[col] >= 1 ? '#08783f' : row[col] >= 0.8 ? '#d97706' : '#bd2130') : color;
            targetQueue.push(() => {
              context.save();
              context.beginPath();
              context.roundRect(bx, by, bw, bh, bh / 2);
              context.fillStyle = '#dde7f2';
              context.fill();
              if (fw > 0) {
                const grad = context.createLinearGradient(bx, by, bx + fw, by);
                grad.addColorStop(0, g0);
                grad.addColorStop(1, g1);
                context.beginPath();
                context.roundRect(bx, by, fw, bh, bh / 2);
                context.fillStyle = grad;
                context.fill();
              }
              context.restore();
            });
          }
        });
        if (matrix || (personal && !isLastRow)) paintTo(matrix ? '#a8b6c8' : '#dde6f0', left, y + height - 1, blockWidth, 1);
        y += height;
      });
    }
    if (personal) {
      const gap = 26;
      const cardWidth = (content - 2 * gap) / 3;
      for (let i = 0; i < report.cards.length; i += 3) {
        const top = y;
        let bottom = top;
        report.cards.slice(i, i + 3).forEach(({ blocks, rank: cardRank, achievedGood }, col) => {
          y = top;
          const left = margin + col * (cardWidth + gap);
          const cardCmds = [];
          for (const [index, block] of blocks.entries()) {
            if (index === 0) {
              const hasRank = Number.isFinite(cardRank);
              const badgePad = hasRank ? 50 : 0;
              const lines = wrap(block.title, cardWidth - 36 - badgePad, 22, true);
              const headingHeight = Math.max(58, 20 + lines.length * 28 + 4);
              const hTop = y;
              cardCmds.push(() => {
                const grad = context.createLinearGradient(left, hTop, left + cardWidth, hTop + headingHeight);
                grad.addColorStop(0, '#083a8d');
                grad.addColorStop(1, '#1454ad');
                context.fillStyle = grad;
                context.fillRect(left, hTop, cardWidth, headingHeight - 4);
                context.fillStyle = '#ffcf36';
                context.fillRect(left, hTop + headingHeight - 4, cardWidth, 4);
                if (hasRank) {
                  drawVectorMedal(context, left + 33, hTop + (headingHeight - 4) / 2 - 2, cardRank, achievedGood !== false);
                }
                context.fillStyle = '#ffdf69';
                context.font = '800 22px Segoe UI, sans-serif';
                context.textBaseline = 'top';
                const textTop = hTop + Math.max(10, (headingHeight - 4 - lines.length * 28) / 2);
                lines.forEach((line, n) => context.fillText(line, left + 16 + badgePad, textTop + n * 28));
              });
              y += headingHeight;
              drawPersonalHero(block, left, cardWidth, cardCmds);
            } else {
              const sTop = y;
              const badge = block.badge;
              cardCmds.push(() => {
                context.fillStyle = '#dbe9f9';
                context.fillRect(left, sTop, cardWidth, 34);
                context.fillStyle = '#c5d9ef';
                context.fillRect(left, sTop + 33, cardWidth, 1);
                context.fillStyle = '#173c6b';
                context.font = '700 15.5px Segoe UI, sans-serif';
                context.textBaseline = 'middle';
                context.fillText(block.title, left + 12, sTop + 17);
                if (badge?.text) {
                  context.save();
                  context.font = '700 13.5px Segoe UI, sans-serif';
                  const tw = context.measureText(badge.text).width;
                  const pw = tw + 20;
                  const ph = 24;
                  const px = left + cardWidth - pw - 10;
                  const py = sTop + 5;
                  context.beginPath();
                  context.roundRect(px, py, pw, ph, 12);
                  context.fillStyle = badge.good ? '#dff4e7' : '#fde6e8';
                  context.fill();
                  context.lineWidth = 1.2;
                  context.strokeStyle = badge.good ? '#86d1a4' : '#f2a9b1';
                  context.stroke();
                  context.fillStyle = badge.good ? '#08783f' : '#bd2130';
                  context.textAlign = 'center';
                  context.textBaseline = 'middle';
                  context.fillText(badge.text, px + pw / 2, py + ph / 2);
                  context.restore();
                }
              });
              y += 34;
              const widths = block.headers.length === 5
                ? [2.75, 1.05, 1.05, 1.08, 1.87].map(span => cardWidth * span / 7.8)
                : block.headers.length === 4 ? [3, 1, 1, 2].map(span => cardWidth * span / 7) : undefined;
              drawRows(block, left, cardWidth, widths, block.headers.length !== 1, cardCmds);
            }
          }
          const cardHeight = y - top;
          commands.push(() => {
            context.save();
            context.beginPath();
            context.roundRect(left, top, cardWidth, cardHeight, 14);
            context.clip();
            context.fillStyle = '#ffffff';
            context.fillRect(left, top, cardWidth, cardHeight);
            cardCmds.forEach(fn => fn());
            context.restore();
            context.save();
            context.beginPath();
            context.roundRect(left + 1.5, top + 1.5, cardWidth - 3, cardHeight - 3, 14);
            context.strokeStyle = '#2b507c';
            context.lineWidth = 3;
            context.stroke();
            context.restore();
          });
          bottom = Math.max(bottom, y);
        });
        y = bottom + gap;
      }
    } else if (matrix) {
      const stats = report.headingStats || report.headings.map((title, idx) => ({
        title, rank: idx + 1, achieved: 0, total: 0, ratio: null, good: true, isShop: title === 'Tổng siêu thị' || title === 'TỔNG SIÊU THỊ',
      }));
      const block = report.blocks[0];
      const sttW = matrixWidths[0];
      const catW = matrixWidths[1];
      const groupW = 96 + 96 + 104;
      const subWidths = [96, 96, 104];
      const tableLeft = margin;
      const tableW = content;
      const nameLinesList = stats.map(s => wrap(s.title, groupW - 22, 16, true));
      const maxNameLines = Math.max(1, ...nameLinesList.map(l => l.length));
      const topRowH = 50 + maxNameLines * 21 + 10;
      const subRowH = 34;
      const headerTotalH = topRowH + subRowH;
      const tableTop = y;

      // 1. Two-tier Matrix Header (merged yellow STT + Ngành hàng, centered employee headers with large medals, navy Store Total)
      commands.push(() => {
        // Merged STT
        context.fillStyle = '#ffdf69';
        context.fillRect(tableLeft, tableTop, sttW, headerTotalH);
        context.fillStyle = '#122849';
        context.font = '800 15px Segoe UI, sans-serif';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText('STT', tableLeft + sttW / 2, tableTop + headerTotalH / 2);

        // Merged Ngành hàng
        context.fillStyle = '#ffdf69';
        context.fillRect(tableLeft + sttW, tableTop, catW, headerTotalH);
        context.fillStyle = '#122849';
        context.font = '800 16px Segoe UI, sans-serif';
        context.fillText('Ngành hàng', tableLeft + sttW + catW / 2, tableTop + headerTotalH / 2);

        // Employee & Store Total headers
        stats.forEach((item, gi) => {
          const gx = tableLeft + sttW + catW + gi * groupW;
          const belowAvg = !item.isShop && item.ratio !== null && !item.good;
          if (item.isShop) {
            const g = context.createLinearGradient(gx, tableTop, gx, tableTop + topRowH);
            g.addColorStop(0, '#0b3a82');
            g.addColorStop(1, '#124b9e');
            context.fillStyle = g;
            context.fillRect(gx, tableTop, groupW, topRowH);
            context.fillStyle = '#ffdf69';
            context.font = '800 17px Segoe UI, sans-serif';
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            context.fillText(item.title, gx + groupW / 2, tableTop + topRowH / 2, groupW - 16);
          } else {
            context.fillStyle = belowAvg ? '#fde2e5' : '#ffdf69';
            context.fillRect(gx, tableTop, groupW, topRowH);
            drawVectorMedal(context, gx + groupW / 2, tableTop + 25, item.rank, item.good);
            const lines = nameLinesList[gi];
            const textAreaTop = tableTop + 48;
            const textAreaH = topRowH - 52;
            const startY = textAreaTop + Math.max(0, (textAreaH - lines.length * 21) / 2) + 10;
            context.fillStyle = belowAvg ? '#9f1239' : '#122849';
            context.font = '800 15.5px Segoe UI, sans-serif';
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            lines.forEach((line, li) => context.fillText(line, gx + groupW / 2, startY + li * 21, groupW - 16));
          }
          // Sub-header row: Target | Lũy kế | % dự kiến
          context.fillStyle = item.isShop ? '#dbe9fb' : '#fff2c2';
          context.fillRect(gx, tableTop + topRowH, groupW, subRowH);
          const subLabels = ['Target', 'Lũy kế', '% dự kiến'];
          let sx = gx;
          subLabels.forEach((lbl, si) => {
            context.fillStyle = item.isShop ? '#0b3a82' : '#213a5c';
            context.font = '700 13.5px Segoe UI, sans-serif';
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            context.fillText(lbl, sx + subWidths[si] / 2, tableTop + topRowH + subRowH / 2);
            if (si > 0) {
              context.fillStyle = '#bccbe0';
              context.fillRect(sx, tableTop + topRowH, 1, subRowH);
            }
            sx += subWidths[si];
          });
          // Divider between top row and sub row
          context.fillStyle = item.isShop ? '#082d66' : (belowAvg ? '#e9a3ad' : '#d5b84e');
          context.fillRect(gx, tableTop + topRowH, groupW, 1.5);
        });
        context.textAlign = 'left';
      });
      y += headerTotalH;

      // 2. Data rows (uniform white/blue alternating striping across STT, Ngành hàng, Target, Lũy kế + 3-color % dự kiến heatmap)
      const dataRows = block.rows.length ? block.rows : [Array.from({ length: block.headers.length }, (_, i) => i === 1 ? 'Chưa có dữ liệu' : '')];
      dataRows.forEach((row, rIdx) => {
        const catLines = wrap(row[1] || '—', catW - 20, 15, true);
        const rowH = Math.max(38, 14 + catLines.length * 20);
        const rowTop = y;
        const stripeBg = rIdx % 2 === 1 ? '#f2f7fc' : '#ffffff';
        const shopStripeBg = rIdx % 2 === 1 ? '#e8f1fd' : '#f4f8ff';

        commands.push(() => {
          context.fillStyle = stripeBg;
          context.fillRect(tableLeft, rowTop, tableW, rowH);
          const midY = rowTop + rowH / 2;

          // STT
          context.fillStyle = '#355072';
          context.font = '700 15px Segoe UI, sans-serif';
          context.textAlign = 'center';
          context.textBaseline = 'middle';
          context.fillText(row[0] != null ? String(row[0]) : '', tableLeft + sttW / 2, midY);

          // Ngành hàng (same striping as STT/Target/Lũy kế!)
          context.fillStyle = '#132c4c';
          context.font = '700 15px Segoe UI, sans-serif';
          context.textAlign = 'left';
          context.textBaseline = 'top';
          const catStartY = rowTop + (rowH - catLines.length * 20) / 2;
          catLines.forEach((line, li) => context.fillText(line, tableLeft + sttW + 10, catStartY + li * 20, catW - 18));

          // Group cells
          stats.forEach((item, gi) => {
            const gx = tableLeft + sttW + catW + gi * groupW;
            let sx = gx;
            for (let si = 0; si < 3; si++) {
              const colIdx = 2 + gi * 3 + si;
              const val = row[colIdx];
              const cw = subWidths[si];
              if (si === 2 && Number.isFinite(val)) {
                const bg = val >= 1 ? '#e4f7ec' : val >= 0.8 ? '#fef4dd' : '#fdebec';
                const fg = val >= 1 ? '#08783f' : val >= 0.8 ? '#b45309' : '#bd2130';
                context.fillStyle = bg;
                context.fillRect(sx, rowTop, cw, rowH);
                context.fillStyle = fg;
                context.font = '800 15px Segoe UI, sans-serif';
                context.textAlign = 'right';
                context.textBaseline = 'middle';
                context.fillText(formatInputNumber(Number((val * 100).toFixed(1))) + '%', sx + cw - 10, midY, cw - 16);
              } else {
                if (item.isShop) {
                  context.fillStyle = shopStripeBg;
                  context.fillRect(sx, rowTop, cw, rowH);
                }
                const str = Number.isFinite(val)
                  ? (si === 2 ? formatInputNumber(Number((val * 100).toFixed(1))) + '%' : formatInputNumber(val))
                  : '—';
                context.fillStyle = Number.isFinite(val) ? '#122849' : '#7a8ea8';
                context.font = `${item.isShop && Number.isFinite(val) ? 600 : 400} 15px Segoe UI, sans-serif`;
                context.textAlign = 'right';
                context.textBaseline = 'middle';
                context.fillText(str, sx + cw - 10, midY, cw - 16);
              }
              if (si > 0) {
                context.fillStyle = '#bccbe0';
                context.fillRect(sx, rowTop, 1, rowH);
              }
              sx += cw;
            }
          });
          // Horizontal thin border
          context.fillStyle = '#bccbe0';
          context.fillRect(tableLeft, rowTop + rowH - 1, tableW, 1);
          context.textAlign = 'left';
        });
        y += rowH;
      });

      // 3. Footer row: Tổng đạt NH with fully rounded pill badges ("Đạt xx/yy NH (zzz%)")
      const footH = 46;
      const footTop = y;
      commands.push(() => {
        context.fillStyle = '#fff2c2';
        context.fillRect(tableLeft, footTop, sttW + catW, footH);
        context.fillStyle = '#08347a';
        context.font = '800 15.5px Segoe UI, sans-serif';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText('Tổng đạt NH', tableLeft + (sttW + catW) / 2, footTop + footH / 2);

        context.fillStyle = '#eef4fb';
        context.fillRect(tableLeft + sttW + catW, footTop, tableW - sttW - catW, footH);

        stats.forEach((item, gi) => {
          const gx = tableLeft + sttW + catW + gi * groupW;
          const pctNum = item.total > 0 ? Math.round((item.achieved / item.total) * 100) : 0;
          const pillText = item.total > 0 ? `Đạt ${item.achieved}/${item.total} NH (${pctNum}%)` : '—';
          context.save();
          context.font = '800 14px Segoe UI, sans-serif';
          const tw = context.measureText(pillText).width;
          const pw = Math.min(groupW - 18, tw + 26);
          const ph = 30;
          const px = gx + (groupW - pw) / 2;
          const py = footTop + (footH - ph) / 2;
          context.beginPath();
          context.roundRect(px, py, pw, ph, ph / 2);
          context.fillStyle = item.good ? '#e4f7ec' : '#fdebec';
          context.fill();
          context.strokeStyle = item.good ? '#7fd0a0' : '#ef9aa4';
          context.lineWidth = 1.5;
          context.stroke();
          context.fillStyle = item.good ? '#08783f' : '#bd2130';
          context.textAlign = 'center';
          context.textBaseline = 'middle';
          context.fillText(pillText, gx + groupW / 2, footTop + footH / 2, pw - 14);
          context.restore();
        });

        // Crisp 2-level vertical & horizontal group borders across the entire Matrix table
        const totalH = footTop + footH - tableTop;
        // Header bottom & footer top strong borders
        context.fillStyle = '#1e4b85';
        context.fillRect(tableLeft, tableTop + headerTotalH - 1.5, tableW, 2);
        context.fillRect(tableLeft, footTop - 1, tableW, 2);
        // Strong vertical border between STT and Ngành hàng (stops above merged footer label)
        context.fillRect(tableLeft + sttW - 1, tableTop, 2, footTop - tableTop);
        // Strong vertical border between Ngành hàng and first employee
        context.fillRect(tableLeft + sttW + catW - 1, tableTop, 2, totalH);
        // Strong vertical dividers between each employee & before Store Total
        stats.forEach((item, gi) => {
          if (gi === 0) return;
          const gx = tableLeft + sttW + catW + gi * groupW;
          context.fillStyle = item.isShop ? '#082d66' : '#1e4b85';
          context.fillRect(gx - 1, tableTop, item.isShop ? 2.5 : 2, totalH);
        });
        // Crisp outer frame border
        context.strokeStyle = '#1e4b85';
        context.lineWidth = 2.5;
        context.strokeRect(tableLeft + 0.5, tableTop + 0.5, tableW - 1, totalH - 1);
        context.textAlign = 'left';
      });
      y += footH + 14;
    } else if (report.revenueSummary === 'realtime') {
      const top = y;
      commands.push(() => drawRealtimeHero(context, margin, top, content, report.blocks));
      y += realtimeHeroHeight + 20;
      for (const block of report.blocks.slice(1)) drawBlock(block, margin, content);
    } else if (report.revenueSummary) {
      const top = y;
      commands.push(() => drawRevenueSummary(context, margin, top, content, report.revenueSummary, report.blocks));
      y += revenueSummaryHeight + 22;
      const start = report.revenueSummary === 'store' ? 2 : 1;
      for (const block of report.blocks.slice(start)) drawBlock(block, margin, content);
    } else {
      for (const block of report.blocks) drawBlock(block, margin, content);
    }
    if (y > 16000 || width > 16000 || width * y > 64000000) {
      throw new Error('Ảnh vượt kích thước tối đa. Chọn tải Excel để lấy toàn bộ bảng.');
    }
    canvas.width = width;
    canvas.height = y + 10;
    context.fillStyle = report.revenueSummary ? '#edf3fa' : '#f4f8fd';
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
        throw new Error('Kiểm tra ô số hợp lệ (có thể dùng dấu chấm hoặc phẩy cho phần thập phân).');
      }
      if (snapshot.chosen === 'people' && !snapshot.people.length && !rosterEnabled) throw new Error('Chưa có dữ liệu nhân viên.');
      const action = event.submitter?.value;
      const hasSnapshotSalesData = snapshot.chosen === 'realtime'
        ? (Number.isFinite(snapshot.realtime?.actual) || Number.isFinite(snapshot.realtime?.loan)
          || snapshot.people.some(p => Number.isFinite(p.revenue) || Number.isFinite(p.deferred))
          || snapshot.categories.some(c => Number.isFinite(c.actual))
          || snapshot.detail.some(d => Number.isFinite(d.actual)))
        : (Number.isFinite(snapshot.store?.actual) || Number.isFinite(snapshot.store?.loan) || Number.isFinite(snapshot.store?.forecast)
          || snapshot.people.some(p => Number.isFinite(p.revenue) || Number.isFinite(p.deferred))
          || snapshot.monthlyCategories.some(c => Number.isFinite(c.actual))
          || snapshot.detail.some(d => Number.isFinite(d.actual)));
      const syncToCloud = async () => {
        if (!rosterOwner || !hasSnapshotSalesData || !globalThis.BIAccount?.saveReportSilent) return;
        const saved = await BIAccount.saveReportSilent(BIReportSession.snapshot());
        if (saved && !output.textContent) output.textContent = 'Đã tự động lưu báo cáo lên máy chủ.';
      };
      if (action === 'excel') {
        downloadBlob(await createExcel(snapshot, name, date), `${titles[snapshot.chosen]} ${name}.xlsx`);
        await syncToCloud();
      } else {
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
        await syncToCloud();
      }
    } catch (error) { output.textContent = error.message; }
  });
})();
