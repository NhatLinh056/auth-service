import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'node:http';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { Test, type TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../app.module.js';
import { appConfig } from '../config/app.config.js';

describe('Demo Service Auth Integration (Full SDK Flow & Rejections)', () => {
  let app: INestApplication;
  let fakeAuthServer: http.Server;
  let fakeAuthPort: number;
  let fakeAuthUrl: string;

  // State recorded by fake Auth Service
  let lastExchangeBody: any = null;
  let lastExchangeHeaders: any = null;
  let lastVerifyBody: any = null;
  let lastFlowHeaders: any = null;
  let forceExchangeError = false;
  let forceFlowError = false;
  let verifiedUserEmail: string | null = 'customer@integration.test';

  // Code store mapping: code -> { codeChallenge, appId, state }
  const issuedCodes = new Map<string, { codeChallenge: string; appId: string; state: string; provider?: string }>();
  // Flow store mapping: flowId -> { codeChallenge, appId, state, redirectUri }
  const issuedFlows = new Map<string, { codeChallenge: string; appId: string; state: string; redirectUri: string }>();

  beforeAll(async () => {
    // 1. Start Fake Auth Service (Project 1 Broker & Verification)
    fakeAuthServer = http.createServer(async (req, res) => {
      const url = new URL(req.url || '/', `http://${req.headers.host}`);
      let bodyStr = '';
      for await (const chunk of req) {
        bodyStr += chunk;
      }
      const body = bodyStr ? JSON.parse(bodyStr) : {};

      if (url.pathname === '/auth/verify-service') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(
          JSON.stringify({
            valid: true,
            application: { appId: appConfig.appId, status: 'ACTIVE', name: 'Demo Service Test' },
          }),
        );
      }

      // Both /auth/providers and /auth/oauth/providers supported for compatibility
      if (url.pathname === '/auth/providers' || url.pathname === '/auth/oauth/providers') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(
          JSON.stringify([
            { provider: 'google', name: 'Google', enabled: true },
            { provider: 'facebook', name: 'Facebook', enabled: true },
          ]),
        );
      }

      // Centralized Login Flow initiation: validates App credentials, PKCE challenge, state, and redirectUri
      if (url.pathname === '/auth/flows' && req.method === 'POST') {
        lastFlowHeaders = req.headers;
        const appIdHeader = req.headers['x-app-id'] as string;
        const appTokenHeader = req.headers['x-app-token'] as string;
        if (appIdHeader !== appConfig.appId || appTokenHeader !== appConfig.appToken) {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ message: 'Invalid App credentials' }));
        }
        if (forceFlowError) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ message: 'Internal flow error at http://127.0.0.1:9999 diagnostic' }));
        }
        const { redirectUri, codeChallenge, state } = body;
        if (!redirectUri || !codeChallenge || !state) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ message: 'Missing flow parameters' }));
        }
        const flowId = `flow-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
        issuedFlows.set(flowId, { codeChallenge, appId: appIdHeader, state, redirectUri });
        res.writeHead(201, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ authorizeUrl: `${fakeAuthUrl}/?signin=${flowId}` }));
      }

      // Simulated centralized sign-in completion (e.g. email/password login on Auth Service)
      if (url.pathname === '/' && url.searchParams.has('signin')) {
        const flowId = url.searchParams.get('signin') || '';
        const flow = issuedFlows.get(flowId);
        if (!flow) {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ message: 'Invalid or expired flow' }));
        }
        issuedFlows.delete(flowId);
        const authCode = `mock-flow-code-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
        issuedCodes.set(authCode, {
          codeChallenge: flow.codeChallenge,
          appId: flow.appId,
          state: flow.state,
          provider: 'PASSWORD',
        });
        const callbackRedirect = new URL(flow.redirectUri);
        callbackRedirect.searchParams.set('code', authCode);
        callbackRedirect.searchParams.set('state', flow.state);
        res.writeHead(302, { Location: callbackRedirect.toString() });
        return res.end();
      }

      // OAuth Broker authorization endpoint: receives S256 code_challenge and state, returns 302 redirect with code
      if (url.pathname.startsWith('/auth/oauth/google') || url.pathname.startsWith('/auth/oauth/facebook')) {
        const codeChallenge = url.searchParams.get('code_challenge') || '';
        const state = url.searchParams.get('state') || '';
        const redirectUri = url.searchParams.get('redirect_uri') || '';
        const appId = url.searchParams.get('app_id') || '';

        const authCode = `mock-auth-code-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
        issuedCodes.set(authCode, { codeChallenge, appId, state });

        if (redirectUri) {
          const callbackRedirect = new URL(redirectUri);
          callbackRedirect.searchParams.set('code', authCode);
          if (state) callbackRedirect.searchParams.set('state', state);
          res.writeHead(302, { Location: callbackRedirect.toString() });
          return res.end();
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ code: authCode, state }));
      }

      // OAuth Token Exchange: validates App credentials, single-use code, and S256 PKCE challenge
      if (url.pathname === '/auth/oauth/exchange') {
        lastExchangeBody = body;
        lastExchangeHeaders = req.headers;
        if (forceExchangeError) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ message: 'Invalid PKCE verifier or expired authorization code' }));
        }

        const { code, verifier } = body;
        const appIdHeader = req.headers['x-app-id'] as string;
        const appTokenHeader = req.headers['x-app-token'] as string;

        if (!appIdHeader || !appTokenHeader) {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ message: 'Missing App credentials' }));
        }

        const record = issuedCodes.get(code);
        if (!record) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ message: 'Invalid or expired authorization code' }));
        }

        if (record.appId && appIdHeader !== record.appId) {
          res.writeHead(403, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ message: 'Code was issued for a different application' }));
        }

        // Validate S256 challenge derived from client-presented verifier
        const computedChallenge = crypto
          .createHash('sha256')
          .update(verifier || '')
          .digest('base64url');

        if (computedChallenge !== record.codeChallenge) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(
            JSON.stringify({
              message: 'PKCE challenge verification failed: verifier does not match challenge',
            }),
          );
        }

        // Consume single-use authorization code
        issuedCodes.delete(code);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(
          JSON.stringify({
            accessToken: 'session-jwt-valid-token-12345',
            user: {
              id: 'usr-customer-999',
              email: 'customer@integration.test',
              name: 'Integration Customer',
              provider: record.provider || 'google',
            },
          }),
        );
      }

      if (url.pathname === '/users/verify-app-user') {
        const authHeader = req.headers['authorization'] || '';
        const token = authHeader.replace(/^Bearer\s+/i, '').trim();
        const appIdHeader = req.headers['x-app-id'] as string;
        lastVerifyBody = { token, appId: appIdHeader };

        if (token === 'session-jwt-valid-token-12345' && appIdHeader === appConfig.appId) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end(
            JSON.stringify({
              id: 'usr-customer-999',
              email: verifiedUserEmail,
              emailVerified: verifiedUserEmail !== null,
              appId: appIdHeader,
              role: 'USER',
            }),
          );
        }

        if (token === 'cross-app-token-foreign') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end(
            JSON.stringify({
              id: 'usr-foreign-888',
              email: 'foreign@other-app.test',
              appId: 'other-app-foreign-999',
              role: 'USER',
            }),
          );
        }

        res.writeHead(401, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ message: 'Invalid or expired session token' }));
      }

      res.writeHead(404).end();
    });

    await new Promise<void>((resolve) => {
      fakeAuthServer.listen(0, '127.0.0.1', () => {
        const addr = fakeAuthServer.address() as AddressInfo;
        fakeAuthPort = addr.port;
        fakeAuthUrl = `http://127.0.0.1:${fakeAuthPort}`;
        resolve();
      });
    });

    // 2. Configure appConfig before Nest Module compilation
    appConfig.authServiceUrl = fakeAuthUrl;
    appConfig.appId = 'demo-app-integration-id';
    appConfig.appToken = 'demo-app-integration-secret-token';
    appConfig.publicUrl = 'http://localhost:3001';

    // 3. Compile and initialize Nest application
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
    if (fakeAuthServer) fakeAuthServer.close();
  });

  describe('Happy Path: Complete SDK Auth Flow with Cookie Jar', () => {
    let agent: ReturnType<typeof request.agent>;
    let oauthBrokerUrl: string;
    let oauthState: string;
    let codeChallenge: string;

    beforeAll(() => {
      agent = request.agent(app.getHttpServer());
    });

    it('Step 0: GET /auth/providers and GET /status -> queries Auth Service for providers and handshake', async () => {
      const provRes = await agent.get('/auth/providers').expect(200);
      expect(provRes.body).toEqual([
        { provider: 'google', name: 'Google', enabled: true },
        { provider: 'facebook', name: 'Facebook', enabled: true },
      ]);

      const statusRes = await agent.get('/status').expect(200);
      expect(statusRes.body.status).toBe('ONLINE');
      expect(statusRes.body.handshakeStatus).toBe('SUCCESS');
      expect(statusRes.body.availableOAuthProviders).toHaveLength(2);
    });

    it('Step 1: GET /auth/login/google -> sets signed auth_tx cookie in jar and redirects to Auth Broker', async () => {
      const res = await agent.get('/auth/login/google').expect(302);

      expect(res.headers['location']).toBeDefined();
      oauthBrokerUrl = res.headers['location'];
      const redirectUrl = new URL(oauthBrokerUrl);
      expect(redirectUrl.origin).toBe(fakeAuthUrl);
      expect(redirectUrl.pathname).toBe('/auth/oauth/google');
      expect(redirectUrl.searchParams.get('app_id')).toBe('demo-app-integration-id');
      expect(redirectUrl.searchParams.get('redirect_uri')).toBe('http://localhost:3001/auth/callback');
      expect(redirectUrl.searchParams.get('code_challenge_method')).toBe('S256');
      codeChallenge = redirectUrl.searchParams.get('code_challenge')!;
      expect(codeChallenge).toMatch(/^[A-Za-z0-9_-]{43}$/);

      oauthState = redirectUrl.searchParams.get('state')!;
      expect(oauthState).toBeDefined();

      const setCookie = res.headers['set-cookie'];
      expect(setCookie).toBeDefined();
    });

    it('Step 2: Simulate Auth Broker redirect -> hits /auth/callback with code & state; cookie jar passes auth_tx, exchanges PKCE, sets app_session', async () => {
      forceExchangeError = false;

      // 2a. Simulate user authenticating at Auth Broker which records S256 challenge and redirects to callback
      const brokerRes = await fetch(oauthBrokerUrl, { redirect: 'manual' });
      expect(brokerRes.status).toBe(302);
      const callbackLocation = brokerRes.headers.get('location')!;
      expect(callbackLocation).toBeDefined();

      const callbackUrl = new URL(callbackLocation);
      const callbackPath = `${callbackUrl.pathname}${callbackUrl.search}`;

      // 2b. Browser agent follows redirect to Demo Service /auth/callback
      // Agent automatically supplies auth_tx cookie stored from Step 1
      const res = await agent.get(callbackPath).expect(302);

      expect(res.headers['location']).toBe('/');
      expect(lastExchangeBody).toBeDefined();
      expect(lastExchangeHeaders['x-app-id']).toBe('demo-app-integration-id');
      expect(lastExchangeHeaders['x-app-token']).toBe('demo-app-integration-secret-token');
      expect(lastExchangeBody.code).toBeDefined();
      expect(lastExchangeBody.verifier).toBeDefined();

      // Verify S256 verification succeeded: hash of verifier matches challenge
      const verifierHash = crypto.createHash('sha256').update(lastExchangeBody.verifier).digest('base64url');
      expect(verifierHash).toBe(codeChallenge);

      // Verify cookies: app_session set, auth_tx cleared
      const setCookie = res.headers['set-cookie'] as string[];
      expect(Array.isArray(setCookie)).toBe(true);

      const sessionCookieItem = setCookie.find((c) => c.startsWith('app_session='));
      expect(sessionCookieItem).toBeDefined();

      const txClearItem = setCookie.find((c) => c.startsWith('auth_tx='));
      expect(txClearItem).toBeDefined();
      expect(txClearItem).toMatch(/Max-Age=0|expires=/i);
    });

    it('Step 3: GET /auth/protected with cookie jar -> guarded endpoint automatically passes app_session and verifies (200 OK)', async () => {
      const res = await agent.get('/auth/protected').expect(200);

      expect(res.body.authenticated).toBe(true);
      expect(res.body.service).toBe('demo-service');
      expect(res.body.user.id).toBe('usr-customer-999');
      expect(res.body.user.email).toBe('customer@integration.test');
      expect(lastVerifyBody).toBeDefined();
      expect(lastVerifyBody.appId).toBe('demo-app-integration-id');
    });

    it('Step 4: GET /auth/me with cookie jar -> returns CurrentUser profile (200 OK)', async () => {
      const res = await agent.get('/auth/me').expect(200);

      expect(res.body.user).toBeDefined();
      expect(res.body.user.id).toBe('usr-customer-999');
      expect(res.body.user.email).toBe('customer@integration.test');
    });

    it('Step 5: POST /auth/logout with Origin header and cookie jar -> clears session (200 OK)', async () => {
      const res = await agent
        .post('/auth/logout')
        .set('Origin', 'http://localhost:3001')
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.message).toContain('Logged out successfully');

      const setCookie = res.headers['set-cookie'] as string[];
      expect(setCookie.some((c) => c.startsWith('app_session=') && /Max-Age=0|expires=/i.test(c))).toBe(true);
      expect(setCookie.some((c) => c.startsWith('auth_tx=') && /Max-Age=0|expires=/i.test(c))).toBe(true);
    });

    it('Step 6: GET /auth/protected without session in cookie jar after logout -> 401 Unauthorized', async () => {
      await agent.get('/auth/protected').expect(401);
    });
  });

  describe('Centralized Login Flow (GET /auth/login -> POST /auth/flows -> /auth/callback)', () => {
    it('completes full centralized login, rejects callback code replay, serves /auth/me & /auth/protected, and clears session on logout', async () => {
      forceFlowError = false;
      forceExchangeError = false;
      const agent = request.agent(app.getHttpServer());

      // 1. GET /auth/login calls POST /auth/flows using backend AppID/AppToken and sets HttpOnly SameSite=Lax auth_tx cookie
      const loginRes = await agent.get('/auth/login').expect(302);
      const authorizeLocation = loginRes.headers['location'] as string;
      expect(authorizeLocation).toBeDefined();
      expect(authorizeLocation.startsWith(`${fakeAuthUrl}/?signin=`)).toBe(true);
      expect(authorizeLocation).not.toContain(appConfig.appToken);
      expect(authorizeLocation).not.toContain('accessToken');

      expect(lastFlowHeaders['x-app-id']).toBe('demo-app-integration-id');
      expect(lastFlowHeaders['x-app-token']).toBe('demo-app-integration-secret-token');

      const loginCookies = (loginRes.headers['set-cookie'] || []) as string[];
      const txCookie = loginCookies.find((c) => c.startsWith('auth_tx='));
      expect(txCookie).toBeDefined();
      expect(txCookie).toContain('HttpOnly');
      expect(txCookie).toMatch(/SameSite=Lax/i);

      // 2. Simulate user finishing email/password login on Auth Service -> redirects to /auth/callback?code=...&state=...
      const flowRes = await fetch(authorizeLocation, { redirect: 'manual' });
      expect(flowRes.status).toBe(302);
      const callbackUrl = new URL(flowRes.headers.get('location')!);
      const callbackPath = `${callbackUrl.pathname}${callbackUrl.search}`;

      const callbackRes = await agent.get(callbackPath).expect(302);
      expect(callbackRes.headers['location']).toBe('/');
      const cbCookies = (callbackRes.headers['set-cookie'] || []) as string[];
      expect(cbCookies.some((c) => c.startsWith('app_session='))).toBe(true);
      expect(cbCookies.some((c) => c.startsWith('auth_tx=') && /Max-Age=0|expires=/i.test(c))).toBe(true);

      // 3. Replay of the exact same callback URL fails closed and sets no new session
      const replayRes = await agent.get(callbackPath).expect(302);
      expect(replayRes.headers['location']).toContain('error=No%20login%20transaction');
      const replayCookies = (replayRes.headers['set-cookie'] || []) as string[];
      expect(replayCookies.some((c) => c.startsWith('app_session='))).toBe(false);

      // 4. Profile & Protected API succeed, Logout clears session, subsequent Protected API returns 401
      const meRes = await agent.get('/auth/me').expect(200);
      expect(meRes.body.user.email).toBe('customer@integration.test');

      const protectedRes = await agent.get('/auth/protected').expect(200);
      expect(protectedRes.body.authenticated).toBe(true);
      expect(protectedRes.body.user.email).toBe('customer@integration.test');

      verifiedUserEmail = null;
      try {
        const facebookProfile = await agent.get('/auth/me').expect(200);
        expect(facebookProfile.body.user).toMatchObject({ email: null, emailVerified: false });
        const facebookProtected = await agent.get('/auth/protected').expect(200);
        expect(facebookProtected.body.user).toMatchObject({ email: null, emailVerified: false });
      } finally {
        verifiedUserEmail = 'customer@integration.test';
      }

      await agent
        .post('/auth/logout')
        .set('Origin', 'http://localhost:3001')
        .expect(200);

      await agent.get('/auth/protected').expect(401);
    });

    it('fails closed when POST /auth/flows rejects: redirects to error, sets no auth_tx or app_session', async () => {
      forceFlowError = true;
      const agent = request.agent(app.getHttpServer());

      const loginRes = await agent.get('/auth/login').expect(302);
      const failureLocation = loginRes.headers['location'] as string;
      expect(failureLocation).toBe('/?error=Unable%20to%20start%20login%20flow.%20Please%20retry.');
      expect(failureLocation).not.toContain('127.0.0.1');
      expect(failureLocation).not.toContain('9999');
      expect(failureLocation).not.toContain('diagnostic');

      const setCookies = (loginRes.headers['set-cookie'] || []) as string[];
      expect(setCookies.some((c) => c.startsWith('app_session='))).toBe(false);
      expect(setCookies.some((c) => c.startsWith('auth_tx=') && !/Max-Age=0|expires=/i.test(c))).toBe(false);

      await agent.get('/auth/protected').expect(401);
      forceFlowError = false;
    });
  });

  describe('Rejection & Fail-Closed Security Scenarios', () => {
    it('Rejection 1: State mismatch on callback -> redirects to error and sets no session', async () => {
      const agentMismatch = request.agent(app.getHttpServer());
      await agentMismatch.get('/auth/login/google').expect(302);

      const callbackRes = await agentMismatch
        .get('/auth/callback?code=some-code&state=tampered-wrong-state')
        .expect(302);

      expect(callbackRes.headers['location']).toContain('error=State%20mismatch');
      const setCookieCallback = (callbackRes.headers['set-cookie'] || []) as string[];
      expect(setCookieCallback.some((c) => c.startsWith('app_session='))).toBe(false);
      await agentMismatch.get('/auth/protected').expect(401);
    });

    it('Rejection 2: Missing or untrusted transaction cookie on callback -> rejected fail-closed', async () => {
      const callbackRes = await request(app.getHttpServer())
        .get('/auth/callback?code=some-code&state=some-state')
        .expect(302);

      expect(callbackRes.headers['location']).toContain('error=No%20login%20transaction');
    });

    it('Rejection 3: Tampered transaction cookie signature -> rejected fail-closed', async () => {
      const callbackRes = await request(app.getHttpServer())
        .get('/auth/callback?code=some-code&state=some-state')
        .set('Cookie', 'auth_tx=tampered.fake.cookie')
        .expect(302);

      expect(callbackRes.headers['location']).toContain('error=Invalid%20or%20tampered');
    });

    it('Rejection 4: PKCE verifier mismatch from Auth Service broker -> rejected fail-closed with 400', async () => {
      const agentBadPkce = request.agent(app.getHttpServer());
      const loginRes = await agentBadPkce.get('/auth/login/google').expect(302);
      const redirectUrl = new URL(loginRes.headers['location']);
      const state = redirectUrl.searchParams.get('state')!;

      // Register an authorization code with a mismatched/bogus code challenge
      const mismatchedCode = 'code-with-mismatched-challenge-999';
      issuedCodes.set(mismatchedCode, {
        codeChallenge: 'bogus-hash-that-will-not-match-real-verifier-xxx',
        appId: appConfig.appId,
        state,
      });

      // Try callback with this mismatched code: Demo Service calls exchange, Auth Service fails S256 verification
      const callbackRes = await agentBadPkce
        .get(`/auth/callback?code=${mismatchedCode}&state=${encodeURIComponent(state)}`)
        .expect(302);

      expect(callbackRes.headers['location']).toContain('error=PKCE%20challenge%20verification%20failed');
      const setCookieCallback = (callbackRes.headers['set-cookie'] || []) as string[];
      expect(setCookieCallback.some((c) => c.startsWith('app_session='))).toBe(false);

      // Verify no session was created
      await agentBadPkce.get('/auth/protected').expect(401);
    });

    it('Rejection 4b: Invalid or non-existent authorization code -> rejected fail-closed with 400', async () => {
      const agentUnknown = request.agent(app.getHttpServer());
      const loginRes = await agentUnknown.get('/auth/login/google').expect(302);
      const redirectUrl = new URL(loginRes.headers['location']);
      const state = redirectUrl.searchParams.get('state')!;

      const callbackRes = await agentUnknown
        .get(`/auth/callback?code=non-existent-code-12345&state=${encodeURIComponent(state)}`)
        .expect(302);

      expect(callbackRes.headers['location']).toContain('error=Invalid%20or%20expired');
      await agentUnknown.get('/auth/protected').expect(401);
    });

    it('Rejection 5: Cross-app token presentation -> AuthGuard rejects fail-closed with 403 Forbidden', async () => {
      await request(app.getHttpServer())
        .get('/auth/protected')
        .set('Cookie', 'app_session=cross-app-token-foreign')
        .expect(403);
    });

    it('Rejection 5b: Invalid or forged session token -> AuthGuard rejects fail-closed with 401 Unauthorized', async () => {
      await request(app.getHttpServer())
        .get('/auth/protected')
        .set('Cookie', 'app_session=forged-or-expired-token')
        .expect(401);
    });

    it('Rejection 6: CSRF on POST /auth/logout -> blocks cross-site or untrusted origin', async () => {
      // Cross-site Sec-Fetch-Site header
      await request(app.getHttpServer())
        .post('/auth/logout')
        .set('Origin', 'http://localhost:3001')
        .set('Sec-Fetch-Site', 'cross-site')
        .expect(403);

      // Missing Origin & Referer
      await request(app.getHttpServer())
        .post('/auth/logout')
        .expect(403);

      // Untrusted Origin
      await request(app.getHttpServer())
        .post('/auth/logout')
        .set('Origin', 'https://malicious-attacker.com')
        .expect(403);
    });
  });
});
