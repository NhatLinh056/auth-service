import React, { useState, useEffect, useCallback } from 'react';
import { useLanguage } from '../../../contexts/LanguageContext';
import { useToast } from '../../../contexts/ToastContext';
import { providersService } from '../../../services/providers.service';
import { IconAlertTriangle, IconCheck, IconRefresh, IconSettings, IconX } from '../../common/Icons';
import { useModalA11y } from '../../../hooks/useModalA11y';
import type { Application } from '../../../types/application.types';
import type { CredentialMode, SanitizedOAuthProvider, UpdateOAuthProviderPayload } from '../../../types/provider.types';

export interface AppOAuthSubTabProps {
  app: Application;
}

// Custom Switch Component with loading state
interface SwitchProps {
  checked: boolean;
  disabled?: boolean;
  loading?: boolean;
  onChange: () => void;
  ariaLabel: string;
  title?: string;
  id?: string;
}

const Switch: React.FC<SwitchProps> = ({
  checked,
  disabled = false,
  loading = false,
  onChange,
  ariaLabel,
  title,
  id,
}) => {
  return (
    <button
      type="button"
      id={id}
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      title={title}
      disabled={disabled || loading}
      onClick={onChange}
      className={`toggle-switch ${checked ? 'toggle-switch--checked' : ''}`}
    >
      <span className="toggle-switch-thumb">
        {loading && <span className="toggle-switch-spinner" aria-hidden="true" />}
      </span>
    </button>
  );
};

const isSelectedReady = (provider?: SanitizedOAuthProvider): boolean => {
  if (!provider) return false;
  if (typeof provider.isConfigured === 'boolean') return provider.isConfigured;
  return Boolean(provider.clientId?.trim() && provider.hasSecret);
};

