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
  let lastSilentSaveSig = '';
  const normalizeShopKey = value => String(value || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
  const stripShopCodePrefix = key => key.replace(/^[a-z0-9_-]{2,12}\s*[-–—|:]\s*/i, '').trim();
  const isUnnamedShop = key => !key || key === 'chua dat ten' || key === 'sieu thi';
  const sameShopKey = (a, b) => {
    if (!a || !b) return false;
    if (a === b) return true;
    const sa = stripShopCodePrefix(a);
    const sb = stripShopCodePrefix(b);
    return Boolean(sa && sb && sa === sb);
  };
  const isRealtimeRow = row => row?.period === 'Realtime' || row?.snapshot?.overview?.chosen === 'realtime';
  const hasCumulativeData = row => {
    const ov = row?.snapshot?.overview;
    if (!ov) return false;
    return Number.isFinite(ov.store?.actual)
      || (ov.monthlyCategories || []).some(c => Number.isFinite(c.actual))
      || (ov.people || []).some(p => Number.isFinite(p.revenue));
  };
  const isExplicitStoreRow = row => !isRealtimeRow(row) && (row?.period === 'Lũy kế siêu thị' || row?.snapshot?.overview?.chosen === 'store');
  const isCumulativeFallbackRow = row => !isRealtimeRow(row) && hasCumulativeData(row);
  function cumulativeMonthOf(isoDate) {
    const m = String(isoDate || '').slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return '';
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    d.setUTCDate(d.getUTCDate() - 1);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  }
  function cumulativeDateRange(monthYm) {
    const [year, month] = monthYm.split('-').map(Number);
    const next = new Date(Date.UTC(year, month, 1));
    const nextYm = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`;
    return { start: `${monthYm}-02`, end: `${nextYm}-01` };
  }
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
    saveReportSilent,
    listAvailableMonths,
    listMonthlyStoreReports,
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
        const rDate = String(report.report_date || '').slice(0, 10).split('-').reverse().join('/');
        const label = rDate ? `[${rDate}] ${BIReportSession.filename(report)}` : BIReportSession.filename(report);
        row.insertCell().append(historyAction(report.id, label));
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

  async function saveReportSilent(snapshot) {
    if (!client || !user || !snapshot) return false;
    const owner = user.id;
    try {
      await client.auth.getSession();
      const encoded = JSON.stringify(snapshot);
      if (new TextEncoder().encode(encoded).length > 950_000) return false;
      const sig = `${owner}:${encoded}`;
      if (sig === lastSilentSaveSig) return true;
      const { shop, period, reportDate } = snapshot.data?.metadata || {};
      if (!shop || !reportDate) return false;
      const { error } = await client.from(table).insert({ shop, period: period || 'Lũy kế siêu thị', report_date: reportDate, snapshot });
      if (error || owner !== user?.id) {
        if (owner === user?.id) status('Chưa tự động đồng bộ được lên máy chủ — hãy bấm Lưu báo cáo.', true, 'saveHistoryStatus');
        return false;
      }
      lastSilentSaveSig = sig;
      if (get('historyBtn')?.getAttribute('aria-expanded') === 'true') await listReports(true);
      if (owner === user?.id) status('Đã lưu báo cáo lên máy chủ (60 ngày).', false, 'saveHistoryStatus');
      return true;
    } catch {
      if (owner === user?.id) status('Chưa tự động đồng bộ được lên máy chủ — kiểm tra mạng rồi bấm Lưu báo cáo.', true, 'saveHistoryStatus');
      return false;
    }
  }

  async function listAvailableMonths(shopName = '') {
    const months = new Set();
    const activeIso = typeof readReportDate === 'function' ? readReportDate() : '';
    const todayYm = cumulativeMonthOf(activeIso || new Date().toISOString().slice(0, 10));
    if (/^\d{4}-\d{2}$/.test(todayYm)) months.add(todayYm);
    if (!client || !user) return [...months].sort().reverse();
    const { data, error } = await client.from(table)
      .select('report_date,shop,period')
      .order('report_date', { ascending: false })
      .limit(300);
    if (!error && Array.isArray(data)) {
      const wantShop = normalizeShopKey(shopName);
      for (const row of data) {
        if (row.period === 'Realtime') continue;
        if (wantShop && normalizeShopKey(row.shop) !== wantShop) continue;
        const ym = cumulativeMonthOf(row.report_date);
        if (/^\d{4}-\d{2}$/.test(ym)) months.add(ym);
      }
      if (wantShop && months.size <= 1) {
        for (const row of data) {
          if (row.period === 'Realtime') continue;
          const ym = cumulativeMonthOf(row.report_date);
          if (/^\d{4}-\d{2}$/.test(ym)) months.add(ym);
        }
      }
    }
    return [...months].sort().reverse();
  }

  async function listMonthlyStoreReports(monthYm, shopName = '') {
    if (!client || !user) throw new Error('Hãy đăng nhập tài khoản để gom dữ liệu lịch sử theo tháng.');
    if (!/^\d{4}-\d{2}$/.test(String(monthYm || ''))) throw new Error('Tháng tổng hợp không hợp lệ.');
    const { start, end } = cumulativeDateRange(monthYm);
    const { data, error } = await client.from(table)
      .select('id,shop,period,report_date,created_at,snapshot')
      .gte('report_date', start)
      .lte('report_date', end)
      .order('created_at', { ascending: false })
      .limit(500);
    if (error) throw new Error('Không đọc được lịch sử tháng từ máy chủ.');
    const candidates = (data || []).filter(row => (isExplicitStoreRow(row) || isCumulativeFallbackRow(row)) && hasCumulativeData(row));
    const wantShop = normalizeShopKey(shopName);
    const namedShopKeys = new Set(candidates.map(row => stripShopCodePrefix(normalizeShopKey(row.shop)) || normalizeShopKey(row.shop)).filter(k => !isUnnamedShop(k)));
    let matched = wantShop
      ? candidates.filter(row => sameShopKey(normalizeShopKey(row.shop), wantShop))
      : candidates;
    if (!matched.length && wantShop && candidates.length) {
      const latestShopKey = normalizeShopKey(candidates[0].shop);
      matched = candidates.filter(row => sameShopKey(normalizeShopKey(row.shop), latestShopKey));
    }
    // If the account only has 1 real store in this month, also pick up any "Chưa đặt tên" rows saved before shop finished loading (e.g. mobile quick scan).
    const unnamedFallback = namedShopKeys.size <= 1
      ? candidates.filter(row => isUnnamedShop(normalizeShopKey(row.shop)))
      : [];
    // Prefer latest explicit "Lũy kế siêu thị" row with store/category data per report_date; fall back to latest cumulative row (e.g. saved while on "Nhân viên" tab).
    const byDate = new Map();
    const hasRichStore = row => Number.isFinite(row?.snapshot?.overview?.store?.actual)
      || (row?.snapshot?.overview?.monthlyCategories || []).some(c => Number.isFinite(c.actual));
    const pools = [
      matched.filter(row => isExplicitStoreRow(row) && hasRichStore(row)),
      matched.filter(row => isExplicitStoreRow(row)),
      matched.filter(row => hasRichStore(row)),
      matched,
      unnamedFallback.filter(row => isExplicitStoreRow(row) && hasRichStore(row)),
      unnamedFallback,
    ];
    for (const pool of pools) {
      for (const row of pool) {
        const key = String(row.report_date || '').slice(0, 10);
        if (!key || byDate.has(key)) continue;
        byDate.set(key, row);
      }
    }
    return [...byDate.values()].sort((a, b) => String(a.report_date).localeCompare(String(b.report_date)));
  }

  async function refreshMonthlySummaryPicker() {
    const select = get('monthlySummaryMonth');
    if (!select) return;
    const currentShop = get('shopInput')?.value?.trim() || '';
    const activeIso = typeof readReportDate === 'function' ? readReportDate() : '';
    const preferred = cumulativeMonthOf(activeIso || new Date().toISOString().slice(0, 10));
    const months = await listAvailableMonths(currentShop);
    select.replaceChildren();
    for (const ym of months) {
      const option = document.createElement('option');
      option.value = ym;
      option.textContent = `Tháng ${ym.slice(5, 7)}/${ym.slice(0, 4)}`;
      select.append(option);
    }
    if (months.includes(preferred)) select.value = preferred;
  }

  async function saveReport() {
    if (!user) return;
    const owner = user.id;
    get('saveHistoryBtn').disabled = true;
    try {
      await client.auth.getSession();
      const snapshot = BIReportSession.snapshot();
      const encoded = JSON.stringify(snapshot);
      if (new TextEncoder().encode(encoded).length > 950_000) throw new Error('Báo cáo quá lớn để lưu. Hãy giảm số ngành hàng hoặc nhân viên đã chọn.');
      const { shop, period, reportDate } = snapshot.data.metadata;
      status('Đang lưu bảng KPI…', false, 'saveHistoryStatus');
      const { error } = await client.from(table).insert({ shop, period, report_date: reportDate, snapshot });
      if (error) throw new Error('Không lưu được báo cáo. Hãy kiểm tra kết nối và thử lại.');
      if (owner !== user?.id) return;
      lastSilentSaveSig = `${owner}:${encoded}`;
      if (get('historyBtn').getAttribute('aria-expanded') === 'true') await listReports(true);
      if (owner === user?.id) status('Đã lưu báo cáo trong 60 ngày.', false, 'saveHistoryStatus');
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
      refreshMonthlySummaryPicker().catch(() => {});
    });
    get('monthlySummaryBtn')?.addEventListener('click', async () => {
      if (!user) return;
      const btn = get('monthlySummaryBtn');
      const ym = get('monthlySummaryMonth')?.value;
      btn.disabled = true;
      status('Đang tổng hợp dữ liệu tháng và tạo file Excel…', false, 'historyStatus');
      try {
        const info = await BIReportSession.exportMonthlySummary(ym);
        const count = typeof info === 'number' ? info : info.count;
        const dates = typeof info === 'object' && info?.salesDates?.length ? `: ${info.salesDates.join(', ')}` : '';
        status(`Đã tạo file Excel tổng hợp tháng ${ym.slice(5, 7)}/${ym.slice(0, 4)} (${count} ngày bán${dates}).`, false, 'historyStatus');
      } catch (error) {
        status(error.message || 'Không xuất được file tổng hợp tháng.', true, 'historyStatus');
      } finally {
        btn.disabled = false;
      }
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
