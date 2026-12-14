# Feature 008 tasks: public-ready Auth Service on port 2410

## Phase 1 — Architecture and configuration

- [x] T001 Audit Auth Service, Console frontend, Demo sample, credential sources, callbacks, and local URL references in `auth-service/`, `demo-service/`, `auth-client/` and Feature 007; document the independent boundaries in `specs/008-public-auth-port/spec.md` and `plan.md`.
- [x] T002 Change default Auth Service port and local fallback to `2410` in `auth-service/src/main.ts`, `auth-service/src/auth/oauth-public-url.ts`, `auth-service/.env.example`, ignored `auth-service/.env`, and `auth-service/frontend/vite.config.ts`; verify callback generation and a local listen smoke test.
- [x] T003 Restrict default production CORS to the `AUTH_PUBLIC_URL` origin in `auth-service/src/main.ts`, retaining an explicit `CORS_ORIGIN` allowlist; verify allowed and rejected origins.

## Phase 2 — Public-safe Console and optional Demo

- [x] T004 Remove localhost fallback text from Console integration UI and derive Quickstart callback from selected app allowlist or an editable HTTPS placeholder in `auth-service/frontend/src/components/features/quickstart/QuickstartPage.tsx`, `AppOAuthSubTab.tsx`, and `AppSettingsSubTab.tsx`; verify the production frontend build and generated guidance. Manual clipboard/browser acceptance remains in T008.
- [x] T005 Update `demo-service/src/config/app.config.ts` and `demo-service/.env.example` so its local Auth Service target is `2410` while production requires an explicit target; verify Demo build and one-button flow without making Demo a dependency of Auth Service.
- [x] T006 Update `README.md`, `auth-service/README.md`, `demo-service/README.md`, and `auth-client/README.md` with internal port versus public HTTPS origin, Console versus per-app credentials, exact callbacks, and the local-test-before-public gate.

## Phase 3 — Acceptance and release gate

- [x] T007 Run focused tests/builds and local smoke on `2410`; confirm new Auth Service Google Client ID and exact local callback without exposing values; record `PASS`, `NOT RUN`, `NOT VERIFIED` in `specs/008-public-auth-port/verification.md`.
- [ ] T008 After the Owner enters the dedicated Auth Service Meta pair and registers the `:2410` local callbacks, run authenticated local browser acceptance for Console Google/Facebook (including provider consent-screen branding), account linking, Quickstart copy/responsive UI, and Demo one-button login; record `PASS`/`NOT VERIFIED` in `specs/008-public-auth-port/verification.md`.
- [ ] T009 After T008 passes and the Owner supplies domain/server details and approves public rollout, configure HTTPS reverse proxy, production environment, Google/Meta public allowlists and full public browser acceptance; record separately in `specs/008-public-auth-port/verification.md`. Do not mark complete from local tests alone.

**Dependencies:** T002 before T004/T005/T007; T003 before T007; T004/T005 before T006/T007; T007 before T008; T008 before T009. No database migration or seed execution.
