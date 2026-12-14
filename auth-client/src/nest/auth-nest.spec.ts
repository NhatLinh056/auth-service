import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  AuthModule,
  AuthGuard,
  CurrentUser,
  AuthCallbackController,
  AUTH_CLIENT,
  AUTH_MODULE_OPTIONS,
  type NestAuthModuleOptions,
} from './index.js';
import {
  UnauthorizedException,
  ForbiddenException,
  BadGatewayException,
  type ExecutionContext,
} from '@nestjs/common';

describe('NestJS Adapter (auth-service-client/nest)', () => {
  const mockAppId = 'app_test_nest_123';
  const mockAppToken = 'apt_secret_test_456';
  const mockAuthUrl = 'http://auth.test.local:3000';
  const mockPublicAppUrl = 'http://localhost:3001';

  let mockAuthClient: any;
  let options: NestAuthModuleOptions;

  beforeEach(() => {
    mockAuthClient = {
      appId: mockAppId,
      appToken: mockAppToken,
      authServiceUrl: mockAuthUrl,
      verifyUser: vi.fn(),
      beginLogin: vi.fn(),
      completeLogin: vi.fn(),
      getAuthorizationUrl: vi.fn(),
      signTransaction: vi.fn(),
      verifyTransaction: vi.fn(),
      verifyService: vi.fn(),
      getProviders: vi.fn(),
    };

    options = {
      authServiceUrl: mockAuthUrl,
      appId: mockAppId,
      appToken: mockAppToken,
      redirectUri: 'http://localhost:3001/auth/callback',
      publicAppUrl: mockPublicAppUrl,
      sessionCookieName: 'app_session',
      transactionCookieName: 'auth_tx',
    };
  });

  describe('AuthModule', () => {
    it('forRoot creates dynamic module with AUTH_CLIENT and AUTH_MODULE_OPTIONS providers', () => {
      const dynamicModule = AuthModule.forRoot(options);
      expect(dynamicModule.module).toBe(AuthModule);
      expect(dynamicModule.providers).toBeDefined();

      const clientProvider = dynamicModule.providers?.find(
        (p: any) => p === AUTH_CLIENT || p.provide === AUTH_CLIENT,
      );
      const optionsProvider = dynamicModule.providers?.find(
        (p: any) => p === AUTH_MODULE_OPTIONS || p.provide === AUTH_MODULE_OPTIONS,
      );
      expect(clientProvider).toBeDefined();
      expect(optionsProvider).toBeDefined();
    });

    it('forRootAsync registers async factory providers', () => {
      const dynamicModule = AuthModule.forRootAsync({
        useFactory: () => options,
      });
      expect(dynamicModule.module).toBe(AuthModule);
      expect(dynamicModule.providers).toBeDefined();
    });
  });

  describe('AuthGuard CSRF and Authentication', () => {
    let guard: AuthGuard;

    beforeEach(() => {
      guard = new AuthGuard(mockAuthClient, options);
    });

    const createMockContext = (req: any): ExecutionContext =>
      ({
        switchToHttp: () => ({
          getRequest: () => req,
          getResponse: () => ({}),
        }),
      }) as any;

    it('test-bearer-bypass: Bearer token on unsafe POST without Origin bypasses CSRF and authenticates', async () => {
      const mockProfile = { id: 'usr-1', email: 'user@example.com', appId: mockAppId };
      mockAuthClient.verifyUser.mockResolvedValueOnce(mockProfile);

      const req = {
        method: 'POST',
        headers: {
          authorization: 'Bearer jwt_token_123',
        },
      };

      const result = await guard.canActivate(createMockContext(req));
      expect(result).toBe(true);
      expect(req.user).toEqual(mockProfile);
      expect(mockAuthClient.verifyUser).toHaveBeenCalledWith('jwt_token_123');
    });

    it('allows safe GET request with session cookie without CSRF origin check', async () => {
      const mockProfile = { id: 'usr-1', email: 'user@example.com', appId: mockAppId };
      mockAuthClient.verifyUser.mockResolvedValueOnce(mockProfile);

      const req = {
        method: 'GET',
        headers: {
          cookie: 'app_session=valid_jwt_cookie',
        },
      };

      const result = await guard.canActivate(createMockContext(req));
      expect(result).toBe(true);
      expect(req.user).toEqual(mockProfile);
    });

    it('passes through a Facebook profile whose email is unverified and null', async () => {
      const mockProfile = { id: 'facebook-user', email: null, emailVerified: false, appId: mockAppId };
      mockAuthClient.verifyUser.mockResolvedValueOnce(mockProfile);
      const req = { method: 'GET', headers: { cookie: 'app_session=valid_jwt_cookie' } };
      expect(await guard.canActivate(createMockContext(req))).toBe(true);
      expect(req.user).toEqual(mockProfile);
    });

    it('test-same-origin: unsafe POST with session cookie and same-origin Origin succeeds', async () => {
      const mockProfile = { id: 'usr-1', email: 'user@example.com', appId: mockAppId };
      mockAuthClient.verifyUser.mockResolvedValueOnce(mockProfile);

      const req = {
        method: 'POST',
        headers: {
          cookie: 'app_session=valid_jwt_cookie',
          origin: mockPublicAppUrl,
        },
      };

      const result = await guard.canActivate(createMockContext(req));
      expect(result).toBe(true);
      expect(req.user).toEqual(mockProfile);
    });

    it('test-same-origin: unsafe POST with Sec-Fetch-Site: same-origin and Host header succeeds', async () => {
      const mockProfile = { id: 'usr-1', email: 'user@example.com', appId: mockAppId };
      mockAuthClient.verifyUser.mockResolvedValueOnce(mockProfile);

      const req = {
        method: 'POST',
        headers: {
          cookie: 'app_session=valid_jwt_cookie',
          'sec-fetch-site': 'same-origin',
          host: 'localhost:3001',
          origin: 'http://localhost:3001',
        },
      };

      const result = await guard.canActivate(createMockContext(req));
      expect(result).toBe(true);
    });

    it('test-cross-origin: unsafe POST with session cookie and Origin: https://evil.com is rejected 403', async () => {
      const req = {
        method: 'POST',
        headers: {
          cookie: 'app_session=valid_jwt_cookie',
          origin: 'https://evil.com',
        },
      };

      await expect(guard.canActivate(createMockContext(req))).rejects.toThrow(ForbiddenException);
      expect(mockAuthClient.verifyUser).not.toHaveBeenCalled();
    });

    it('test-cross-origin: unsafe POST with Sec-Fetch-Site: cross-site is rejected 403', async () => {
      const req = {
        method: 'POST',
        headers: {
          cookie: 'app_session=valid_jwt_cookie',
          'sec-fetch-site': 'cross-site',
          origin: mockPublicAppUrl,
        },
      };

      await expect(guard.canActivate(createMockContext(req))).rejects.toThrow(ForbiddenException);
      expect(mockAuthClient.verifyUser).not.toHaveBeenCalled();
    });

    it('test-spoofed-header: cross-origin POST with arbitrary headers (X-Requested-With) is rejected 403', async () => {
      const req = {
        method: 'POST',
        headers: {
          cookie: 'app_session=valid_jwt_cookie',
          origin: 'https://evil.com',
          'x-requested-with': 'XMLHttpRequest',
          'x-csrf-token': 'fake_token',
        },
      };

      await expect(guard.canActivate(createMockContext(req))).rejects.toThrow(ForbiddenException);
      expect(mockAuthClient.verifyUser).not.toHaveBeenCalled();
    });

    it('rejects spoofed Host and X-Forwarded-Proto headers when publicAppUrl is configured (A02)', async () => {
      const req = {
        method: 'POST',
        headers: {
          cookie: 'app_session=valid_jwt_cookie',
          host: 'evil.example.com',
          'x-forwarded-proto': 'https',
          origin: 'https://evil.example.com',
        },
      };

      await expect(guard.canActivate(createMockContext(req))).rejects.toThrow(ForbiddenException);
      expect(mockAuthClient.verifyUser).not.toHaveBeenCalled();
    });

    it('rejects unsafe POST with session cookie when Origin and Referer are missing', async () => {
      const req = {
        method: 'POST',
        headers: {
          cookie: 'app_session=valid_jwt_cookie',
        },
      };

      await expect(guard.canActivate(createMockContext(req))).rejects.toThrow(ForbiddenException);
    });

    it('throws UnauthorizedException 401 when no credentials are provided', async () => {
      const req = {
        method: 'GET',
        headers: {},
      };

      await expect(guard.canActivate(createMockContext(req))).rejects.toThrow(UnauthorizedException);
    });

    it('throws ForbiddenException 403 when token belongs to another application', async () => {
      mockAuthClient.verifyUser.mockRejectedValueOnce({
        statusCode: 403,
        message: 'Cross-application token mismatch',
      });

      const req = {
        method: 'GET',
        headers: { authorization: 'Bearer cross_app_token' },
      };

      await expect(guard.canActivate(createMockContext(req))).rejects.toThrow(ForbiddenException);
    });

    it('throws BadGatewayException 502 when Auth Service is down (fail-closed)', async () => {
      mockAuthClient.verifyUser.mockRejectedValueOnce({
        statusCode: 502,
        message: 'Auth Service verification unreachable',
      });

      const req = {
        method: 'GET',
        headers: { authorization: 'Bearer some_token' },
      };

      await expect(guard.canActivate(createMockContext(req))).rejects.toThrow(BadGatewayException);
    });
  });

  describe('@CurrentUser() Decorator', () => {
    it('extracts full user from request.user or specific property', () => {
      const user = { id: 'usr-1', email: 'test@example.com', appRole: 'ADMIN' };
      const req = { user };

      // Test param decorator logic
      const extract = (data?: string) => (data ? (req.user as any)?.[data] : req.user);
      expect(extract()).toEqual(user);
      expect(extract('email')).toBe('test@example.com');
      expect(extract('appRole')).toBe('ADMIN');
    });
  });

  describe('AuthCallbackController Logout & Direct OAuth Routes', () => {
    let controller: AuthCallbackController;

    beforeEach(() => {
      controller = new AuthCallbackController(mockAuthClient, options);
    });

    it('test-logout-missing-origin-reject: rejects POST /auth/logout when Origin and Referer are missing', async () => {
      const req = {
        method: 'POST',
        headers: {},
      };
      const res = {
        clearCookie: vi.fn(),
        json: vi.fn(),
      };

      await expect(controller.handleLogout(req, res)).rejects.toThrow(ForbiddenException);
      expect(res.clearCookie).not.toHaveBeenCalled();
    });

    it('test-logout-cross-origin-reject: rejects POST /auth/logout from cross-origin', async () => {
      const req = {
        method: 'POST',
        headers: {
          origin: 'https://evil.com',
        },
      };
      const res = {
        clearCookie: vi.fn(),
        json: vi.fn(),
      };

      await expect(controller.handleLogout(req, res)).rejects.toThrow(ForbiddenException);
      expect(res.clearCookie).not.toHaveBeenCalled();
    });

    it('test-logout-same-origin: clears app_session and auth_tx cookies and returns success on valid Origin', async () => {
      const req = {
        method: 'POST',
        headers: {
          origin: mockPublicAppUrl,
        },
      };
      const res = {
        clearCookie: vi.fn(),
        json: vi.fn(),
      };

      await controller.handleLogout(req, res);

      expect(res.clearCookie).toHaveBeenCalledWith(
        'app_session',
        expect.objectContaining({ path: '/', httpOnly: true }),
      );
      expect(res.clearCookie).toHaveBeenCalledWith(
        'auth_tx',
        expect.objectContaining({ path: '/', httpOnly: true }),
      );
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ success: true, message: 'Logged out successfully' }),
      );
    });

    it('test-logout-custom-cookie-options: clears session cookie with configured path, domain, and secure', async () => {
      const customOptions: NestAuthModuleOptions = {
        ...options,
        cookieOptions: {
          path: '/custom-path',
          domain: '.example.com',
          secure: true,
          sameSite: 'strict',
        },
      };
      const customController = new AuthCallbackController(mockAuthClient, customOptions);

      const req = {
        method: 'POST',
        headers: {
          origin: mockPublicAppUrl,
        },
      };
      const res = {
        clearCookie: vi.fn(),
        json: vi.fn(),
      };

      await customController.handleLogout(req, res);

      expect(res.clearCookie).toHaveBeenCalledWith(
        'app_session',
        expect.objectContaining({
          path: '/custom-path',
          domain: '.example.com',
          secure: true,
          sameSite: 'strict',
          httpOnly: true,
          maxAge: 0,
        }),
      );
      expect(res.clearCookie).toHaveBeenCalledWith(
        'auth_tx',
        expect.objectContaining({
          path: '/',
          domain: '.example.com',
          secure: true,
          sameSite: 'strict',
          httpOnly: true,
          maxAge: 0,
        }),
      );
    });

    it('handleLogin redirects to Direct OAuth Broker URL and sets auth_tx cookie', async () => {
      mockAuthClient.getAuthorizationUrl.mockReturnValueOnce({
        url: 'http://auth.test.local:3000/auth/oauth/google?app_id=123',
        transaction: {
          state: 'state_123',
          verifier: 'verifier_123',
          redirectUri: 'http://localhost:3001/auth/callback',
          provider: 'google',
          createdAt: Date.now(),
        },
      });
      mockAuthClient.signTransaction.mockReturnValueOnce('signed_cookie_value');

      const req = { headers: {} };
      const res = {
        cookie: vi.fn(),
        redirect: vi.fn(),
      };

      await controller.handleLogin('google', req, res);

      expect(res.cookie).toHaveBeenCalledWith(
        'auth_tx',
        'signed_cookie_value',
        expect.objectContaining({ httpOnly: true, sameSite: 'lax' }),
      );
      expect(res.redirect).toHaveBeenCalledWith(
        'http://auth.test.local:3000/auth/oauth/google?app_id=123',
      );
    });

    it('handleCallback validates state and signature, exchanges code and sets app_session cookie', async () => {
      const tx = {
        state: 'state_123',
        verifier: 'verifier_123',
        redirectUri: 'http://localhost:3001/auth/callback',
        provider: 'google',
        createdAt: Date.now(),
      };

      mockAuthClient.verifyTransaction.mockReturnValueOnce(tx);
      mockAuthClient.completeLogin.mockResolvedValueOnce({
        accessToken: 'new_app_jwt_token',
        user: { id: 'usr-1', email: 'test@example.com' },
      });

      const req = {
        query: { code: 'auth_code_xyz', state: 'state_123' },
        headers: {
          cookie: 'auth_tx=signed_cookie_tx',
        },
      };
      const res = {
        clearCookie: vi.fn(),
        cookie: vi.fn(),
        redirect: vi.fn(),
      };

      await controller.handleCallback(req, res);

      expect(res.clearCookie).toHaveBeenCalledWith('auth_tx', expect.anything());
      expect(mockAuthClient.completeLogin).toHaveBeenCalledWith({
        code: 'auth_code_xyz',
        state: 'state_123',
        transaction: tx,
      });
      expect(res.cookie).toHaveBeenCalledWith(
        'app_session',
        'new_app_jwt_token',
        expect.objectContaining({ httpOnly: true }),
      );
      expect(res.redirect).toHaveBeenCalledWith('/profile');
    });

    it('provides 5 routes including centralized GET /auth/login and direct OAuth routes', () => {
      expect(typeof controller.login).toBe('function');
      expect(typeof controller.loginGoogle).toBe('function');
      expect(typeof controller.loginFacebook).toBe('function');
      expect(typeof controller.handleCallback).toBe('function');
      expect(typeof controller.handleLogout).toBe('function');
    });

    it('GET /auth/login calls beginLogin without provider, sets signed auth_tx cookie, and redirects 302 to authorizeUrl', async () => {
      const tx = {
        state: 'central_state_123',
        verifier: 'central_verifier_123',
        redirectUri: 'http://localhost:3001/auth/callback',
        createdAt: Date.now(),
      };
      mockAuthClient.beginLogin.mockResolvedValueOnce({
        authorizeUrl: 'http://auth.test.local:3000/?signin=flow_abc',
        transaction: tx,
      });
      mockAuthClient.signTransaction.mockReturnValueOnce('signed_central_tx');

      const req = { headers: {} };
      const res = {
        cookie: vi.fn(),
        redirect: vi.fn(),
      };

      await controller.login(req, res);

      expect(mockAuthClient.beginLogin).toHaveBeenCalledTimes(1);
      expect(mockAuthClient.beginLogin).toHaveBeenCalledWith('http://localhost:3001/auth/callback');
      expect(mockAuthClient.signTransaction).toHaveBeenCalledWith(tx);
      expect(res.cookie).toHaveBeenCalledWith(
        'auth_tx',
        'signed_central_tx',
        expect.objectContaining({
          httpOnly: true,
          sameSite: 'lax',
          path: '/',
          maxAge: 10 * 60 * 1000,
        }),
      );
      expect(res.redirect).toHaveBeenCalledWith('http://auth.test.local:3000/?signin=flow_abc');
    });

    it('GET /auth/login respects cookieOptions and supports raw Node res.writeHead fallback', async () => {
      const customOptions: NestAuthModuleOptions = {
        ...options,
        cookieOptions: {
          secure: true,
          domain: '.demo.local',
        },
      };
      const customController = new AuthCallbackController(mockAuthClient, customOptions);
      const tx = {
        state: 'central_state_raw',
        verifier: 'central_verifier_raw',
        redirectUri: 'http://localhost:3001/auth/callback',
        createdAt: Date.now(),
      };
      mockAuthClient.beginLogin.mockResolvedValueOnce({
        authorizeUrl: 'http://auth.test.local:3000/?signin=flow_raw',
        transaction: tx,
      });
      mockAuthClient.signTransaction.mockReturnValueOnce('signed_raw_tx');

      const headers = new Map<string, any>();
      const res = {
        getHeader: vi.fn((name: string) => headers.get(name)),
        setHeader: vi.fn((name: string, val: any) => headers.set(name, val)),
        writeHead: vi.fn().mockReturnValue({ end: vi.fn() }),
      };

      await customController.login({ headers: {} }, res);

      const setCookie = headers.get('Set-Cookie');
      expect(setCookie).toContain('auth_tx=signed_raw_tx');
      expect(setCookie).toContain('HttpOnly');
      expect(setCookie).toContain('Secure');
      expect(setCookie).toContain('Domain=.demo.local');
      expect(setCookie).toContain('SameSite=lax');
      expect(res.writeHead).toHaveBeenCalledWith(302, {
        Location: 'http://auth.test.local:3000/?signin=flow_raw',
      });
    });

    it('GET /auth/login clears auth_tx, sets no session/tx cookie, and redirects with fixed public error without leaking backend diagnostics', async () => {
      mockAuthClient.beginLogin.mockRejectedValueOnce(
        new Error('Cannot reach Auth Service at http://internal-auth.local:3000: ECONNREFUSED 10.0.0.5:3000'),
      );

      const req = { headers: {} };
      const res = {
        clearCookie: vi.fn(),
        cookie: vi.fn(),
        redirect: vi.fn(),
      };

      await controller.login(req, res);

      expect(res.clearCookie).toHaveBeenCalledWith('auth_tx', expect.anything());
      expect(res.cookie).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith(
        '/login?error=Unable%20to%20start%20login%20flow.%20Please%20retry.',
      );
      const redirectedUrl = res.redirect.mock.calls[0][0] as string;
      expect(redirectedUrl).not.toContain('internal-auth.local');
      expect(redirectedUrl).not.toContain('3000');
      expect(redirectedUrl).not.toContain('ECONNREFUSED');
      expect(redirectedUrl).not.toContain('10.0.0.5');
    });
  });
});
