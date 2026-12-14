# Verification Log: `006-central-login-provider-provisioning`

**Date**: 2026-12-10  
**Feature Status**: Implementable scope reviewed `PASS` by Codex — **pending Owner acceptance**. Provider Create remains blocked; live browser/PostgreSQL E2E and real Google/Meta OAuth remain `NOT VERIFIED`.

---

## 1. T001 — SDK Version Parity & Tarball Sync

- `auth-client/package.json`: `auth-service-client@1.1.0`
- `demo-service/package.json`: `"auth-service-client": "file:../auth-service/public/sdk/auth-service-client-1.1.0.tgz"`
- `auth-service/public/sdk/auth-service-client-1.1.0.tgz`: rebuilt and repacked from `auth-client/` (`20600` bytes / `20.6 kB`, `38` files, shasum `f542b6d5921b0feb2f683f6df2d19161b58c98b4`).
- **Sync Strategy Applied**:
  1. Kept version `1.1.0` (adding `GET /auth/login` to `AuthCallbackController` is backward-compatible).
  2. Ran `npm pack --pack-destination ..\auth-service\public\sdk` inside `auth-client/`.
  3. Removed `demo-service/node_modules/auth-service-client` and ran `npm install file:../auth-service/public/sdk/auth-service-client-1.1.0.tgz` inside `demo-service/`.
  4. Verified `demo-service/node_modules/auth-service-client/dist/nest/auth-callback.controller.js` contains `await this.authClient.beginLogin(redirectUri)` and fixed sanitized failure message `'Unable to start login flow. Please retry.'`.

---

## 2. Automated Verification Commands & Results

| Scope | Command | Exit Code | Result | Status |
|---|---|---|---|---|
| `auth-client` unit tests (T005, T006) | `npm --prefix auth-client test` | `0` | 2 test files, 52 tests passed (`client.spec.ts` 27, `auth-nest.spec.ts` 25) | `PASS` |
| `auth-client` Nest quickstart smoke test | `npm --prefix auth-client run test:smoke` | `0` | Updated `test-quickstart-nest-smoke.mjs` extracted `moduleSnippet`, `guardSnippet`, and `sdkInstallCmd` from `QuickstartPage.tsx`, compiled/booted fresh Nest app using packed `auth-service-client-1.1.0.tgz`, verified all 5 mapped routes (`/auth/login`, `/auth/login/google`, `/auth/login/facebook`, `/auth/callback`, `/auth/logout`), centralized `GET /auth/login` 302 + `auth_tx` cookie (happy & flow-failure paths), direct OAuth compatibility, `/profile` `AuthGuard`, and `/auth/logout` CSRF | `PASS` |
| `auth-client` TypeScript build (T007) | `npm --prefix auth-client run build` | `0` | Clean `tsc` build | `PASS` |
| `auth-client` tarball pack (T007) | `Push-Location auth-client; npm pack --pack-destination ..\auth-service\public\sdk; Pop-Location` | `0` | Packed `auth-service-client-1.1.0.tgz` (`20.6 kB`, shasum `f542b6d5921b0feb2f683f6df2d19161b58c98b4`) | `PASS` |
| `demo-service` SDK reinstall (T007) | `Remove-Item -Recurse -Force demo-service\node_modules\auth-service-client; Push-Location demo-service; npm install file:../auth-service/public/sdk/auth-service-client-1.1.0.tgz; Pop-Location` | `0` | Installed updated SDK containing `beginLogin` | `PASS` |
| `demo-service` build (T013) | `npm --prefix demo-service run build` | `0` | Clean `nest build` | `PASS` |
| `demo-service` Vitest suite (T008–T010, T013) | `Push-Location demo-service; npx vitest run; Pop-Location` | `0` | 7 test files, 53 tests passed (`public-login.spec.ts` 20, `demo-auth.integration.spec.ts` 17, `user-auth.guard.spec.ts` 6, `demo.controller.spec.ts` 4, `auth-client.service.spec.ts` 3, `app.config.spec.ts` 2, `portal-security.spec.ts` 1) | `PASS` |
| `auth-service` provider & flow specs (T011) | `Push-Location auth-service; npx vitest run src/oauth-providers/oauth-providers.service.spec.ts src/oauth-providers/oauth-providers.controller.spec.ts src/oauth-providers/configuration-policy.spec.ts src/auth/login-flow.service.spec.ts src/auth/oauth-grants.service.spec.ts src/auth/oauth.service.spec.ts; Pop-Location` | `0` | 6 test files, 89 tests passed | `PASS` |
| `auth-service` lint (T011, T013) | `npm --prefix auth-service run lint` | `0` | `oxlint src/`: 0 warnings, 0 errors across 61 files | `PASS` |
| `auth-service` build (T011, T013) | `npm --prefix auth-service run build` | `0` | Clean `nest build` | `PASS` |

---

## 3. Not Run / Not Verified Checks

| Check | Status | Details / Reason |
|---|---|---|
| Live browser E2E against running PostgreSQL + `auth-service` + `demo-service` (`quickstart.md` browser scenarios 1–4) | `NOT RUN` | Executed unit + NestJS/Supertest mock-broker integration tests (`demo-auth.integration.spec.ts`) without starting live PostgreSQL or local servers. |
| Live Google / Meta OAuth login with real external test accounts | `NOT VERIFIED` | No live Google/Facebook credentials or external OAuth callback round-trip executed in this session; mock-broker OAuth flows are `PASS` only for protocol/state/PKCE mechanics. |
| `AppOAuthSubTab.tsx` manual provider UI | `PASS` (code inspection) | Inspected `auth-service/frontend/src/components/features/applications/AppOAuthSubTab.tsx`: retains manual Client ID/Secret input, toggle, callback copy, and has no Create button. No frontend test suite run on `auth-service/frontend`. |

---

## 4. Quickstart Validation Cross-Check

