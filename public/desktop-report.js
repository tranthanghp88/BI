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
  const panel = document.createElement('section');
  panel.className = 'dashboard upload-card';
  panel.innerHTML = `
    <div class="section-heading">
      <h2><button class="button secondary" type="button" data-control="toggle" aria-expanded="false">Báo cáo tổng hợp</button></h2>
    </div>
    <form id="desktopReportForm" class="hidden">
      <div class="dashboard-fields">
        <label>Tên siêu thị<input name="shop" required maxlength="100"></label>
        <label>Kỳ báo cáo<input name="period" placeholder="Tháng 12/2026" required maxlength="40"></label>
        <label>Ngày chốt số<input name="date" type="date" required></label>
        <label>Tiến độ tháng<input name="progress" placeholder="6/31" maxlength="5" pattern="[0-9]{1,2}/[0-9]{2}"></label>
      </div>
      <section>
        <h3>Doanh thu siêu thị</h3>
        <div class="action-buttons">
          <label>Ảnh doanh thu <input name="image" type="file" accept="image/png,image/jpeg,image/webp"></label>
          <button class="button secondary" type="button" data-control="ocr">Đọc ảnh doanh thu</button>
        </div>
        <p data-control="ocrStatus" class="status" role="status"></p>
        <label class="scope-check hidden"><input name="confirmScope" type="checkbox"> Tôi đã kiểm tra phạm vi và xác nhận số liệu dùng cho siêu thị này.</label>
        <div class="dashboard-fields">${Object.entries(fields).map(([key, label]) =>
          `<label>${label}<input name="${key}" type="number" step="any"></label>`).join('')}</div>
      </section>
      <section>
        <h3>KPI nhân viên</h3>
        <div class="action-buttons">
          <button class="button secondary" type="button" data-control="import">Lấy KPI từ bảng đã quét</button>
          <button class="button secondary" type="button" data-control="add">Thêm nhân viên</button>
          <label>Xếp hạng theo <select name="rank"><option value="revenue">Doanh thu quy đổi</option><option value="revenueRate">% hoàn thành target doanh thu</option><option value="bill">Số bill</option></select></label>
        </div>
        <p data-control="kpiStatus" class="status" role="status"></p>
        <div class="table-scroll"><table><thead><tr><th>ID</th><th>Nhân viên</th><th>Target DT (triệu)</th><th>DT quy đổi (triệu)</th><th>Số bill</th><th></th></tr></thead><tbody data-control="employees"></tbody></table></div>
      </section>
      <section>
        <h3>Cơ cấu doanh thu theo ngành hàng</h3>
        <p class="dashboard-hint">Nhập doanh thu quy đổi (triệu đồng) của từng ngành để vẽ biểu đồ. Mỗi khoản doanh thu chỉ tính một lần.</p>
        <div class="table-scroll"><table><thead><tr><th>Ngành hàng</th><th>Doanh thu quy đổi (triệu)</th><th></th></tr></thead><tbody data-control="mixRows"></tbody></table></div>
        <button class="button secondary dashboard-add" type="button" data-control="addMix">Thêm ngành hàng</button>
      </section>
      <div class="dashboard-fields">
        <label>Đánh giá<textarea name="assessment" rows="4" maxlength="2000"></textarea></label>
        <label>Hành động<textarea name="actions" rows="4" maxlength="2000"></textarea></label>
      </div>
      <div class="action-buttons">
        <button class="button secondary" type="submit" value="preview">Xem trước báo cáo</button>
        <button class="button primary" type="submit" value="download">Tải ảnh báo cáo</button>
      </div>
      <p data-control="status" class="status" role="status"></p>
      <canvas class="hidden" aria-label="Xem trước báo cáo tổng hợp KPI"></canvas>
    </form>`;
  document.querySelector('.intro').after(panel);
  const form = panel.querySelector('form');
  const input = name => form.elements.namedItem(name);
  const control = name => panel.querySelector(`[data-control="${name}"]`);
  control('toggle').setAttribute('aria-controls', form.id);
  const table = control('employees');
  const canvas = panel.querySelector('canvas');
  const format = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
  let kpi;

  function message(name, text, error = false) {
    control(name).textContent = text;
    control(name).classList.toggle('error', error);
  }

  function addEmployee(employee = {}) {
    const row = table.insertRow();
    for (const [key, label] of Object.entries({ id: 'ID', name: 'Tên nhân viên', revenueTarget: 'Target doanh thu', revenue: 'Doanh thu', bill: 'Số bill' })) {
      const field = document.createElement('input');
      field.dataset.key = key;
      field.setAttribute('aria-label', label);
      field.value = employee[key] ?? '';
      if (['revenue', 'bill', 'revenueTarget'].includes(key)) {
        field.type = 'number';
        field.step = key === 'bill' ? '1' : 'any';
        if (key !== 'revenue') field.min = '0';
      } else {
        field.maxLength = key === 'id' ? 7 : 90;
        if (key === 'id') {
          field.pattern = '[0-9]{4,7}';
          field.inputMode = 'numeric';
        }
      }
      row.insertCell().append(field);
    }
    addRemoveButton(row);
  }

  function addRemoveButton(row) {
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'link-button';
    remove.textContent = 'Xóa';
    remove.addEventListener('click', () => row.remove());
    row.insertCell().append(remove);
  }

  function addMixRow() {
    const row = control('mixRows').insertRow();
    const name = document.createElement('input');
    name.setAttribute('aria-label', 'Tên ngành hàng doanh thu');
    name.maxLength = 100;
    const revenue = document.createElement('input');
    revenue.setAttribute('aria-label', 'Doanh thu quy đổi ngành hàng');
    revenue.type = 'number';
    revenue.min = '0';
    revenue.step = 'any';
    row.insertCell().append(name);
    row.insertCell().append(revenue);
    addRemoveButton(row);
    name.focus();
  }

  function employees() {
    return Array.from(table.rows, row => Object.fromEntries(Array.from(row.querySelectorAll('input'), field =>
      [field.dataset.key, field.type === 'number' ? (field.value === '' ? null : field.valueAsNumber) : field.value.trim()]))).filter(person =>
      person.id || person.name || [person.revenueTarget, person.revenue, person.bill].some(value => value !== null));
  }

  const revenueRate = person => person.revenueTarget > 0 && Number.isFinite(person.revenue)
    ? person.revenue / person.revenueTarget * 100 : null;

  function importKpi() {
    const current = BIReportSession.dashboardData();
    if (!current?.employees.length) return message('kpiStatus', 'Hãy quét hoặc mở một báo cáo có nhân viên đã chọn.', true);
    kpi = current;
    for (const field of ['shop', 'period', 'date']) {
      if (!input(field).value) input(field).value = current.metadata[field === 'date' ? 'reportDate' : field] || '';
    }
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
    const file = input('image').files[0];
    if (!file) return message('ocrStatus', 'Hãy chọn ảnh doanh thu.', true);
    if (file.size > 12 * 1024 * 1024) return message('ocrStatus', 'Ảnh doanh thu vượt quá 12 MB.', true);
    const button = control('ocr');
    button.disabled = input('image').disabled = true;
    message('ocrStatus', 'Đang đọc ảnh doanh thu…');
    try {
      const { values, companyScope } = await (await postReport('/api/scan-revenue', { image: await fileToDataUrl(file) })).json();
      for (const key of [...Object.keys(fields), 'progress']) input(key).value = values[key] ?? '';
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
      button.disabled = input('image').disabled = false;
    }
  }

  function reportData() {
    const people = employees();
    if (people.some(person => !person.name)) throw new Error('Nhập tên cho từng dòng nhân viên.');
    const ids = people.map(person => person.id).filter(Boolean);
    if (new Set(ids).size !== ids.length) throw new Error('Mỗi ID nhân viên chỉ được dùng một lần.');
    const values = Object.fromEntries(Object.keys(fields).map(key => [key, input(key).valueAsNumber]));
    const rank = input('rank');
    const categories = kpi?.categories || [];
    const selectedCategory = rank.selectedOptions[0].dataset.category;
    const importedIds = new Set(kpi?.employees.map(person => person.id));
    const records = new Map();
    for (const row of kpi?.records || []) {
      if (importedIds.has(row.employeeId)) records.set(JSON.stringify([row.employeeId, row.categoryId]), row);
    }
    const record = (person, category) => records.get(JSON.stringify([person.id, category]));
    const score = person => {
      if (selectedCategory) return record(person, selectedCategory)?.projected ?? null;
      return rank.value === 'revenueRate' ? revenueRate(person) : person[rank.value];
    };
    people.sort((a, b) => (score(b) ?? -Infinity) - (score(a) ?? -Infinity) || a.name.localeCompare(b.name, 'vi'));
    const mix = Array.from(control('mixRows').rows, row => {
      const [name, revenue] = row.querySelectorAll('input');
      return { name: name.value.trim(), revenue: revenue.valueAsNumber };
    }).filter(item => item.name || Number.isFinite(item.revenue));
    if (mix.some(item => !item.name || !Number.isFinite(item.revenue))) {
      throw new Error('Điền đủ tên và doanh thu cho từng ngành hàng của biểu đồ.');
    }
    if (new Set(mix.map(item => item.name.toLocaleLowerCase('vi'))).size !== mix.length) {
      throw new Error('Mỗi ngành hàng chỉ nên có một dòng doanh thu.');
    }
    mix.sort((a, b) => b.revenue - a.revenue);
    const progress = input('progress').value;
    if (progress) {
      const [elapsed, days] = progress.split('/').map(Number);
      if (days < 28 || days > 31 || elapsed > days) throw new Error('Tiến độ tháng cần hợp lệ, ví dụ 6/31.');
    }
    const shop = input('shop').value.trim();
    const period = input('period').value.trim();
    if (!shop || !period) throw new Error('Nhập tên siêu thị và kỳ báo cáo.');
    return {
      shop, period, date: input('date').value.split('-').reverse().join('/'), progress,
      values, people, categories, score, record, mix, rankLabel: rank.selectedOptions[0].textContent,
      assessment: input('assessment').value.trim(), actions: input('actions').value.trim(),
    };
  }

  function render(report) {
    const width = 1280;
    const margin = 36;
    const content = width - 2 * margin;
    const navy = '#103572';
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
    const heading = wrap(report.shop, content, 36, true);
    const banner = 122 + 42 * heading.length;
    rect(0, 0, width, banner, navy);
    text('BÁO CÁO TỔNG HỢP KPI', margin, 26, 27, 'white', true);
    heading.forEach((line, index) => text(line, margin, 62 + 42 * index, 36, yellow, true));
    text(`${report.period}  •  Chốt số ${report.date}${report.progress ? `  •  Tiến độ ${report.progress} ngày` : ''}`, margin, banner - 48, 19, 'white');
    rect(0, banner - 6, width, 6, yellow);
    let y = banner + 24;
    const section = label => {
      rect(margin, y, content, 37, navy);
      text(label, margin + 14, y + 7, 19, 'white', true);
      y += 39;
    };
    const v = report.values;
    const actualRate = v.target > 0 ? v.actual / v.target * 100 : NaN;
    const forecastRate = Number.isFinite(v.forecastRate) ? v.forecastRate : v.target > 0 ? v.forecast / v.target * 100 : NaN;
    const cards = [
      ['Doanh thu lũy kế', v.actual, ' tr'],
      ['Target tháng', v.target, ' tr'],
      ['Hoàn thành lũy kế', actualRate, '%'],
      ['Doanh thu dự kiến', v.forecast, ' tr'],
      ['Hoàn thành dự kiến', forecastRate, '%'],
      ...Object.entries(fields).filter(([key]) => !['actual', 'target', 'forecast', 'forecastRate'].includes(key))
        .map(([key, label]) => [label.replace(/ \((%|triệu)\)$/, ''), v[key], key === 'loan' ? ' tr' : '%']),
    ].filter(([, value]) => Number.isFinite(value));
    if (cards.length) {
      section('DOANH THU SIÊU THỊ');
      const cell = content / 4;
      cards.forEach(([label, value, unit], index) => {
        const x = margin + cell * (index % 4);
        const top = y + Math.floor(index / 4) * 91;
        rect(x + 3, top + 4, cell - 6, 81, 'white');
        wrap(label, cell - 30, 17).slice(0, 2).forEach((line, i) => text(line, x + 15, top + 9 + i * 18, 17, muted));
        const color = value < 0 || (label === 'Hoàn thành dự kiến' && value < 100) ? '#ad2235' : value >= 100 && unit === '%' ? '#18704b' : navy;
        text(number(value, unit), x + 15, top + 43, 26, color, true);
      });
      y += Math.ceil(cards.length / 4) * 91 + 20;
    }

    if (Number.isFinite(actualRate) && Number.isFinite(forecastRate)) {
      section('TIẾN ĐỘ SO VỚI TARGET THÁNG');
      const barStart = margin + 240;
      const barWidth = content - 370;
      for (const [label, rate, color] of [['Lũy kế', actualRate, '#1672d1'], ['Dự kiến', forecastRate, '#18704b']]) {
        text(label, margin + 14, y + 8, 17, navy, true);
        rect(barStart, y + 13, barWidth, 10, '#dce6f3');
        rect(barStart, y + 13, barWidth * Math.max(0, Math.min(100, rate)) / 100, 10, color);
        text(number(rate, '%'), barStart + barWidth + 16, y + 8, 17, navy, true);
        y += 36;
      }
      y += 16;
    }

    const medals = [
      ['#ffcf36', '#705107'],
      ['#dce6ef', '#445874'],
      ['#ffd4a6', '#813d13'],
    ];
    function drawTable(labels, widths, rows, withMedals = false) {
      const wrappedRows = [labels, ...rows].map((row, index) =>
        row.map((value, col) => wrap(value, widths[col] - 20, index ? 17 : 16, !index)));
      wrappedRows.forEach((row, index) => {
        const height = Math.max(37, Math.max(...row.map(lines => lines.length)) * 21 + 12);
        rect(margin, y, content, height, index ? (index % 2 ? '#fff' : '#e8f1fc') : '#ffdf69');
        let x = margin;
        row.forEach((lines, col) => {
          const value = index && rows[index - 1][col];
          const ratio = /%$/.test(value) ? Number(value.replaceAll('.', '').replace(',', '.').slice(0, -1)) : NaN;
          const color = Number.isFinite(ratio) ? (ratio >= 100 ? '#18704b' : '#ad2235') : navy;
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

    const mixTotal = report.mix.reduce((sum, item) => sum + item.revenue, 0);
    if (mixTotal > 0) {
      section('CƠ CẤU DOANH THU QUY ĐỔI THEO NGÀNH HÀNG');
      const left = margin + 25;
      const center = left + 144;
      const colors = ['#1268c4', '#00846d', '#ed9b0e', '#ba4262', '#554dad', '#187eac', '#6e741f'];
      const legend = report.mix.filter(item => item.revenue > 0).map((item, index) => ({
        ...item,
        color: colors[index] || `hsl(${(index * 137.5) % 360} 63% 43%)`,
        lines: wrap(item.name, 487, 17),
      }));
      const chartHeight = Math.max(270, legend.reduce((sum, item) => sum + Math.max(32, item.lines.length * 21 + 8), 0) + 52);
      const centerY = y + chartHeight / 2;
      rect(margin, y, content, chartHeight, '#fff');
      let angle = -Math.PI / 2;
      let rowY = y + 44;
      text('Ngành hàng', left + 333, y + 14, 16, muted, true);
      text('Doanh thu', width - 310, y + 14, 16, muted, true);
      text('Tỷ trọng', width - 150, y + 14, 16, muted, true);
      for (const item of legend) {
        const share = item.revenue / mixTotal;
        const end = angle + share * 2 * Math.PI;
        sector(center, centerY, 104, angle, end, item.color);
        angle = end;
        sector(left + 320, rowY + 9, 6, 0, 2 * Math.PI, item.color);
        item.lines.forEach((line, index) => text(line, left + 333, rowY + index * 21, 17, navy, true));
        text(number(item.revenue, ' tr'), width - 310, rowY, 17, navy);
        text(number(share * 100, '%'), width - 150, rowY, 17, navy, true);
        rowY += Math.max(32, item.lines.length * 21 + 8);
      }
      sector(center, centerY, 72, 0, 2 * Math.PI, '#fff');
      const totalText = number(mixTotal, ' tr');
      ctx.font = '700 22px "Segoe UI", sans-serif';
      text(totalText, center - ctx.measureText(totalText).width / 2, centerY - 20, 22, navy, true);
      ctx.font = '400 14px "Segoe UI", sans-serif';
      const caption = 'Tổng đã nhập';
      text(caption, center - ctx.measureText(caption).width / 2, centerY + 10, 14, muted);
      y += chartHeight + 20;
    }

    const personName = person => person.id ? `${person.id} - ${person.name}` : person.name;
    if (report.people.length) {
      section('KPI NHÂN VIÊN');
      wrap(`Xếp theo ${report.rankLabel}`, content, 17).forEach(line => {
        text(line, margin + 10, y + 5, 17, muted);
        y += 23;
      });
      let previous;
      let rank = 0;
      drawTable(
        ['Hạng', 'Nhân viên', 'Target DT (triệu)', 'DT quy đổi (triệu)', '% HT target DT', 'Số bill'],
        [80, 420, 175, 195, 180, content - 1050],
        report.people.map((person, index) => {
          const score = report.score(person);
          if (score !== previous) rank = index + 1;
          previous = score;
          return [score === null ? '—' : String(rank), personName(person), number(person.revenueTarget),
            number(person.revenue), number(revenueRate(person), '%'), number(person.bill)];
        }),
        true,
      );
      if (report.categories.length) section('THI ĐUA THEO NGÀNH HÀNG');
      for (let start = 0; start < report.categories.length; start += 3) {
        const categories = report.categories.slice(start, start + 3);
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
          ['Nhân viên', ...categories.flatMap(() => ['Target', 'Lũy kế', '% dự kiến'])],
          [nameWidth, ...categories.flatMap(() => Array(3).fill(groupWidth / 3))],
          report.people.map(person => [personName(person), ...categories.flatMap(category => {
            const row = report.record(person, category.id);
            return [number(row?.target), number(row?.actual), number(row?.projected, '%')];
          })]),
        );
      }
    }
    for (const [title, value] of [['ĐÁNH GIÁ', report.assessment], ['HÀNH ĐỘNG', report.actions]]) {
      if (!value) continue;
      section(title);
      const lines = wrap(value, content - 28, 19);
      rect(margin, y, content, lines.length * 26 + 16, 'white');
      lines.forEach((line, i) => text(line, margin + 14, y + 8 + i * 26, 19));
      y += lines.length * 26 + 36;
    }
    if (!cards.length && !report.people.length && !report.assessment && !report.actions && mixTotal <= 0) throw new Error('Nhập dữ liệu để lập báo cáo.');
    if (y > 16000) throw new Error('Ảnh quá dài. Hãy giảm số nhân viên hoặc ngành hàng đã chọn.');
    canvas.width = width;
    canvas.height = y + 8;
    ctx.fillStyle = '#f4f8fd';
    ctx.fillRect(0, 0, width, canvas.height);
    commands.forEach(draw => draw());
    canvas.classList.remove('hidden');
  }

  control('toggle').addEventListener('click', () => {
    const hidden = form.classList.toggle('hidden');
    control('toggle').setAttribute('aria-expanded', String(!hidden));
  });
  control('ocr').addEventListener('click', scanRevenue);
  control('import').addEventListener('click', importKpi);
  control('add').addEventListener('click', () => addEmployee());
  control('addMix').addEventListener('click', addMixRow);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    try {
      const report = reportData();
      render(report);
      if (event.submitter?.value === 'download') {
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
        if (!blob) throw new Error('Không tạo được ảnh báo cáo.');
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `Báo cáo KPI ${report.shop} ${report.period}.png`.replace(/[<>:"/\\|?*]/g, '-');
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
