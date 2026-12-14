import React, { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient } from '../../services/api.client';
import { authService } from '../../services/auth.service';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { formatUserIdentifier } from '../../utils/format-user';
import { AuthCardLayout } from './AuthCardLayout';
import { CredentialsForm } from './CredentialsForm';
import { SocialProviderSection } from './SocialProviderSection';
import { AccountLinkProofPanel } from './AccountLinkProofPanel';

type Details = { appName: string; destination: string; providers: { provider: string; name: string; enabled: boolean }[] };
type Result = { redirectUrl: string };

export const ClientSignIn: React.FC<{ flowId: string }> = ({ flowId }) => {
  const { user, token } = useAuth();
  const { t, lang } = useLanguage();
  const [details, setDetails] = useState<Details | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [register, setRegister] = useState(false);
  const [needsProof, setNeedsProof] = useState(false);
  const callbackStarted = useRef(false);
  const pending = useRef<{ code: string; verifier: string } | null>(null);
  const tRef = useRef(t);
  tRef.current = t;
  const path = `/auth/flows/${encodeURIComponent(flowId)}`;

  const finish = useCallback((result: Result) => {
    sessionStorage.removeItem(`signin_${flowId}`);
    window.location.assign(result.redirectUrl);
  }, [flowId]);
  const post = useCallback(
    <T,>(suffix: string, body: object) => apiClient<T>(`${path}${suffix}`, { method: 'POST', body: JSON.stringify(body) }),
    [path],
  );

  const completeOAuth = useCallback(async (proof: { password?: string; linkToken?: string } = {}) => {
    if (!pending.current) return;
    setBusy(true); setError('');
    try { finish(await post<Result>('/oauth/complete', { ...pending.current, ...proof })); }
    catch (err: any) {
      if (err.data?.code === 'ACCOUNT_LINK_REQUIRED') setNeedsProof(true);
      setError(err.message || tRef.current('client_signin.err_confirm_failed'));
    } finally { setBusy(false); setPassword(''); }
  }, [finish, post]);

  const loadDetails = useCallback(() => {
    setLoadingDetails(true);
    setError('');
    apiClient<Details>(path)
      .then(setDetails)
      .catch(err => setError(err.message || tRef.current('client_signin.err_load_details')))
      .finally(() => setLoadingDetails(false));
  }, [path]);

  useEffect(() => {
    loadDetails();
    const query = new URLSearchParams(window.location.search);
    const code = query.get('oauth_login_code');
    if (callbackStarted.current) return;
    callbackStarted.current = true;
    if (query.has('error')) setError(tRef.current('client_signin.err_oauth_incomplete'));
    if (!code) return;
    window.history.replaceState({}, '', `/?signin=${encodeURIComponent(flowId)}`);
    const verifier = sessionStorage.getItem(`signin_${flowId}`);
    if (!verifier) { setError(tRef.current('client_signin.err_invalid_session')); return; }
    pending.current = { code, verifier };
    void completeOAuth();
  }, [flowId, loadDetails, completeOAuth]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (needsProof) { await completeOAuth({ password }); return; }
    setBusy(true); setError('');
    try {
      if (register) await authService.register({ email, password });
      finish(await post<Result>('/password', { email, password }));
    } catch (err: any) { setError(err.message); } finally { setBusy(false); setPassword(''); }
  };

  const beginOAuth = async (provider: string) => {
    setBusy(true); setError('');
    try {
      const verifier = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
      const codeChallenge = btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      sessionStorage.setItem(`signin_${flowId}`, verifier);
      const result = await post<{ startUrl: string }>(`/oauth/${provider}/begin`, { codeChallenge });
      window.location.assign(result.startUrl);
    } catch (err: any) { setBusy(false); setError(err.message || t('client_signin.err_open_login')); }
  };

  const confirmAccountLinkWithSession = async () => {
    if (!needsProof || !token) return;
    await completeOAuth({ linkToken: token });
  };

  const resetProof = () => {
    pending.current = null;
    setNeedsProof(false);
    setPassword('');
    setError('');
  };

  return (
    <AuthCardLayout
      langIdPrefix="client-signin"
      busy={busy}
      title={t('client_signin.title')}
      subtitle={`${t('client_signin.signin_to_app')} ${details?.appName || t('client_signin.default_app')}`}
      secondarySubtitle={details ? t('client_signin.return_to_dest') : undefined}
      error={error || undefined}
      footer={
        details ? (
          <>
            {needsProof ? (
              <button type="button" className="client-signin-link-btn" disabled={busy} onClick={resetProof}>
                {t('client_signin.choose_other_method')}
              </button>
            ) : (
              <button
                type="button"
                className="client-signin-link-btn"
                disabled={busy}
                onClick={() => { setRegister(!register); setPassword(''); setError(''); }}
              >
                {register ? t('client_signin.have_account_signin') : t('client_signin.create_account')}
              </button>
            )}
            <span className="client-signin-footer-sep" aria-hidden="true">·</span>
            <a href={details.destination}>{t('client_signin.back_to_app')}</a>
          </>
        ) : undefined
      }
    >
      {loadingDetails && !details && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '8px 0' }} aria-busy="true">
          <span className="skeleton-bar" style={{ height: 38, width: '100%' }} />
          <span className="skeleton-bar" style={{ height: 38, width: '100%' }} />
          <span className="skeleton-bar" style={{ height: 40, width: '100%' }} />
        </div>
      )}

      {details && (
        <>
          {needsProof ? (
            <AccountLinkProofPanel
              descriptionWithSession={t('client_signin.link_desc_with_session')}
              descriptionWithoutSession={t('client_signin.link_desc_without_session')}
              existingSessionLabel={needsProof && user && token ? formatUserIdentifier(user, lang) : undefined}
              password={password}
              onPasswordChange={setPassword}
              passwordId="client-password"
              passwordLabel={t('client_signin.password_label')}
              submitLabel={t('client_signin.confirm_link_btn')}
              busyLabel={t('client_signin.processing')}
              confirmSessionLabelPrefix={t('client_signin.confirm_link_with')}
              busy={busy}
              onSubmitPassword={submit}
              onConfirmWithSession={needsProof && user && token ? confirmAccountLinkWithSession : undefined}
            />
          ) : (
            <>
              <CredentialsForm
                onSubmit={submit}
                busy={busy}
                email={email}
                onEmailChange={setEmail}
                emailId="client-email"
                emailLabel={t('client_signin.email_label')}
                password={password}
                onPasswordChange={setPassword}
                passwordId="client-password"
                passwordLabel={register ? t('client_signin.new_password_label') : t('client_signin.password_label')}
                passwordMinLength={register ? 6 : 1}
                passwordMaxLength={128}
                passwordAutoComplete={register ? 'new-password' : 'current-password'}
                submitLabel={register ? t('client_signin.register_btn') : t('client_signin.signin_btn')}
                busyLabel={t('client_signin.processing')}
              />

              <SocialProviderSection
                providers={details.providers}
                dividerLabel={t('client_signin.or_divider')}
                buttonPrefix={t('client_signin.continue_with')}
                busy={busy}
                onSelectProvider={beginOAuth}
              />
            </>
          )}
        </>
      )}

      {!details && !loadingDetails && (
        <div className="client-signin-actions">
          <button type="button" className="btn btn-primary btn-block" onClick={loadDetails}>
            {t('client_signin.retry')}
          </button>
        </div>
      )}
    </AuthCardLayout>
  );
};