1. **Unauthenticated Demo Portal (`/` -> single button -> `/auth/login`)**: `PASS` in `demo-service/src/auth-client/public-login.spec.ts` and `demo-service/src/demo/demo-auth.integration.spec.ts`; live browser render `NOT RUN`.
2. **Centralized login completion, Profile (`/auth/me`), Protected API (`GET /auth/protected`), Logout (`POST /auth/logout`), post-logout 401**: `PASS` in `demo-auth.integration.spec.ts` (mock Auth Service `POST /auth/flows` + `POST /auth/oauth/exchange` + `GET /users/verify-app-user`); live DB E2E `NOT RUN`.
3. **Callback rejections (state mismatch, missing/tampered `auth_tx`, PKCE mismatch, invalid/replayed code, cross-app token 403, forged token 401, logout CSRF 403)**: `PASS` in `demo-auth.integration.spec.ts` and `auth-client/src/nest/auth-nest.spec.ts`.
4. **Manual per-app provider config & App Owner/Admin isolation**: `PASS` in `auth-service/src/oauth-providers/*` (89 tests passing); live Google/Meta OAuth `NOT VERIFIED`.
5. **Create provider feasibility gate (T002–T004, T012)**:
   - **Google Sign-In Web OAuth Client**: **`NOT VERIFIED`** *(no documented public API found for general developers to create standard web OAuth clients or retrieve Client Secrets; live Owner account/permissions not verified; distinct from proven impossible)*. Confirmed non-applicable/shut-down APIs: Workforce OAuth Clients API and shut-down IAP OAuth Admin API (`2026-03-19`).
   - **Meta Facebook Login App**: **`NOT VERIFIED`** *(no documented public API found for general developers to create a standalone Facebook Login app and retrieve App Secret; live Owner account/Business Manager permissions not verified; distinct from proven impossible)*. Confirmed non-applicable edges: `owned_apps`/`client_apps` manage Business Portfolio asset ownership rather than general self-serve app + App Secret export.
   - **Gate Outcome**: T012 remains **blocked and unchecked**; `checklists/requirements.md` line 25 remains unchecked (`- [ ]`). No Create button or provisioning API was added.

---

## 5. Git Status & Repository Visibility Report

- `git status --short` after post-review fixes:
  - Modified tracked files:
    - `.gitignore`
    - `README.md`
    - `auth-client/README.md`
    - `auth-client/src/nest/auth-callback.controller.ts`
    - `auth-client/test-quickstart-nest-smoke.mjs`
    - `auth-service/README.md`
    - `auth-service/public/sdk/auth-service-client-1.1.0.tgz`
    - `demo-service/README.md`
    - `demo-service/package-lock.json`
    - `demo-service/public/app.js`
    - `demo-service/public/index.html`
    - `demo-service/public/style.css`
  - Untracked feature tests now visible via durable `.gitignore` exceptions:
    - `auth-client/src/nest/auth-nest.spec.ts`
    - `demo-service/src/auth-client/public-login.spec.ts`
    - `demo-service/src/demo/demo-auth.integration.spec.ts`
  - Untracked pre-existing directories left untouched: `.tools/`, `docs/`, `tests/`.
- **Git visibility notes**:
  - `.gitignore` now includes minimal durable exceptions for the three `.spec.ts` files (`!auth-client/src/nest/auth-nest.spec.ts`, `!demo-service/src/auth-client/public-login.spec.ts`, `!demo-service/src/demo/demo-auth.integration.spec.ts`) and feature 006 specs (`!specs/006-central-login-provider-provisioning/`, `!specs/006-central-login-provider-provisioning/**`).
  - `.specify/feature.json` intentionally remains ignored by `.specify/.gitignore` (machine-local per-checkout pointer per `.specify/.gitignore`) and `.env` rules remain intact (`auth-service/.env` verified ignored).
  - Local `.git/info/exclude` (left untouched per policy) continues to take precedence over `.gitignore` in this local clone for `/.specify/` and `/specs/`, so `specs/006-central-login-provider-provisioning/*` remains excluded from `git status` here.

---

## 6. Post-Codex Review Follow-Up Verification

1. **`.gitignore` minimal durable exceptions (Finding 1)**:
   - Command: `git check-ignore -v auth-client/src/nest/auth-nest.spec.ts demo-service/src/auth-client/public-login.spec.ts demo-service/src/demo/demo-auth.integration.spec.ts specs/006-central-login-provider-provisioning/spec.md .specify/feature.json auth-service/.env` -> exit code `0` (`PASS`).
   - Verified: the 3 `.spec.ts` files match `!` rules in `.gitignore` lines 75–77 and appear in `git status --short`; `auth-service/.env` remains ignored by `auth-service/.gitignore:8:.env`; `specs/006-central-login-provider-provisioning/spec.md` and `.specify/feature.json` match local `.git/info/exclude`.
2. **Sanitized `GET /auth/login` error redirect (Finding 2)**:
   - Updated `auth-client/src/nest/auth-callback.controller.ts` `login()` catch block to redirect with fixed public message `'Unable to start login flow. Please retry.'` instead of raw `err?.message`.
   - Updated `auth-client/src/nest/auth-nest.spec.ts`, `auth-client/test-quickstart-nest-smoke.mjs`, and `demo-service/src/demo/demo-auth.integration.spec.ts` to assert failed `beginLogin` / `POST /auth/flows` redirects do not leak backend URLs, ports, or diagnostics.
   - Repacked `auth-service/public/sdk/auth-service-client-1.1.0.tgz` (`20.6 kB`, shasum `f542b6d5921b0feb2f683f6df2d19161b58c98b4`) and reinstalled in `demo-service`.
3. **Root `README.md` Demo API & section anchors (Finding 3)**:
   - Updated `README.md` Demo row to `/status`, `/auth/login`, `/auth/callback`, `/auth/logout`, `/auth/protected` linking to `demo-service/README.md#2-bảng-tra-cứu-api`, and fixed the 3 `auth-service/README.md` section anchors (`#3-quản-lý-ứng-dụng-khách-developer-console`, `#4-quản-lý-doanh-nghiệp-multi-tenant--memberships`, `#5-quản-trị-nền-tảng-platform-super-admin`).
4. **Post-fix verification commands (all exit code `0`)**:
   - `npm --prefix auth-client test`: `0` (2 files, 52 tests passed)
   - `npm --prefix auth-client run test:smoke`: `0` (all smoke checks passed, including sanitized `GET /auth/login` error redirect)
   - `npm --prefix auth-client run build`: `0`
   - `Push-Location D:\STUDY\2026.1\prj3\demo-service; npx vitest run; Pop-Location`: `0` (7 files, 53 tests passed)
   - `npm --prefix demo-service run build`: `0`

