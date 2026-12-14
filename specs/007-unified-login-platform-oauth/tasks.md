---

description: "Actionable, dependency-ordered task list for Feature 007 implementation"
---

# Tasks: Giao diện đăng nhập thống nhất và đăng nhập Google/Facebook cho Auth Service Console

**Input**: Design documents from `specs/007-unified-login-platform-oauth/`  
**Prerequisites**: [plan.md](plan.md) (required), [spec.md](spec.md) (required), [research.md](research.md), [data-model.md](data-model.md), [contracts/unified-login-and-platform-oauth.md](contracts/unified-login-and-platform-oauth.md), [quickstart.md](quickstart.md)  
**Tests**: Included across unit, E2E (dedicated test PostgreSQL DB), SDK, Demo, and UI parity/routing flows covering both accepted and rejected paths per `AGENTS.md`, Constitution Principle V, and Owner directives.

**Organization**: Tasks are grouped by user story (`US1`–`US5`) to enable independent implementation and testing of each increment.

## Format: `- [ ] T### [P?] [US#?] Description with file path`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[US#]**: User story label (`[US1]`–`[US5]`) required on User Story phases only; omitted on Setup, Foundational, and Polish phases.
- Include exact repository file paths in every task description.

---

## Phase 1: Setup & Pre-Implementation Baseline

**Purpose**: Verify baseline invariants, preserve dirty Feature 006 work, and add shared synthetic-email and null-safe display primitives.

- [x] T001 Verify fixed 8-model schema freeze (`User`, `Tenant`, `TenantJoinRequest`, `TenantAuditLog`, `Application`, `AppUser`, `OAuthIdentity`, `OAuthProvider`) with 0 migrations in `auth-service/prisma/schema.prisma`, confirm `ACCOUNT_GOOGLE_CLIENT_ID`/`ACCOUNT_GOOGLE_CLIENT_SECRET`/`ACCOUNT_FACEBOOK_CLIENT_ID`/`ACCOUNT_FACEBOOK_CLIENT_SECRET` placeholders in `auth-service/.env.example`, and ensure all existing dirty Feature 006 changes remain untouched via `git status --short`.
- [x] T002 [P] Create deterministic synthetic email helpers `buildSyntheticFacebookEmail(providerScope, providerUserId)` (`fb.<sha256_hex(providerScope + ':' + providerUserId).slice(0, 32)>@oauth.invalid`), `isSyntheticEmail(email)` (`/^fb\.[a-f0-9]{32}@oauth\.invalid$/i` so `@test.invalid`/`@identity.invalid` fixtures remain unaffected), and `toPublicUserEmail(email)` (`null` when synthetic) in `auth-service/src/auth/synthetic-email.ts` with unit tests in `auth-service/src/auth/synthetic-email.spec.ts`.
- [x] T003 [P] Create null-safe `formatUserIdentifier(user, lang)` (returning `user.email`, fallback `user.name`, or localized unverified-email label; never rendering `.invalid`) in `auth-service/frontend/src/utils/format-user.ts`, and widen `email: string | null`, `emailVerified?: boolean`, `emailVerifiedAt?: string | null`, `claimedEmail?: string | null`, and `linkedPlatformProviders?: ('google' | 'facebook')[]` in `auth-service/frontend/src/types/auth.types.ts` and `auth-service/frontend/src/services/account.service.ts`.

---

## Phase 2: Foundational Backend Prerequisites (Blocking All User Stories)

**Purpose**: Core OAuth URL/PKCE helpers, provider-aware email verification, synthetic `.invalid` Facebook identity resolution, public nullable-email serialization, and foundational unit tests.

**⚠️ CRITICAL**: No user story work can begin until Phase 2 is complete.

