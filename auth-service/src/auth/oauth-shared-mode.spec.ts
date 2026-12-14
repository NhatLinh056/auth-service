import { describe, expect, it, vi } from 'vitest';
import { OAuthService } from './oauth.service.js';

describe('shared client-app OAuth flow', () => {
  it('binds the chosen credential to state and rejects a client change before callback', async () => {
    const appId = 'app_test';
    const redirectUri = 'http://localhost:3001/auth/callback';
    const app = { id: 'app-id', appId, status: 'ACTIVE', allowedRedirectUris: [redirectUri] };
    let signed: any;
    const jwt = {
      signAsync: vi.fn(async value => { signed = value; return 'signed-state'; }),
      verifyAsync: vi.fn(async () => signed),
    };
    let currentClientId = 'auth-client-1';
    const providers = {
      normalizeProvider: vi.fn(() => 'GOOGLE'),
      getInternalConfig: vi.fn(async () => ({
        application: app, provider: 'GOOGLE', name: 'Google', isEnabled: true,
        credentialMode: 'SHARED', clientId: currentClientId, clientSecret: 'secret-1',
      })),
    };
    const prisma = { application: { findUnique: vi.fn(async () => app) } };
    const service = new OAuthService(prisma as any, providers as any, jwt as any);
    const url = await service.getAuthorizationUrl('google', redirectUri, appId, 'a'.repeat(43));
    expect(new URL(url).searchParams.get('client_id')).toBe('auth-client-1');
    expect(signed.credentialMode).toBe('SHARED');
    expect(signed.credentialFingerprint).toBeTruthy();
    currentClientId = 'auth-client-2';
    await expect(service.handleCallback('google', { code: 'provider-code', state: 'signed-state' }))
      .rejects.toThrow(/credential|configuration|cấu hình/i);
  });
});
