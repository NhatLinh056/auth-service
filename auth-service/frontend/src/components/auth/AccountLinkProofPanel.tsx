import React from 'react';
import { PasswordInput } from '../common/PasswordInput';

export interface AccountLinkProofPanelProps {
  descriptionWithSession: string;
  descriptionWithoutSession: string;
  existingSessionLabel?: string | null;
  password: string;
  onPasswordChange: (value: string) => void;
  passwordLabel: string;
  passwordId?: string;
  submitLabel: string;
  busyLabel: string;
  confirmSessionLabelPrefix: string;
  busy?: boolean;
  onSubmitPassword: (event: React.FormEvent) => void;
  onConfirmWithSession?: () => void;
}

export const AccountLinkProofPanel: React.FC<AccountLinkProofPanelProps> = ({
  descriptionWithSession,
  descriptionWithoutSession,
  existingSessionLabel,
  password,
  onPasswordChange,
  passwordLabel,
  passwordId = 'link-proof-password',
  submitLabel,
  busyLabel,
  confirmSessionLabelPrefix,
  busy = false,
  onSubmitPassword,
  onConfirmWithSession,
}) => {
  const hasSessionOption = Boolean(existingSessionLabel && onConfirmWithSession);

  return (
    <>
      <p className="modal-desc" style={{ marginBottom: 14 }}>
        {hasSessionOption ? descriptionWithSession : descriptionWithoutSession}
      </p>

      <form onSubmit={onSubmitPassword}>
        <div className="form-group">
          <label className="form-label" htmlFor={passwordId}>
            {passwordLabel}
          </label>
          <PasswordInput
            id={passwordId}
            value={password}
            onChange={(e) => onPasswordChange(e.target.value)}
            required
            minLength={1}
            maxLength={128}
            autoComplete="current-password"
            disabled={busy}
          />
        </div>
        <button
          type="submit"
          className="btn btn-primary btn-block"
          disabled={busy}
          aria-busy={busy}
        >
          {busy && <span className="btn-spinner" aria-hidden="true" />}
          <span>{busy ? busyLabel : submitLabel}</span>
        </button>
      </form>

      {hasSessionOption && (
        <div className="client-signin-actions">
          <button
            type="button"
            className="btn btn-secondary btn-block"
            disabled={busy}
            onClick={onConfirmWithSession}
          >
            {`${confirmSessionLabelPrefix} ${existingSessionLabel}`}
          </button>
        </div>
      )}
    </>
  );
};