- [x] T004 Add `getPlatformOAuthCallbackUrl(provider)` returning `${getAuthPublicUrl()}/auth/platform/oauth/${provider.toLowerCase()}/callback` in `auth-service/src/auth/oauth-public-url.ts` and add positive/invalid-URL unit tests in `auth-service/src/auth/oauth-public-url.spec.ts`.
- [x] T005 Update `auth-service/src/auth/oauth.service.ts` to extract `buildProviderAuthorizationUrl({ provider, clientId, callbackUrl, state, codeChallenge? })` (supporting Google `code_challenge` + `code_challenge_method=S256`), pass `codeVerifier` as `code_verifier` to `POST https://oauth2.googleapis.com/token` inside `exchangeCodeForProfile()`, set Facebook `isEmailVerified: false` (allowing optional `email`), and enforce provider-aware email gating in `handleCallback()` (Google requires `isEmailVerified === true`; Facebook never asserts verified email).
- [x] T006 Update `auth-service/src/auth/auth.service.ts` so `register()` rejects `@oauth.invalid` (`/@oauth\.invalid$/i`) with `400 Bad Request` (preserving `@test.invalid` compatibility), extract `issuePlatformSession(safeUser)` projecting `email: toPublicUserEmail(safeUser.email)` and `emailVerified: Boolean(safeUser.emailVerifiedAt)` in both `login()` and JWT payload `{ sub, email, emailVerified, role, type: 'platform' }`, and preserve `setPassword()` `401 Unauthorized` guard when `!user.passwordHash && !user.emailVerifiedAt`.
- [x] T007 Update `auth-service/src/auth/shared-identity.service.ts` (`Serializable` transaction, max 5 retry attempts) for both `resolve()` (client app) and new `resolvePlatformUser(context, proof, options?: { expectedUserId?: string })` (Console, never touching `Application` or `AppUser`): on first-time Facebook without existing real `User` (`NOT endsWith('@oauth.invalid')`), create `User` with `email = buildSyntheticFacebookEmail(providerScope, provider.providerUserId)`, `role = Role.USER`, `passwordHash = null`, `emailVerifiedAt = null`, `tenantId = null` and store claimed email solely in `OAuthIdentity.email`; keep `AppUser.email = user.email` in `resolve()`; allow same-provider `(provider, providerScope, providerUserId)` sign-in without modifying `emailVerifiedAt` for Facebook; trigger `409 ACCOUNT_LINK_REQUIRED` on real-email collision (no auto-link, no duplicate synthetic user); verify `linkToken` strictly requires `type === 'platform'` (`401` on `app_user`); preserve existing `ADMIN`/`USER` roles and keep `User.email` immutable on `/console/account` Google link in MVP.
- [x] T008 [P] Apply public nullable-email projection (`email: toPublicUserEmail(...)`, `emailVerified`, zero `.invalid` leakage) across `auth-service/src/common/strategies/jwt.strategy.ts`, `auth-service/src/auth/oauth-grants.service.ts`, `auth-service/src/users/users.service.ts` (adding `emailVerified: identity.provider === 'GOOGLE'` to `linkedAccounts`), `auth-service/src/users/users.controller.ts` (`getMe`, `verifyAppUser`, `getAll`, `getUserById`, `updateUser`), `auth-service/src/applications/applications.service.ts` (`getAppUsers` and owner projections), `auth-service/src/tenants/tenants.service.ts` (replacing `.invalid` with `user.name || user.id` in `TenantAuditLog.reason` and member/owner projections), and `auth-service/src/auth/account.controller.ts` (returning `email`, `claimedEmail`, `emailVerified`, `emailVerifiedAt`, `linkedPlatformProviders`).
- [x] T009 [P] Write and update foundational unit tests covering both accepted and rejected paths in `auth-service/src/auth/oauth.service.spec.ts`, `auth-service/src/auth/auth.service.spec.ts`, `auth-service/src/auth/shared-identity.service.spec.ts`, `auth-service/src/auth/oauth-grants.service.spec.ts`, `auth-service/src/users/users.service.spec.ts`, `auth-service/src/users/users.controller.spec.ts`, and `auth-service/src/tenants/tenants.service.spec.ts` (Google upstream `code_verifier`, unverified Google rejection, Facebook `isEmailVerified: false` + `@oauth.invalid` creation + `emailVerifiedAt = null`, `POST /auth/register` rejecting `@oauth.invalid` while preserving `@test.invalid`, unblocked Google signup after FB synthetic user, `ACCOUNT_LINK_REQUIRED` on real user collision, `setPassword` `401` block, `TenantAuditLog` masking, and zero `@oauth.invalid` leakage in JWT/API outputs).

**Checkpoint**: Foundation ready — backend identity, synthetic `.invalid` projection, and security boundaries are tested and ready for independent user story increments.

---

## Phase 3: User Story 1 — Trải nghiệm đăng nhập thống nhất giữa Console và Ứng dụng khách (Priority: P1) 🎯 MVP

**Goal**: Unify the Auth Service Console login card (`AuthScreen`) and client-app login card (`ClientSignIn`) around shared ClientSignIn-inspired presentational components while strictly isolating Console sessions from client-app login outcomes (no Console SSO, no `auth_token` leakage).

**Independent Test**: Open Console `/` and client-app `/?signin=<flowId>` side-by-side to verify identical card layout, primary email/password form with show/hide toggle, footer mode toggle, language switcher, and divider/social buttons; sign in with email/password on `/` (lands in `/console/dashboard`) and on `/?signin=<flowId>` (redirects to client callback with single-use `code`/`state` without creating or reusing a Console session).

