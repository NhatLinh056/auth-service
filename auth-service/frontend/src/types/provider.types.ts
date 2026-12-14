export type ProviderType = 'GOOGLE' | 'FACEBOOK';
export type CredentialMode = 'SHARED' | 'APP_CONFIGURED';

export interface SanitizedOAuthProvider {
  id: string;
  provider: ProviderType;
  credentialMode: CredentialMode;
  sharedAvailable?: boolean;
  name?: string;
  clientId: string | null;
  clientSecret?: string | null;
  hasSecret: boolean;
  isConfigured?: boolean;
  callbackUrl: string;
  isEnabled: boolean;
  applicationId: string;
  createdAt: string;
  updatedAt: string;
}

export interface UpdateOAuthProviderPayload {
  credentialMode?: CredentialMode;
  clientId?: string;
  clientSecret?: string;
  isEnabled?: boolean;
}
