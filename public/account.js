(() => {
  const get = id => document.getElementById(id);
  const pageSize = 20;
  const table = 'bi_scan_reports';
  let client;
  let user;
  let offset = 0;
  let generation = 0;
  globalThis.BIAccount = {
    async sessionToken() {
      if (!client || !user) return null;
      const { data } = await client.auth.getSession();
      return data.session?.access_token || null;
    },
  };

  function status(message, error = false, id = 'accountStatus') {
    get(id).textContent = message;
    get(id).classList.toggle('error', error);
  }

  function show(id, visible) {
    get(id).classList.toggle('hidden', !visible);
  }

  function showHistory(visible) {
    const panel = get('historyPanel');
    get('historyBtn').setAttribute('aria-expanded', String(visible));
    if (visible) panel.showModal();
    else {
      panel.close();
      generation++;
      status('', false, 'historyStatus');
    }
  }

  function showAccount(session) {
    const previous = user?.id;
    user = session?.user;
    document.dispatchEvent(new CustomEvent('bi:account-changed', { detail: user?.id || null }));
    show('loginForm', !user);
    show('logoutBtn', Boolean(user));
    show('historyBtn', Boolean(user));
    show('saveHistoryBtn', Boolean(user));
    get('accountTitle').textContent = user ? `Tài khoản ${user.email?.split('@')[0] || ''}` : 'Đăng nhập';
    if (previous && previous !== user?.id) {
      showHistory(false);
      status('', false, 'saveHistoryStatus');
      show('moreHistoryBtn', false);
      get('historyList').replaceChildren();
      BIReportSession.closeCloudReport();
    }
  }

  const date = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' });

  async function useReport(id, button, download) {
    const owner = user?.id;
    button.disabled = true;
    try {
      const { data, error } = await client.from(table).select('snapshot').eq('id', id).maybeSingle();
      if (owner !== user?.id) return;
      if (error) throw error;
      if (!data) {
        await listReports(true);
        return status('Báo cáo đã hết hạn hoặc không còn truy cập được.', true, 'historyStatus');
      }
      if (download) await BIReportSession.download(data.snapshot);
      else BIReportSession.open(data.snapshot);
      if (owner === user?.id && get('historyPanel').open) {
        status(download ? 'Đã tạo file Excel.' : 'Đã mở báo cáo. Bấm Đóng để quay lại bảng theo dõi.', false, 'historyStatus');
      }
    } catch (error) {
      if (owner === user?.id && get('historyPanel').open) status(error.message || 'Không đọc được báo cáo.', true, 'historyStatus');
    } finally {
      button.disabled = false;
    }
  }

  function historyAction(id, label, download = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'link-button';
    button.textContent = label;
    button.addEventListener('click', () => useReport(id, button, download));
    return button;
  }

  async function listReports(reset) {
    if (!user || !get('historyPanel').open) return;
    const owner = user.id;
    const request = ++generation;
    const start = reset ? 0 : offset;
    get('moreHistoryBtn').disabled = true;
    try {
      const { data, error } = await client.from(table)
        .select('id,shop,period,report_date,created_at,expires_at')
        .order('created_at', { ascending: false }).order('id', { ascending: false })
        .range(start, start + pageSize);
      if (request !== generation || owner !== user?.id) return;
      if (error) throw error;
      const list = get('historyList');
      if (reset) list.replaceChildren();
      for (const report of data.slice(0, pageSize)) {
        const row = list.insertRow();
        row.insertCell().append(historyAction(report.id, BIReportSession.filename(report)));
        row.insertCell().textContent = date.format(new Date(report.created_at));
        row.insertCell().textContent = date.format(new Date(report.expires_at));
        row.insertCell().append(historyAction(report.id, 'Tải Excel', true));
      }
      if (reset && !data.length) {
        const cell = list.insertRow().insertCell();
        cell.colSpan = 4;
        cell.textContent = 'Chưa có báo cáo đã lưu.';
      }
      offset = start + Math.min(data.length, pageSize);
      show('moreHistoryBtn', data.length > pageSize);
      status('', false, 'historyStatus');
    } catch {
      if (request === generation) status('Không tải được lịch sử. Hãy kiểm tra kết nối rồi mở lại mục Lịch sử.', true, 'historyStatus');
    } finally {
      if (request === generation) get('moreHistoryBtn').disabled = false;
    }
  }

  async function login(event) {
    event.preventDefault();
    const code = get('accountUser').value.trim();
    if (!/^\d{4,7}$/.test(code)) return status('Nhập mã nhân viên từ 4 đến 7 chữ số.', true);
    get('loginBtn').disabled = true;
    status('Đang đăng nhập…');
    try {
      const { data, error } = await client.auth.signInWithPassword({
        email: `${code}@bi.skst.vercel.app`,
        password: get('accountPassword').value,
      });
      if (error) throw error;
      showAccount(data.session);
      status('');
      get('accountPanel').open = false;
      get('accountTitle').focus();
    } catch (error) {
      status(error.status === 429 ? 'Có quá nhiều lần đăng nhập. Hãy thử lại sau.' : 'Đăng nhập không thành công. Kiểm tra mã nhân viên, mật khẩu và kết nối.', true);
    } finally {
      get('loginBtn').disabled = false;
      get('accountPassword').value = '';
    }
  }

  async function saveReport() {
    if (!user) return;
    const owner = user.id;
    get('saveHistoryBtn').disabled = true;
    try {
      const snapshot = BIReportSession.snapshot();
      if (new TextEncoder().encode(JSON.stringify(snapshot)).length > 950_000) throw new Error('Báo cáo quá lớn để lưu. Hãy giảm số ngành hàng hoặc nhân viên đã chọn.');
      const { shop, period, reportDate } = snapshot.data.metadata;
      status('Đang lưu bảng KPI…', false, 'saveHistoryStatus');
      const { error } = await client.from(table).insert({ shop, period, report_date: reportDate, snapshot });
      if (error) throw new Error('Không lưu được báo cáo. Hãy kiểm tra kết nối và thử lại.');
      if (owner !== user?.id) return;
      if (get('historyBtn').getAttribute('aria-expanded') === 'true') await listReports(true);
      if (owner === user?.id) status('Đã lưu báo cáo trong 30 ngày.', false, 'saveHistoryStatus');
    } catch (error) {
      if (owner === user?.id) status(error.message, true, 'saveHistoryStatus');
    } finally {
      get('saveHistoryBtn').disabled = false;
    }
  }

  async function init() {
    const response = await fetch('/bi-cloud.json');
    if (!response.ok) throw new Error('Không tải được cấu hình tài khoản.');
    const config = await response.json();
    if (!config) return status('Đăng nhập và lịch sử đồng bộ chưa được bật. Bạn vẫn có thể quét ảnh và xuất báo cáo.');
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = '/supabase.js';
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
    client = globalThis.supabase.createClient(config.url, config.publishableKey, {
      auth: { storageKey: 'bi-cloud-auth-v1', detectSessionInUrl: false },
    });
    get('loginForm').addEventListener('submit', login);
    get('saveHistoryBtn').addEventListener('click', saveReport);
    document.addEventListener('bi:scan-complete', saveReport);
    get('logoutBtn').addEventListener('click', async () => {
      await client.auth.signOut({ scope: 'local' });
      showAccount(null);
      status('Đã đăng xuất.');
    });
    get('moreHistoryBtn').addEventListener('click', () => listReports(false));
    get('historyBtn').addEventListener('click', () => {
      if (!user) return;
      showHistory(true);
      listReports(true);
    });
    get('closeHistoryBtn').addEventListener('click', () => showHistory(false));
    get('historyPanel').addEventListener('cancel', event => event.preventDefault());
    client.auth.onAuthStateChange((event, session) => {
      showAccount(session);
      if (event === 'INITIAL_SESSION') {
        status('');
      }
    });
  }

  init().catch(() => status('Không kết nối được dịch vụ tài khoản. Bạn vẫn có thể quét ảnh và xuất báo cáo.', true));
})();