---

## 7. Live Centralized Login Investigation (2026-12-10)

1. **Verified Live Boundary Evidence (no `.env` or secrets read/printed)**:
   - `GET http://localhost:3000/health` -> `200`
   - `GET http://localhost:3000/` -> `200` (`text/html; charset=utf-8`)
   - `GET http://localhost:3001/status` -> `200` (`handshakeStatus: "SUCCESS"`, `appId: "app_22c57454b00eb44a55c66bf4"`, `appName: "Demo Service"`, `applicationStatus: "ACTIVE"`, `google: enabled`, `facebook: enabled`)
   - `GET http://localhost:3001/auth/login` (`redirect: 'manual'`) -> `302` to `/?error=Unable%20to%20start%20login%20flow.%20Please%20retry.` (no `signin=` param)
   - `POST http://localhost:3000/auth/flows` (without app headers) -> `401` (`Thiếu thông tin xác thực ứng dụng: Yêu cầu Header X-App-Id và X-App-Token`, confirming `LoginFlowController` route is live)
   - Live probe against `OAuthService.validateRedirect(uri, app)` (the exact validator invoked by `LoginFlowService.create()` at `auth-service/src/auth/login-flow.service.ts:35` -> `auth-service/src/auth/oauth.service.ts:62-68`) via `GET http://localhost:3000/auth/oauth/google` for `app_id=app_22c57454b00eb44a55c66bf4`:
     - `redirect_uri=http://localhost:3001/auth/callback` -> **`400 Bad Request`**: `{"message":"Redirect URI is not registered for this application","error":"Bad Request","statusCode":400}`
     - `redirect_uri=http://localhost:3001/` -> **`302`** (`REDIRECT_ORIGIN: https://accounts.google.com`)
     - `redirect_uri=http://localhost:3001` -> **`400 Bad Request`**: `{"message":"Redirect URI is not registered for this application","error":"Bad Request","statusCode":400}`
2. **Root Cause**:
   - Application configuration mismatch (not a code or security defect): `demo-service` configures `redirectUri = "${appConfig.publicUrl}/auth/callback"` (`http://localhost:3001/auth/callback` in `demo-service/src/auth-client/auth-client.module.ts:13`), while the live DB record for `app_22c57454b00eb44a55c66bf4` has `http://localhost:3001/` in `allowedRedirectUris` (matching legacy seed/README default in `auth-service/prisma/seed.mjs:74` and `README.md:81`) and is missing `http://localhost:3001/auth/callback`.
   - `POST /auth/flows` therefore rejects Demo's request with `400 Bad Request` (`Redirect URI is not registered for this application`), and `AuthCallbackController.login()` safely catches the error and redirects to `/?error=Unable%20to%20start%20login%20flow.%20Please%20retry.`.
3. **Exact Remediation Steps (Console or Authorized API)**:
   - **Developer Console**: Sign in at `http://localhost:3000` as the App Owner of `app_22c57454b00eb44a55c66bf4` or System Admin -> Applications -> **Demo Service** -> **Settings** -> **Allowed Redirect URIs (Mỗi dòng một URL)** -> add `http://localhost:3001/auth/callback` -> Save.
   - **Authorized API**: Call `PATCH http://localhost:3000/applications/<application-uuid>` with App Owner/Admin `Authorization: Bearer <platform_jwt>` and body `{"allowedRedirectUris": ["http://localhost:3001/", "http://localhost:3001/auth/callback"]}` (or `["http://localhost:3001/auth/callback"]`).
   - **Coordinator Reply & Decision**: `orca orchestration ask` (`msg_53ff63fd464f`) received `msg_8ebb0e7d0b64` stating the coordinator stopped without answering. Decision chosen: kept `OAuthService.validateRedirect` strict and did not bypass auth or mutate PostgreSQL directly; updated the stale setup hint in root `README.md` line 81 from `http://localhost:3001/` to `http://localhost:3001/auth/callback` (noting `auth-service/prisma/seed.mjs:74` still defaults to `http://localhost:3001/` unless `SEED_REDIRECT_URI` is set).
   - **Live Post-Fix Re-Verification (2026-12-10)**: `GET http://localhost:3001/auth/login` now returns `302` to `http://localhost:3000/?signin=...`; the destination returns `200 text/html`. The observed redirect confirms the current application configuration accepts Demo's callback URI. The actor and method used to update the live configuration were not observed. Completing a login and returning to Demo remain `NOT VERIFIED`.

---

## 8. Codex independent re-review

- **Verdict**: `PASS` for the implementable scope (one Demo login button, centralized Auth Service flow, manual per-app provider configuration). No remaining functional blocker found in that scope.
- **Previously raised findings**: three acceptance tests are visible through `.gitignore` exceptions; `GET /auth/login` uses a fixed public error rather than `err.message`; root `README.md` lists actual Demo routes.
- **Reviewer checks**: `auth-client` Nest tests 25/25, Demo targeted tests 37/37, SDK smoke test, and byte parity among SDK source build, packed tarball and installed Demo package all exited `0`.
- **Git evidence**: nine feature 006 Spec Kit files were force-added to the index because this clone's local `.git/info/exclude` hides `specs/`. Three new test files must be included in any later commit. No commit or push was made.
- **Limits**: `Create` for Google/Meta remains `BLOCKED` with API/Owner-account feasibility `NOT VERIFIED`; live browser/PostgreSQL E2E and real provider OAuth are `NOT VERIFIED`. Owner has not accepted or closed the feature.

---

## 9. Seed Default & Demo Error Copy Follow-Up (2026-12-10)

