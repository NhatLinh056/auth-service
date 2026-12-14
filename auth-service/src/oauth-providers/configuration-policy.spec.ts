import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApplicationsService } from '../applications/applications.service.js';
import { UpdateApplicationDto } from '../applications/dto/update-application.dto.js';
import { hasOAuthCredentials, validateOAuthRedirectUri } from '../auth/oauth-config-policy.js';
import { OAuthService } from '../auth/oauth.service.js';
import { UpdateOAuthProviderDto } from './dto/update-oauth-provider.dto.js';
import { OAuthProvidersService } from './oauth-providers.service.js';

describe('App and OAuth configuration policy', () => {
  const actor = { sub: 'owner', email: 'owner@test.invalid', role: 'USER', type: 'platform' as const };
  let row: any;
  let prisma: any;
  let providers: OAuthProvidersService;
  let applications: ApplicationsService;

  beforeEach(() => {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.ACCOUNT_GOOGLE_CLIENT_ID;
    delete process.env.ACCOUNT_GOOGLE_CLIENT_SECRET;
    row = {
      id: 'provider', applicationId: 'application', provider: 'GOOGLE', name: 'Google',
      isEnabled: false, clientId: null, clientSecret: null, callbackUrl: null,
    };
    prisma = {
      application: {
        findUnique: vi.fn(async () => ({ id: 'application', userId: 'owner', status: 'ACTIVE' })),
        findFirst: vi.fn(async () => ({ id: 'application', userId: 'owner', status: 'ACTIVE' })),
        update: vi.fn(async ({ data }: any) => data),
      },
      oAuthProvider: {
        findUnique: vi.fn(async () => row),
        findMany: vi.fn(async () => [row]),
        update: vi.fn(async ({ data }: any) => (row = { ...row, ...data })),
      },
    };
    providers = new OAuthProvidersService(prisma);
    applications = new ApplicationsService(prisma, providers);
  });

  it('rejects enabling without credentials through save and toggle', async () => {
    await expect(providers.update('application', 'google', { isEnabled: true }, actor)).rejects.toBeInstanceOf(BadRequestException);
    await expect(providers.toggle('application', 'google', actor)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.oAuthProvider.update).not.toHaveBeenCalled();
  });

  it('allows saving incomplete settings while disabled', async () => {
    const response = await providers.update('application', 'google', { clientId: 'client-id', isEnabled: false }, actor);
    expect(response.isEnabled).toBe(false);
  });

  it('allows enabling when credentials are configured', async () => {
    row.clientId = 'valid-client-id';
    row.clientSecret = 'valid-secret-value';
    const response = await providers.update('application', 'google', {
      isEnabled: true,
    }, actor);
    expect(response.isEnabled).toBe(true);
    expect(response.hasSecret).toBe(true);
    expect(response.clientSecret).toBeNull();
  });

  it('preserves existing configuration when updating other fields', async () => {
    Object.assign(row, {
      clientId: 'valid-client-id',
      clientSecret: 'valid-secret-value',
      isEnabled: true,
    });
    const response = await providers.update('application', 'google', { isEnabled: true }, actor);
    expect(response.isEnabled).toBe(true);
    expect(response.hasSecret).toBe(true);
    expect(response.clientId).toBe('valid-client-id');
  });

  it('uses per-app credentials in database row', async () => {
    Object.assign(row, {
      clientId: 'app-specific-id',
      clientSecret: 'app-specific-secret',
      isEnabled: true,
    });

    const byProvider = await providers.findByProvider('application', 'google', actor);
    expect(byProvider.clientId).toBe('app-specific-id');
    expect(byProvider.hasSecret).toBe(true);

    const internalConfig = await providers.getInternalConfig('application', 'GOOGLE' as any);
    expect(internalConfig.clientId).toBe('app-specific-id');
    expect(internalConfig.clientSecret).toBe('app-specific-secret');
  });

  it('rejects enabling fresh app and keeps public/internal/preflight disabled even when real global platform env credentials exist', async () => {
    process.env.GOOGLE_CLIENT_ID = 'real-platform-google-id.apps.googleusercontent.com';
    process.env.GOOGLE_CLIENT_SECRET = 'real-platform-google-secret';
    process.env.ACCOUNT_GOOGLE_CLIENT_ID = 'real-account-google-id.apps.googleusercontent.com';
    process.env.ACCOUNT_GOOGLE_CLIENT_SECRET = 'real-account-google-secret';

    row.isEnabled = false;
    row.clientId = null;
    row.clientSecret = null;

    expect((await providers.getPublicProviders('app-id'))[0].enabled).toBe(false);
    const sanitized = await providers.findByProvider('application', 'google', actor);
    expect(sanitized.isEnabled).toBe(false);
    expect(sanitized.isConfigured).toBe(false);
    await expect(providers.update('application', 'google', { isEnabled: true }, actor)).rejects.toBeInstanceOf(BadRequestException);
    await expect(providers.toggle('application', 'google', actor)).rejects.toBeInstanceOf(BadRequestException);

    const internal = await providers.getInternalConfig('application', 'GOOGLE' as any);
    expect(internal.isEnabled).toBe(false);
    expect(internal.clientId).toBeNull();
    expect(internal.clientSecret).toBeNull();

    const oauth = new OAuthService({
      ...prisma,
      application: {
        ...prisma.application,
        findFirst: vi.fn(async () => ({ id: 'application', userId: 'owner', status: 'ACTIVE', allowedRedirectUris: ['http://localhost:3001/auth/callback'] })),
      },
    }, providers, {} as any);
    await expect(oauth.checkOAuthAvailability('google', 'application', 'http://localhost:3001/auth/callback')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('allows disabling provider regardless of credentials state', async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    Object.assign(row, { isEnabled: true });
    const response = await providers.update('application', 'google', { isEnabled: false }, actor);
    expect(response.isEnabled).toBe(false);
  });

  it.each(['sample-google-client-id', 'your_google_client_id', 'replace_with_client_id', '<client-id>'])(
    'rejects known placeholder %s and hides invalid configuration from public discovery', async (clientId) => {
      process.env.GOOGLE_CLIENT_ID = clientId;
      process.env.GOOGLE_CLIENT_SECRET = 'secret-value';
      expect((await providers.getPublicProviders('app-id'))[0].enabled).toBe(false);
      expect((await providers.findByProvider('application', 'google', actor)).isEnabled).toBe(false);
      await expect(providers.update('application', 'google', { isEnabled: true }, actor)).rejects.toBeInstanceOf(BadRequestException);
      await expect(providers.toggle('application', 'google', actor)).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it('treats placeholder secrets and whitespace credentials as incomplete', () => {
    expect(hasOAuthCredentials({ clientId: 'client-id', clientSecret: 'sample-google-client-secret' })).toBe(false);
    expect(hasOAuthCredentials({ clientId: 'client-id', clientSecret: '   ' })).toBe(false);
  });

  it.each([
    'http://shop.example.com/', 'https://user:pass@shop.example.com/',
    'https://shop.example.com/?next=other', 'https://shop.example.com/#fragment',
    'https://shop.example.com/?', 'https://shop.example.com/#',
    'javascript:alert(1)', '/callback', ' https://shop.example.com/',
    'https://shop.example.com/\\other',
  ])('rejects invalid redirect at save time: %s', async (uri) => {
    await expect(applications.update('application', { allowedRedirectUris: [uri] }, actor)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.application.update).not.toHaveBeenCalled();
  });

  it('allows HTTPS and local HTTP callbacks and removes duplicate entries', async () => {
    const uris = ['https://shop.example.com/callback', 'http://localhost:3001/', 'http://127.0.0.1:3001/'];
    const saved = await applications.update('application', { allowedRedirectUris: [...uris, uris[0]] }, actor);
    expect(saved.allowedRedirectUris).toEqual(uris);
    uris.forEach(uri => expect(validateOAuthRedirectUri(uri)).toBe(uri));
  });

  it('allows an empty redirect list to revoke all allowed URLs', async () => {
    expect(await applications.update('application', { allowedRedirectUris: [] }, actor)).toEqual({ allowedRedirectUris: [] });
  });

  it('uses exact matching at login, even when both URLs meet the format rules', () => {
    const oauth = new OAuthService(prisma, providers, {} as any);
    expect(() => oauth.validateRedirect('https://shop.example.com/other', {
      allowedRedirectUris: ['https://shop.example.com/'],
    })).toThrow(BadRequestException);
  });

  it('blocks legacy placeholder providers at preflight', async () => {
    vi.spyOn(providers, 'getInternalConfig').mockResolvedValue({
      ...row, isEnabled: true, clientId: 'sample-client', clientSecret: 'secret',
      application: { allowedRedirectUris: ['http://localhost:3001/'] },
    } as any);
    const oauth = new OAuthService(prisma, providers, {} as any);
    await expect(oauth.checkOAuthAvailability('google', 'app', 'http://localhost:3001/')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects null configuration fields through DTO validation', async () => {
    expect((await validate(plainToInstance(UpdateApplicationDto, { allowedRedirectUris: null }))).length).toBeGreaterThan(0);
    for (const field of ['clientId', 'clientSecret', 'isEnabled']) {
      expect((await validate(plainToInstance(UpdateOAuthProviderDto, { [field]: null }))).length).toBeGreaterThan(0);
    }
  });
});
