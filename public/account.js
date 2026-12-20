(() => {
  const get = id => document.getElementById(id);
  const pageSize = 20;
  const table = 'bi_scan_reports';
  const prefsTable = 'bi_account_preferences';
  const rosterKey = 'bi_manual_roster_v1';
  const shopsKey = 'bi_shops_v1';
  let client;
  let authConfig;
  let user;
  let offset = 0;
  let generation = 0;
  let prefsTableMissing = false;
  globalThis.BIAccount = {
    async sessionToken() {
      if (!client || !user) return null;
      const { data } = await client.auth.getSession();
      return data.session?.access_token || null;
    },
    readRoster: owner => preferenceRequest(owner, 'roster', rosterKey),
    saveRoster: (owner, roster) => preferenceRequest(owner, 'roster', rosterKey, roster),
    readShops: owner => preferenceRequest(owner, 'shops', shopsKey),
    saveShops: (owner, shops) => preferenceRequest(owner, 'shops', shopsKey, shops),
  };

  function isMissingPrefsTable(error) {
    if (!error) return false;
    const code = String(error.code || '');
    const msg = String(error.message || '');
    return code === 'PGRST205' || code === '42P01' || error.status === 404 ||
      /bi_account_preferences|schema cache|does not exist/i.test(msg);
  }

  async function requireSession(owner) {
    if (!client || !owner || user?.id !== owner) throw new Error('Tài khoản đã thay đổi.');
    const { data, error } = await client.auth.getSession();
    const session = data?.session;
    if (error || session?.user?.id !== owner || !session.access_token || user?.id !== owner) {
      throw new Error('Phiên đăng nhập đã thay đổi.');
    }
    return session;
  }

  async function legacyMetadataRequest(owner, session, key, value) {
    const headers = { apikey: authConfig.publishableKey, Authorization: `Bearer ${session.access_token}` };
    const options = { headers, cache: 'no-store', signal: AbortSignal.timeout(10000) };
    if (value !== undefined) {
      headers['Content-Type'] = 'application/json';
      options.method = 'PUT';
      options.body = JSON.stringify({ data: { [key]: value } });
    }
    const response = await fetch(`${authConfig.url}/auth/v1/user`, options);
    if (!response.ok) throw new Error('Không đồng bộ được danh sách.');
    const payload = await response.json();
    const account = payload.user ?? payload;
    if (account.id !== owner) throw new Error('Phiên đăng nhập đã thay đổi.');
    const saved = account.user_metadata?.[key] ?? null;
    if (value !== undefined && value !== null && !saved) throw new Error('Dịch vụ chưa xác nhận lưu danh sách.');
    return saved;
  }

  async function clearLegacyMetadata(owner, session, key) {
    if (session.user?.user_metadata?.[key] == null) return;
    try {
      await legacyMetadataRequest(owner, session, key, null);
    } catch { /* Best-effort cleanup of legacy JWT metadata. */ }
  }

  async function writePreferenceRow(owner, column, value) {
    const now = new Date().toISOString();
    const updated = await client.from(prefsTable)
      .update({ [column]: value, updated_at: now })
      .eq('owner_id', owner)
      .select(column)
      .maybeSingle();
    if (updated.error) return updated;
    if (updated.data) return updated;
    const inserted = await client.from(prefsTable)
      .insert({ owner_id: owner, [column]: value, updated_at: now })
      .select(column)
      .single();
    if (inserted.error?.code === '23505') {
      return client.from(prefsTable)
        .update({ [column]: value, updated_at: now })
        .eq('owner_id', owner)
        .select(column)
        .single();
    }
    return inserted;
  }

  async function preferenceRequest(owner, column, legacyKey, value) {
    const session = await requireSession(owner);
    if (!prefsTableMissing) {
      if (value === undefined) {
        const { data, error } = await client.from(prefsTable).select(column).eq('owner_id', owner).maybeSingle();
        if (user?.id !== owner) throw new Error('Phiên đăng nhập đã thay đổi.');
        if (!error) {
          if (data && data[column] != null) return data[column];
          // Migrate legacy user_metadata value into the dedicated table once, then clear JWT metadata.
          const legacy = session.user?.user_metadata?.[legacyKey] ?? await legacyMetadataRequest(owner, session, legacyKey).catch(() => null);
          if (legacy != null) {
            const migrated = await writePreferenceRow(owner, column, legacy);
            if (!migrated.error) await clearLegacyMetadata(owner, session, legacyKey);
            return legacy;
          }
          return null;
        }
        if (isMissingPrefsTable(error)) prefsTableMissing = true;
        else throw new Error('Không đồng bộ được danh sách.');
      } else {
        const { data, error } = await writePreferenceRow(owner, column, value);
        if (user?.id !== owner) throw new Error('Phiên đăng nhập đã thay đổi.');
        if (!error) {
          await clearLegacyMetadata(owner, session, legacyKey);
          return data?.[column] ?? value;
        }
        if (isMissingPrefsTable(error)) prefsTableMissing = true;
        else throw new Error('Không đồng bộ được danh sách.');
      }
    }
    return legacyMetadataRequest(owner, session, legacyKey, value);
  }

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
    if (previous !== user?.id) prefsTableMissing = false;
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

  function loginError(error) {
    if (error.status === 429 || error.code === 'over_request_rate_limit') return 'Có quá nhiều lần đăng nhập. Hãy thử lại sau.';
    if (error.code === 'invalid_credentials' || error.code === 'user_not_found') {
      return 'Mã kho hoặc mật khẩu chưa đúng. Nếu đã nhập đúng, nhờ quản trị viên kiểm tra tài khoản đã được cấp.';
    }
    if (error.code === 'email_not_confirmed') return 'Tài khoản chưa được xác nhận. Nhờ quản trị viên kích hoạt tài khoản.';
    if (error.code === 'user_banned') return 'Tài khoản đang bị khóa. Liên hệ quản trị viên để kiểm tra.';
    if (error.code === 'email_provider_disabled') return 'Dịch vụ đăng nhập bằng mật khẩu đang tắt. Liên hệ quản trị viên.';
    if (error.name === 'AuthRetryableFetchError' || error instanceof TypeError || error.status >= 500) {
      return 'Chưa kết nối được dịch vụ đăng nhập. Kiểm tra mạng rồi thử lại.';
    }
    return 'Không đăng nhập được. Hãy thử lại hoặc liên hệ quản trị viên.';
  }

  async function login(event) {
    event.preventDefault();
    const username = get('accountUser');
    const password = get('accountPassword');
    const normalized = username.value.normalize('NFKC').trim().toLowerCase();
    const code = normalized.match(/^([a-z0-9_-]{2,})(?:@bi\.skst\.vercel\.app|\s*[-–—|]\s*\p{L}[^\r\n]*)?$/u)?.[1];
    username.removeAttribute('aria-invalid');
    password.removeAttribute('aria-invalid');
    if (!code) {
      username.setAttribute('aria-invalid', 'true');
      username.focus();
      return status('Nhập mã kho từ 2 ký tự. Dùng chữ cái không dấu, số, dấu gạch ngang hoặc gạch dưới.', true);
    }
    if (!password.value) {
      password.setAttribute('aria-invalid', 'true');
      password.focus();
      return status('Nhập mật khẩu của tài khoản BI.', true);
    }
    username.value = code;
    get('loginBtn').disabled = true;
    status('Đang đăng nhập…');
    try {
      const { data, error } = await client.auth.signInWithPassword({
        email: `${code}@bi.skst.vercel.app`,
        password: password.value,
      });
      if (error) throw error;
      if (!data.session) throw new Error('Không có phiên đăng nhập.');
      showAccount(data.session);
      status('');
      get('accountPanel').open = false;
      get('accountTitle').focus();
    } catch (error) {
      status(loginError(error), true);
    } finally {
      get('loginBtn').disabled = false;
      password.value = '';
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
    authConfig = config;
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