1. **Code & Test Updates**:
   - `auth-service/prisma/seed.mjs:74`: updated `SEED_REDIRECT_URI` fallback from `'http://localhost:3001/'` to `'http://localhost:3001/auth/callback'` so future seeds align with `demo-service` SDK callback (`seed.mjs` was **not** executed and DB was **not** modified).
   - `auth-service/src/applications/applications.service.spec.ts`: added regression test verifying `SEED_REDIRECT_URI` default in `prisma/seed.mjs` equals `'http://localhost:3001/auth/callback'` and passes `validateOAuthRedirectUri`.
   - `demo-service/public/app.js` (`handleUrlCallback`): updated VI/EN error toast copy to be method-agnostic for centralized login (`'Đã hủy đăng nhập.'` / `'Sign-in cancelled.'` and `'Đăng nhập thất bại: ...'` / `'Sign-in failed: ...'`, removing `'qua nhà cung cấp'`), while keeping generic public error display without exposing backend diagnostics.
   - `demo-service/src/auth-client/public-login.spec.ts`: updated `handleUrlCallback` tests to assert both VI and EN method-agnostic copy and URL query cleanup.
   - Confirmed `README.md:81` and `auth-client/README.md:14,44` already reference `http://localhost:3001/auth/callback`.
2. **Verification Commands & Results (all exit code `0`)**:
   - `Push-Location D:\STUDY\2026.1\prj3\auth-service; npx vitest run src/applications/applications.service.spec.ts src/oauth-providers/oauth-providers.service.spec.ts src/oauth-providers/configuration-policy.spec.ts; Pop-Location` -> exit `0` (`PASS`, 3 files, 91 tests passed)
   - `npm --prefix auth-service run lint` -> exit `0` (`PASS`, `oxlint src/`, 0 warnings, 0 errors across 61 files)
   - `npm --prefix auth-service run build` -> exit `0` (`PASS`)
   - `Push-Location D:\STUDY\2026.1\prj3\demo-service; npx vitest run; Pop-Location` -> exit `0` (`PASS`, 7 files, 53 tests passed)
   - `npm --prefix demo-service run build` -> exit `0` (`PASS`)
3. **Current Live State**:
   - Fixing `prisma/seed.mjs` affects future seeds only; it was not run. A fresh live probe shows Demo's `/auth/login` now redirects to the Auth Service page with a `signin` parameter, and that page returns `200`. This confirms the previously rejected callback URI is accepted by the running service. End-to-end login and callback completion remain `NOT VERIFIED`.
   - Codex reran the focused tests after this change: `auth-service` 41/41 and `demo-service` 20/20 passed. Initial `npm --prefix ... test` attempts failed because these packages define no `test` script; the correct `npx vitest run` commands above passed.

---

## 10. Explicit Per-App Re-Auth (No Console SSO) Verification (2026-12-11)

1. **Changes Implemented (T015–T018)**:
   - Spec Kit updated before code: `specs/006-central-login-provider-provisioning/{spec.md,plan.md,tasks.md,contracts/login-and-provider.md}`.
   - Backend (`auth-service/src/auth/login-flow.service.ts`, `auth-service/src/auth/login-flow.controller.ts`):
     - `LoginFlowService.finish()` returns `{ redirectUrl }` only (with single-use `code` and `state`), no longer signing or returning a platform JWT (`accessToken`/`user`).
     - `POST /auth/flows/:id/session` stays routed behind `@Auth()` and throws `ForbiddenException` (`403 Forbidden`, fail closed) so platform/Console sessions cannot complete client application flows.
     - `oauthComplete()` preserves `ACCOUNT_LINK_REQUIRED` proof verification (password or `platform` `linkToken` only, rejecting `app_user` tokens).
     - External provider prompts in `auth-service/src/auth/oauth.service.ts` were kept unchanged per Owner's settled decision (users actively choose a sign-in method on Auth Service without forcing Google/Facebook password re-prompt; only Auth Service/Console session SSO is blocked).
   - Frontend (`auth-service/frontend/src/components/auth/ClientSignIn.tsx`, `auth-service/frontend/src/styles/style.css`, built to `auth-service/public/`):
     - Removed `continueSession`, `useAuth()`, Console links (`/#account`, `/`), and `localStorage.setItem('auth_token' / 'auth_user')` from `finish()`.
     - Structured `ClientSignIn` with primary email/password form, `.client-signin-divider` separator before enabled Google/Facebook buttons, and secondary footer links for toggling create-account / sign-in and returning to `details.destination`.
   - Tests & Docs:
     - Added TDD tests in `auth-service/src/auth/login-flow.service.spec.ts` (added `.gitignore` exception `!auth-service/src/auth/login-flow.service.spec.ts`), updated E2E assertions in `auth-service/test/login-flow.e2e-spec.ts`, and updated `auth-service/README.md`.
2. **Verification Commands & Results (all exit code `0`)**:
   - `Push-Location D:\STUDY\2026.1\prj3\auth-service; npx vitest run src/auth/login-flow.service.spec.ts src/auth/auth.controller.spec.ts src/auth/oauth-grants.service.spec.ts src/auth/oauth.service.spec.ts src/oauth-providers/oauth-providers.service.spec.ts src/oauth-providers/configuration-policy.spec.ts src/applications/applications.service.spec.ts; Pop-Location` -> exit `0` (`PASS`: 7 files, 142 tests passed)
   - `npm --prefix auth-service run lint` -> exit `0` (`PASS`: `oxlint src/`, 0 warnings, 0 errors across 62 files)
   - `npm --prefix auth-service run build` -> exit `0` (`PASS`: clean `nest build`)
   - `npm --prefix auth-service/frontend run lint` -> exit `0` (`PASS`: `oxlint`, 0 errors, 24 pre-existing warnings across 61 files; `ClientSignIn.tsx` has 0 errors and only 1 pre-existing `set-state-in-effect` warning)
   - `npm --prefix auth-service/frontend run build` -> exit `0` (`PASS`: `tsc -b && vite build` emitted `../public/index.html`, `../public/assets/index-CXy32xHO.css`, `../public/assets/index-DEy5dwtH.js`)
   - `npm --prefix auth-client test` -> exit `0` (`PASS`: 2 files, 52 tests passed)
   - `Push-Location D:\STUDY\2026.1\prj3\demo-service; npx vitest run; Pop-Location` -> exit `0` (`PASS`: 7 files, 53 tests passed)
   - `.gitignore` visibility & focused `oauth-providers` specs: added `!` exceptions for `auth-service/src/oauth-providers/{oauth-providers.service.spec.ts,oauth-providers.controller.spec.ts,configuration-policy.spec.ts}`; verified `git check-ignore -v`, `git status --short` (`??` on all 3 files), `git diff --check` (`0`), and `npx vitest run src/oauth-providers/*.spec.ts` (`3` files, `59` tests passed).
   - `npm --prefix demo-service run build` -> exit `0` (`PASS`: clean `nest build`)