- [x] T010 [P] [US1] Extract normalized Google/Facebook SVG icon component (`aria-hidden="true"`) into `auth-service/frontend/src/components/auth/ProviderIcon.tsx`.
- [x] T011 [P] [US1] Create stateless `AuthCardLayout` (`.auth-screen`, `.auth-topbar` displaying `LanguageSwitcher` consistently and Console `StatusPill` only when offline/degraded, `.auth-card`, card loading bar, `IconBrandMark`, title, context subtitles, `role="alert"` error banner, footer) in `auth-service/frontend/src/components/auth/AuthCardLayout.tsx`.
- [x] T012 [P] [US1] Create stateless `CredentialsForm` (email, `PasswordInput` visibility toggle, optional Console `name` on register, `aria-busy` submit button) in `auth-service/frontend/src/components/auth/CredentialsForm.tsx` and `SocialProviderSection` (`.client-signin-divider` + `.btn-social-provider` buttons, auto-hidden when empty) in `auth-service/frontend/src/components/auth/SocialProviderSection.tsx`.
- [x] T013 [P] [US1] Create stateless `AccountLinkProofPanel` (`ACCOUNT_LINK_REQUIRED` prompt, current-password proof form, optional verified session button only when `existingSessionLabel` is passed, OAuth-only MVP limitation notice without revealing `hasPassword`, reset button) in `auth-service/frontend/src/components/auth/AccountLinkProofPanel.tsx`.
- [x] T014 [US1] Refactor `auth-service/frontend/src/components/auth/AuthScreen.tsx` to compose `AuthCardLayout` and `CredentialsForm` with footer Sign In / Create Account toggle (plus offline-only `StatusPill`), preserving Console email/password login and registration.
- [x] T015 [US1] Refactor `auth-service/frontend/src/components/auth/ClientSignIn.tsx` to compose `AuthCardLayout`, `CredentialsForm`, `SocialProviderSection`, and `AccountLinkProofPanel` with `LanguageSwitcher` and `translations.ts` keys while preserving 100% of Feature 006 invariants (`finish()` only calls `window.location.assign(result.redirectUrl)`, zero `continueSession`, zero `/session`, zero `localStorage` `auth_token`/`auth_user` writes, zero Console links).
- [x] T016 [US1] Update UI invariant tests in `auth-service/src/auth/login-flow.service.spec.ts` to inspect `ClientSignIn.tsx`, extracted shared components (`AuthCardLayout.tsx`, `CredentialsForm.tsx`, `SocialProviderSection.tsx`, `AccountLinkProofPanel.tsx`), and `translations.ts` without relaxing any no-Console-SSO or anti-takeover assertion.

**Checkpoint**: User Story 1 is independently functional and verifiable — Console and Client-App login UIs share visual structure while maintaining strict session isolation.

---

## Phase 4: User Story 2 — Đăng nhập Google và Facebook cho Auth Service Console (Priority: P1)

**Goal**: Enable Google and Facebook sign-in on Auth Service Console using dedicated `ACCOUNT_GOOGLE_*` and `ACCOUNT_FACEBOOK_*` backend env credentials, dual-layer PKCE, `platform_oauth_state` cookie, one-time `platform_oauth_code`, zero tokens in URL, and zero user-facing extra steps on first-time Facebook login (`fb.<hash>@oauth.invalid`, `emailVerifiedAt = null`).

**Independent Test**: Test absent/placeholder `ACCOUNT_*` hiding buttons and returning `400` on `/begin`; Google login creating `USER` with `emailVerifiedAt != null` and allowing `/console/account` password setup; Facebook login creating `USER` with `.invalid` `User.email`, `emailVerifiedAt = null`, and `OAuthIdentity.email` without extra login prompts, returning `email: null` / `emailVerified: false` publicly and blocking `setPassword` (`401`); and all cancel/error/unverified-Google/invalid-state/replay rejection paths leaving zero Console session.

