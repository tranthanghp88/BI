(() => {
  const get = id => document.getElementById(id);
  const pageSize = 20;
  const table = 'bi_scan_reports';
  let client;
  let user;
  let offset = 0;
  let generation = 0;
  let listOwner;

  function status(message, error = false) {
    get('accountStatus').textContent = message;
    get('accountStatus').classList.toggle('error', error);
  }

  function show(id, visible) {
    get(id).classList.toggle('hidden', !visible);
  }

  function showAccount(session) {
    const previous = user?.id;
    user = session?.user;
    show('loginForm', !user);
    show('historyPanel', Boolean(user));
    show('saveHistoryBtn', Boolean(user));
    get('accountTitle').textContent = user ? `Tài khoản ${user.email?.split('@')[0] || ''} · Lịch sử` : 'Đăng nhập và lịch sử';
    if (previous && previous !== user?.id) {
      generation++;
      listOwner = null;
      get('historyList').replaceChildren();
      BIReportSession.closeCloudReport();
    }
  }

  const date = value => new Date(value).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

  async function openReport(id, button) {
    const owner = user?.id;
    button.disabled = true;
    try {
      const { data, error } = await client.from(table).select('snapshot').eq('id', id).maybeSingle();
      if (owner !== user?.id) return;
      if (error) throw error;
      if (!data) {
        await listReports(true);
        return status('Báo cáo đã hết hạn hoặc không còn truy cập được.', true);
      }
      BIReportSession.open(data.snapshot);
      status('Đã mở báo cáo đã lưu.');
    } catch (error) {
      status(error.message || 'Không mở được báo cáo.', true);
    } finally {
      button.disabled = false;
    }
  }

  async function listReports(reset) {
    if (!user) return;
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
        const row = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'button secondary';
        button.textContent = `${report.shop} · ${report.period || 'Chưa đặt kỳ'} · Lưu ${date(report.created_at)} · Hết hạn ${date(report.expires_at)}`;
        button.addEventListener('click', () => openReport(report.id, button));
        row.append(button);
        list.append(row);
      }
      if (reset && !data.length) {
        const row = document.createElement('li');
        row.textContent = 'Chưa có báo cáo đã lưu.';
        list.append(row);
      }
      offset = start + Math.min(data.length, pageSize);
      listOwner = owner;
      show('moreHistoryBtn', data.length > pageSize);
      status('');
    } catch {
      if (request === generation) status('Không tải được lịch sử. Hãy kiểm tra kết nối rồi mở lại mục Lịch sử.', true);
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
      await listReports(true);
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
    get('accountPanel').open = true;
    try {
      const snapshot = BIReportSession.snapshot();
      if (new TextEncoder().encode(JSON.stringify(snapshot)).length > 950_000) throw new Error('Báo cáo quá lớn để lưu. Hãy giảm số ngành hàng hoặc nhân viên đã chọn.');
      const { shop, period, reportDate } = snapshot.data.metadata;
      status('Đang lưu bảng KPI…');
      const { error } = await client.from(table).insert({ shop, period, report_date: reportDate, snapshot });
      if (error) throw new Error('Không lưu được báo cáo. Hãy kiểm tra kết nối và thử lại.');
      if (owner !== user?.id) return;
      await listReports(true);
      if (owner === user?.id) status('Đã lưu báo cáo trong 30 ngày.');
    } catch (error) {
      status(error.message, true);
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
    get('logoutBtn').addEventListener('click', async () => {
      await client.auth.signOut({ scope: 'local' });
      showAccount(null);
      status('Đã đăng xuất.');
    });
    get('moreHistoryBtn').addEventListener('click', () => listReports(false));
    get('accountPanel').addEventListener('toggle', () => {
      if (get('accountPanel').open && user) listReports(true);
    });
    client.auth.onAuthStateChange((event, session) => {
      showAccount(session);
      if (session && listOwner !== session.user.id && get('accountPanel').open && event !== 'SIGNED_IN') {
        setTimeout(() => listReports(true), 0);
      } else if (!session && event === 'INITIAL_SESSION') {
        status('Dùng mã nhân viên để đăng nhập. Khách vẫn có thể quét và xuất báo cáo.');
      }
    });
  }

  init().catch(() => status('Không kết nối được dịch vụ tài khoản. Bạn vẫn có thể quét ảnh và xuất báo cáo.', true));
})();