3. **Not Run / Not Verified Items**:
   - `auth-service/test/login-flow.e2e-spec.ts`: **`NOT RUN`** (requires an isolated PostgreSQL `identity_task5_*` database; updated to match new contract but not executed against PostgreSQL in this session).
   - Live browser round-trip of the rebuilt `ClientSignIn` UI with an active Console session & Demo callback: **`NOT VERIFIED`** in a live browser.
   - Live Google / Facebook external OAuth flows & provider reauthentication prompts: **`NOT VERIFIED`** (no external test credentials used; provider prompts unchanged per Owner instruction).

---

## 11. Codex Review Fix — Zero Platform JWT Signing in Client Password Flow (2026-12-11)

1. **Changes Implemented**:
   - `auth-service/src/auth/auth.service.ts`: extracted `AuthService.verifyCredentials(loginDto)` (validates email/password and strips `passwordHash` without calling `jwtService.signAsync`) and updated `AuthService.login()` to reuse `verifyCredentials` before signing the Console/platform JWT.
   - `auth-service/src/auth/login-flow.service.ts`: updated `LoginFlowService.password()` to call `this.auth.verifyCredentials({ email, password })` instead of `this.auth.login(...)`, ensuring client password flows never issue or sign a platform JWT.
   - Tests & Visibility: added unit tests in `auth-service/src/auth/auth.service.spec.ts` (added `!auth-service/src/auth/auth.service.spec.ts` to `.gitignore`), added real `AuthService` + `LoginFlowService` test in `auth-service/src/auth/login-flow.service.spec.ts`, and added `jwt.signAsync` spy assertion to `auth-service/test/login-flow.e2e-spec.ts`.
2. **Verification Commands & Results (all exit code `0`)**:
   - `Push-Location D:\STUDY\2026.1\prj3\auth-service; npx vitest run src/auth/auth.service.spec.ts src/auth/login-flow.service.spec.ts src/auth/auth.controller.spec.ts src/auth/oauth-grants.service.spec.ts src/auth/oauth.service.spec.ts; Pop-Location` -> exit `0` (`PASS`: 5 files, 62 tests passed)
   - `npm --prefix auth-service run lint` -> exit `0` (`PASS`: `oxlint src/`, 0 warnings, 0 errors across 63 files)
   - `npm --prefix auth-service run build` -> exit `0` (`PASS`: clean `nest build`)
3. **Not Run**:
   - `auth-service/test/login-flow.e2e-spec.ts`: **`NOT RUN`** (requires isolated PostgreSQL `identity_task5_*` database).

---

## 12. Codex Review Fix — OAuth-Only Account-Link Proof (2026-12-11)

1. **Changes Implemented**:
   - `auth-service/frontend/src/components/auth/ClientSignIn.tsx`: restored `useAuth()` and `confirmAccountLinkWithSession` (`completeOAuth({ linkToken: token })`) **strictly gated inside `needsProof`** (`ACCOUNT_LINK_REQUIRED` after user explicitly chose Google/Facebook) so OAuth-only accounts without a password that already hold an active Auth Service platform session in the browser can confirm ownership via `linkToken`. *(Correction recorded in Section 13: the initial non-session guidance suggesting signing in on another Auth Service tab / retrying after old OAuth login was not actionable and has been replaced — when no platform session exists, `needsProof` now honestly states that self-linking a second provider without a password or existing Auth Service session is not supported in MVP and directs the user to `"Chọn phương thức khác"` to sign in with their original OAuth method.)* No "Continue with session" SSO button appears on the default login screen (`!needsProof`), `/auth/flows/:id/session` stays `403`, and client flows issue zero platform JWTs and write zero `auth_token`/`auth_user` entries.
   - `auth-service/src/auth/login-flow.service.spec.ts`: added OAuth-only (`passwordHash: null`) `oauthComplete` test proving password proof fails while `platform` `linkToken` succeeds without calling `jwtService.signAsync`, and updated UI invariant checks.
   - `specs/006-central-login-provider-provisioning/plan.md`: documented the `needsProof`-only `useAuth()` usage.
   - Rebuilt frontend bundle to `auth-service/public/` (`../public/index.html`, `../public/assets/index-CXy32xHO.css`, `../public/assets/index-fxPG0DHs.js`).
2. **Verification Commands & Results (all exit code `0`)**:
   - `Push-Location D:\STUDY\2026.1\prj3\auth-service; npx vitest run src/auth/login-flow.service.spec.ts src/auth/auth.service.spec.ts src/auth/auth.controller.spec.ts src/auth/oauth-grants.service.spec.ts src/auth/oauth.service.spec.ts; Pop-Location` -> exit `0` (`PASS`: 5 files, 63 tests passed)
   - `npm --prefix auth-service run lint` -> exit `0` (`PASS`: `oxlint src/`, 0 warnings, 0 errors across 63 files)
   - `npm --prefix auth-service run build` -> exit `0` (`PASS`: clean `nest build`)
   - `npm --prefix auth-service/frontend run lint` -> exit `0` (`PASS`: 0 errors across 61 files; `ClientSignIn.tsx` has 0 errors)
   - `npm --prefix auth-service/frontend run build` -> exit `0` (`PASS`: clean `tsc -b && vite build` to `auth-service/public/`)
3. **Not Run**:
   - `auth-service/test/login-flow.e2e-spec.ts` against isolated PostgreSQL `identity_task5_*`: **`NOT RUN`**.
   - Live browser test of OAuth-only `ACCOUNT_LINK_REQUIRED` flow: **`NOT VERIFIED`**.

---

## 13. OAuth-Only Account-Link Limitation Verification (2026-12-11)

