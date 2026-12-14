import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { Application } from '../../../types/application.types';
import { useToast } from '../../../contexts/ToastContext';
import { useLanguage } from '../../../contexts/LanguageContext';
import { providersService } from '../../../services/providers.service';
import {
  IconBox,
  IconCheck,
  IconCopy,
  IconDownload,
  IconGlobe,
  IconKey,
  IconLock,
  IconPlus,
  IconShield,
} from '../../common/Icons';
import './QuickstartPage.css';
import { chooseGuideRedirectUri } from './redirect-uri';

export interface QuickstartPageProps {
  applications: Application[];
  onOpenCreateApp?: () => void;
}

interface ProviderStatus {
  provider: string;
  name: string;
  enabled: boolean;
}

export const QuickstartPage: React.FC<QuickstartPageProps> = ({
  applications,
  onOpenCreateApp,
}) => {
  const { showToast } = useToast();
  const { lang } = useLanguage();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const queryAppId = searchParams.get('appId');
  const [selectedAppId, setSelectedAppId] = useState<string>(() => {
    if (queryAppId && applications.some((a) => a.id === queryAppId || a.appId === queryAppId)) {
      const match = applications.find((a) => a.id === queryAppId || a.appId === queryAppId);
      return match ? match.id : applications[0]?.id || '';
    }
    return applications[0]?.id || '';
  });

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [providersLoading, setProvidersLoading] = useState(false);
  const [providersError, setProvidersError] = useState(false);

  useEffect(() => {
    if (queryAppId) {
      const match = applications.find((a) => a.id === queryAppId || a.appId === queryAppId);
      if (match) {
        setSelectedAppId(match.id);
        return;
      }
    }
    if (!selectedAppId && applications.length > 0) {
      setSelectedAppId(applications[0].id);
    }
  }, [applications, queryAppId, selectedAppId]);

  const hasApps = applications.length > 0;
  const selectedApp = hasApps
    ? applications.find((a) => a.id === selectedAppId || a.appId === selectedAppId) || applications[0]
    : null;

  const appIdDisplay = selectedApp ? (selectedApp.appId || selectedApp.id) : 'YOUR_APP_ID';

  const loadProviders = useCallback(async () => {
    if (!selectedApp) {
      setProviders([]);
      setProvidersError(false);
      return;
    }
    setProvidersLoading(true);
    setProvidersError(false);
    try {
      const list = await providersService.getPublicProviders(selectedApp.appId || selectedApp.id);
      setProviders(list || []);
    } catch {
      setProvidersError(true);
      setProviders([]);
    } finally {
      setProvidersLoading(false);
    }
  }, [selectedApp]);

  useEffect(() => {
    void loadProviders();
  }, [loadProviders]);

  const handleSelectApp = (appId: string) => {
    setSelectedAppId(appId);
    const target = applications.find((a) => a.id === appId);
    if (target?.appId) {
      setSearchParams({ appId: target.appId });
    } else if (target?.id) {
      setSearchParams({ appId: target.id });
    } else {
      setSearchParams({});
    }
  };

  const appTokenPlaceholder = 'apt_your_generated_app_token_here';

  const copyToClipboard = (text: string, label: string, key: string) => {
    if (!hasApps && key === 'appid') {
      showToast(
        lang === 'vi' ? 'Vui lòng tạo ứng dụng trước' : 'Please create an application first',
        'info',
      );
      return;
    }

    const markCopied = () => {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
      showToast(lang === 'vi' ? `Đã sao chép ${label}` : `Copied ${label}`, 'success');
    };

    const fallbackCopy = () => {
      try {
        const textArea = document.createElement('textarea');
        textArea.value = text;
        textArea.style.position = 'fixed';
        textArea.style.left = '-9999px';
        textArea.style.top = '-9999px';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        const successful = document.execCommand('copy');
        document.body.removeChild(textArea);
        if (successful) {
          markCopied();
        } else {
          showToast(lang === 'vi' ? 'Không thể sao chép' : 'Failed to copy', 'error');
        }
      } catch {
        showToast(lang === 'vi' ? 'Không thể sao chép' : 'Failed to copy', 'error');
      }
    };

    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(markCopied).catch(fallbackCopy);
    } else {
      fallbackCopy();
    }
  };

  const authServiceOrigin = window.location.origin;
  const { uri: appRedirectUri, isExample: redirectIsExample } = chooseGuideRedirectUri(
    selectedApp?.allowedRedirectUris,
    window.location.hostname,
  );

  const sdkInstallCmd = `npm install dotenv ${authServiceOrigin}/sdk/auth-service-client-1.1.0.tgz`;
  const sdkInstallLocal = 'npm install dotenv ./auth-service-client-1.1.0.tgz';

  const callbackHint = redirectIsExample
    ? (lang === 'vi'
      ? '# Thay URL ví dụ bằng callback thật của ứng dụng và thêm vào URL quay về được phép.'
      : '# Replace the example URL with your app callback and add it to allowed return URLs.')
    : (lang === 'vi'
      ? '# URL quay về này phải khớp chính xác với URL đã khai báo trong Cài đặt.'
      : '# This return URL must exactly match the one registered in Settings.');

  const envSnippet = `AUTH_SERVICE_URL=${authServiceOrigin}
APP_ID=${appIdDisplay}
APP_TOKEN=${appTokenPlaceholder}
${callbackHint}
REDIRECT_URI=${appRedirectUri}`;

  const moduleSnippet = `import 'dotenv/config';
import { Module } from '@nestjs/common';
import { AuthModule } from 'auth-service-client/nest';
import { AppController } from './app.controller.js';

@Module({
  imports: [
    AuthModule.forRoot({
      authServiceUrl: process.env.AUTH_SERVICE_URL!,
      appId: process.env.APP_ID!,
      appToken: process.env.APP_TOKEN!,
      redirectUri: process.env.REDIRECT_URI!,
      publicAppUrl: new URL(process.env.REDIRECT_URI!).origin,
      successRedirect: '/profile',
    }),
  ],
  controllers: [AppController],
})
export class AppModule {}`;

  const guardSnippet = `import { Controller, Get, UseGuards } from '@nestjs/common';
import { AuthGuard, CurrentUser, type AppUserProfile } from 'auth-service-client/nest';

@Controller()
export class AppController {
  @Get('profile')
  @UseGuards(AuthGuard)
  getProfile(@CurrentUser() user: AppUserProfile) {
    return {
      appId: process.env.APP_ID!,
      user,
    };
  }
}`;

  const frontendSnippet = `<!-- Single Sign-In button: opens the shared Auth Service login page -->
<a href="/auth/login" class="btn-login">Sign In</a>

<!-- Sign out (same-origin POST clears HttpOnly app_session cookie) -->
<script>
  async function signOut() {
    await fetch('/auth/logout', { method: 'POST', credentials: 'include' });
    window.location.reload();
  }
</script>`;

  const renderProviderBadge = (
    providerKey: 'google' | 'facebook',
    displayName: string,
    badgeId: string,
  ) => {
    if (!hasApps) {
      return (
        <span id={badgeId} className="quickstart-provider-badge quickstart-provider-badge--disabled">
          <span className="quickstart-provider-dot quickstart-provider-dot--disabled" />
          {displayName}: {lang === 'vi' ? 'Chưa chọn app' : 'No app'}
        </span>
      );
    }
    if (providersLoading) {
      return (
        <span id={badgeId} className="quickstart-provider-badge quickstart-provider-badge--loading">
          <span className="quickstart-provider-dot quickstart-provider-dot--loading" />
          {displayName}: {lang === 'vi' ? 'Đang kiểm tra…' : 'Checking…'}
        </span>
      );
    }
    if (providersError) {
      return (
        <span id={badgeId} className="quickstart-provider-badge quickstart-provider-badge--error">
          <span className="quickstart-provider-dot quickstart-provider-dot--error" />
          {displayName}: {lang === 'vi' ? 'Lỗi tải' : 'Fetch error'}
        </span>
      );
    }
    const status = providers.find((p) => p.provider === providerKey);
    if (!status) {
      return (
        <span id={badgeId} className="quickstart-provider-badge quickstart-provider-badge--disabled">
          <span className="quickstart-provider-dot quickstart-provider-dot--disabled" />
          {displayName}: {lang === 'vi' ? 'Chưa cấu hình' : 'Not configured'}
        </span>
      );
    }
    const isEnabled = Boolean(status.enabled);
    return (
      <span
        id={badgeId}
        className={`quickstart-provider-badge ${
          isEnabled ? 'quickstart-provider-badge--active' : 'quickstart-provider-badge--disabled'
        }`}
      >
        <span
          className={`quickstart-provider-dot ${
            isEnabled ? 'quickstart-provider-dot--active' : 'quickstart-provider-dot--disabled'
          }`}
        />
        {displayName}: {isEnabled ? (lang === 'vi' ? 'Hoạt động' : 'Active') : (lang === 'vi' ? 'Tắt' : 'Disabled')}
      </span>
    );
  };

  return (
    <div className="quickstart-page">
      {/* Compact Header with App Selector */}
      <header className="quickstart-header-card">
        <div className="quickstart-header-top">
          <div className="quickstart-header-main">
            <div className="quickstart-eyebrow-row">
              <span className="quickstart-eyebrow">NestJS SDK</span>
              <span className="quickstart-eyebrow-sub">auth-service-client/nest</span>
            </div>
            <h1 className="quickstart-title">
              {lang === 'vi' ? 'Kết nối ứng dụng với Auth Service' : 'Connect your app to Auth Service'}
            </h1>
            <p className="quickstart-desc">
              {lang === 'vi'
                ? 'Ứng dụng của bạn chỉ cần một nút Đăng nhập. Auth Service sẽ hiển thị trang chọn mật khẩu, Google hoặc Facebook rồi đưa người dùng trở lại ứng dụng.'
                : 'Your app needs one sign-in button. Auth Service shows password, Google, and Facebook options, then returns the user to your app.'}
            </p>

            <div className="quickstart-provider-chips">
              <span className="quickstart-provider-label">
                {lang === 'vi' ? 'Cách đăng nhập có thể bật:' : 'Available sign-in methods:'}
              </span>
              {renderProviderBadge('google', 'Google', 'badge-status-google')}
              {renderProviderBadge('facebook', 'Facebook', 'badge-status-facebook')}
            </div>
          </div>

          {hasApps ? (
            <div className="quickstart-selector-box">
              <div className="quickstart-selector-header">
                <span className="quickstart-selector-label">
                  {lang === 'vi' ? 'Ứng dụng tích hợp' : 'Target Application'}
                </span>
                {selectedApp && (
                  <span
                    className={`quickstart-status-tag ${
                      selectedApp.status === 'ACTIVE'
                        ? 'quickstart-status-tag--active'
                        : 'quickstart-status-tag--inactive'
                    }`}
                  >
                    {selectedApp.status || 'ACTIVE'}
                  </span>
                )}
              </div>

              <select
                id="select-quickstart-app"
                value={selectedAppId}
                onChange={(e) => handleSelectApp(e.target.value)}
                className="quickstart-app-select"
                aria-label={lang === 'vi' ? 'Chọn ứng dụng' : 'Select application'}
              >
                {applications.map((app) => (
                  <option key={app.id} value={app.id}>
                    {app.name} ({app.appId || app.id.slice(0, 8)})
                  </option>
                ))}
              </select>

              <div className="quickstart-appid-row">
                <span className="quickstart-appid-text" title={appIdDisplay}>
                  {appIdDisplay}
                </span>
                <button
                  type="button"
                  id="btn-copy-quickstart-appid"
                  onClick={() => copyToClipboard(appIdDisplay, 'AppID', 'appid')}
                  className={`quickstart-copy-btn ${copiedKey === 'appid' ? 'quickstart-copy-btn--copied' : ''}`}
                >
                  {copiedKey === 'appid' ? <IconCheck size={13} /> : <IconCopy size={13} />}
                  <span>
                    {copiedKey === 'appid'
                      ? (lang === 'vi' ? 'Đã chép' : 'Copied')
                      : (lang === 'vi' ? 'Sao chép' : 'Copy')}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            <div className="quickstart-empty-card" id="quickstart-empty-state">
              <span className="quickstart-empty-icon" aria-hidden="true">
                <IconBox size={24} />
              </span>
              <h3 className="quickstart-empty-title">
                {lang === 'vi' ? 'Chưa có ứng dụng nào' : 'No applications found'}
              </h3>
              <p className="quickstart-empty-desc">
                {lang === 'vi'
                  ? 'Tạo ứng dụng để lấy AppID/AppToken và khai báo URL quay về sau đăng nhập.'
                  : 'Create an app to get AppID/AppToken and set its return URL after sign-in.'}
              </p>
              {onOpenCreateApp && (
                <button
                  type="button"
                  id="btn-quickstart-create-app"
                  className="btn btn-primary quickstart-create-btn"
                  onClick={onOpenCreateApp}
                >
                  <IconPlus size={14} />
                  <span>{lang === 'vi' ? 'Tạo ứng dụng' : 'Create app'}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      <div className="quickstart-overview" aria-label={lang === 'vi' ? 'Các bước tích hợp' : 'Integration steps'}>
        <span>{lang === 'vi' ? '1. Khai báo URL quay về' : '1. Add return URL'}</span>
        <span>{lang === 'vi' ? '2. Cài SDK' : '2. Install SDK'}</span>
        <span>{lang === 'vi' ? '3. Kết nối backend' : '3. Connect backend'}</span>
        <span>{lang === 'vi' ? '4. Đặt nút Đăng nhập' : '4. Add sign-in button'}</span>
      </div>

      <section id="section-sdk-guide">
        {/* STEP 1: Configure Provider & Redirect URI */}
        <article className="quickstart-card" id="step-configure-provider">
          <div className="quickstart-card-header">
            <div className="quickstart-step-title-area">
              <span className="quickstart-step-num">1</span>
              <div>
                <h2 className="quickstart-step-heading">
                  {lang === 'vi' ? 'Khai báo URL quay về' : 'Add your return URL'}
                </h2>
                <p className="quickstart-step-sub">
                  {lang === 'vi'
                    ? 'Sau khi đăng nhập, người dùng sẽ được đưa về đúng URL này trong ứng dụng của bạn.'
                    : 'After signing in, users return to this exact URL in your app.'}
                </p>
              </div>
            </div>
            {selectedApp && (
              <div className="quickstart-actions-group">
                <button
                  type="button"
                  className="btn btn-secondary quickstart-action-btn"
                  onClick={() => navigate(`/console/applications/${selectedApp.id}/settings`)}
                >
                  {lang === 'vi' ? 'Mở Cài đặt' : 'Open Settings'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary quickstart-action-btn"
                  onClick={() => navigate(`/console/applications/${selectedApp.id}/oauth`)}
                >
                  {lang === 'vi' ? 'Cài đặt đăng nhập' : 'Sign-in settings'}
                </button>
              </div>
            )}
          </div>
          <ul className="quickstart-checklist">
            <li>
              {redirectIsExample
                ? (lang === 'vi'
                  ? 'Ví dụ URL quay về cho ứng dụng public: '
                  : 'Example return URL for a public app: ')
                : (lang === 'vi'
                  ? 'URL quay về đã khai báo cho ứng dụng này: '
                  : 'Return URL registered for this app: ')}
              <code className="quickstart-inline-code">{appRedirectUri}</code>
              {redirectIsExample
                ? (lang === 'vi'
                  ? '. Thay bằng URL HTTPS thực tế, thêm URL đó trong Cài đặt và đặt cùng giá trị cho REDIRECT_URI ở backend.'
                  : '. Replace it with your real HTTPS callback, add it in Settings, and use the same value for REDIRECT_URI in your backend.')
                : (lang === 'vi'
                  ? '. REDIRECT_URI trong backend phải khớp chính xác URL này.'
                  : '. REDIRECT_URI in your backend must match this URL exactly.')}
            </li>
            <li>
              {lang === 'vi'
                ? 'Google/Facebook dùng cấu hình chung của Auth Service khi đã sẵn sàng; bạn không cần tự tạo Client ID/Secret. Nếu dùng credential riêng, mở Cài đặt đăng nhập để lấy callback chính xác cho từng nhà cung cấp.'
                : 'Google/Facebook can use Auth Service credentials; you do not need your own Client ID/Secret. If you use your own credentials, open Sign-in settings for each provider’s exact callback URL.'}
            </li>
            <li>
              {lang === 'vi'
                ? 'AUTH_PUBLIC_URL là địa chỉ công khai do Auth Service quản lý. Backend ứng dụng của bạn chỉ cần AUTH_SERVICE_URL và REDIRECT_URI như các bước bên dưới.'
                : 'AUTH_PUBLIC_URL is managed by Auth Service. Your app backend only needs AUTH_SERVICE_URL and REDIRECT_URI as shown below.'}
            </li>
          </ul>
        </article>

        {/* STEP 2: Install SDK Package 1.1.0 */}
        <article className="quickstart-card" id="step-install-sdk">
          <div className="quickstart-card-header">
            <div className="quickstart-step-title-area">
              <span className="quickstart-step-num">2</span>
              <div>
                <h2 className="quickstart-step-heading">
                  {lang === 'vi' ? 'Cài SDK vào backend' : 'Install the SDK in your backend'}
                </h2>
                <p className="quickstart-step-sub">
                  {lang === 'vi'
                    ? 'Cài gói auth-service-client cùng dotenv vào dự án NestJS.'
                    : 'Install auth-service-client and dotenv in your NestJS project.'}
                </p>
              </div>
            </div>
            <div className="quickstart-actions-group">
              <a
                href="/sdk/auth-service-client-1.1.0.tgz"
                download="auth-service-client-1.1.0.tgz"
                className="btn btn-primary quickstart-action-btn"
                id="btn-download-sdk-tgz"
              >
                <IconDownload size={14} />
                <span>{lang === 'vi' ? 'Tải SDK (.tgz)' : 'Download SDK (.tgz)'}</span>
              </a>
              <button
                type="button"
                id="btn-copy-install-cmd"
                className={`quickstart-copy-btn quickstart-action-btn ${copiedKey === 'install' ? 'quickstart-copy-btn--copied' : ''}`}
                onClick={() => copyToClipboard(sdkInstallCmd, 'npm install', 'install')}
              >
                {copiedKey === 'install' ? <IconCheck size={13} /> : <IconCopy size={13} />}
                <span>
                  {copiedKey === 'install'
                    ? (lang === 'vi' ? 'Đã chép' : 'Copied')
                    : (lang === 'vi' ? 'Sao chép lệnh' : 'Copy command')}
                </span>
              </button>
            </div>
          </div>
          <div className="quickstart-code-section">
            <pre id="snippet-install-sdk" className="quickstart-code-pre">{sdkInstallCmd}</pre>
            <p className="quickstart-fallback-hint">
              {lang === 'vi' ? 'Nếu đã tải file .tgz về máy: ' : 'Or from downloaded tarball: '}
              <code className="quickstart-inline-code">{sdkInstallLocal}</code>
            </p>
            <div className="quickstart-sdk-highlights">
              <div className="quickstart-sdk-highlight">
                <div className="quickstart-sdk-highlight-head">
                  <IconKey size={14} />
                  <span>OAuth 2.0 &amp; PKCE</span>
                </div>
                <p className="quickstart-sdk-highlight-desc">
                  {lang === 'vi'
                    ? 'Tự sinh state, PKCE và đổi mã xác thực dùng một lần với Auth Service.'
                    : 'Handles state, PKCE, and one-time authorization code exchange.'}
                </p>
              </div>
              <div className="quickstart-sdk-highlight">
                <div className="quickstart-sdk-highlight-head">
                  <IconLock size={14} />
                  <span>{lang === 'vi' ? 'Phiên HttpOnly an toàn' : 'HttpOnly Sessions'}</span>
                </div>
                <p className="quickstart-sdk-highlight-desc">
                  {lang === 'vi'
                    ? 'Tự cấp cookie app_session tách biệt theo AppID, kèm chống CSRF khi đăng xuất.'
                    : 'Issues app-scoped HttpOnly cookies with CSRF-protected logout.'}
                </p>
              </div>
              <div className="quickstart-sdk-highlight">
                <div className="quickstart-sdk-highlight-head">
                  <IconShield size={14} />
                  <span>{lang === 'vi' ? 'Sẵn cho NestJS' : 'NestJS Ready'}</span>
                </div>
                <p className="quickstart-sdk-highlight-desc">
                  {lang === 'vi'
                    ? 'Cung cấp sẵn AuthModule, AuthGuard (xác minh fail-closed) và @CurrentUser().'
                    : 'Includes AuthModule, fail-closed AuthGuard, and @CurrentUser().'}
                </p>
              </div>
            </div>
          </div>
        </article>

        {/* STEP 3: Configure .env & AuthModule */}
        <article className="quickstart-card" id="step-configure-env-module">
          <div className="quickstart-card-header">
            <div className="quickstart-step-title-area">
              <span className="quickstart-step-num">3</span>
              <div>
                <h2 className="quickstart-step-heading">
                  {lang === 'vi' ? 'Kết nối backend với Auth Service' : 'Connect your backend to Auth Service'}
                </h2>
                <p className="quickstart-step-sub">
                  {lang === 'vi'
                    ? 'Điền thông tin ứng dụng vào backend và khai báo AuthModule.forRoot().'
                    : 'Add backend credentials to .env and register AuthModule.forRoot().'}
                </p>
              </div>
            </div>
          </div>

          <div className="quickstart-code-section quickstart-code-divider">
            <div className="quickstart-code-header">
              <div className="quickstart-code-title">
                <span className="quickstart-code-filename quickstart-code-filename--primary">.env</span>
                <span className="quickstart-secret-pill">
                  {lang === 'vi' ? 'Chỉ lưu AppToken ở backend' : 'Backend only — keep AppToken secret'}
                </span>
              </div>
              <button
                type="button"
                id="btn-copy-sdk-env"
                className={`quickstart-copy-btn ${copiedKey === 'sdkenv' ? 'quickstart-copy-btn--copied' : ''}`}
                onClick={() => copyToClipboard(envSnippet, '.env', 'sdkenv')}
              >
                {copiedKey === 'sdkenv' ? <IconCheck size={13} /> : <IconCopy size={13} />}
                <span>
                  {copiedKey === 'sdkenv'
                    ? (lang === 'vi' ? 'Đã chép' : 'Copied')
                    : (lang === 'vi' ? 'Sao chép .env' : 'Copy .env')}
                </span>
              </button>
            </div>
            <pre id="snippet-sdk-env" className="quickstart-code-pre">{envSnippet}</pre>
            <p className="quickstart-fallback-hint">
              {lang === 'vi'
                ? 'AUTH_SERVICE_URL là địa chỉ Auth Service bạn đang mở. REDIRECT_URI là URL quay về ứng dụng của bạn; khai báo đúng URL đó trong Cài đặt ứng dụng. AppToken chỉ lưu ở backend.'
                : 'AUTH_SERVICE_URL is the Auth Service address you are using. REDIRECT_URI is your app return URL; register that exact URL in App Settings. Keep AppToken on the backend.'}
            </p>
          </div>

          <div className="quickstart-code-section quickstart-code-section--dark">
            <div className="quickstart-code-header">
              <div className="quickstart-code-title">
                <span className="quickstart-code-filename">app.module.ts</span>
                <span className="quickstart-code-comment">
                  {lang === 'vi'
                    ? 'Tự động tạo GET /auth/login, /auth/callback, /auth/logout (+ /auth/login/* tương thích)'
                    : 'Auto-registers GET /auth/login, /auth/callback, /auth/logout (+ legacy /auth/login/*)'}
                </span>
              </div>
              <button
                type="button"
                id="btn-copy-sdk-init"
                className={`quickstart-copy-btn ${copiedKey === 'sdkinit' ? 'quickstart-copy-btn--copied' : ''}`}
                onClick={() => copyToClipboard(moduleSnippet, 'app.module.ts', 'sdkinit')}
              >
                {copiedKey === 'sdkinit' ? <IconCheck size={13} /> : <IconCopy size={13} />}
                <span>
                  {copiedKey === 'sdkinit'
                    ? (lang === 'vi' ? 'Đã chép' : 'Copied')
                    : (lang === 'vi' ? 'Sao chép' : 'Copy')}
                </span>
              </button>
            </div>
            <pre id="snippet-sdk-init" className="quickstart-code-pre quickstart-code-pre--light">{moduleSnippet}</pre>
            <p className="quickstart-fallback-hint">
              {lang === 'vi'
                ? 'publicAppUrl lấy địa chỉ gốc từ REDIRECT_URI để kiểm tra bảo mật và đưa người dùng về đúng ứng dụng.'
                : 'publicAppUrl derives the app origin from REDIRECT_URI for security checks and the return flow.'}
            </p>
          </div>
        </article>

        {/* STEP 4: AuthGuard, One-Button Frontend & SDK Routes */}
        <article className="quickstart-card" id="step-use-auth-guard">
          <div className="quickstart-card-header">
            <div className="quickstart-step-title-area">
              <span className="quickstart-step-num">4</span>
              <div>
                <h2 className="quickstart-step-heading">
                  {lang === 'vi' ? 'Đặt một nút Đăng nhập' : 'Add one sign-in button'}
                </h2>
                <p className="quickstart-step-sub">
                  {lang === 'vi'
                    ? 'Frontend chỉ gọi GET /auth/login. SDK xử lý chuyển hướng và phiên; dùng AuthGuard cho API cần đăng nhập.'
                    : 'Your frontend calls only GET /auth/login. The SDK handles redirects and sessions; use AuthGuard on protected APIs.'}
                </p>
              </div>
            </div>
          </div>

          <div className="quickstart-code-section quickstart-code-divider">
            <div className="quickstart-code-header">
              <div className="quickstart-code-title">
                <span className="quickstart-code-filename">app.controller.ts</span>
              </div>
              <button
                type="button"
                id="btn-copy-sdk-guard"
                className={`quickstart-copy-btn ${copiedKey === 'sdkguard' ? 'quickstart-copy-btn--copied' : ''}`}
                onClick={() => copyToClipboard(guardSnippet, 'app.controller.ts', 'sdkguard')}
              >
                {copiedKey === 'sdkguard' ? <IconCheck size={13} /> : <IconCopy size={13} />}
                <span>
                  {copiedKey === 'sdkguard'
                    ? (lang === 'vi' ? 'Đã chép' : 'Copied')
                    : (lang === 'vi' ? 'Sao chép' : 'Copy')}
                </span>
              </button>
            </div>
            <pre id="snippet-sdk-guard" className="quickstart-code-pre quickstart-code-pre--light">{guardSnippet}</pre>
          </div>

          <div className="quickstart-code-section quickstart-code-section--dark quickstart-code-divider">
            <div className="quickstart-code-header">
              <div className="quickstart-code-title">
                <span className="quickstart-code-filename quickstart-code-filename--primary">login-button.html</span>
                <span className="quickstart-code-comment">
                  {lang === 'vi'
                    ? 'Khuyến nghị: một nút duy nhất trỏ tới GET /auth/login'
                    : 'Recommended: single button pointing to GET /auth/login'}
                </span>
              </div>
              <button
                type="button"
                id="btn-copy-sdk-frontend"
                className={`quickstart-copy-btn ${copiedKey === 'sdkfrontend' ? 'quickstart-copy-btn--copied' : ''}`}
                onClick={() => copyToClipboard(frontendSnippet, 'login-button.html', 'sdkfrontend')}
              >
                {copiedKey === 'sdkfrontend' ? <IconCheck size={13} /> : <IconCopy size={13} />}
                <span>
                  {copiedKey === 'sdkfrontend'
                    ? (lang === 'vi' ? 'Đã chép' : 'Copied')
                    : (lang === 'vi' ? 'Sao chép' : 'Copy')}
                </span>
              </button>
            </div>
            <pre id="snippet-sdk-frontend" className="quickstart-code-pre quickstart-code-pre--light">{frontendSnippet}</pre>
          </div>

          <div id="table-adapter-endpoints" className="quickstart-endpoints-container">
            <div className="quickstart-endpoints-header">
              <IconGlobe size={15} />
              <h3 className="quickstart-endpoints-title">
                {lang === 'vi' ? '5 tuyến /auth/* tự động' : '5 Built-in /auth/* Routes'}
              </h3>
            </div>
            <div className="quickstart-table-wrapper">
              <table className="quickstart-table">
                <thead>
                  <tr>
                    <th className="quickstart-table-method-col">Method</th>
                    <th className="quickstart-table-path-col">Endpoint</th>
                    <th>{lang === 'vi' ? 'Chức năng' : 'Purpose'}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><span className="quickstart-method-tag quickstart-method-tag--get">GET</span></td>
                    <td className="quickstart-endpoint-path">/auth/login</td>
                    <td>
                      <span className="quickstart-route-badge quickstart-route-badge--recommended">
                        {lang === 'vi' ? 'Khuyến nghị' : 'Recommended'}
                      </span>{' '}
                      {lang === 'vi'
                        ? 'Khởi tạo đăng nhập tập trung (POST /auth/flows) và mở trang đăng nhập chung của Auth Service (email/mật khẩu + Google/Facebook đang bật của app)'
                        : 'Starts centralized login (POST /auth/flows) and opens the shared Auth Service login page (email/password + enabled per-app Google/Facebook)'}
                    </td>
                  </tr>
                  <tr>
                    <td><span className="quickstart-method-tag quickstart-method-tag--get">GET</span></td>
                    <td className="quickstart-endpoint-path">/auth/callback</td>
                    <td>{lang === 'vi' ? 'Đổi code lấy cookie phiên & redirect về successRedirect' : 'Exchange code for session cookie & redirect'}</td>
                  </tr>
                  <tr>
                    <td><span className="quickstart-method-tag quickstart-method-tag--post">POST</span></td>
                    <td className="quickstart-endpoint-path">/auth/logout</td>
                    <td>{lang === 'vi' ? 'Đăng xuất (kiểm tra CSRF & xóa cookie)' : 'Sign out (CSRF-protected cookie clear)'}</td>
                  </tr>
                  <tr>
                    <td><span className="quickstart-method-tag quickstart-method-tag--get">GET</span></td>
                    <td className="quickstart-endpoint-path">/auth/login/google</td>
                    <td>
                      <span className="quickstart-route-badge quickstart-route-badge--compat">
                        {lang === 'vi' ? 'Chỉ tương thích' : 'Compatibility only'}
                      </span>{' '}
                      {lang === 'vi'
                        ? 'Đường cũ đi thẳng tới Google; chỉ dùng khi cần tương thích'
                        : 'Legacy direct Google route; use only for compatibility'}
                    </td>
                  </tr>
                  <tr>
                    <td><span className="quickstart-method-tag quickstart-method-tag--get">GET</span></td>
                    <td className="quickstart-endpoint-path">/auth/login/facebook</td>
                    <td>
                      <span className="quickstart-route-badge quickstart-route-badge--compat">
                        {lang === 'vi' ? 'Chỉ tương thích' : 'Compatibility only'}
                      </span>{' '}
                      {lang === 'vi'
                        ? 'Đường cũ đi thẳng tới Facebook; chỉ dùng khi cần tương thích'
                        : 'Legacy direct Facebook route; use only for compatibility'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </article>
      </section>
    </div>
  );
};

export default QuickstartPage;
