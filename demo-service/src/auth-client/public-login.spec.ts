import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

describe('Portal centralized sign-in', () => {
  let context: vm.Context;
  let elements: Map<string, any>;
  let fetch: ReturnType<typeof vi.fn>;
  let session: Map<string, string>;
  let storage: Map<string, string>;

  beforeEach(() => {
    elements = new Map();
    session = new Map();
    storage = new Map<string, string>();
    fetch = vi.fn();
    context = vm.createContext({
      fetch, console, URLSearchParams, TextEncoder, crypto: webcrypto,
      btoa: (value: string) => Buffer.from(value, 'binary').toString('base64'),
      localStorage: { getItem: (key: string) => storage.get(key) || null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) },
      sessionStorage: { getItem: (key: string) => session.get(key) || null, setItem: (key: string, value: string) => session.set(key, value), removeItem: (key: string) => session.delete(key) },
      window: { location: { origin: 'http://localhost:3001', search: '?code=one-time', pathname: '/' }, history: { replaceState: vi.fn() }, addEventListener: vi.fn() },
      document: { title: 'Portal', getElementById: (id: string) => {
        if (!elements.has(id)) elements.set(id, { hidden: true, value: '', textContent: '', style: {} });
        return elements.get(id);
      } },
    });
    vm.runInContext(readFileSync(new URL('../../public/app.js', import.meta.url), 'utf8'), context);
    vm.runInContext('showToast = () => {};', context);
  });
  const run = (code: string) => vm.runInContext(code, context);

  it('renders a single centralized login button in index.html without direct provider buttons while keeping Profile, Protected API, and Logout', () => {
    const html = readFileSync(new URL('../../public/index.html', import.meta.url), 'utf8');
    const unauthMatch = html.match(/<section[^>]*id="unauth-view"[\s\S]*?<\/section>/);
    expect(unauthMatch).not.toBeNull();
    const unauthSection = unauthMatch![0];

    const buttonMatches = unauthSection.match(/<button\b/g) || [];
    expect(buttonMatches).toHaveLength(1);
    expect(unauthSection).toContain('id="btn-login-central"');
    expect(unauthSection).toContain('onclick="startCentralLogin()"');
    expect(unauthSection).not.toContain('btn-oauth-google');
    expect(unauthSection).not.toContain('btn-oauth-facebook');
    expect(unauthSection).not.toContain('loginWithProvider');
    expect(unauthSection).not.toContain('/auth/login/google');
    expect(unauthSection).not.toContain('/auth/login/facebook');

    const authMatch = html.match(/<section[^>]*id="auth-view"[\s\S]*?<\/section>/);
    expect(authMatch).not.toBeNull();
    const authSection = authMatch![0];
    expect(authSection).toContain('id="user-name-display"');
    expect(authSection).toContain('id="user-email-display"');
    expect(authSection).toContain('id="btn-test-protected-api"');
    expect(authSection).toContain('openLogoutModal()');
    expect(html).toContain('id="logout-modal"');
  });

  it('startCentralLogin redirects to /auth/login, disables the button, and ignores duplicate clicks while busy', async () => {
    const assign = vi.fn();
    context.window.location.assign = assign;

    await run('startCentralLogin()');
    expect(assign).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledWith('http://localhost:3001/auth/login');
    expect(run('state.oauthBusy')).toBe(true);
    expect(elements.get('btn-login-central').disabled).toBe(true);

    // Duplicate click while busy must be ignored
    await run('startCentralLogin()');
    expect(assign).toHaveBeenCalledTimes(1);
  });

  it('startCentralLogin resets busy state and shows error toast if navigation throws', async () => {
    const toast = vi.fn();
    context.showToast = toast;
    context.window.location.assign = vi.fn(() => {
      throw new Error('Navigation blocked');
    });

    await run('startCentralLogin()');
    expect(run('state.oauthBusy')).toBe(false);
    expect(elements.get('btn-login-central').disabled).toBe(false);
    expect(toast).toHaveBeenCalledWith('Navigation blocked', 'error');
  });

  it('does not fetch /auth/providers during portal startup to decide login buttons', () => {
    const appSource = readFileSync(new URL('../../public/app.js', import.meta.url), 'utf8');
    expect(appSource).not.toContain('/auth/providers');
    expect(appSource).not.toContain('refreshProviders');
    expect(appSource).not.toContain('renderProvidersList');
  });

  it('handles cancelled login callback error gracefully with method-agnostic VI/EN copy', async () => {
    const toast = vi.fn();
    context.showToast = toast;
    run('state.lang = "vi"; window.location.search = "?error=oauth_cancelled";');
    await run('handleUrlCallback()');
    expect(toast).toHaveBeenCalledWith('Đã hủy đăng nhập.', 'error');
    expect(toast.mock.calls[0][0]).not.toContain('qua nhà cung cấp');
    expect(context.window.history.replaceState).toHaveBeenCalledWith({}, 'Portal', '/');

    toast.mockClear();
    run('state.lang = "en"; window.location.search = "?error=oauth_cancelled";');
    await run('handleUrlCallback()');
    expect(toast).toHaveBeenCalledWith('Sign-in cancelled.', 'error');
  });

  it('handles general login callback error gracefully with method-agnostic VI/EN copy', async () => {
    const toast = vi.fn();
    context.showToast = toast;
    run('state.lang = "vi"; window.location.search = "?error=Unable%20to%20start%20login%20flow.%20Please%20retry.";');
    await run('handleUrlCallback()');
    expect(toast).toHaveBeenCalledWith(
      'Đăng nhập thất bại: Unable to start login flow. Please retry.',
      'error',
    );
    expect(toast.mock.calls[0][0]).not.toContain('qua nhà cung cấp');
    expect(context.window.history.replaceState).toHaveBeenCalledWith({}, 'Portal', '/');

    toast.mockClear();
    run('state.lang = "en"; window.location.search = "?error=access_denied";');
    await run('handleUrlCallback()');
    expect(toast).toHaveBeenCalledWith('Sign-in failed: access_denied', 'error');
  });

  // Replaced obsolete two-provider button tests with centralized login assertions above

  it('syncUserProfile fetches /auth/me with credentials and renders profile', async () => {
    fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        user: { id: 'usr-no-tenant-123', email: 'solo@example.com', name: 'Solo User', provider: 'google' },
      }),
    });

    await run('syncUserProfile()');

    expect(fetch).toHaveBeenCalledWith('http://localhost:3001/auth/me', {
      credentials: 'include',
    });
    expect(run('state.user.id')).toBe('usr-no-tenant-123');

    const unauthView = elements.get('unauth-view');
    const authView = elements.get('auth-view');
    const nameEl = elements.get('user-name-display');
    const emailEl = elements.get('user-email-display');
    const idEl = elements.get('user-id-display');
    const providerEl = elements.get('user-provider-display');

    expect(unauthView.style.display).toBe('none');
    expect(authView.style.display).toBe('block');
    expect(nameEl.textContent).toBe('Solo User');
    expect(emailEl.textContent).toBe('solo@example.com');
    expect(idEl.textContent).toBe('usr-no-tenant-123');
    expect(providerEl.textContent).toBe('GOOGLE');
  });
  it('renders profile UI cleanly when state.user is set (updateAuthUI)', () => {
    run(`
      state.user = { id: "u-persisted", email: "reload@test.com", name: "Reload User", provider: "facebook" };
      updateAuthUI();
    `);

    const unauthView = elements.get('unauth-view');
    const authView = elements.get('auth-view');
    const nameEl = elements.get('user-name-display');
    const emailEl = elements.get('user-email-display');
    const providerEl = elements.get('user-provider-display');

    expect(unauthView.style.display).toBe('none');
    expect(authView.style.display).toBe('block');
    expect(nameEl.textContent).toBe('Reload User');
    expect(emailEl.textContent).toBe('reload@test.com');
    expect(providerEl.textContent).toBe('FACEBOOK');
  });

  it('regression: ignores seeded stale demo_user in localStorage, stays unauthenticated on failed verification, and renders profile only on successful verification', async () => {
    const toast = vi.fn();

    // 1. Seed stale demo_user in localStorage before page startup
    const freshStorage = new Map<string, string>();
    freshStorage.set('demo_user', JSON.stringify({ id: 'stale-user-999', email: 'stale@legacy.test', name: 'Stale User' }));
    const freshSetItem = vi.fn((key: string, value: string) => freshStorage.set(key, value));
    const freshElements = new Map<string, any>();
    const freshFetch = vi.fn();
    const freshContext = vm.createContext({
      fetch: freshFetch, console, URLSearchParams, TextEncoder, crypto: webcrypto,
      btoa: (value: string) => Buffer.from(value, 'binary').toString('base64'),
      localStorage: { getItem: (key: string) => freshStorage.get(key) || null, setItem: freshSetItem, removeItem: (key: string) => freshStorage.delete(key) },
      sessionStorage: { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() },
      window: { location: { origin: 'http://localhost:3001', search: '', pathname: '/' }, history: { replaceState: vi.fn() }, addEventListener: vi.fn() },
      document: { title: 'Portal', getElementById: (id: string) => {
        if (!freshElements.has(id)) freshElements.set(id, { hidden: true, value: '', textContent: '', style: {} });
        return freshElements.get(id);
      } },
    });

    // Execute app.js in context to simulate page startup/migration
    const appCode = readFileSync(new URL('../../public/app.js', import.meta.url), 'utf8');
    vm.runInContext(appCode, freshContext);
    freshContext.showToast = toast;
    const runFresh = (code: string) => vm.runInContext(code, freshContext);

    // Verify state.user starts null even if stale demo_user existed in localStorage
    expect(runFresh('state.user')).toBeNull();

    // Verify initial UI is unauthenticated
    runFresh('updateAuthUI()');
    const unauthView = freshElements.get('unauth-view');
    const authView = freshElements.get('auth-view');
    expect(unauthView.style.display).toBe('block');
    expect(authView.style.display).toBe('none');

    // 2. Failed verification (401 Unauthorized): remains fail-closed unauthenticated without error toast
    freshFetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({ message: 'Unauthorized' }),
    });
    await runFresh('syncUserProfile()');
    expect(runFresh('state.user')).toBeNull();
    expect(unauthView.style.display).toBe('block');
    expect(authView.style.display).toBe('none');

    // 2b. Failed verification (500 Server error / network failure): remains fail-closed unauthenticated and shows error toast
    freshFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({ message: 'Internal Server Error' }),
    });
    await runFresh('syncUserProfile()');
    expect(runFresh('state.user')).toBeNull();
    expect(unauthView.style.display).toBe('block');
    expect(authView.style.display).toBe('none');
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('Không thể xác thực phiên'), 'error');

    // 2c. Network exception (unreachable service): remains fail-closed unauthenticated and shows error toast
    toast.mockClear();
    freshFetch.mockRejectedValueOnce(new Error('Network offline'));
    await runFresh('syncUserProfile()');
    expect(runFresh('state.user')).toBeNull();
    expect(unauthView.style.display).toBe('block');
    expect(authView.style.display).toBe('none');
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('Không thể xác thực phiên'), 'error');

    // 3. Successful verification (200 OK from GET /auth/me with cookie): transitions to authenticated view
    freshFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        user: { id: 'usr-fresh-100', email: 'fresh@session.test', name: 'Fresh User', provider: 'google' },
      }),
    });
    await runFresh('syncUserProfile()');
    expect(runFresh('state.user')).not.toBeNull();
    expect(runFresh('state.user.id')).toBe('usr-fresh-100');
    expect(unauthView.style.display).toBe('none');
    expect(authView.style.display).toBe('block');
    expect(freshElements.get('user-email-display').textContent).toBe('fresh@session.test');

    // Verify profile is NEVER saved to localStorage
    expect(freshSetItem).not.toHaveBeenCalled();
  });

  it('logs out cleanly, removing user and showing unauthenticated view upon 2xx response', async () => {
    const toast = vi.fn(); context.showToast = toast;
    run(`
      state.user = { id: "u-active", email: "active@test.com" };
      updateAuthUI();
    `);
    fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    });
    await run('logout()');

    expect(fetch).toHaveBeenCalledWith('http://localhost:3001/auth/logout', {
      method: 'POST',
      credentials: 'include',
    });
    expect(run('state.user')).toBeNull();
    expect(run("localStorage.getItem('demo_user')")).toBeNull();

    const unauthView = elements.get('unauth-view');
    const authView = elements.get('auth-view');
    expect(unauthView.style.display).toBe('block');
    expect(authView.style.display).toBe('none');
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('đăng xuất'));
  });

  it('retains authenticated state and displays error toast when logout request fails', async () => {
    const toast = vi.fn(); context.showToast = toast;
    run(`
      state.user = { id: "u-active", email: "active@test.com" };
      updateAuthUI();
    `);
    fetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({ message: 'Logout service unavailable' }),
    });
    await run('logout()');

    expect(fetch).toHaveBeenCalledWith('http://localhost:3001/auth/logout', {
      method: 'POST',
      credentials: 'include',
    });
    expect(run('state.user')).not.toBeNull();
    expect(run('state.user.id')).toBe('u-active');

    const unauthView = elements.get('unauth-view');
    const authView = elements.get('auth-view');
    expect(unauthView.style.display).toBe('none');
    expect(authView.style.display).toBe('block');
    expect(toast).toHaveBeenCalledWith('Logout service unavailable', 'error');
  });

  it('testProtectedApi prompts to sign in if user session is missing', async () => {
    const toast = vi.fn(); context.showToast = toast;
    run('state.user = null;');
    await run('testProtectedApi()');
    expect(fetch).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('đăng nhập trước'), 'error');
  });

  it('testProtectedApi sends GET /auth/protected with cookie credentials (no Authorization header) and renders 200 OK', async () => {
    const toast = vi.fn(); context.showToast = toast;
    run('state.user = { id: "usr-1" };');
    fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => ({
        message: 'Token xác thực thành công qua Auth Service',
        authenticated: true,
        service: 'demo-service',
        user: { id: 'usr-1', email: 'solo@example.com' },
      }),
    });

    await run('testProtectedApi()');

    expect(fetch).toHaveBeenCalledWith('http://localhost:3001/auth/protected', {
      credentials: 'include',
    });

    const statusEl = elements.get('api-test-status');
    const resultEl = elements.get('api-test-result');
    expect(statusEl.textContent).toContain('HTTP 200 OK');
    expect(resultEl.style.display).toBe('block');
    expect(resultEl.textContent).toContain('solo@example.com');
    expect(resultEl.textContent).toContain('Token xác thực thành công');
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('thành công'));
  });

  it('regression: ignores stale legacy token in localStorage and relies solely on session cookie without Authorization header', async () => {
    storage.set('demo_token', 'stale-expired-legacy-token-99999');
    run('state.user = { id: "usr-current", email: "current@example.com" };');

    fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => ({
        message: 'Token xác thực thành công qua Auth Service',
        authenticated: true,
        service: 'demo-service',
        user: { id: 'usr-current', email: 'current@example.com' },
      }),
    });

    await run('testProtectedApi()');

    expect(fetch).toHaveBeenCalledWith('http://localhost:3001/auth/protected', {
      credentials: 'include',
    });
    const callOptions = fetch.mock.calls[0][1];
    expect(callOptions?.headers).toBeUndefined();

    // Also verify syncUserProfile ignores stale token
    fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        user: { id: 'usr-current', email: 'current@example.com' },
      }),
    });
    await run('syncUserProfile()');
    expect(fetch.mock.calls[1][0]).toBe('http://localhost:3001/auth/me');
    expect(fetch.mock.calls[1][1]).toEqual({ credentials: 'include' });
  });

  it('testProtectedApi handles 403 Forbidden for cross-app or inactive token', async () => {
    const toast = vi.fn(); context.showToast = toast;
    run('state.user = { id: "u" };');
    fetch.mockResolvedValueOnce({
      ok: false,
      status: 403,
      statusText: 'Forbidden',
      json: async () => ({ message: 'Application access denied' }),
    });

    await run('testProtectedApi()');

    const statusEl = elements.get('api-test-status');
    const resultEl = elements.get('api-test-result');
    expect(statusEl.textContent).toContain('HTTP 403');
    expect(resultEl.style.display).toBe('block');
    expect(resultEl.textContent).toContain('Application access denied');
    expect(toast).toHaveBeenCalledWith('Application access denied', 'error');
  });

  it('testProtectedApi handles 401 Unauthorized for expired or forged token', async () => {
    const toast = vi.fn(); context.showToast = toast;
    run('state.user = { id: "u" };');
    fetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      json: async () => ({ message: 'Invalid or expired user session' }),
    });

    await run('testProtectedApi()');

    const statusEl = elements.get('api-test-status');
    const resultEl = elements.get('api-test-result');
    expect(statusEl.textContent).toContain('HTTP 401');
    expect(resultEl.style.display).toBe('block');
    expect(toast).toHaveBeenCalledWith('Invalid or expired user session', 'error');
  });

  it('logout cleans up protected api test display', async () => {
    fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    });
    run(`
      state.user = { id: "u" };
      document.getElementById('api-test-result').style.display = 'block';
      document.getElementById('api-test-result').textContent = 'some data';
      document.getElementById('api-test-status').textContent = 'HTTP 200 OK';
    `);
    await run('logout()');

    expect(elements.get('api-test-result').style.display).toBe('none');
    expect(elements.get('api-test-result').textContent).toBe('');
    expect(elements.get('api-test-status').textContent).toBe('');
  });

  it('checkHandshake fetches /status and updates UI without exposing owner credentials', async () => {
    fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        service: 'demo-service',
        status: 'ONLINE',
        handshakeStatus: 'SUCCESS',
        appId: 'demo-app-id',
        handshake: {
          authService: 'CONNECTED',
          applicationStatus: 'ACTIVE',
          appId: 'demo-app-id',
          appName: 'Demo Service Test',
        },
      }),
    });

    await run('checkHandshake()');

    expect(fetch).toHaveBeenCalledWith('http://localhost:3001/status');
    expect(run('state.handshakeStatus')).toBe('CONNECTED');
    const textEl = elements.get('handshake-text');
    expect(textEl.textContent).toContain('Đã kết nối');
    const bannerName = elements.get('banner-app-name');
    expect(bannerName.textContent).toBe('Demo Service Test');
    const bannerStatus = elements.get('banner-app-status');
    expect(bannerStatus.textContent).toBe('ACTIVE');
  });

  it('manages logout confirmation modal state (openLogoutModal, closeLogoutModal, confirmLogout)', async () => {
    const toast = vi.fn(); context.showToast = toast;
    fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    });
    run(`
      state.user = { id: "u-active", email: "active@test.com" };
      openLogoutModal();
    `);

    const modal = elements.get('logout-modal');
    expect(modal.style.display).toBe('flex');

    run('closeLogoutModal();');
    expect(modal.style.display).toBe('none');

    run('openLogoutModal();');
    await run('confirmLogout();');
    expect(modal.style.display).toBe('none');
    expect(run('state.user')).toBeNull();
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('đăng xuất'));
  });

  it('renders user role badge, app owner status, and provider badge accurately', () => {
    run(`
      state.token = "token-user";
      state.user = { id: "u-owner", email: "owner@test.com", appRole: "USER", isAppOwner: true, provider: "google" };
      updateAuthUI();
    `);
    const roleEl = elements.get('user-role-display');
    const ownerEl = elements.get('user-owner-badge');
    const providerEl = elements.get('user-provider-display');
    expect(roleEl.textContent).toContain('USER');
    expect(ownerEl.style.display).toBe('inline-flex');
    expect(ownerEl.textContent).toBe('Chủ Ứng Dụng');
    expect(providerEl.textContent).toBe('GOOGLE');
    expect(providerEl.className).toBe('badge badge-google');

    run(`
      state.user = { id: "u-cust", email: "cust@test.com", appRole: "USER", isAppOwner: false, provider: "facebook" };
      updateAuthUI();
    `);
    expect(roleEl.textContent).toContain('USER');
    expect(ownerEl.style.display).toBe('none');
    expect(providerEl.textContent).toBe('FACEBOOK');
    expect(providerEl.className).toBe('badge badge-facebook');

    run(`
      state.user = { id: "u-pass", email: "pass@test.com", appRole: "USER", isAppOwner: false, provider: "PASSWORD" };
      updateAuthUI();
    `);
    expect(providerEl.textContent).toBe('PASSWORD');
    expect(providerEl.className).toBe('badge badge-neutral');
  });
});
