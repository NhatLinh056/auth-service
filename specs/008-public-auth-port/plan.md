# Feature 008 implementation plan: public-ready Auth Service on port 2410

## Technical context and constitution check

NestJS/NodeNext backend serves the Vite React build from `auth-service/public/`; frontend API requests already use relative URLs. PostgreSQL/Prisma 7 and the eight models remain unchanged. `AUTH_PUBLIC_URL` generates both Console and broker provider callbacks. Demo is a client app, not an Auth Service deployment dependency. These choices preserve identity, tenant, OAuth and app-token boundaries in the project constitution.

## Design

1. **Port and origin:** Change the backend listen fallback and development `getAuthPublicUrl()` fallback to `2410`; update `auth-service/.env.example`, local ignored `.env`, Vite proxy and Demo's development Auth Service default. Keep `PORT` and `AUTH_PUBLIC_URL` separate: deployment terminates HTTPS on a public domain and forwards to internal port `2410`.
2. **Frontend:** Keep relative API requests. Remove localhost fallbacks in Console UI. In Quickstart, show the selected application's registered `allowedRedirectUris` callback when one exists; otherwise use an editable `https://your-app.example.com/auth/callback` example. Never copy a real AppToken into the frontend snippet. OAuth provider callback UI uses its server-provided URL or browser origin.
3. **Production boundary:** Require explicit HTTPS `AUTH_PUBLIC_URL` in production (already implemented); default CORS to only that origin if `CORS_ORIGIN` is absent, while supporting an explicit allowlist for known cross-origin clients. Do not require Demo Service to run on the same server.
4. **Credential separation:** `ACCOUNT_*` remains Console-only; application provider records remain per-app. New Auth Service Google pair was installed in the ignored `.env` in Feature 007 and must be tested again after changing local port/callback. Audit Console Facebook identities before disabling or replacing the old Meta pair; no automatic migration by email. Do not put credentials in docs.
5. **Public rollout gate:** After local acceptance, set `NODE_ENV=production`, `PORT=2410`, `AUTH_PUBLIC_URL=https://<auth-domain>`, `CORS_ORIGIN` only if another browser origin truly needs it, and backend secrets/DB in server environment. Build frontend/backend, configure TLS reverse proxy `443 -> 127.0.0.1:2410`, register both Console and client-app provider callbacks at Google/Meta, then run real browser tests. Domain/server changes are held until the Owner provides details and accepts local results.

## Files

- `auth-service/src/main.ts`, `auth-service/src/auth/oauth-public-url.ts`, `auth-service/src/auth/oauth-public-url.spec.ts`: port/origin and production CORS.
- `auth-service/.env.example`, ignored `auth-service/.env`, `auth-service/frontend/vite.config.ts`: development and deployment configuration.
- `auth-service/frontend/src/components/features/quickstart/QuickstartPage.tsx`, `auth-service/frontend/src/components/features/applications/AppOAuthSubTab.tsx`, `AppSettingsSubTab.tsx`: public-safe integration guidance.
- `demo-service/src/config/app.config.ts`, `demo-service/.env.example`: optional client development default.
- `README.md`, `auth-service/README.md`, `demo-service/README.md`, `auth-client/README.md`: explicit main/optional app relationship and public deployment checklist.

## Verification and risks

Run focused port/origin tests, frontend build, backend build, and a local smoke test on port `2410`. Check generated Google authorization `client_id` and `redirect_uri` without printing the URL or secret. Browser Google completion needs the new local callback allowlisted at Google. Public OAuth remains unverified without domain/TLS and real login. Existing Facebook-only Console accounts may depend on the old Meta App ID; preserve their recovery path before changing that pair.
