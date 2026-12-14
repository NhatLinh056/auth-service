import React from 'react';
import { LanguageSwitcher } from '../common/LanguageSwitcher';
import { IconBrandMark } from '../common/Icons';

export interface AuthCardLayoutProps {
  id?: string;
  langIdPrefix?: string;
  statusPill?: React.ReactNode;
  busy?: boolean;
  title?: string;
  subtitle?: React.ReactNode;
  secondarySubtitle?: React.ReactNode;
  error?: string | null;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export const AuthCardLayout: React.FC<AuthCardLayoutProps> = ({
  id,
  langIdPrefix = 'auth',
  statusPill,
  busy = false,
  title = 'Auth Service',
  subtitle,
  secondarySubtitle,
  error,
  footer,
  children,
}) => {
  return (
    <div id={id} className="auth-screen">
      <div className="auth-topbar">
        {statusPill}
        <LanguageSwitcher idPrefix={langIdPrefix} />
      </div>

      <main className="auth-card page-enter">
        {busy && <div className="card-loading-bar" aria-hidden="true" />}
        <div className="auth-header">
          <div className="auth-brand-icon" aria-hidden="true">
            <IconBrandMark size={22} strokeWidth={2} />
          </div>
          <h1 className="auth-title">{title}</h1>
          {subtitle && <p className="auth-subtitle">{subtitle}</p>}
          {secondarySubtitle && <p className="auth-subtitle">{secondarySubtitle}</p>}
        </div>

        {error && (
          <p className="account-feedback is-error" role="alert">
            {error}
          </p>
        )}

        {children}

        {footer && <div className="client-signin-footer">{footer}</div>}
      </main>
    </div>
  );
};
