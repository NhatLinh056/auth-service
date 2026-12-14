import React from 'react';
import { PasswordInput } from '../common/PasswordInput';

export interface CredentialsFormProps {
  formId?: string;
  onSubmit: (event: React.FormEvent) => void;
  busy?: boolean;
  showName?: boolean;
  name?: string;
  onNameChange?: (value: string) => void;
  nameId?: string;
  nameLabel?: string;
  namePlaceholder?: string;
  email: string;
  onEmailChange: (value: string) => void;
  emailId?: string;
  emailLabel: string;
  emailPlaceholder?: string;
  password: string;
  onPasswordChange: (value: string) => void;
  passwordId?: string;
  passwordLabel: string;
  passwordMinLength?: number;
  passwordMaxLength?: number;
  passwordAutoComplete?: string;
  submitId?: string;
  submitLabel: string;
  busyLabel: string;
}

export const CredentialsForm: React.FC<CredentialsFormProps> = ({
  formId,
  onSubmit,
  busy = false,
  showName = false,
  name = '',
  onNameChange,
  nameId = 'auth-name',
  nameLabel,
  namePlaceholder,
  email,
  onEmailChange,
  emailId = 'auth-email',
  emailLabel,
  emailPlaceholder = 'name@example.com',
  password,
  onPasswordChange,
  passwordId = 'auth-password',
  passwordLabel,
  passwordMinLength,
  passwordMaxLength,
  passwordAutoComplete = 'current-password',
  submitId,
  submitLabel,
  busyLabel,
}) => {
  return (
    <form id={formId} onSubmit={onSubmit}>
      {showName && onNameChange && (
        <div className="form-group">
          <label className="form-label" htmlFor={nameId}>
            {nameLabel}
          </label>
          <input
            type="text"
            className="form-control"
            id={nameId}
            placeholder={namePlaceholder}
            autoComplete="name"
            value={name}
            onChange={(e) => onNameChange(e.target.value)}
            disabled={busy}
          />
        </div>
      )}

      <div className="form-group">
        <label className="form-label" htmlFor={emailId}>
          {emailLabel}
        </label>
        <input
          type="email"
          className="form-control"
          id={emailId}
          required
          placeholder={emailPlaceholder}
          autoComplete="email"
          value={email}
          onChange={(e) => onEmailChange(e.target.value)}
          disabled={busy}
        />
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor={passwordId}>
          {passwordLabel}
        </label>
        <PasswordInput
          id={passwordId}
          value={password}
          onChange={(e) => onPasswordChange(e.target.value)}
          required
          minLength={passwordMinLength}
          maxLength={passwordMaxLength}
          autoComplete={passwordAutoComplete}
          disabled={busy}
        />
      </div>

      <button
        type="submit"
        id={submitId}
        className="btn btn-primary btn-block"
        style={{ marginTop: 18 }}
        disabled={busy}
        aria-busy={busy}
      >
        {busy && <span className="btn-spinner" aria-hidden="true" />}
        <span>{busy ? busyLabel : submitLabel}</span>
      </button>
    </form>
  );
};
