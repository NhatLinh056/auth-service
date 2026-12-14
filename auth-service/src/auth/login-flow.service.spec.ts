import { BadRequestException, ConflictException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import bcrypt from 'bcrypt';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service.js';
import { LoginFlowController } from './login-flow.controller.js';
import { LoginFlowService } from './login-flow.service.js';
import { OAuthGrantsService } from './oauth-grants.service.js';

describe('LoginFlowService', () => {
  let service: LoginFlowService;
  let grantsService: OAuthGrantsService;
  let mockPrisma: any;
  let mockJwt: any;
  let mockAuth: any;
  let mockOAuth: any;
  let mockIdentities: any;
  let mockProviders: any;

  const validAppId = 'app-A';
  const validRedirectUri = 'http://localhost:3001/callback';
  const verifier = 'v'.repeat(64);
  const validChallenge = createHash('sha256').update(verifier).digest('base64url');
  const validState = 's'.repeat(32);

  const mockApp = {
    id: 'app-uuid-1',
    appId: validAppId,
    name: 'Application A',
    status: 'ACTIVE',
    redirectUris: [validRedirectUri],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();

    mockPrisma = {
      application: {
        findUnique: vi.fn().mockImplementation(async ({ where }) => {
          if (where.appId === validAppId) return mockApp;
          return null;
        }),
      },
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'user-uuid-1',
          email: 'user@example.com',
          name: 'Test User',
          role: 'USER',
          tenantId: null,
        }),
      },
    };

    mockJwt = {
      signAsync: vi.fn().mockResolvedValue('jwt-token-xyz'),
      verifyAsync: vi.fn().mockResolvedValue({ sub: 'user-uuid-1', type: 'platform' }),
    };

    mockAuth = {
      login: vi.fn().mockResolvedValue({
        accessToken: 'should-not-be-issued',
        user: { id: 'user-uuid-1', email: 'user@example.com' },
      }),
      verifyCredentials: vi.fn().mockResolvedValue({
        id: 'user-uuid-1',
        email: 'user@example.com',
        role: 'USER',
      }),
    };

    mockOAuth = {
      validateRedirect: vi.fn().mockImplementation((uri: string, app: any) => {
        if (!app.redirectUris.includes(uri)) {
          throw new BadRequestException('URL quay về không hợp lệ');
        }
      }),
    };

    mockIdentities = {
      membershipForUser: vi.fn().mockResolvedValue({
        id: 'member-uuid-1',
        userId: 'user-uuid-1',
        email: 'user@example.com',
        role: 'USER',
      }),
      resolve: vi.fn().mockResolvedValue({
        id: 'member-uuid-1',
        userId: 'user-uuid-1',
        email: 'user@example.com',
        role: 'USER',
        provider: 'GOOGLE',
      }),
      recordAppLogin: vi.fn().mockResolvedValue(undefined),
    };

    mockProviders = {
      getPublicProviders: vi.fn().mockResolvedValue([
        { provider: 'google', name: 'Google', enabled: true },
      ]),
    };

    grantsService = new OAuthGrantsService(mockIdentities, mockJwt);
    service = new LoginFlowService(
      mockPrisma,
      mockJwt,
      mockAuth,
      mockOAuth,
      grantsService,
      mockIdentities,
      mockProviders,
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('create - Flow Creation & Validation', () => {
    it('creates a valid login flow for Application A', async () => {
      const result = await service.create(validAppId, validRedirectUri, validChallenge, validState);
      expect(result).toBeDefined();
      expect(result.authorizeUrl).toContain('/?signin=');
    });

    it('throws UnauthorizedException when AppID is unknown or application unavailable', async () => {
      await expect(
        service.create('app-unknown', validRedirectUri, validChallenge, validState),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('throws UnauthorizedException when Application status is INACTIVE', async () => {
      mockPrisma.application.findUnique.mockResolvedValueOnce({
        ...mockApp,
        status: 'INACTIVE',
      });
      await expect(
        service.create(validAppId, validRedirectUri, validChallenge, validState),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('throws BadRequestException when redirectUri is not in application allowlist', async () => {
      const disallowedUri = 'http://malicious.example.com/steal';
      await expect(
        service.create(validAppId, disallowedUri, validChallenge, validState),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException when codeChallenge length is not 43 characters', async () => {
      const shortChallenge = 'too-short';
      await expect(
        service.create(validAppId, validRedirectUri, shortChallenge, validState),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException when state length is less than 32 characters', async () => {
      const shortState = 'short-state-123';
      await expect(
        service.create(validAppId, validRedirectUri, validChallenge, shortState),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('finish & code TTL - 60s Single-Use Authorization Code', () => {
    it('completes flow, generates 60s single-use code, and exchanges successfully within TTL', async () => {
      const flowResult = await service.create(validAppId, validRedirectUri, validChallenge, validState);
      const signinId = new URL(flowResult.authorizeUrl).searchParams.get('signin')!;

      // User signs in with password to complete flow
      const finishResult = await service.password(signinId, 'user@example.com', 'password123');
      expect(finishResult.redirectUrl).toBeDefined();
      expect((finishResult as any).accessToken).toBeUndefined();
      expect((finishResult as any).user).toBeUndefined();
      expect(mockAuth.verifyCredentials).toHaveBeenCalledWith({
        email: 'user@example.com',
        password: 'password123',
      });
      expect(mockAuth.login).not.toHaveBeenCalled();
      expect(mockJwt.signAsync).not.toHaveBeenCalled();

      const redirectUrl = new URL(finishResult.redirectUrl);
      const code = redirectUrl.searchParams.get('code')!;
      const state = redirectUrl.searchParams.get('state')!;

      expect(state).toBe(validState);
      expect(code).toBeDefined();

      // Exchange code via grants service
      const exchangeResult = await grantsService.exchange(code, verifier, validAppId);
      expect(exchangeResult.accessToken).toBe('jwt-token-xyz');
      expect(exchangeResult.user.email).toBe('user@example.com');
    });

    it('rejects exchange after 60 seconds TTL expiration', async () => {
      vi.useFakeTimers();

      const flowResult = await service.create(validAppId, validRedirectUri, validChallenge, validState);
      const signinId = new URL(flowResult.authorizeUrl).searchParams.get('signin')!;
      const finishResult = await service.password(signinId, 'user@example.com', 'password123');

      const redirectUrl = new URL(finishResult.redirectUrl);
      const code = redirectUrl.searchParams.get('code')!;

      // Advance timers past 60s TTL
      vi.advanceTimersByTime(60001);

      await expect(grantsService.exchange(code, verifier, validAppId)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('rejects code reuse (cannot redeem code twice)', async () => {
      const flowResult = await service.create(validAppId, validRedirectUri, validChallenge, validState);
      const signinId = new URL(flowResult.authorizeUrl).searchParams.get('signin')!;
      const finishResult = await service.password(signinId, 'user@example.com', 'password123');

      const redirectUrl = new URL(finishResult.redirectUrl);
      const code = redirectUrl.searchParams.get('code')!;

      // First exchange succeeds
      await grantsService.exchange(code, verifier, validAppId);

      // Second exchange fails
      await expect(grantsService.exchange(code, verifier, validAppId)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('rejects exchange if AppID does not match', async () => {
      const flowResult = await service.create(validAppId, validRedirectUri, validChallenge, validState);
      const signinId = new URL(flowResult.authorizeUrl).searchParams.get('signin')!;
      const finishResult = await service.password(signinId, 'user@example.com', 'password123');

      const redirectUrl = new URL(finishResult.redirectUrl);
      const code = redirectUrl.searchParams.get('code')!;

      await expect(grantsService.exchange(code, verifier, 'wrong-app')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('rejects exchange if PKCE verifier does not match challenge', async () => {
      const flowResult = await service.create(validAppId, validRedirectUri, validChallenge, validState);
      const signinId = new URL(flowResult.authorizeUrl).searchParams.get('signin')!;
      const finishResult = await service.password(signinId, 'user@example.com', 'password123');

      const redirectUrl = new URL(finishResult.redirectUrl);
      const code = redirectUrl.searchParams.get('code')!;
      const wrongVerifier = 'w'.repeat(64);

      await expect(grantsService.exchange(code, wrongVerifier, validAppId)).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('session - Platform Session SSO Disabled (Fail Closed)', () => {
    it('throws ForbiddenException and never signs a platform JWT or completes the flow', async () => {
      const flowResult = await service.create(validAppId, validRedirectUri, validChallenge, validState);
      const signinId = new URL(flowResult.authorizeUrl).searchParams.get('signin')!;

      expect(() => service.session(signinId, 'user-uuid-1')).toThrow(ForbiddenException);
      expect(mockJwt.signAsync).not.toHaveBeenCalled();
      expect(mockIdentities.membershipForUser).not.toHaveBeenCalled();

      const controller = new LoginFlowController(service);
      expect(() =>
        controller.session(signinId, {
          sub: 'user-uuid-1',
          email: 'user@example.com',
          role: 'USER' as any,
        }),
      ).toThrow(ForbiddenException);
    });
  });

  describe('oauthComplete - Account-Link Proof & No Platform JWT', () => {
    it('preserves ACCOUNT_LINK_REQUIRED proof retry and returns redirectUrl only without platform JWT', async () => {
      const flowResult = await service.create(validAppId, validRedirectUri, validChallenge, validState);
      const signinId = new URL(flowResult.authorizeUrl).searchParams.get('signin')!;
      const browserVerifier = 'b'.repeat(64);
      const browserChallenge = createHash('sha256').update(browserVerifier).digest('base64url');

      const acceptUrl = await service.acceptOAuth({
        flowId: signinId,
        appId: validAppId,
        applicationId: mockApp.id,
        redirectUri: validRedirectUri,
        codeChallenge: browserChallenge,
        provider: 'GOOGLE',
        providerScope: 'google',
        profile: {
          providerUserId: 'google-sub-1',
          email: 'user@example.com',
          name: 'Test User',
          isEmailVerified: true,
        },
      } as any);
      const oauthCode = new URL(acceptUrl).searchParams.get('oauth_login_code')!;

      mockIdentities.resolve.mockRejectedValueOnce(
        new ConflictException({
          code: 'ACCOUNT_LINK_REQUIRED',
          message: 'Account link proof required',
        }),
      );
      await expect(service.oauthComplete(signinId, oauthCode, browserVerifier)).rejects.toThrow(
        ConflictException,
      );

      // Retry with password proof succeeds and returns redirectUrl only
      const completed = await service.oauthComplete(signinId, oauthCode, browserVerifier, {
        password: 'Password123!',
      });
      expect(completed.redirectUrl).toBeDefined();
      expect((completed as any).accessToken).toBeUndefined();
      expect((completed as any).user).toBeUndefined();
      expect(mockJwt.signAsync).not.toHaveBeenCalled();

      const finalCode = new URL(completed.redirectUrl).searchParams.get('code')!;
      const exchanged = await grantsService.exchange(finalCode, verifier, validAppId);
      expect(exchanged.accessToken).toBe('jwt-token-xyz');
      expect(mockJwt.signAsync).toHaveBeenCalledTimes(1);
    });

    it('rejects app_user linkToken and accepts platform linkToken for account-link proof', async () => {
      const flowResult = await service.create(validAppId, validRedirectUri, validChallenge, validState);
      const signinId = new URL(flowResult.authorizeUrl).searchParams.get('signin')!;
      const browserVerifier = 'b'.repeat(64);
      const browserChallenge = createHash('sha256').update(browserVerifier).digest('base64url');

      const acceptUrl = await service.acceptOAuth({
        flowId: signinId,
        appId: validAppId,
        applicationId: mockApp.id,
        redirectUri: validRedirectUri,
        codeChallenge: browserChallenge,
        provider: 'GOOGLE',
        providerScope: 'google',
        profile: {
          providerUserId: 'google-sub-2',
          email: 'user@example.com',
          name: 'Test User',
          isEmailVerified: true,
        },
      } as any);
      const oauthCode = new URL(acceptUrl).searchParams.get('oauth_login_code')!;

      mockJwt.verifyAsync.mockResolvedValueOnce({ sub: 'user-uuid-1', type: 'app_user', appId: validAppId });
      await expect(
        service.oauthComplete(signinId, oauthCode, browserVerifier, { linkToken: 'app-user-jwt' }),
      ).rejects.toThrow(UnauthorizedException);

      mockJwt.verifyAsync.mockResolvedValueOnce({ sub: 'user-uuid-1', type: 'platform' });
      const completed = await service.oauthComplete(signinId, oauthCode, browserVerifier, {
        linkToken: 'platform-jwt',
      });
      expect(completed.redirectUrl).toBeDefined();
      expect((completed as any).accessToken).toBeUndefined();
      expect((completed as any).user).toBeUndefined();
    });

    it('allows OAuth-only account (no passwordHash) to prove ownership via platform linkToken without issuing a new platform JWT', async () => {
      const flowResult = await service.create(validAppId, validRedirectUri, validChallenge, validState);
      const signinId = new URL(flowResult.authorizeUrl).searchParams.get('signin')!;
      const browserVerifier = 'b'.repeat(64);
      const browserChallenge = createHash('sha256').update(browserVerifier).digest('base64url');

      const acceptUrl = await service.acceptOAuth({
        flowId: signinId,
        appId: validAppId,
        applicationId: mockApp.id,
        redirectUri: validRedirectUri,
        codeChallenge: browserChallenge,
        provider: 'FACEBOOK',
        providerScope: 'fb-client-1',
        profile: {
          providerUserId: 'fb-sub-oauth-only',
          email: 'oauth-only@example.com',
          name: 'OAuth Only User',
          isEmailVerified: true,
        },
      } as any);
      const oauthCode = new URL(acceptUrl).searchParams.get('oauth_login_code')!;

      mockIdentities.resolve.mockRejectedValueOnce(
        new ConflictException({
          code: 'ACCOUNT_LINK_REQUIRED',
          message: 'Account link proof required',
        }),
      );
      await expect(service.oauthComplete(signinId, oauthCode, browserVerifier)).rejects.toThrow(
        ConflictException,
      );

      // OAuth-only account has no passwordHash -> password proof fails
      mockIdentities.resolve.mockRejectedValueOnce(
        new UnauthorizedException('Không thể xác nhận tài khoản để liên kết'),
      );
      await expect(
        service.oauthComplete(signinId, oauthCode, browserVerifier, { password: 'any-password' }),
      ).rejects.toThrow(UnauthorizedException);

      // Platform linkToken proves ownership for OAuth-only account without signing any new platform JWT
      mockJwt.verifyAsync.mockResolvedValueOnce({ sub: 'user-oauth-only-1', type: 'platform' });
      const completed = await service.oauthComplete(signinId, oauthCode, browserVerifier, {
        linkToken: 'platform-oauth-only-jwt',
      });
      expect(mockIdentities.resolve).toHaveBeenLastCalledWith(
        expect.objectContaining({ flowId: signinId, provider: 'FACEBOOK' }),
        { linkToken: 'platform-oauth-only-jwt' },
      );
      expect(completed.redirectUrl).toBeDefined();
      expect((completed as any).accessToken).toBeUndefined();
      expect((completed as any).user).toBeUndefined();
      expect(mockJwt.signAsync).not.toHaveBeenCalled();
    });
  });

  describe('ClientSignIn UI invariants (no Console SSO, OAuth-only link proof preserved)', () => {
    it('omits continueSession/Console SSO across ClientSignIn and extracted shared components while keeping platform linkToken proof strictly inside ACCOUNT_LINK_REQUIRED', () => {
      const readUi = (relativePath: string) =>
        readFileSync(new URL(relativePath, import.meta.url), 'utf8');

      const clientSource = readUi('../../frontend/src/components/auth/ClientSignIn.tsx');
      const layoutSource = readUi('../../frontend/src/components/auth/AuthCardLayout.tsx');
      const credentialsSource = readUi('../../frontend/src/components/auth/CredentialsForm.tsx');
      const socialSource = readUi('../../frontend/src/components/auth/SocialProviderSection.tsx');
      const proofPanelSource = readUi('../../frontend/src/components/auth/AccountLinkProofPanel.tsx');
      const providerIconSource = readUi('../../frontend/src/components/auth/ProviderIcon.tsx');
      const authScreenSource = readUi('../../frontend/src/components/auth/AuthScreen.tsx');
      const translationsSource = readUi('../../frontend/src/i18n/translations.ts');

      const sharedAndClientSources = [
        clientSource,
        layoutSource,
        credentialsSource,
        socialSource,
        proofPanelSource,
        providerIconSource,
      ];

      for (const src of sharedAndClientSources) {
        expect(src).not.toContain('continueSession');
        expect(src).not.toContain('/session');
        expect(src).not.toContain('Tiếp tục với {user');
        expect(src).not.toContain("localStorage.setItem('auth_token'");
        expect(src).not.toContain("localStorage.setItem('auth_user'");
        expect(src).not.toContain('/#account');
        expect(src).not.toContain('Quản lý tài khoản Auth Service');
        expect(src).not.toContain('tab khác');
        expect(src).not.toContain('phương thức OAuth cũ');
      }

      // ClientSignIn composes unified components & isolates return redirect
      expect(clientSource).toContain('AuthCardLayout');
      expect(clientSource).toContain('CredentialsForm');
      expect(clientSource).toContain('SocialProviderSection');
      expect(clientSource).toContain('AccountLinkProofPanel');
      expect(clientSource).toContain('window.location.assign(result.redirectUrl)');
      expect(clientSource).toContain('details?.appName');
      expect(clientSource).toContain('details.destination');
      expect(clientSource).toContain('details.providers');
      expect(clientSource).toContain('/password');
      expect(clientSource).toContain('/oauth/complete');
      expect(clientSource).toContain('ACCOUNT_LINK_REQUIRED');
      expect(clientSource).toContain('confirmAccountLinkWithSession');
      expect(clientSource).toContain('needsProof && user && token');
      expect(clientSource).toContain('completeOAuth({ linkToken: token })');
      expect(clientSource).toContain('formatUserIdentifier');

      // Shared component parity invariants
      expect(layoutSource).toContain('LanguageSwitcher');
      expect(socialSource).toContain('client-signin-divider');
      expect(authScreenSource).toContain('AuthCardLayout');
      expect(authScreenSource).toContain('CredentialsForm');
      expect(authScreenSource).toContain("apiStatus === 'offline'");

      // Bilingual i18n copy invariants
      expect(translationsSource).toContain('Xác nhận liên kết với');
      expect(translationsSource).toContain('Tài khoản → Phương thức đăng nhập liên kết');
      expect(translationsSource).toContain('Liên kết Google hoặc Liên kết Facebook');
      expect(translationsSource).toContain('Account → Linked sign-in methods');
    });
  });

  describe('Real AuthService integration (no platform JWT in client password flow vs Console login)', () => {
    it('client password flow calls verifyCredentials without jwtService.signAsync, while Console login still signs platform JWT', async () => {
      const mockUsersService = {
        findByEmail: vi.fn().mockResolvedValue({
          id: 'user-uuid-1',
          email: 'user@example.com',
          name: 'Test User',
          role: 'USER',
          passwordHash: 'hashed_pw',
        }),
      };
      vi.spyOn(bcrypt, 'compare').mockImplementation(async () => true);

      const realAuth = new AuthService(
        mockUsersService as any,
        mockJwt as any,
        {} as any,
      );
      const flowService = new LoginFlowService(
        mockPrisma,
        mockJwt,
        realAuth,
        mockOAuth,
        grantsService,
        mockIdentities,
        mockProviders,
      );

      const flowResult = await flowService.create(validAppId, validRedirectUri, validChallenge, validState);
      const signinId = new URL(flowResult.authorizeUrl).searchParams.get('signin')!;

      const clientResult = await flowService.password(signinId, 'user@example.com', 'Password123!');
      expect(clientResult.redirectUrl).toBeDefined();
      expect((clientResult as any).accessToken).toBeUndefined();
      expect(mockJwt.signAsync).not.toHaveBeenCalled();

      const consoleResult = await realAuth.login({ email: 'user@example.com', password: 'Password123!' });
      expect(consoleResult.accessToken).toBe('jwt-token-xyz');
      expect(mockJwt.signAsync).toHaveBeenCalledTimes(1);
      expect(mockJwt.signAsync).toHaveBeenCalledWith({
        sub: 'user-uuid-1',
        email: 'user@example.com',
        emailVerified: false,
        role: 'USER',
        type: 'platform',
      });
    });
  });
});