- [x] T017 [US2] Implement `PlatformOAuthService` in `auth-service/src/auth/platform-oauth.service.ts` reading solely `ACCOUNT_GOOGLE_*`/`ACCOUNT_FACEBOOK_*` via `hasOAuthCredentials()`, enforcing `providerScope` (`'platform:google'` and `'platform:facebook:' + clientId`), bounded in-memory maps (`tickets` 60s, `pendingStates` 10m storing server-only Google `upstreamCodeVerifier`, `pendingCodes` 60s/300s, max `10,000` entries, max `5` attempts, `busy` mutex), and calling `SharedIdentityService.resolvePlatformUser()` + `AuthService.issuePlatformSession()`.
- [x] T018 [US2] Implement `PlatformOAuthController` in `auth-service/src/auth/platform-oauth.controller.ts` exposing `GET /auth/platform/oauth/providers`, `POST /auth/platform/oauth/:provider/begin` (`codeChallenge` `^[A-Za-z0-9_-]{43}$`), `POST /auth/platform/oauth/:provider/link/begin` (`@Auth()` `PlatformAuthGuard`), `GET /auth/platform/oauth/start`, `GET /auth/platform/oauth/:provider/callback` (`platform_oauth_state` `HttpOnly`, `SameSite=Lax`, `Secure` in prod, `Path=/auth/platform/oauth`, `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, zero JWT in URL), and `POST /auth/platform/oauth/complete` (`ConfirmOAuthDto`, `Cache-Control: no-store`), and register both in `auth-service/src/auth/auth.module.ts`.
- [x] T019 [US2] Add `getPlatformOAuthProviders()`, `beginPlatformOAuth(provider, codeChallenge)`, and `completePlatformOAuth(payload)` in `auth-service/frontend/src/services/auth.service.ts`, and add `establishSession(accessToken, user)` using `formatUserIdentifier` (null-safe toast) in `auth-service/frontend/src/contexts/AuthContext.tsx`.
- [x] T020 [US2] Wire Console social login in `auth-service/frontend/src/components/auth/AuthScreen.tsx` (`GET /auth/platform/oauth/providers`, `SocialProviderSection`, `sessionStorage.platform_oauth_verifier`, router-aware `navigate('/', { replace: true })` cleanup, `handledCodeRef` exactly-once `/complete`, `platform_oauth_error` mapping, `establishSession` + `onCallbackFinished` callback).
- [x] T021 [P] [US2] Write comprehensive unit tests (accepted & rejected paths) in `auth-service/src/auth/platform-oauth.service.spec.ts` covering absent/partial/placeholder `ACCOUNT_*`, Google upstream `code_challenge` + `code_verifier` at `https://oauth2.googleapis.com/token`, first-time Google (`USER`, `emailVerifiedAt != null`) vs first-time Facebook (`.invalid` `User.email`, `emailVerifiedAt = null`, `OAuthIdentity.email`, public `email: null`, `emailVerified: false`), cancel/provider-error/unverified-Google/missing-cookie/forged-state/replay/5-attempt-cap, zero JWT in URL, and zero `AppUser` creation.
- [ ] T022 [US2] Write backend E2E tests (mocked Google/Facebook HTTP responses on a dedicated test PostgreSQL database) in `auth-service/test/platform-oauth.e2e-spec.ts` verifying full cookie + PKCE round-trip, unblocked Google & email/password signup after Facebook-first `.invalid` user, `POST /auth/account/password` allowed for Google vs `401` blocked for Facebook, and zero `AppUser` writes.

**Checkpoint**: User Story 2 is independently testable — Console Google and Facebook sign-in work end-to-end (with mocked provider exchange in automated tests; live provider OAuth marked `NOT VERIFIED` until tested with real accounts).

---

## Phase 5: User Story 3 — Chống chiếm đoạt tài khoản, trùng email, liên kết có phiên sẵn và bảo vệ quyền ADMIN (Priority: P1)

**Goal**: Enforce `ACCOUNT_LINK_REQUIRED` on real-user email collisions (including `ADMIN`), make Console OAuth callbacks and prior-platform-session linking genuinely reachable when already signed in (`App.tsx` + `MyAccountPage.tsx`), execute `/complete` exactly once via React Router `navigate(..., { replace: true })`, and preserve `ADMIN` without ever granting `ADMIN` to new OAuth users.

**Independent Test**: Verify `USER` and `ADMIN` collision triggers `ACCOUNT_LINK_REQUIRED` (password proof succeeds; 5 wrong attempts invalidate code; OAuth-only real user shows MVP limitation); verify already-authenticated `ADMIN` can click Link Google/Facebook in `/console/account`, return cleanly to `/console/account?platform_oauth_code=...`, execute `/complete` once with `linkToken`, and retain `ADMIN`; verify `App.tsx` does not drop `/?platform_oauth_code=...` when authenticated and transitions cleanly to `/console/dashboard` after `establishSession` without re-invoking `/complete`.

- [x] T023 [US3] Create pure callback state transition helper in `auth-service/frontend/src/utils/platform-oauth-callback.ts` and update `auth-service/frontend/src/App.tsx` with `platformCallbackActive` latch at `path="/"` when `?platform_oauth_code` or `?platform_oauth_error` is present after `initializing`, passing `onCallbackFinished` (`platformCallbackActive = false` + `navigate('/console/dashboard', { replace: true })`) to `AuthScreen`.
- [x] T024 [US3] Wire `ACCOUNT_LINK_REQUIRED` recovery flow (`AccountLinkProofPanel`, password proof, optional `linkToken` session proof, 5-attempt reset handling, and OAuth-only MVP notice) into `auth-service/frontend/src/components/auth/AuthScreen.tsx`.
- [x] T025 [US3] Update `auth-service/frontend/src/components/features/account/MyAccountPage.tsx` to display `emailVerified` status + `"Chưa có email xác minh"` (`claimedEmail` shown only in secondary unverified hint), disable password setup with explanation when `!profile.hasPassword && !profile.emailVerified`, and add **Linked Social Sign-In Methods** calling `POST /auth/platform/oauth/:provider/link/begin` (`sessionStorage.platform_oauth_link_verifier`), stripping query via `navigate('/console/account', { replace: true })`, and executing `/complete` once via `handledCodeRef` with `linkToken: token`.
- [ ] T026 [US3] Expand `auth-service/src/auth/platform-oauth.service.spec.ts` and `auth-service/test/platform-oauth.e2e-spec.ts` to test `USER`/`ADMIN` collision (`409 ACCOUNT_LINK_REQUIRED`), 5-attempt lockout, `/link/begin` + `linkToken` preserving `ADMIN`, rejecting `app_user` `linkToken` (`401`/`403`) & `linkUserId` mismatch (`401`), Facebook linking never setting `emailVerifiedAt`, Google/register remaining unblocked after synthetic FB user, and two distinct Facebook identities never auto-linking.
- [x] T027 [P] [US3] Write Vitest tests in `auth-service/src/auth/platform-oauth-ui.spec.ts` (zero new dependencies) verifying `platform-oauth-callback.ts` executes `/complete` **exactly once** under StrictMode/re-renders for both `/` login and `/console/account` linking, preserves `platformCallbackActive` through `ACCOUNT_LINK_REQUIRED` while authenticated, and verifies via source checks that `App.tsx`, `AuthScreen.tsx`, and `MyAccountPage.tsx` use `navigate(..., { replace: true })` and never raw `window.history.replaceState`.

**Checkpoint**: User Story 3 is independently functional — `ADMIN` protection, `ACCOUNT_LINK_REQUIRED`, and authenticated `/console/account` linking are verified end-to-end.

---

## Phase 6: User Story 4 — Bảo toàn cô lập ứng dụng khách, hiển thị an toàn ở SDK/Demo và không SSO từ Console (Priority: P2)

**Goal**: Preserve per-app credential isolation and no-Console-SSO invariants, keep `AppUser.email` free of unverified email collisions, and propagate null-safe `email` + explicit `emailVerified` across Console UI, `auth-client`, and `demo-service` with zero `.invalid` leakage.

**Independent Test**: Enable `ACCOUNT_GOOGLE_*`/`ACCOUNT_FACEBOOK_*` and verify new client apps stay disabled and Demo login still requires explicit authentication (no Console SSO); sign into Demo Service with a synthetic Facebook user and verify `AppUser.email` holds `.invalid` internally while SDK `AppUserProfile` and Demo UI display `email: null` / `"No verified email"` + unverified badge (never `.invalid` and never `"Verified"` for unverified email).

- [x] T028 [P] [US4] Update Console components to render null-safe `formatUserIdentifier` (never showing `.invalid` or `'user@example.com'`) and fix ownership matching in `AppListPage.tsx` (`app.userId === user?.id`) across `auth-service/frontend/src/components/features/applications/AppListPage.tsx`, `AppDetailPage.tsx`, `AppUsersSubTab.tsx`, `auth-service/frontend/src/components/layout/Topbar.tsx`, `auth-service/frontend/src/components/features/dashboard/RoleDashboard.tsx`, `auth-service/frontend/src/components/tabs/UsersTab.tsx`, `auth-service/frontend/src/components/features/admin/AdminTenantsPage.tsx`, `auth-service/frontend/src/components/features/my-tenant/TenantMemberView.tsx`, `TenantOwnerView.tsx`, `PendingRequestCard.tsx`, `auth-service/frontend/src/components/modals/AssignRoleModal.tsx`, and `TransferOwnerModal.tsx`.
- [x] T029 [P] [US4] Widen `AppUserProfile` in `auth-client/src/client.ts` (`email: string | null`, `emailVerified?: boolean`, `emailVerifiedAt?: string | null`), update tests in `auth-client/src/client.spec.ts` & `auth-client/src/nest/auth-nest.spec.ts`, build `auth-client`, pack/sync `auth-service/public/sdk/auth-service-client-1.1.0.tgz`, and update `demo-service` SDK dependency.
- [x] T030 [P] [US4] Update `demo-service/src/demo/demo.controller.ts` (`emailVerified`) and `demo-service/public/app.js` (null-safe `email === null` rendering without `.invalid`, separating **Session Authenticated** from **`emailVerified`** status instead of static `"Verified"`), and update/add tests in `demo-service/src/demo/demo.controller.spec.ts` & `demo-service/src/demo/demo-auth.integration.spec.ts`.
- [ ] T031 [US4] Update and add regression tests in `auth-service/src/oauth-providers/oauth-providers.service.spec.ts`, `auth-service/test/login-flow.e2e-spec.ts`, `auth-service/test/shared-identity.e2e-spec.ts`, and `auth-service/test/centralized-identity.e2e-spec.ts` verifying `ACCOUNT_*` never enables per-app providers, `POST /auth/flows/:id/session` returns `403`, `'platform:*'` identities are excluded from `linkedAccounts`, `linkedAccounts[].emailVerified` is accurate, `app_user` tokens fail closed (`401`/`403`) on `/auth/platform/oauth/*`, and client-app synthetic `@oauth.invalid` Facebook users preserve `emailVerifiedAt = null` without blocking Google/password `AppUser` creation.

**Checkpoint**: User Story 4 is complete — client isolation, SDK typing, Demo UI display, and Console UI views are all `.invalid`-safe.

---

## Phase 7: User Story 5 — Tương thích di động, khả năng tiếp cận (Accessibility) và đa ngôn ngữ VI/EN (Priority: P3)

**Goal**: Achieve complete VI/EN bilingual parity across Console, `ClientSignIn`, `MyAccountPage`, and `Demo`, and verify responsive (`320px–375px`) layout and keyboard/ARIA accessibility.

**Independent Test**: Inspect `/`, `/console/account`, `/?signin=<flowId>`, and `http://localhost:3001` at `320px`, `375px`, and `1280px`; navigate using only `Tab`/`Enter`; trigger `role="alert"` errors and switch `EN` ↔ `VI` mid-flow without losing state or overflowing.

- [ ] T032 [P] [US5] Add complete bilingual `en` and `vi` keys for unified auth cards, `ClientSignIn`, `platform_oauth_error` messages, `ACCOUNT_LINK_REQUIRED` (including OAuth-only MVP notice), `MyAccountPage` unverified email / social linking controls, and ARIA labels in `auth-service/frontend/src/i18n/translations.ts`.
- [ ] T033 [P] [US5] Refine responsive (`320px–375px` non-overlapping `.auth-topbar`, zero horizontal overflow, `>= 44px` touch targets, `overflow-wrap: anywhere` for long app names/destinations) and `:focus-visible` accessibility styles in `auth-service/frontend/src/styles/style.css`.
- [ ] T034 [US5] Run `npm --prefix auth-service/frontend run lint` (`oxlint`), `npm --prefix auth-service/frontend run build` (`tsc -b && vite build`), sync `auth-service/frontend/dist/*` to `auth-service/public/`, and verify mobile/keyboard/a11y/i18n across `320px`, `375px`, and `1280px`.

**Checkpoint**: All 5 user stories (`US1`–`US5`) are implemented, built, and synced cleanly.

---

## Phase 8: Polish, Legacy Facebook Read-Only Audit & Evidence-Based Verification

**Purpose**: Perform read-only audit of legacy pre-007 Facebook records (0 destructive migrations / 0 blind downgrades), run full automated test/build gates, and execute `quickstart.md` acceptance reporting with strict `PASS` / `NOT RUN` / `NOT VERIFIED` honesty.

- [ ] T035 [P] Run the **read-only** audit query on the target database (when available) to classify legacy pre-007 Facebook-only `User` rows (`email NOT LIKE '%@oauth.invalid' AND passwordHash IS NULL AND emailVerifiedAt IS NOT NULL` with `FACEBOOK` identity and no `GOOGLE` identity), recording findings in verification notes with **0 destructive migrations** and **0 blind `emailVerifiedAt` downgrades**.
- [ ] T036 Run full automated verification commands from `specs/007-unified-login-platform-oauth/quickstart.md` (`auth-client` test/build, `auth-service/frontend` lint/build, `auth-service` lint/build + Vitest unit tests + dedicated-DB E2E `platform-oauth.e2e-spec.ts`, `login-flow.e2e-spec.ts`, `shared-identity.e2e-spec.ts`, `centralized-identity.e2e-spec.ts`, `demo-service` build + Vitest tests) and confirm every executed suite is `PASS` with zero skipped/relaxed assertions.
- [ ] T037 Execute browser validation scenarios 1–10 in `specs/007-unified-login-platform-oauth/quickstart.md`, recording explicit `PASS` / `NOT RUN` / `NOT VERIFIED` evidence and strictly reporting live Google/Facebook OAuth as `NOT VERIFIED` unless tested end-to-end with real accounts and public callbacks.
- [ ] T038 Verify `git status --short` preserves all existing Feature 006 dirty files untouched, confirm zero real secrets or `.env` values appear in logs/artifacts/commits, and report complete acceptance evidence to the Owner.

---

## Phase 9: Credential ownership correction and live cutover (Owner-confirmed 2026-12-12)

**Goal**: Replace AppSeed-owned credentials currently assigned to Auth Service Console with dedicated Console credentials, without disrupting AppSeed, Demo (if distinct), or Facebook-only Console users. The Owner has already created and supplied the Auth Service Google pair; its values must remain outside these documents.

**Independent Test**: Console and AppSeed use different Google Client IDs and Meta App IDs; Demo is checked separately if distinct; the configured callbacks match each respective flow; enabled logins complete with real accounts; no automatic identity merge or client-app provider mutation occurs. Report untested provider flows as `NOT VERIFIED`.

- [ ] T039 [US2] Perform a read-only, redacted credential ownership and existing-identity inventory for `ACCOUNT_*`, AppSeed's `OAuthProvider` (and Demo's if distinct), and `platform:facebook:<old Meta App ID>`; confirm old AppSeed credentials are independently stored before replacing any `ACCOUNT_*`; record only equality/status/counts and any Facebook-only recovery blocker in `specs/007-unified-login-platform-oauth/verification.md`.
- [x] T040 [P] [US2] Correct credential-source comments in `auth-service/.env.example`, `auth-service/README.md`, and `specs/007-unified-login-platform-oauth/quickstart.md`: `GOOGLE_*`/`FACEBOOK_*` are optional inputs to `prisma/seed.mjs` for the seeded application; `ACCOUNT_*` require dedicated Console credentials; include both broker and Console callbacks without exposing values.
- [ ] T041 [US2] Use the newly created Auth Service Google Web OAuth client supplied by the Owner, register/check the exact Console callback, replace only `ACCOUNT_GOOGLE_*` in the Auth Service secret environment, set `AUTH_PUBLIC_URL`, restart, then verify live Console Google login and identity continuity. Record the result in `specs/007-unified-login-platform-oauth/verification.md`.
- [ ] T042 [US3] Before changing `ACCOUNT_FACEBOOK_*`, use a read-only identity audit plus a user-driven `/console/account` link to establish alternate sign-in for every affected Facebook-only Console account; hold the Meta cutover if any account lacks safe recovery. Record counts and gate result, never personal data, in `specs/007-unified-login-platform-oauth/verification.md`.
- [ ] T043 [US2] Have the Owner create a dedicated Meta app with Facebook Login and the exact Console callback; replace only `ACCOUNT_FACEBOOK_*`, restart, then verify fresh Console login and explicit account linking without rewriting existing `OAuthIdentity` records. Record the result in `specs/007-unified-login-platform-oauth/verification.md`.
- [ ] T044 [US4] Verify AppSeed's `OAuthProvider` values/status are unchanged and enabled login remains app-scoped; verify Demo one-button login still reaches the shared Auth Service screen and its enabled Google/Facebook methods remain app-scoped if Demo is distinct. Run automated isolation regressions and record live-provider `PASS`/`NOT VERIFIED` in `specs/007-unified-login-platform-oauth/verification.md`.

