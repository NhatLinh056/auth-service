import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlatformOAuthService } from './platform-oauth.service.js';

const verifier = 'v'.repeat(43);
const challenge = createHash('sha256').update(verifier).digest('base64url');

describe('PlatformOAuthService', () => {
  let service: PlatformOAuthService;
  let oauth: any;
  let identities: any;
  let auth: any;

  beforeEach(() => {
    vi.stubEnv('AUTH_PUBLIC_URL', 'http://localhost:3000');
    vi.stubEnv('ACCOUNT_GOOGLE_CLIENT_ID', 'google-client-id');
    vi.stubEnv('ACCOUNT_GOOGLE_CLIENT_SECRET', 'google-secret');
    vi.stubEnv('ACCOUNT_FACEBOOK_CLIENT_ID', 'facebook-client-id');
    vi.stubEnv('ACCOUNT_FACEBOOK_CLIENT_SECRET', 'facebook-secret');
    oauth = {
      buildProviderAuthorizationUrl: vi.fn(({ state }: { state: string }) =>
        `https://provider.example/authorize?state=${encodeURIComponent(state)}`),
      exchangeCodeForProfile: vi.fn().mockResolvedValue({
        providerUserId: 'provider-user', email: 'person@example.com', name: 'Person',
        isEmailVerified: true,
      }),
    };
    identities = { resolvePlatformUser: vi.fn().mockResolvedValue({ id: 'user-1', role: 'USER' }) };
    auth = { issuePlatformSession: vi.fn().mockResolvedValue({ accessToken: 'platform-jwt', user: { id: 'user-1' } }) };
    service = new PlatformOAuthService(
      new JwtService({ secret: 'unit-test-secret-only' }), oauth, identities, auth,
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  async function callback(provider: 'google' | 'facebook', intent: 'login' | 'link' = 'login') {
    const { startUrl } = service.begin(provider, challenge, intent === 'link'
      ? { intent, linkUserId: 'user-1' } : undefined);
    const ticket = new URL(startUrl).searchParams.get('ticket')!;
    const started = await service.start(ticket);
    return service.handleCallback(provider, { code: 'upstream-code', state: started.state },
      encodeURIComponent(started.state));
  }

  it('hides a provider without its own complete account credentials', () => {
    vi.stubEnv('ACCOUNT_FACEBOOK_CLIENT_SECRET', '');
    expect(service.getPublicProviders()).toContainEqual({ provider: 'facebook', name: 'Facebook', enabled: false });
    expect(() => service.begin('facebook', challenge)).toThrow();
    expect(service.getPublicProviders()).toContainEqual({ provider: 'google', name: 'Google', enabled: true });
  });

  it('rejects placeholder credentials and malformed browser PKCE challenges', () => {
    vi.stubEnv('ACCOUNT_GOOGLE_CLIENT_ID', 'YOUR_GOOGLE_CLIENT_ID');
    expect(service.getPublicProviders()).toContainEqual({ provider: 'google', name: 'Google', enabled: false });
    expect(() => service.begin('google', challenge)).toThrow(BadRequestException);
    vi.stubEnv('ACCOUNT_GOOGLE_CLIENT_ID', 'google-client-id');
    expect(() => service.begin('google', 'short')).toThrow(BadRequestException);
  });

  it('returns only a safe cancellation code and consumes state', async () => {
    const { startUrl } = service.begin('facebook', challenge);
    const started = await service.start(new URL(startUrl).searchParams.get('ticket')!);
    const result = await service.handleCallback('facebook', {
      state: started.state, error: 'user_denied', error_description: 'sensitive upstream details',
    }, encodeURIComponent(started.state));
    expect(result.redirectUrl).toContain('platform_oauth_error=oauth_cancelled');
    expect(result.redirectUrl).not.toContain('sensitive');
    expect(oauth.exchangeCodeForProfile).not.toHaveBeenCalled();
    await expect(service.handleCallback('facebook', { state: started.state, error: 'user_denied' },
      encodeURIComponent(started.state))).rejects.toThrow(UnauthorizedException);
  });


  it('rejects callbacks without the browser cookie or with a forged state', async () => {
    const { startUrl } = service.begin('google', challenge);
    const started = await service.start(new URL(startUrl).searchParams.get('ticket')!);
    await expect(service.handleCallback('google', { code: 'x', state: started.state }))
      .rejects.toThrow(UnauthorizedException);
    await expect(service.handleCallback('google', { code: 'x', state: `${started.state}forged` },
      encodeURIComponent(`${started.state}forged`))).rejects.toThrow(UnauthorizedException);
    expect(oauth.exchangeCodeForProfile).not.toHaveBeenCalled();
  });

  it('refuses Google profiles without a verified email', async () => {
    oauth.exchangeCodeForProfile.mockResolvedValue({
      providerUserId: 'google-user', email: 'claimed@example.com', name: 'Person', isEmailVerified: false,
    });
    const { redirectUrl } = await callback('google');
    expect(redirectUrl).toContain('platform_oauth_error=oauth_email_unverified');
    expect(identities.resolvePlatformUser).not.toHaveBeenCalled();
  });

  it('binds Google state to a browser cookie, uses upstream PKCE, and consumes each code once', async () => {
    const { startUrl } = service.begin('google', challenge);
    const started = await service.start(new URL(startUrl).searchParams.get('ticket')!);
    expect(oauth.buildProviderAuthorizationUrl).toHaveBeenCalledWith(expect.objectContaining({
      codeChallenge: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
    }));
    await expect(service.handleCallback('google', { code: 'x', state: started.state }, 'wrong-cookie'))
      .rejects.toThrow(UnauthorizedException);
    const { redirectUrl } = await service.handleCallback('google',
      { code: 'x', state: started.state }, encodeURIComponent(started.state));
    expect(oauth.exchangeCodeForProfile).toHaveBeenCalledWith(
      'GOOGLE', 'x', 'google-client-id', 'google-secret',
      'http://localhost:3000/auth/platform/oauth/google/callback',
      expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
    );
    expect(redirectUrl).not.toContain('platform-jwt');
    const code = new URL(redirectUrl).searchParams.get('platform_oauth_code')!;
    expect(await service.complete({ code, verifier })).toMatchObject({ accessToken: 'platform-jwt' });
    await expect(service.complete({ code, verifier })).rejects.toThrow(UnauthorizedException);
    await expect(service.handleCallback('google', { code: 'x', state: started.state },
      encodeURIComponent(started.state))).rejects.toThrow(UnauthorizedException);
  });

  it('keeps Facebook email unverified and does not pass Google upstream PKCE', async () => {
    oauth.exchangeCodeForProfile.mockResolvedValue({
      providerUserId: 'facebook-user', email: '', name: 'Person', isEmailVerified: false,
    });
    const { redirectUrl } = await callback('facebook');
    const code = new URL(redirectUrl).searchParams.get('platform_oauth_code')!;
    await service.complete({ code, verifier });
    expect(oauth.buildProviderAuthorizationUrl).toHaveBeenCalledWith(expect.not.objectContaining({ codeChallenge: expect.anything() }));
    expect(identities.resolvePlatformUser).toHaveBeenCalledWith(expect.objectContaining({
      providerScope: 'platform:facebook:facebook-client-id',
      profile: expect.objectContaining({ isEmailVerified: false }),
    }), {});
  });

  it('requires the same platform user token to complete a link', async () => {
    const { redirectUrl } = await callback('google', 'link');
    const code = new URL(redirectUrl).searchParams.get('platform_oauth_code')!;
    await expect(service.complete({ code, verifier })).rejects.toThrow(UnauthorizedException);
    await service.complete({ code, verifier, linkToken: 'current-platform-token' });
    expect(identities.resolvePlatformUser).toHaveBeenCalledWith(expect.anything(),
      { linkToken: 'current-platform-token' }, { expectedUserId: 'user-1' });
    expect(auth.issuePlatformSession).not.toHaveBeenCalled();
  });

  it('extends collision proof once and invalidates a code after five failed proofs', async () => {
    const { redirectUrl } = await callback('google');
    const code = new URL(redirectUrl).searchParams.get('platform_oauth_code')!;
    identities.resolvePlatformUser.mockRejectedValueOnce(new ConflictException({ code: 'ACCOUNT_LINK_REQUIRED' }));
    await expect(service.complete({ code, verifier })).rejects.toThrow(ConflictException);
    identities.resolvePlatformUser.mockRejectedValue(new UnauthorizedException('wrong proof'));
    for (let attempt = 0; attempt < 5; attempt++) {
      await expect(service.complete({ code, verifier, password: 'wrong' })).rejects.toThrow(UnauthorizedException);
    }
    await expect(service.complete({ code, verifier, password: 'correct' })).rejects.toThrow(UnauthorizedException);
  });
});