1. **Confirmed Codebase Findings & Owner-Approved MVP Scope (`ctx_8f5617ca9ce8`, `ctx_b6c402a737f5`)**:
   - **Console UI (`auth-service/frontend/src/components/auth/AuthScreen.tsx`)**: Only exposes email/password login (`POST /auth/login`) and email/password registration (`POST /auth/register`); there are **no** Google/Facebook OAuth login buttons on the Console login screen.
   - **Password Auth (`auth-service/src/auth/auth.service.ts`)**: `verifyCredentials()` rejects accounts with `passwordHash === null` (`401`), and `POST /auth/account/password` requires an authenticated `@Auth()` `platform` JWT.
   - **Client Flows (`auth-service/src/auth/login-flow.service.ts` & `ClientSignIn.tsx`)**: `LoginFlowService.finish()` returns only `{ redirectUrl }` (never a `platform` JWT), `ClientSignIn.tsx` writes no `auth_token`/`auth_user`, and `LoginFlowService.oauthComplete()` explicitly rejects non-`platform` tokens (e.g. `app_user` tokens from direct `/auth/oauth/:provider`).
   - **Cross-Tab State (`auth-service/frontend/src/contexts/AuthContext.tsx`)**: Reads `localStorage.getItem('auth_token')` / `auth_user` only in initial `useState` lazy initializers with **no** `window.addEventListener('storage', ...)` listener; reloading the `ClientSignIn` tab clears the in-memory `pending.current` (`{ code, verifier }`) ref.
   - **Current Reality (Honest Scope)**:
     - **Works today**: (a) accounts with a password (`passwordHash` set) can link a colliding OAuth provider via password proof; (b) accounts that already have an active Auth Service `platform` session in the same browser when `ClientSignIn` mounts can use `linkToken` proof (`Xác nhận liên kết với {user.email}`); (c) OAuth-only accounts signing in with their **original** OAuth provider succeed normally without triggering `ACCOUNT_LINK_REQUIRED`.
     - **Approved MVP limitation (not a blocker for no-SSO scope)**: An OAuth-only account (`passwordHash: null`) **without** an existing Auth Service `platform` session has no path today to obtain a `platform` JWT or set a password to self-link a *second* colliding OAuth provider; therefore, telling users in `ClientSignIn.tsx` to "đăng nhập Auth Service ở tab khác rồi thử lại" was not actionable and has been replaced.
2. **Honest Copy, Tests, and Spec Kit Updates Implemented**:
   - `auth-service/frontend/src/components/auth/ClientSignIn.tsx`: Replaced the misleading non-session `needsProof` guidance with accurate guidance instructing OAuth-only users without a password/platform session to click `"Chọn phương thức khác"` and sign in with their original OAuth method, explicitly stating that self-linking a new OAuth provider without a password or existing Auth Service session is not currently supported. No new linking endpoint was added and `ACCOUNT_LINK_REQUIRED` was not weakened.
   - `auth-service/src/auth/login-flow.service.spec.ts`: Updated `ClientSignIn UI invariants` assertions to verify the misleading copy (`tab khác`, `phương thức OAuth cũ`) is absent and the honest guidance (`chưa hỗ trợ tự liên kết thêm nhà cung cấp OAuth mới`, `phương thức OAuth ban đầu`, `Chọn phương thức khác`) is present.
   - `specs/006-central-login-provider-provisioning/spec.md` & `plan.md`: Documented the verified limitation clearly in Edge Cases and Phase 1 Design.
   - Rebuilt `auth-service/frontend` into `auth-service/public/` (`../public/index.html`, `../public/assets/index-CXy32xHO.css`, `../public/assets/index-CIK_t0js.js`) and removed superseded `auth-service/public/assets/index-fxPG0DHs.js`.
3. **Owner Decision & Feature Status (`ctx_b6c402a737f5`)**:
   - **Owner approved Option A for the current MVP**: keep current behavior and honest UI/docs — OAuth-only accounts without a password or existing platform session continue signing in with their **original** OAuth provider, and self-linking a second colliding OAuth provider is not supported in this MVP.
   - **Scope Impact**: This is an **accepted MVP design boundary, not a blocker** for the centralized no-SSO login scope.
   - **Feature 006 Status**: **`OPEN` (do NOT close `006-central-login-provider-provisioning` yet)** because provider Create (`T012` / `FR-006`–`FR-007`) and live external Google/Facebook OAuth verification (`NOT VERIFIED`) remain pending.
   - *(Deferred post-MVP option, only if Owner explicitly opens a follow-up task)*: add a dedicated single-use, link-scoped re-authentication step using the user's already-linked OAuth provider (never issuing a Console `platform` JWT) or an explicit Console OAuth / account-recovery flow.
4. **Verification Commands & Results (all exit code `0`)**:
   - `Push-Location D:\STUDY\2026.1\prj3\auth-service\frontend; npx oxlint src/components/auth/ClientSignIn.tsx; npm run lint; npm run build; Pop-Location` -> exit `0,0,0` (`PASS`: `ClientSignIn.tsx` 0 errors / 1 pre-existing `set-state-in-effect` warning; frontend `oxlint` 0 errors / 24 pre-existing warnings across 61 files; clean `tsc -b && vite build` emitting `../public/index.html`, `../public/assets/index-CXy32xHO.css`, `../public/assets/index-CIK_t0js.js`).
   - `Push-Location D:\STUDY\2026.1\prj3\auth-service; npx vitest run src/auth/login-flow.service.spec.ts src/auth/auth.service.spec.ts src/auth/auth.controller.spec.ts src/auth/oauth-grants.service.spec.ts src/auth/oauth.service.spec.ts; Pop-Location` -> exit `0` (`PASS`: 5 files, 63 tests passed).
   - `npm --prefix D:\STUDY\2026.1\prj3\auth-service run lint` -> exit `0` (`PASS`: `oxlint src/`, 0 warnings, 0 errors across 63 files).
   - `npm --prefix D:\STUDY\2026.1\prj3\auth-service run build` -> exit `0` (`PASS`: clean `nest build`).
5. **Not Run / Not Verified**:
   - `auth-service/test/login-flow.e2e-spec.ts` against isolated PostgreSQL `identity_task5_*`: **`NOT RUN`**.
   - Live browser test of `ClientSignIn` OAuth-only `ACCOUNT_LINK_REQUIRED` copy and original-provider fallback: **`NOT VERIFIED`**.

---

## 14. Codex Review: Explicit Per-App Login (2026-12-11)