**Checkpoint**: Credential ownership is proven separately from variable names, Console and AppSeed callbacks (plus Demo if distinct) are accepted by the correct providers, and live OAuth is marked `PASS` only after real end-to-end completion.

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: Starts immediately (`T001`–`T003`; `T002` and `T003` run in parallel).
- **Phase 2 (Foundational)**: Depends on `T001` and `T002` — **BLOCKS** all user stories (`US1`–`US5`). Sequential backend chain: `T004` → `T005` → `T006` → `T007`, followed by `T008` [P] and `T009` [P].
- **Phase 3 (`US1` — P1 MVP)**: Depends on `T003` and Phase 2 (`T010`–`T013` parallel → `T014`, `T015` → `T016`).
- **Phase 4 (`US2` — P1)**: Depends on Phase 2 (`T017` → `T018`), `T014` (`T019` → `T020`), then `T021` [P] and `T022`.
- **Phase 5 (`US3` — P1)**: Depends on `T013`, `T018`, `T020` (`T023` → `T024`, `T025` → `T026`, `T027` [P]).
- **Phase 6 (`US4` — P2)**: Depends on `T003`, `T008`, `T015`, `T018` (`T028`, `T029`, `T030` parallel → `T031`).
- **Phase 7 (`US5` — P3)**: Depends on `T014`, `T015`, `T024`, `T025`, `T028` (`T032`, `T033` parallel → `T034`).
- **Phase 8 (Polish & Verification)**: Depends on Phases 3–7 (`T035` [P], `T036` → `T037` → `T038`).
- **Phase 9 (Credential ownership cutover)**: `T039` inventory and `T040` documentation can start now; `T041` Console Google cutover precedes `T042` Facebook-only recovery, which gates `T043` Console Meta cutover; `T044` verifies AppSeed and Demo isolation afterward. Live acceptance in `T037` and final report `T038` must incorporate Phase 9 evidence.