export const AppOAuthSubTab: React.FC<AppOAuthSubTabProps> = ({ app }) => {
  const { lang } = useLanguage();
  const { showToast } = useToast();

  const [providers, setProviders] = useState<SanitizedOAuthProvider[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [togglingProvider, setTogglingProvider] = useState<string | null>(null);

  // Configure modal states
  const [configuringProvider, setConfiguringProvider] = useState<SanitizedOAuthProvider | null>(null);
  const [modalClientId, setModalClientId] = useState('');
  const [modalMode, setModalMode] = useState<CredentialMode>('SHARED');
  const [modalClientSecret, setModalClientSecret] = useState('');
  const [modalShowSecret, setModalShowSecret] = useState(false);
  const [modalIsEnabled, setModalIsEnabled] = useState(false);
  const [isSavingConfig, setIsSavingConfig] = useState(false);

  const { handleBackdropClick } = useModalA11y(
    Boolean(configuringProvider),
    () => setConfiguringProvider(null),
    isSavingConfig,
  );

  // Load OAuth providers
  const loadProviders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await providersService.findAllByApplication(app.id);
      setProviders(data);
    } catch (err: any) {
      const msg = err?.message || (lang === 'vi' ? 'Lỗi tải danh sách phương thức xác thực' : 'Failed to load sign-in providers');
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [app.id, lang, showToast]);

  useEffect(() => {
    void loadProviders();
  }, [loadProviders]);

  // Handle quick toggle provider from row
  const handleToggle = async (providerKey: string) => {
    if (togglingProvider) return;
    const current = providers.find((p) => p.provider.toUpperCase() === providerKey.toUpperCase());
    const displayName = current?.name || providerKey;

    if (!current?.isEnabled && !isSelectedReady(current)) {
      showToast(
        lang === 'vi'
          ? `${displayName} chưa sẵn sàng. Hãy mở Cấu hình để chọn cách kết nối.`
          : `${displayName} is not ready. Open Configure to choose a connection method.`,
        'error',
      );
      return;
    }

    setTogglingProvider(providerKey);
    try {
      const updated = await providersService.toggle(app.id, providerKey);
      setProviders((prev) =>
        prev.map((p) =>
          p.provider.toUpperCase() === providerKey.toUpperCase() ? updated : p
        )
      );

      showToast(
        lang === 'vi'
          ? `Đã ${updated.isEnabled ? 'bật' : 'tắt'} thành công phương thức ${displayName}.`
          : `Successfully ${updated.isEnabled ? 'enabled' : 'disabled'} ${displayName}.`,
        'success'
      );
    } catch (err: any) {
      showToast(err.message || 'Lỗi thay đổi trạng thái phương thức OAuth', 'error');
    } finally {
      setTogglingProvider(null);
    }
  };

  // Open Configure Modal and populate form values
  const handleOpenConfigure = (p: SanitizedOAuthProvider) => {
    setConfiguringProvider(p);
    setModalMode(p.credentialMode || 'APP_CONFIGURED');
    setModalClientId(p.clientId || '');
    setModalClientSecret('');
    setModalShowSecret(false);
    setModalIsEnabled(Boolean(p.isEnabled));
  };

  // Save Provider Configuration from Modal
  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configuringProvider) return;

    if (modalIsEnabled && modalMode === 'SHARED' && !configuringProvider.sharedAvailable) {
      showToast(lang === 'vi' ? 'Auth Service chưa cấu hình provider này.' : 'Auth Service has not configured this provider.', 'error');
      return;
    }

    if (modalIsEnabled && modalMode === 'APP_CONFIGURED' && !modalClientId.trim()) {
      showToast(
        lang === 'vi' ? 'Vui lòng nhập Client ID trước khi kích hoạt' : 'Please provide Client ID before enabling',
        'error'
      );
      return;
    }

    if (modalIsEnabled && modalMode === 'APP_CONFIGURED' && !modalClientSecret.trim() && !configuringProvider.hasSecret) {
      showToast(
        lang === 'vi' ? 'Vui lòng nhập Client Secret trước khi kích hoạt' : 'Please provide Client Secret before enabling',
        'error'
      );
      return;
    }

    setIsSavingConfig(true);
    try {
      const payload: UpdateOAuthProviderPayload = {
        credentialMode: modalMode,
        isEnabled: modalIsEnabled,
      };
      if (modalMode === 'APP_CONFIGURED') {
        payload.clientId = modalClientId.trim();
        if (modalClientSecret.trim()) payload.clientSecret = modalClientSecret.trim();
      }

      const updated = await providersService.update(
        app.id,
        configuringProvider.provider,
        payload
      );

      setProviders((prev) =>
        prev.map((p) =>
          p.provider.toUpperCase() === configuringProvider.provider.toUpperCase() ? updated : p
        )
      );

      showToast(
        lang === 'vi'
          ? `Đã lưu cấu hình ${configuringProvider.name || configuringProvider.provider} thành công.`
          : `Configuration for ${configuringProvider.name || configuringProvider.provider} saved successfully.`,
        'success'
      );

      setConfiguringProvider(null);
    } catch (err: any) {
      showToast(err.message || 'Lỗi lưu cấu hình OAuth Provider', 'error');
    } finally {
      setIsSavingConfig(false);
    }
  };

  const copyCallbackUrl = (url: string) => {
    navigator.clipboard
      .writeText(url)
      .then(() => {
        showToast(lang === 'vi' ? 'Đã sao chép Callback URL vào clipboard' : 'Callback URL copied to clipboard', 'success');
      })
      .catch(() => {
        showToast('Failed to copy Callback URL', 'error');
      });
  };

  const googleProvider = providers.find((p) => p.provider.toUpperCase() === 'GOOGLE');
  const facebookProvider = providers.find((p) => p.provider.toUpperCase() === 'FACEBOOK');

  const isGoogleEnabled = googleProvider ? googleProvider.isEnabled : false;
  const isFacebookEnabled = facebookProvider ? facebookProvider.isEnabled : false;
  const googleConfigured = isSelectedReady(googleProvider);
  const facebookConfigured = isSelectedReady(facebookProvider);
  const modalHasPerAppPair = modalMode === 'SHARED'
    ? Boolean(configuringProvider?.sharedAvailable)
    : Boolean(modalClientId.trim() && (modalClientSecret.trim() || configuringProvider?.hasSecret));

  const googleToggleHint = !googleConfigured
    ? (lang === 'vi'
        ? 'Hãy mở Cấu hình để chọn cách kết nối.'
        : 'Open Configure to choose a connection method.')
    : undefined;
  const facebookToggleHint = !facebookConfigured
    ? (lang === 'vi'
        ? 'Hãy mở Cấu hình để chọn cách kết nối.'
        : 'Open Configure to choose a connection method.')
    : undefined;

  const isGoogleToggling = togglingProvider === 'GOOGLE';
  const isFacebookToggling = togglingProvider === 'FACEBOOK';

  const authOrigin = window.location.origin;
  const modalCallbackUrl = configuringProvider?.callbackUrl ||
    `${authOrigin}/auth/oauth/${configuringProvider?.provider.toLowerCase()}/callback`;

  const portalHref = configuringProvider?.provider === 'GOOGLE'
    ? 'https://console.cloud.google.com/auth/clients'
    : 'https://developers.facebook.com/apps/';

  return (
    <div id="app-view-oauth" className="page-container page-container--narrow" style={{ margin: 0 }}>
      {/* Unified OAuth Card Panel */}
      <div className="card-panel">
        {/* Card Header */}
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              {lang === 'vi' ? 'Đăng nhập bằng Google hoặc Facebook' : 'Google and Facebook sign-in'}
            </h2>
            <p className="card-subtitle">
              {lang === 'vi'
                ? 'Dùng cấu hình chung để bật đăng nhập nhanh. Nếu cần quản lý Google/Meta riêng, hãy chọn cấu hình riêng cho ứng dụng.'
                : 'Use shared settings for quick setup. Choose app-specific settings if you need your own Google/Meta account.'}
            </p>
          </div>
        </div>

        {loading ? (
          <div className="panel-body card-stack">
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <div className="skeleton-bar" style={{ width: 38, height: 38, borderRadius: 8 }} />
              <div style={{ flex: 1 }}>
                <div className="skeleton-bar" style={{ height: 16, width: '35%', marginBottom: 8 }} />
                <div className="skeleton-bar" style={{ height: 12, width: '60%' }} />
              </div>
              <div className="skeleton-bar" style={{ width: 80, height: 30, borderRadius: 6 }} />
              <div className="skeleton-bar" style={{ width: 44, height: 24, borderRadius: 12 }} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <div className="skeleton-bar" style={{ width: 38, height: 38, borderRadius: 8 }} />
              <div style={{ flex: 1 }}>
                <div className="skeleton-bar" style={{ height: 16, width: '35%', marginBottom: 8 }} />
                <div className="skeleton-bar" style={{ height: 12, width: '60%' }} />
              </div>
              <div className="skeleton-bar" style={{ width: 80, height: 30, borderRadius: 6 }} />
              <div className="skeleton-bar" style={{ width: 44, height: 24, borderRadius: 12 }} />
            </div>
          </div>
        ) : error ? (
          <div className="panel-body">
            <div className="error-alert" role="alert" id="oauth-providers-error" style={{ marginBottom: 0 }}>
              <div className="error-alert-content">
                <IconAlertTriangle size={16} />
                <span>{error}</span>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void loadProviders()}
              >
                <IconRefresh size={13} />
                <span>{lang === 'vi' ? 'Thử lại' : 'Retry'}</span>
              </button>
            </div>
          </div>
        ) : (
          <div>
            {/* 1. Google Row */}
            <div className="provider-row">
              <div className="provider-row-main">
                <div className="provider-brand-box provider-brand-box--google">
                  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#EA4335" d="M12 5c1.6 0 3 .6 4.1 1.6l3.1-3.1C17.3 1.7 14.8 1 12 1 7.5 1 3.7 3.6 1.9 7.3l3.7 2.9C6.5 7.4 9 5 12 5z" />
                    <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.7l3.7 2.9c2.2-2 3.7-5 3.7-8.8z" />
                    <path fill="#FBBC05" d="M5.6 14.8c-.2-.7-.4-1.5-.4-2.3s.2-1.6.4-2.3L1.9 7.3C.7 9.7 0 12.3 0 15s.7 5.3 1.9 7.7l3.7-2.9z" />
                    <path fill="#34A853" d="M12 23c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3 0-5.5-2.4-6.4-5.2L1.9 16c1.8 3.7 5.6 7 10.1 7z" />
                  </svg>
                </div>

                <div style={{ minWidth: 0 }}>
                  <div className="inline-code-row" style={{ flexWrap: 'wrap', marginBottom: 2 }}>
                    <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-main)' }}>Google</span>
                    {googleProvider && <span className="badge badge-neutral">{googleProvider.credentialMode === 'SHARED' ? (lang === 'vi' ? 'Dùng chung' : 'Shared') : (lang === 'vi' ? 'Cấu hình riêng' : 'App-specific')}</span>}
                    {googleProvider?.credentialMode === 'APP_CONFIGURED' && googleProvider.hasSecret && (
                      <span className="badge badge-success">
                        <IconCheck size={11} />
                        <span>Secret</span>
                      </span>
                    )}
                    {!googleConfigured && (
                      <span className="badge badge-neutral" id="badge-unconfigured-google">
                        {lang === 'vi' ? 'Chưa sẵn sàng' : 'Not ready'}
                      </span>
                    )}
                  </div>
                  <p className="card-subtitle">
                    {lang === 'vi'
                      ? 'Cho người dùng đăng nhập bằng tài khoản Google.'
                      : 'Let users sign in with a Google account.'}
                  </p>
                  {!googleConfigured && (
                    <p className="form-hint" id="hint-unconfigured-google" style={{ marginTop: 4 }}>
                      {lang === 'vi'
                        ? 'Bấm Cấu hình để xem cách bật Google.'
                        : 'Open Configure to see how to enable Google.'}
                    </p>
                  )}
                </div>
              </div>

              <div className="provider-row-controls">
                <button
                  type="button"
                  id="btn-config-google"
                  className="btn btn-secondary btn-sm"
                  onClick={() => googleProvider && handleOpenConfigure(googleProvider)}
                >
                  <IconSettings size={13} />
                  <span>{lang === 'vi' ? 'Cấu hình' : 'Configure'}</span>
                </button>

                <div className="provider-divider-v" aria-hidden="true" />

                <div className="inline-code-row" style={{ gap: 10 }}>
                  <Switch
                    id="toggle-oauth-google"
                    checked={isGoogleEnabled}
                    disabled={togglingProvider !== null || (!isGoogleEnabled && !googleConfigured)}
                    loading={isGoogleToggling}
                    title={googleToggleHint}
                    onChange={() => handleToggle('GOOGLE')}
                    ariaLabel={lang === 'vi' ? 'Bật hoặc tắt Google OAuth' : 'Toggle Google OAuth'}
                  />

                  <span className={`status-pill ${isGoogleEnabled ? 'status-pill-success' : ''}`}>
                    <span className="status-dot" aria-hidden="true" />
                    <span>
                      {isGoogleEnabled
                        ? (lang === 'vi' ? 'Đang bật' : 'Enabled')
                        : (lang === 'vi' ? 'Đã tắt' : 'Disabled')}
                    </span>
                  </span>
                </div>
              </div>
            </div>

            {/* 2. Facebook Row */}
            <div className="provider-row">
              <div className="provider-row-main">
                <div className="provider-brand-box provider-brand-box--facebook">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="#1877F2" aria-hidden="true">
                    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                  </svg>
                </div>

                <div style={{ minWidth: 0 }}>
                  <div className="inline-code-row" style={{ flexWrap: 'wrap', marginBottom: 2 }}>
                    <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-main)' }}>Facebook</span>
                    {facebookProvider && <span className="badge badge-neutral">{facebookProvider.credentialMode === 'SHARED' ? (lang === 'vi' ? 'Dùng chung' : 'Shared') : (lang === 'vi' ? 'Cấu hình riêng' : 'App-specific')}</span>}
                    {facebookProvider?.credentialMode === 'APP_CONFIGURED' && facebookProvider.hasSecret && (
                      <span className="badge badge-success">
                        <IconCheck size={11} />
                        <span>Secret</span>
                      </span>
                    )}
                    {!facebookConfigured && (
                      <span className="badge badge-neutral" id="badge-unconfigured-facebook">
                        {lang === 'vi' ? 'Chưa sẵn sàng' : 'Not ready'}
                      </span>
                    )}
                  </div>
                  <p className="card-subtitle">
                    {lang === 'vi'
                      ? 'Cho người dùng đăng nhập bằng tài khoản Facebook.'
                      : 'Let users sign in with a Facebook account.'}
                  </p>
                  {!facebookConfigured && (
                    <p className="form-hint" id="hint-unconfigured-facebook" style={{ marginTop: 4 }}>
                      {lang === 'vi'
                        ? 'Bấm Cấu hình để xem cách bật Facebook.'
                        : 'Open Configure to see how to enable Facebook.'}
                    </p>
                  )}
                </div>
              </div>

              <div className="provider-row-controls">
                <button
                  type="button"
                  id="btn-config-facebook"
                  className="btn btn-secondary btn-sm"
                  onClick={() => facebookProvider && handleOpenConfigure(facebookProvider)}
                >
                  <IconSettings size={13} />
                  <span>{lang === 'vi' ? 'Cấu hình' : 'Configure'}</span>
                </button>

                <div className="provider-divider-v" aria-hidden="true" />

                <div className="inline-code-row" style={{ gap: 10 }}>
                  <Switch
                    id="toggle-oauth-facebook"
                    checked={isFacebookEnabled}
                    disabled={togglingProvider !== null || (!isFacebookEnabled && !facebookConfigured)}
                    loading={isFacebookToggling}
                    title={facebookToggleHint}
                    onChange={() => handleToggle('FACEBOOK')}
                    ariaLabel={lang === 'vi' ? 'Bật hoặc tắt Facebook Login' : 'Toggle Facebook Login'}
                  />

                  <span className={`status-pill ${isFacebookEnabled ? 'status-pill-success' : ''}`}>
                    <span className="status-dot" aria-hidden="true" />
                    <span>
                      {isFacebookEnabled
                        ? (lang === 'vi' ? 'Đang bật' : 'Enabled')
                        : (lang === 'vi' ? 'Đã tắt' : 'Disabled')}
                    </span>
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Interactive Provider Configuration Modal */}
      {configuringProvider && (
        <div
          className="modal-backdrop show"
          id="configure-provider-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="configure-provider-modal-title"
          onClick={handleBackdropClick}
          style={{ zIndex: 1050 }}
        >
          <div
            className="modal-content"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 540 }}
          >
            {/* Modal Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 18,
                paddingBottom: 14,
                borderBottom: '1px solid var(--border-subtle)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {configuringProvider.provider === 'GOOGLE' ? (
                  <svg width="24" height="24" viewBox="0 0 24 24">
                    <path fill="#EA4335" d="M12 5c1.6 0 3 .6 4.1 1.6l3.1-3.1C17.3 1.7 14.8 1 12 1 7.5 1 3.7 3.6 1.9 7.3l3.7 2.9C6.5 7.4 9 5 12 5z" />
                    <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.7l3.7 2.9c2.2-2 3.7-5 3.7-8.8z" />
                    <path fill="#FBBC05" d="M5.6 14.8c-.2-.7-.4-1.5-.4-2.3s.2-1.6.4-2.3L1.9 7.3C.7 9.7 0 12.3 0 15s.7 5.3 1.9 7.7l3.7-2.9z" />
                    <path fill="#34A853" d="M12 23c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3 0-5.5-2.4-6.4-5.2L1.9 16c1.8 3.7 5.6 7 10.1 7z" />
                  </svg>
                ) : (
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="#1877F2">
                    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                  </svg>
                )}
                <div>
                  <h3 id="configure-provider-modal-title" style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--text-main)' }}>
                    {lang === 'vi'
                      ? `Cấu hình ${configuringProvider.name || configuringProvider.provider}`
                      : `Configure ${configuringProvider.name || configuringProvider.provider}`}
                  </h3>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    {lang === 'vi' ? 'Chọn cách kết nối cho ứng dụng này' : 'Choose how this app connects'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                id="btn-close-modal"
                className="btn-icon"
                onClick={() => setConfiguringProvider(null)}
                disabled={isSavingConfig}
                aria-label={lang === 'vi' ? 'Đóng' : 'Close'}
              >
                <IconX size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveModal} className="card-stack" style={{ gap: 16 }}>
              <fieldset className="provider-mode-group" disabled={isSavingConfig}>
                <legend className="form-label">{lang === 'vi' ? `Chọn cấu hình ${configuringProvider.name || configuringProvider.provider}` : `Choose ${configuringProvider.name || configuringProvider.provider} settings`}</legend>
                <label className={`provider-mode-option ${modalMode === 'SHARED' ? 'provider-mode-option--selected' : ''}`}>
                  <input
                    type="radio"
                    name="modal-provider-mode"
                    value="SHARED"
                    checked={modalMode === 'SHARED'}
                    onChange={() => {
                      setModalMode('SHARED');
                      if (!configuringProvider.sharedAvailable) setModalIsEnabled(false);
                    }}
                  />
                  <span>
                    <strong>{lang === 'vi' ? 'Dùng cấu hình chung của Auth Service (khuyên dùng)' : 'Use shared Auth Service settings (recommended)'}</strong>
                    <small>{lang === 'vi' ? 'Không cần tạo hoặc nhập Google/Meta Client ID và Secret. Trang Google/Meta hiển thị tên Auth Service.' : 'No Google/Meta Client ID or Secret needed. Google/Meta shows the Auth Service name.'}</small>
                  </span>
                </label>
                <label className={`provider-mode-option ${modalMode === 'APP_CONFIGURED' ? 'provider-mode-option--selected' : ''}`}>
                  <input
                    type="radio"
                    name="modal-provider-mode"
                    value="APP_CONFIGURED"
                    checked={modalMode === 'APP_CONFIGURED'}
                    onChange={() => {
                      setModalMode('APP_CONFIGURED');
                      if (!(modalClientId.trim() && (modalClientSecret.trim() || configuringProvider.hasSecret))) setModalIsEnabled(false);
                    }}
                  />
                  <span>
                    <strong>{lang === 'vi' ? 'Dùng cấu hình Google/Meta riêng' : 'Use your own Google/Meta settings'}</strong>
                    <small>{lang === 'vi' ? 'Nhập Client ID và Secret của bạn để quản lý hoặc hiển thị thương hiệu riêng.' : 'Enter your Client ID and Secret for separate management or branding.'}</small>
                  </span>
                </label>
                {modalMode === 'SHARED' && !configuringProvider.sharedAvailable && (
                  <p className="form-hint" role="status">{lang === 'vi' ? 'Auth Service chưa sẵn sàng cho phương thức này. Bạn chưa thể bật đăng nhập.' : 'Auth Service is not ready for this method. Sign-in cannot be enabled yet.'}</p>
                )}
              </fieldset>
              {modalMode === 'APP_CONFIGURED' && (<>
              {/* Developer Console Link banner */}
              <div className="info-banner info-banner--primary" style={{ marginBottom: 0, justifyContent: 'space-between', alignItems: 'center' }}>
                <span>
                  {lang === 'vi'
                    ? 'Lấy Client ID & Secret từ trang quản trị developer:'
                    : 'Get Client ID & Secret from the developer portal:'}
                </span>
                <a
                  href={portalHref}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-link-action"
                  style={{ whiteSpace: 'nowrap' }}
                >
                  {configuringProvider.provider === 'GOOGLE' ? 'Google Cloud' : 'Meta Developers'} ↗
                </a>
              </div>

              {/* Client ID field */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" htmlFor="modal-provider-client-id">
                  Client ID <span style={{ color: 'var(--danger)' }}>*</span>
                </label>
                <input
                  type="text"
                  id="modal-provider-client-id"
                  className="form-control form-control-mono"
                  required
                  placeholder={
                    configuringProvider.provider === 'GOOGLE'
                      ? 'xxx-yyy.apps.googleusercontent.com'
                      : 'App ID từ Meta Developer Dashboard'
                  }
                  value={modalClientId}
                  onChange={(e) => setModalClientId(e.target.value)}
                  disabled={isSavingConfig}
                />
              </div>

              {/* Client Secret field */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <label className="form-label" htmlFor="modal-provider-client-secret" style={{ marginBottom: 0 }}>
                    Client Secret {!configuringProvider.hasSecret && <span style={{ color: 'var(--danger)' }}>*</span>}
                  </label>
                  {(modalClientSecret || configuringProvider.hasSecret) && (
                    <span className="badge badge-success">
                      <IconCheck size={11} />
                      <span>{lang === 'vi' ? 'Đã có Secret' : 'Secret saved'}</span>
                    </span>
                  )}
                </div>

                <div className="password-inline-field">
                  <input
                    type={modalShowSecret ? 'text' : 'password'}
                    id="modal-provider-client-secret"
                    className="password-inline-input password-inline-input--mono"
                    placeholder={
                      lang === 'vi'
                        ? 'Nhập Client Secret của nhà cung cấp...'
                        : 'Enter client secret from provider...'
                    }
                    value={modalClientSecret}
                    onChange={(e) => setModalClientSecret(e.target.value)}
                    disabled={isSavingConfig}
                  />
                  <div className="inline-code-row">
                    <button
                      type="button"
                      id="modal-secret-toggle-btn"
                      className="btn btn-secondary btn-xs"
                      onClick={() => setModalShowSecret(!modalShowSecret)}
                    >
                      {modalShowSecret ? (lang === 'vi' ? 'Ẩn' : 'Hide') : (lang === 'vi' ? 'Hiện' : 'Show')}
                    </button>
                    {modalClientSecret && (
                      <button
                        type="button"
                        id="modal-secret-copy-btn"
                        className="btn btn-secondary btn-xs"
                        onClick={() => {
                          navigator.clipboard.writeText(modalClientSecret);
                          showToast(
                            lang === 'vi'
                              ? 'Đã sao chép Client Secret vào clipboard'
                              : 'Client Secret copied to clipboard',
                            'success'
                          );
                        }}
                      >
                        {lang === 'vi' ? 'Sao chép' : 'Copy'}
                      </button>
                    )}
                  </div>
                </div>
                <div className="form-hint">
                  {configuringProvider.hasSecret
                    ? (lang === 'vi' ? 'Để trống nếu muốn giữ Secret đã lưu.' : 'Leave blank to keep the saved Secret.')
                    : (lang === 'vi' ? 'Nhập Secret từ tài khoản Google/Meta của bạn.' : 'Enter the Secret from your Google/Meta account.')}
                </div>
              </div>

              </>)}

              {/* Callback URL */}
              {modalMode === 'APP_CONFIGURED' && <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" htmlFor="modal-provider-callback">
                  {lang === 'vi' ? 'URL callback đăng ký với Google/Meta' : 'Callback URL to register with Google/Meta'}
                </label>
                <div className="field-copy-box">
                  <span id="modal-provider-callback" className="field-copy-value field-copy-value--accent">
                    {modalCallbackUrl}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-xs"
                    onClick={() => copyCallbackUrl(modalCallbackUrl)}
                  >
                    {lang === 'vi' ? 'Sao chép' : 'Copy'}
                  </button>
                </div>
                <div className="form-hint">
                  {lang === 'vi'
                    ? 'Thêm chính xác URL này vào phần Redirect URI của Google/Meta. Đây không phải URL quay về ứng dụng của bạn.'
                    : 'Add this exact URL to Google/Meta redirect URIs. This is not your app return URL.'}
                </div>
              </div>}

              {/* Checkbox enable provider */}
              <div>
                <label
                  htmlFor="modal-provider-enabled"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 14px',
                    background: 'var(--bg-surface-elevated)',
                    borderRadius: 6,
                    border: '1px solid var(--border-subtle)',
                    cursor: isSavingConfig || (!modalIsEnabled && !modalHasPerAppPair) ? 'not-allowed' : 'pointer',
                    opacity: !modalIsEnabled && !modalHasPerAppPair ? 0.7 : 1,
                    fontSize: 13,
                    fontWeight: 500,
                  }}
                >
                  <input
                    type="checkbox"
                    id="modal-provider-enabled"
                    checked={modalIsEnabled}
                    onChange={(e) => setModalIsEnabled(e.target.checked)}
                    disabled={isSavingConfig || (!modalIsEnabled && !modalHasPerAppPair)}
                    style={{ width: 16, height: 16, accentColor: 'var(--primary)' }}
                  />
                  <span>
                    {lang === 'vi' ? 'Kích hoạt phương thức đăng nhập này cho ứng dụng' : 'Enable this sign-in method for application'}
                  </span>
                </label>
                {!modalHasPerAppPair && (
                  <div className="form-hint" id="modal-provider-enable-hint" style={{ marginTop: 6 }}>
                    {lang === 'vi'
                      ? (modalMode === 'SHARED' ? 'Auth Service chưa sẵn sàng cho phương thức này.' : 'Nhập Client ID và Secret để bật phương thức này.')
                      : (modalMode === 'SHARED' ? 'Auth Service is not ready for this method.' : 'Enter Client ID and Secret to enable this method.')}
                  </div>
                )}
              </div>

              {/* Modal Actions */}
              <div className="modal-actions" style={{ marginTop: 6, paddingTop: 14, borderTop: '1px solid var(--border-subtle)' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setConfiguringProvider(null)}
                  disabled={isSavingConfig}
                >
                  {lang === 'vi' ? 'Hủy' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  id="modal-provider-save-btn"
                  className="btn btn-primary"
                  disabled={isSavingConfig}
                  aria-busy={isSavingConfig}
                >
                  {isSavingConfig && <span className="btn-spinner" aria-hidden="true" />}
                  <span>{isSavingConfig ? (lang === 'vi' ? 'Đang lưu…' : 'Saving…') : (lang === 'vi' ? 'Lưu cấu hình' : 'Save settings')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