- **Verdict for the no-Console-SSO scope**: `PASS` at code, focused-test, and default-screen level. `ClientSignIn` requires an explicit password or enabled provider choice; `POST /auth/flows/:id/session` rejects platform-session continuation; the client password path verifies credentials without signing a platform JWT; successful client flows return only a one-time-code redirect. `ACCOUNT_LINK_REQUIRED` still accepts password proof or an already-existing platform session as link proof after provider selection. The Owner accepted the documented OAuth-only second-provider limitation for this MVP.
- **Codex independent checks**: `npx vitest run src/auth/auth.service.spec.ts src/auth/login-flow.service.spec.ts` in `auth-service` passed (2 files, 27 tests); `npm run build` in `auth-service/frontend` exited `0`; `git diff --check` exited `0`. In Orca's live browser, Demo showed one `Đăng Nhập` button; clicking it opened the Auth Service page showing Demo Service context, email/password, Google and Facebook, account creation and return links, with no Console-session continuation button.
- **Outstanding verification**: isolated PostgreSQL E2E, completing a real password login and callback in the live browser, the OAuth-only link proof path in the browser, and live Google/Facebook OAuth remain `NOT RUN` or `NOT VERIFIED`. Feature 006 remains `OPEN` because automatic Google/Meta provider Create remains gated by official API/account feasibility.
- **Git handoff**: new frontend build assets and two new auth-service spec files are currently untracked in the working tree; include them with the feature when preparing any later commit. No commit or push was made.

---

## 15. Owner Correction Verification: Strict Per-App OAuth Credentials & One-Button Quickstart/Docs (2026-12-11)

1. **Changes Implemented (T019–T022)**:
   - Backend (`auth-service/src/oauth-providers/oauth-providers.service.ts`):
     - Removed global platform credential fallback (`getPlatformCredentials()`) from `createDefaultProviders`, `sanitize`, `update`, `toggle`, `getInternalConfig`, and `getPublicProviders`.
     - Fresh applications always initialize Google and Facebook with `isEnabled: false`; `toggle` and `update({ isEnabled: true })` reject (`400 BadRequestException`) until valid per-app `clientId` and `clientSecret` exist on the application's provider row; `sanitize` exposes `isConfigured: hasCustom`.
     - Preserved `getPlatformCredentials()`, `SharedIdentityService`, `LoginFlowService.oauthComplete`, `ClientSignIn.tsx`, existing 8 Prisma models (0 migrations), and no secrets touched.
   - Console UI (`auth-service/frontend/src/components/features/applications/AppOAuthSubTab.tsx`):
     - Disabled row toggle switches and modal enable checkbox until a per-app `(Client ID, Client Secret)` pair exists, with badges (`Chưa cấu hình riêng` / `Not configured`) and explanatory hints.
   - Quickstart & Docs (`auth-service/frontend/src/components/features/quickstart/QuickstartPage.tsx`, `QuickstartPage.css`, `auth-service/.env.example`, `README.md`, `auth-client/README.md`, `auth-service/README.md`, `demo-service/README.md`):
     - Promoted single `GET /auth/login` button opening the shared Auth Service login page, added one-button `login-button.html` (`frontendSnippet`), updated routes table from stale 4 routes to all **5** built-in `/auth/*` routes with `/auth/login/google` and `/auth/login/facebook` marked **compatibility only**, added dynamic public HTTPS callback guidance (`REDIRECT_URI`, `publicAppUrl: new URL(process.env.REDIRECT_URI!).origin`, `AUTH_PUBLIC_URL`), and documented that new apps start with OAuth disabled.
     - Rebuilt and repacked `auth-service/public/sdk/auth-service-client-1.1.0.tgz` (`21.3 kB`, shasum `ffd92a25217fab9d96097dea9a43eb229ccc5b8f`) and reinstalled into `demo-service`.
   - Frontend build (`auth-service/public/`): rebuilt to `index.html`, `assets/index-qUdnIstm.css`, `assets/index-DFPB16z-.js`, and removed superseded untracked `index-CIK_t0js.js` and `index-CXy32xHO.css`.
   - Focused Tests & Spec Kit: updated `auth-service/src/oauth-providers/oauth-providers.service.spec.ts`, `oauth-providers.controller.spec.ts`, `configuration-policy.spec.ts`, `auth-client/test-quickstart-nest-smoke.mjs`, and `specs/006-central-login-provider-provisioning/{spec.md,plan.md,contracts/login-and-provider.md,tasks.md}`. Durable `!` exceptions were added in `.gitignore` so all 3 `auth-service/src/oauth-providers/*.spec.ts` files are visible (`??`) in `git status --short`.
2. **Verification Commands & Results (all exit code `0`)**:
   - `Push-Location D:\STUDY\2026.1\prj3\auth-service\frontend; npx oxlint src/components/features/applications/AppOAuthSubTab.tsx src/components/features/quickstart/QuickstartPage.tsx; npm run lint; npm run build; Pop-Location` -> exit `0,0,0` (`PASS`: 0 errors on targeted files; 0 errors / 24 pre-existing warnings across 61 files; clean `tsc -b && vite build`).
   - `Push-Location D:\STUDY\2026.1\prj3\auth-service; npx vitest run src/oauth-providers/oauth-providers.service.spec.ts src/oauth-providers/oauth-providers.controller.spec.ts src/oauth-providers/configuration-policy.spec.ts src/auth/oauth.service.spec.ts src/auth/login-flow.service.spec.ts src/auth/auth.service.spec.ts src/applications/applications.service.spec.ts; Pop-Location` -> exit `0` (`PASS`: 7 files, 150 tests passed — `oauth-providers.service.spec.ts` 29, `oauth-providers.controller.spec.ts` 6, `configuration-policy.spec.ts` 27, `oauth.service.spec.ts` 20, `login-flow.service.spec.ts` 17, `auth.service.spec.ts` 10, `applications.service.spec.ts` 41).
   - `npm --prefix D:\STUDY\2026.1\prj3\auth-service run lint` -> exit `0` (`PASS`: `oxlint src/`, 0 warnings, 0 errors across 63 files).
   - `npm --prefix D:\STUDY\2026.1\prj3\auth-service run build` -> exit `0` (`PASS`: clean `nest build`).
   - `npm --prefix D:\STUDY\2026.1\prj3\auth-client test` -> exit `0` (`PASS`: 2 files, 52 tests passed).
   - `npm --prefix D:\STUDY\2026.1\prj3\auth-client run build` -> exit `0` (`PASS`: clean `tsc` build).
   - `npm --prefix D:\STUDY\2026.1\prj3\auth-client run test:smoke` -> exit `0` (`PASS`: extracted Quickstart snippets, 5 routes, one-button `/auth/login`, compatibility routes, dynamic origin CSRF, and packed tarball 1.1.0 smoke test passed).
   - `Push-Location D:\STUDY\2026.1\prj3\demo-service; npx vitest run; Pop-Location` -> exit `0` (`PASS`: 7 files, 53 tests passed)
   - `.gitignore` visibility & focused `oauth-providers` specs: added `!` exceptions for `auth-service/src/oauth-providers/{oauth-providers.service.spec.ts,oauth-providers.controller.spec.ts,configuration-policy.spec.ts}`; verified `git check-ignore -v`, `git status --short` (`??` on all 3 files), `git diff --check` (`0`), and `npx vitest run src/oauth-providers/*.spec.ts` (`3` files, `59` tests passed)..
   - `npm --prefix D:\STUDY\2026.1\prj3\demo-service run build` -> exit `0` (`PASS`: clean `nest build`).
   - `git diff --check` -> exit `0` (`PASS`).