### Within Each User Story

- Shared utilities / helpers / presentational components before container wiring (`T010`–`T013` → `T014`/`T015`; `T017` → `T018` → `T020`).
- Backend services/controllers before E2E tests (`T017`/`T018` → `T022`/`T026`).
- Core SDK changes (`T029`) before Demo UI validation (`T030` integration verification).

---

## Parallel Opportunities

### Parallel Example: Phase 3 (`US1`)

```powershell
# Launch extracted presentational components in parallel:
# T010: auth-service/frontend/src/components/auth/ProviderIcon.tsx
# T011: auth-service/frontend/src/components/auth/AuthCardLayout.tsx
# T012: auth-service/frontend/src/components/auth/CredentialsForm.tsx + SocialProviderSection.tsx
# T013: auth-service/frontend/src/components/auth/AccountLinkProofPanel.tsx
```

### Parallel Example: Phase 6 (`US4`)

```powershell
# Launch independent downstream null-safe updates in parallel:
# T028: auth-service/frontend Console views (formatUserIdentifier + AppListPage userId check)
# T029: auth-client AppUserProfile widening + tarball build
# T030: demo-service public/app.js + demo.controller.ts null-safe email & emailVerified UI
```

---

## Implementation Strategy

### MVP First (User Story 1 + Foundational)

