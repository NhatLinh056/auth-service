import React from 'react';
import { ProviderIcon } from './ProviderIcon';

export interface SocialProviderItem {
  provider: string;
  name: string;
  enabled: boolean;
}

export interface SocialProviderSectionProps {
  providers: SocialProviderItem[];
  dividerLabel: string;
  buttonPrefix: string;
  busy?: boolean;
  onSelectProvider: (provider: string) => void;
}

export const SocialProviderSection: React.FC<SocialProviderSectionProps> = ({
  providers,
  dividerLabel,
  buttonPrefix,
  busy = false,
  onSelectProvider,
}) => {
  const enabledProviders = providers.filter((p) => p.enabled);
  if (enabledProviders.length === 0) return null;

  return (
    <>
      <div className="client-signin-divider" role="separator">
        <span>{dividerLabel}</span>
      </div>
      <div className="client-signin-social-list">
        {enabledProviders.map((p) => (
          <button
            key={p.provider}
            type="button"
            className="btn btn-secondary btn-block btn-social-provider"
            disabled={busy}
            onClick={() => onSelectProvider(p.provider.toLowerCase())}
          >
            <ProviderIcon provider={p.provider} />
            <span>{`${buttonPrefix} ${p.name}`}</span>
          </button>
        ))}
      </div>
    </>
  );
};