3. **Not Run / Not Verified**:
   - `auth-service/test/oauth-providers.e2e-spec.ts` and `auth-service/test/login-flow.e2e-spec.ts` against isolated PostgreSQL: **`NOT RUN`**.
   - Live browser verification of rebuilt `AppOAuthSubTab` / `QuickstartPage` and real external Google/Facebook OAuth login: **`NOT VERIFIED`**.
   - Feature `006-central-login-provider-provisioning` remains **`OPEN`** pending `T012` / live OAuth / Owner acceptance.

---

## 16. Codex Review Follow-Up: Single-Button Quickstart Snippet & Dead-Code Removal (2026-12-11)

1. **Changes Implemented**:
   - `auth-service/frontend/src/components/features/quickstart/QuickstartPage.tsx` & `auth-client/README.md`: Removed the duplicate `<button>` from `frontendSnippet` and README so copying produces strictly one Sign-In anchor (`<a href="/auth/login" class="btn-login">`) plus the `signOut()`/`logout()` script.
   - `auth-service/src/oauth-providers/oauth-providers.service.ts`: Removed the dead `getPlatformCredentials()` method (0 remaining callers; `prisma/seed.mjs`, `SharedIdentityService`, `LoginFlowService`, and `ClientSignIn.tsx` left untouched).
   - `auth-service/src/oauth-providers/oauth-providers.service.spec.ts` & `auth-client/test-quickstart-nest-smoke.mjs`: Removed the 3 obsolete `getPlatformCredentials()` unit tests and strengthened snippet checks to assert strictly one `/auth/login` anchor and zero `<button>` elements in `frontendSnippet`.
   - `specs/006-central-login-provider-provisioning/{plan.md,tasks.md}`: Updated `OAuthProvidersService` notes for dead `getPlatformCredentials()` removal.
   - Rebuilt `auth-service/frontend` (`public/index.html`, `public/assets/index-qUdnIstm.css`, `public/assets/index-CUNmOWBK.js`; removed superseded untracked `index-DFPB16z-.js`), repacked `auth-service/public/sdk/auth-service-client-1.1.0.tgz` (`21.2 kB`, shasum `81d25d15c014b23e8365a49f24bfd30c60cdea6b`), and reinstalled in `demo-service`.
2. **Verification Commands & Results (all exit code `0`)**:
   - `npm --prefix D:\STUDY\2026.1\prj3\auth-client run build` + `npm pack --pack-destination ..\auth-service\public\sdk` + `demo-service` reinstall -> exit `0` (`PASS`)
   - `Push-Location D:\STUDY\2026.1\prj3\auth-service\frontend; npx oxlint src/components/features/quickstart/QuickstartPage.tsx; npm run lint; npm run build; Pop-Location` -> exit `0,0,0` (`PASS`: `0` errors on `QuickstartPage.tsx`; `0` errors / `24` pre-existing warnings across 61 files; clean `tsc -b && vite build`)
   - `Push-Location D:\STUDY\2026.1\prj3\auth-service; npx vitest run src/oauth-providers/oauth-providers.service.spec.ts src/oauth-providers/oauth-providers.controller.spec.ts src/oauth-providers/configuration-policy.spec.ts src/auth/oauth.service.spec.ts src/auth/login-flow.service.spec.ts; Pop-Location` -> exit `0` (`PASS`: 5 files, 96 tests passed)
   - `npm --prefix D:\STUDY\2026.1\prj3\auth-service run lint` -> exit `0` (`PASS`: 0 warnings, 0 errors across 63 files)
   - `npm --prefix D:\STUDY\2026.1\prj3\auth-service run build` -> exit `0` (`PASS`: clean `nest build`)
   - `npm --prefix D:\STUDY\2026.1\prj3\auth-client test` -> exit `0` (`PASS`: 2 files, 52 tests passed)
   - `npm --prefix D:\STUDY\2026.1\prj3\auth-client run test:smoke` -> exit `0` (`PASS`: includes strict single-anchor `/auth/login` assertion on `frontendSnippet`)
   - `Push-Location D:\STUDY\2026.1\prj3\demo-service; npx vitest run; Pop-Location` -> exit `0` (`PASS`: 7 files, 53 tests passed)
   - `.gitignore` visibility & focused `oauth-providers` specs: added `!` exceptions for `auth-service/src/oauth-providers/{oauth-providers.service.spec.ts,oauth-providers.controller.spec.ts,configuration-policy.spec.ts}`; verified `git check-ignore -v`, `git status --short` (`??` on all 3 files), `git diff --check` (`0`), and `npx vitest run src/oauth-providers/*.spec.ts` (`3` files, `59` tests passed).
3. **Not Run / Not Verified**:
   - Isolated PostgreSQL E2E (`oauth-providers.e2e-spec.ts`, `login-flow.e2e-spec.ts`) and live browser/real Google/Facebook OAuth checks remain `NOT RUN` / `NOT VERIFIED`.