1. Complete Phase 1 (`T001`–`T003`) + Phase 2 (`T004`–`T009`) to establish the synthetic `.invalid` identity model, Google upstream PKCE, and safe public projections.
2. Complete Phase 3 (`US1`: `T010`–`T016`) and validate unified login card parity + strict non-SSO isolation.
3. Add Phase 4 (`US2`: `T017`–`T022`) and Phase 5 (`US3`: `T023`–`T027`) for Console Google/Facebook OAuth, `ADMIN` protection, and reachable `/console/account` linking.
4. Finish Phase 6 (`US4`: `T028`–`T031`), Phase 7 (`US5`: `T032`–`T034`), and Phase 8 (`T035`–`T038`) for full downstream SDK/Demo/i18n/mobile polish and acceptance verification.
5. Execute Phase 9 (`T039`–`T044`) to replace AppSeed-owned Console credentials with dedicated provider clients; feed its live evidence into `T037`/`T038` before acceptance.

---

## Requirement & Success Criteria Coverage Summary

| Requirement / SC | Mapped Tasks |
|---|---|
| `FR-001`, `FR-002` (Unified card UI & context separation) | `T010`–`T016`, `T020` |
| `FR-003`, `FR-004` (`ACCOUNT_*` isolation & fail-closed hide) | `T001`, `T017`, `T018`, `T020`, `T021` |
| `FR-005` (Dual PKCE incl. Google `code_verifier`, state, zero JWT in URL) | `T004`, `T005`, `T017`, `T018`, `T020`, `T021`, `T022` |
| `FR-006`, `FR-007` (`Role.USER`, `.invalid` synthetic FB, `emailVerifiedAt = null`, no `ADMIN`) | `T002`, `T005`, `T007`, `T009`, `T017`, `T021`, `T022` |
| `FR-008`, `FR-009`, `FR-010`, `FR-011`, `FR-012` (`ACCOUNT_LINK_REQUIRED`, `ADMIN`, 5-try cap, unblocked Google) | `T007`, `T009`, `T013`, `T017`, `T024`, `T025`, `T026` |
| `FR-013`, `FR-014` (`providerScope` separation, cancel/error/unverified Google handling) | `T005`, `T007`, `T017`, `T018`, `T020`, `T021`, `T031` |
| `FR-015` (No Console SSO, client FB synthetic `.invalid` + `AppUser.email` alignment) | `T005`, `T007`, `T015`, `T016`, `T031` |
| `FR-016`, `FR-017` (Mobile 320px+, keyboard/ARIA a11y, full VI/EN, minimal topbar) | `T011`, `T012`, `T015`, `T032`, `T033`, `T034`, `T037` |
| `FR-018`, `FR-019` (8 models fixed, 0 migrations, block `.invalid` register & `setPassword` 401) | `T001`, `T002`, `T006`, `T007`, `T009`, `T022`, `T025` |
| `FR-020` (`App.tsx` callback latch, `navigate(..., { replace: true })`, `handledCodeRef` once, `/link/begin`) | `T018`, `T020`, `T023`, `T025`, `T026`, `T027` |
| `FR-021` (Public nullable `email`, `emailVerified`, zero `.invalid` across Console/JWT/SDK/Demo) | `T002`, `T003`, `T006`, `T008`, `T009`, `T019`, `T028`–`T030`, `T036` |
| `FR-022` (No destructive migration/blind downgrade; legacy FB read-only audit) | `T001`, `T035`, `T038` |
| `SC-001` (Unified card parity & zero Console SSO) | `T010`–`T016`, `T031`, `T037` |
| `SC-002` (Platform Google/FB PKCE, zero JWT in URL, absent `ACCOUNT_*` behavior) | `T017`–`T022`, `T036`, `T037` |
| `SC-003` (Cancel/error/unverified-Google/state/replay rejection with zero session) | `T005`, `T017`, `T018`, `T020`, `T021`, `T037` |
| `SC-004` (`ACCOUNT_LINK_REQUIRED` on real users, unblocked Google/register, zero new `ADMIN`) | `T007`, `T009`, `T022`, `T024`, `T026`, `T037` |
| `SC-005` (New apps stay disabled, `app_user` rejected on platform endpoints) | `T018`, `T026`, `T031`, `T037` |
| `SC-006` (320px–1440px mobile, keyboard/ARIA accessibility, full VI/EN i18n) | `T011`, `T012`, `T015`, `T032`–`T034`, `T037` |
| `SC-007` (Strict `PASS` / `NOT RUN` / `NOT VERIFIED` live OAuth honesty) | `T021`, `T022`, `T036`, `T037`, `T038` |
| `SC-008` (`@oauth.invalid`, `emailVerifiedAt = null`, zero leakage, blocked `setPassword`, once callback) | `T002`, `T006`–`T009`, `T021`–`T023`, `T025`–`T030`, `T036`, `T037` |
| `2026-12-12 credential ownership clarification` (Console-owned Google/Meta credentials, safe Meta cutover, AppSeed and Demo unchanged) | `T039`–`T044`, `T037`, `T038` |
