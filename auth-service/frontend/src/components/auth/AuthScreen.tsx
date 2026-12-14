import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { apiClient } from '../../services/api.client';
import { authService, type PlatformOAuthProvider } from '../../services/auth.service';
import {
  createPkcePair,
  PLATFORM_OAUTH_LOGIN_VERIFIER_KEY,
  runPlatformOAuthCallbackOnce,
} from '../../utils/platform-oauth-callback';
import { formatUserIdentifier } from '../../utils/format-user';
import { StatusPill } from '../common/StatusPill';
import { AuthCardLayout } from './AuthCardLayout';
import { AccountLinkProofPanel } from './AccountLinkProofPanel';
import { CredentialsForm } from './CredentialsForm';
import { SocialProviderSection } from './SocialProviderSection';

export const AuthScreen: React.FC<{ onCallbackFinished?: (redirectToDashboard?: boolean) => void }> = ({
  onCallbackFinished,
}) => {
  const { login, register, establishSession, user, token } = useAuth();
  const { t, lang } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [providers, setProviders] = useState<PlatformOAuthProvider[]>([]);
  const [proofPassword, setProofPassword] = useState('');
  const [needsProof, setNeedsProof] = useState(false);
  const pendingProof = useRef<{ code: string; verifier: string } | null>(null);
  const proofAttemptsRef = useRef(0);
  const handledCodeRef = useRef<string | null>(null);
  const handledErrorRef = useRef<string | null>(null);
  const [apiStatus, setApiStatus] = useState<'checking' | 'online' | 'offline'>('checking');

  useEffect(() => {
    let active = true;
    apiClient<{ status: string }>('/health')
      .then((res) => {
        if (active) setApiStatus(res?.status === 'ok' ? 'online' : 'offline');
      })
      .catch(() => {
        if (active) setApiStatus('offline');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    authService.getPlatformOAuthProviders()
      .then((available) => { if (active) setProviders(available); })
      .catch(() => { if (active) setProviders([]); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!location.search.includes('platform_oauth_')) return;
    setLoading(true);
    void runPlatformOAuthCallbackOnce({
      search: location.search,
      handledCodeRef,
      handledErrorRef,
      verifierStorageKey: PLATFORM_OAUTH_LOGIN_VERIFIER_KEY,
      storage: sessionStorage,
      clearUrl: () => navigate('/', { replace: true }),
      complete: authService.completePlatformOAuth,
    }).then((outcome) => {
      if (outcome.status === 'duplicate' || outcome.status === 'idle') return;
      if (outcome.status === 'completed') {
        establishSession(outcome.result.accessToken, outcome.result.user);
        onCallbackFinished?.();
      } else if (outcome.status === 'account_link_required') {
        pendingProof.current = { code: outcome.code, verifier: outcome.verifier };
        proofAttemptsRef.current = 0;
        setNeedsProof(true);
        setError('');
      } else {
        setError(outcome.status === 'oauth_error'
          ? t(outcome.errorCode === 'oauth_email_unverified'
            ? 'auth_screen.oauth_email_unverified'
            : outcome.errorCode === 'oauth_cancelled'
              ? 'auth_screen.oauth_cancelled'
              : 'auth_screen.oauth_failed')
          : t('auth_screen.oauth_failed'));
      }
    }).finally(() => { setLoading(false); });
  }, [location.search, navigate, establishSession, onCallbackFinished, t]);

  const beginOAuth = async (provider: string) => {
    setLoading(true);
    setError('');
    try {
      const { verifier, codeChallenge } = await createPkcePair();
      sessionStorage.setItem(PLATFORM_OAUTH_LOGIN_VERIFIER_KEY, verifier);
      const { startUrl } = await authService.beginPlatformOAuth(provider, codeChallenge);
      window.location.assign(startUrl);
    } catch (err: any) {
      sessionStorage.removeItem(PLATFORM_OAUTH_LOGIN_VERIFIER_KEY);
      setError(err?.message || t('auth_screen.oauth_failed'));
      setLoading(false);
    }
  };

  const completeProof = async (proof: { password?: string; linkToken?: string }) => {
    if (!pendingProof.current) return;
    setLoading(true);
    setError('');
    try {
      const result = await authService.completePlatformOAuth({ ...pendingProof.current, ...proof });
      pendingProof.current = null;
      proofAttemptsRef.current = 0;
      setNeedsProof(false);
      establishSession(result.accessToken, result.user);
      onCallbackFinished?.();
    } catch (err: any) {
      if ([401, 403, 409].includes(err?.status)) proofAttemptsRef.current += 1;
      if (proofAttemptsRef.current >= 5) {
        pendingProof.current = null;
        setNeedsProof(false);
        setError(t('auth_screen.oauth_proof_expired'));
      } else {
        setError(err?.message || t('auth_screen.oauth_failed'));
      }
    } finally {
      setLoading(false);
      setProofPassword('');
    }
  };

  // Form states
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginEmail || !loginPassword) return;

    setLoading(true);
    setError('');
    try {
      await login(loginEmail, loginPassword);
    } catch (err: any) {
      setError(err?.message || '');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regEmail || !regPassword) return;

    setLoading(true);
    setError('');
    try {
      await register(regEmail, regPassword, regName.trim() || undefined);
    } catch (err: any) {
      setError(err?.message || '');
    } finally {
      setLoading(false);
    }
  };

  const isRegister = mode === 'register';

  return (
    <AuthCardLayout
      id="auth-view"
      langIdPrefix="auth"
      busy={loading}
      title="Auth Service"
      subtitle={isRegister ? t('auth_screen.register_subtitle') : t('auth_screen.subtitle')}
      statusPill={
        apiStatus === 'offline' ? (
          <StatusPill label={t('auth_screen.api_offline')} variant="danger" />
        ) : undefined
      }
      error={error || undefined}
      footer={
        <button
          type="button"
          id={needsProof || isRegister ? 'auth-tab-signin' : 'auth-tab-register'}
          className="client-signin-link-btn"
          disabled={loading}
          onClick={() => {
            pendingProof.current = null;
            proofAttemptsRef.current = 0;
            setNeedsProof(false);
            setMode(needsProof || isRegister ? 'signin' : 'register');
            setError('');
            setLoginPassword('');
            setRegPassword('');
          }}
        >
          {needsProof
            ? t('client_signin.choose_other_method')
            : isRegister ? t('auth_screen.switch_to_signin') : t('auth_screen.switch_to_register')}
        </button>
      }
    >
      {needsProof ? (
        <AccountLinkProofPanel
          descriptionWithSession={t('client_signin.link_desc_with_session')}
          descriptionWithoutSession={t('client_signin.link_desc_without_session')}
          existingSessionLabel={user && token ? formatUserIdentifier(user, lang) : undefined}
          password={proofPassword}
          onPasswordChange={setProofPassword}
          passwordLabel={t('client_signin.password_label')}
          submitLabel={t('client_signin.confirm_link_btn')}
          busyLabel={t('client_signin.processing')}
          confirmSessionLabelPrefix={t('client_signin.confirm_link_with')}
          busy={loading}
          onSubmitPassword={(event) => {
            event.preventDefault();
            void completeProof({ password: proofPassword });
          }}
          onConfirmWithSession={user && token ? () => { void completeProof({ linkToken: token }); } : undefined}
        />
      ) : !isRegister ? (
        <CredentialsForm
          formId="auth-signin-form"
          onSubmit={handleLoginSubmit}
          busy={loading}
          email={loginEmail}
          onEmailChange={setLoginEmail}
          emailId="auth-login-email"
          emailLabel={t('login.email')}
          password={loginPassword}
          onPasswordChange={setLoginPassword}
          passwordId="auth-login-password"
          passwordLabel={t('login.password')}
          passwordAutoComplete="current-password"
          submitId="auth-login-submit"
          submitLabel={t('auth_screen.signin_btn')}
          busyLabel={t('auth_screen.signing_in')}
        />
      ) : (
        <CredentialsForm
          formId="auth-register-form"
          onSubmit={handleRegisterSubmit}
          busy={loading}
          showName
          name={regName}
          onNameChange={setRegName}
          nameId="auth-reg-name"
          nameLabel={t('register.name')}
          namePlaceholder={t('register.name_placeholder')}
          email={regEmail}
          onEmailChange={setRegEmail}
          emailId="auth-reg-email"
          emailLabel={t('login.email')}
          password={regPassword}
          onPasswordChange={setRegPassword}
          passwordId="auth-reg-password"
          passwordLabel={t('register.password')}
          passwordMinLength={6}
          passwordAutoComplete="new-password"
          submitId="auth-reg-submit"
          submitLabel={t('auth_screen.register_btn')}
          busyLabel={t('auth_screen.registering')}
        />
      )}
      {!isRegister && !needsProof && (
        <SocialProviderSection
          providers={providers}
          dividerLabel={t('auth_screen.or_divider')}
          buttonPrefix={t('auth_screen.continue_with')}
          busy={loading}
          onSelectProvider={beginOAuth}
        />
      )}
    </AuthCardLayout>
  );
};
