# Research: Unified Login UI & Platform Google/Facebook Sign-In

**Feature ID**: `007-unified-login-platform-oauth`  
**Checked**: 2026-12-11 (Updated for Owner's synthetic private `.invalid` `User.email` Facebook decision)  
**Purpose**: Phase 0 research consolidating primary official OAuth/OIDC/Meta Graph API sources, concrete repository downstream impact analysis, legacy Facebook audit guidance, and architectural tradeoffs before Phase 1 design. Zero real secrets or `.env` values are recorded here.

---

## 1. Primary Official Standards & Provider Sources Reviewed (2026-12-11)

### 1.1. IETF RFC 9700 (BCP 240 — OAuth 2.0 Security Best Current Practice)
- **PKCE Mandatory for All Clients**: RFC 9700 mandates Authorization Code Flow with PKCE (`S256`) for all client types and deprecates Implicit Grant and ROPC.
- **No Tokens in Front-Channel URLs**: Access tokens/JWTs MUST NEVER be returned in redirect query strings or URL fragments; front-channel redirects may only carry short-lived, single-use authorization codes.
- **CSRF Protection & Strict Redirect Matching**: Mitigate CSRF via `state`/PKCE bound to browser session; exact `redirect_uri` matching without wildcards.

### 1.2. IETF RFC 7636 (Proof Key for Code Exchange — PKCE)
- **`code_verifier`**: 43–128 chars `[A-Z]`, `[a-z]`, `[0-9]`, `-`, `.`, `_`, `~`; **`code_challenge` (`S256`)**: 43-char base64url `SHA256(code_verifier)`.
- **Mandatory Two-Step Binding**: Sending `code_challenge` + `code_challenge_method=S256` to Google's auth endpoint fails (`400 invalid_grant`) unless `code_verifier` is sent in `POST https://oauth2.googleapis.com/token`.

### 1.3. OpenID Connect Core 1.0 (§2 & §5.1 — Subject & Email Verification)
- **Immutable Identity Key `(iss, sub)`**: `sub` is the immutable identifier; `email` is mutable and MUST NOT serve as primary identity key.
- **Mandatory `email_verified` Check & Anti-Account Takeover**: Never auto-link accounts across unverified emails; require explicit ownership proof before linking.

### 1.4. Google Identity — OAuth 2.0 for Web Server Applications
- Endpoints: `https://accounts.google.com/o/oauth2/v2/auth`, `https://oauth2.googleapis.com/token`, `https://www.googleapis.com/oauth2/v3/userinfo`.
- Supports `scope=openid email profile`, `prompt=select_account`, `state`, and `code_challenge` + `code_challenge_method=S256` (with `code_verifier` at token exchange). Returns immutable `sub` and boolean `email_verified`.

### 1.5. Meta / Facebook Login & Graph API User Reference
- **Primary Official Reference**: Meta Graph API User Node (`https://developers.facebook.com/docs/graph-api/reference/user`) and Manually Build a Login Flow (`https://developers.facebook.com/docs/facebook-login/guides/advanced/manual-flow`).
- **CRITICAL SECURITY FINDING — Meta `/me` `email` Is NOT `email_verified`**:
  - Meta Graph API `/me?fields=id,name,email,picture.type(large)` returns `email` if granted, **with NO `email_verified` boolean field**.
  - The legacy/deprecated `verified` field on the Meta User object indicated Facebook account authenticity verification, **NOT** email ownership verification.
  - Therefore, treating Facebook `/me` `email` as verified (`isEmailVerified = true`) is security-invalid: Facebook profiles MUST be treated as `isEmailVerified = false` (claimed email only).
- **App-Scoped User ID (ASID)**: Meta returns a distinct `id` (ASID) **per Meta App ID**, so Facebook `providerScope` MUST include the Meta App ID.

### 1.6. RFC 2606 (Reserved Top Level DNS Names) — `.invalid` Synthetic Namespace
- **RFC 2606 §2** permanently reserves `.invalid` for internal/non-routable placeholder identifiers that can never conflict with real internet email domains.
- Using a deterministic synthetic address `fb.<sha256(providerScope + ':' + providerUserId).slice(0, 32)>@oauth.invalid` satisfies Prisma's `User.email String @unique` (`NOT NULL`) constraint with **zero migrations** while guaranteeing:
  - No collision with any real user's email address (`POST /auth/register` rejects `@oauth.invalid`).
  - Zero email-squatting DoS against future Google-verified or email/password users.
  - Zero leakage of raw `providerScope` or Facebook ASID inside `User.email` or `AppUser.email`.

### 1.7. WCAG 2.1 AA & Mobile Auth UI Best Practices
- `>= 44px` touch targets, non-overlapping topbar on `320px–375px`, safe line wrapping, `:focus-visible`, `role="alert"`, `aria-busy`, accessible password visibility toggle.

---

## 2. Current Repository Baseline & Downstream Impact Analysis

1. **Bug & Impact Chain from `oauth.service.ts:362` (`isEmailVerified: true` for Facebook)**:
   - `auth-service/src/auth/oauth.service.ts:362` hardcodes `isEmailVerified: true` for Facebook, and lines `351-355` reject Facebook logins lacking `data.email`.
   - `shared-identity.service.ts:65` (`if (!context.profile.isEmailVerified) throw ...`) and lines `104-106,123-128` write `emailVerifiedAt: new Date()` and store the claimed email directly in `User.email`.
   - `auth.service.ts:110` (`setPassword()`) already enforces `else if (!user.emailVerifiedAt) throw UnauthorizedException(...)` — blocking password setup once `emailVerifiedAt` remains `null`.

2. **Downstream Surfaces Impacted by Synthetic `User.email` (`fb.<hash>@oauth.invalid`)**:
   - **`User` & `POST /auth/register` (`auth.service.ts:26-49`)**: Must reject user-supplied emails ending in `.invalid` (`400 Bad Request`) so real signups can never collide with or spoof the internal `.invalid` namespace.
   - **`AppUser` Uniqueness (`shared-identity.service.ts:30-32,135-147`)**: `AppUser` has `@@unique([applicationId, email])` and `@@unique([applicationId, userId])`. Keeping `AppUser.email = user.email` (`fb.<hash>@oauth.invalid` for synthetic Facebook users) prevents a synthetic Facebook user from blocking a Google-verified or password user with the same claimed email inside the same client app.
   - **JWTs & `JwtStrategy` (`auth.service.ts:82-87`, `oauth-grants.service.ts:51-60`, `jwt.strategy.ts:47-53,108-116`)**: Currently sign and return `email: user.email`. If not projected safely, `fb.<hash>@oauth.invalid` would leak into JWT `email` claims and `req.user.email`. Both JWT signing and `JwtStrategy.validate()` must project `email: toPublicUserEmail(user.email)` (`null` when synthetic) plus `emailVerified: Boolean(user.emailVerifiedAt)`.
   - **Platform & App Public Profile APIs**:
     - `GET /users/me` (`users.controller.ts:42-51`, `users.service.ts:59-124`)
     - `GET /users/verify-app-user` (`users.controller.ts:54-90`)
     - `POST /auth/oauth/exchange` (`oauth-grants.service.ts:62`)
     - `POST /auth/platform/oauth/complete`
     - `GET /auth/account` (`account.controller.ts:23-35`)
     - `GET /users` (`users.controller.ts:97-101`), `GET /users/:id` (`users.controller.ts:109-118`)
     - `GET /applications/:id/users` (`applications.service.ts:214-226`)
     - `TenantsService` (`tenants.service.ts:107,303,377,410` — member/owner projections and audit reason strings `Duyệt gia nhập cho ...`)
     All of these MUST project `email: null` + `emailVerified: false` when `isSyntheticEmail(user.email)` — NEVER exposing `.invalid` and NEVER placing Facebook's unverified `OAuthIdentity.email` into `email`! Only `GET /auth/account` (and optionally `GET /users/me`) may include a clearly separated, explicitly unverified `claimedEmail: string | null` hint.
   - **`UsersService.findById` `linkedAccounts` (`users.service.ts:87-91`)**: Must include `emailVerified: identity.provider === 'GOOGLE'` so client apps never mistake `linkedAccounts[].email` from Facebook for a verified email.
   - **Console Frontend (`auth-service/frontend/src/`)**:
     - `MyAccountPage.tsx` (`164, 228, 300`), `Topbar.tsx:128`, `RoleDashboard.tsx:141,145`, `AuthContext.tsx:109`, `UsersTab.tsx:59,72-76,104,131-133`, `AppUsersSubTab.tsx:38,67-68,208,270-271`, `AdminTenantsPage.tsx:85,146,149`, `AppDetailPage.tsx:171`, `TenantMemberView.tsx`, `TenantOwnerView.tsx`, `PendingRequestCard.tsx`, `AssignRoleModal.tsx`, `TransferOwnerModal.tsx`: all currently expect `user.email` to be a displayable string (e.g., `RoleDashboard.tsx:145` falls back to `'user@example.com'`, and `AppListPage.tsx:49-54,360` matches app ownership via `user?.email`). Must use null-safe `formatUserIdentifier(user, lang)` and fix `AppListPage.tsx` to match by `app.userId === user?.id`!
   - **Client SDK (`auth-client/src/client.ts:49-63`) & Demo Service (`demo-service/public/app.js:221-281,467`, `demo.controller.ts:88`)**:
     - `AppUserProfile.email` in `auth-client/src/client.ts` is currently typed `email: string`; must be widened to `email: string | null` with additive `emailVerified?: boolean`, `emailVerifiedAt?: string | null` (backward-compatible for all non-synthetic users).
     - `demo-service/public/app.js:221-223` currently renders `state.user.email || 'N/A'` and `profile.verified: 'Verified' / 'Đã Xác Thực'` (lines 56, 110) as a static label; it must handle `email === null` gracefully (`"Chưa xác minh email"` / `"No verified email"`) and display explicit `emailVerified` status separately from session authentication so unverified Facebook email is never shown as verified.
   - **Frontend Routing Blocker (`App.tsx:197-206`) & Test Coupling (`login-flow.service.spec.ts:421-453`)**:
     - `App.tsx` redirects `/` to `/console/dashboard` when `isAuthenticated`, which would drop `?platform_oauth_code`; resolved in `T8`.
     - `login-flow.service.spec.ts:421-453` runs `readFileSync` substring checks on `ClientSignIn.tsx`; must be updated across shared components without weakening any invariant.

---

## 3. Key Architectural Decisions & Tradeoffs

### T1. Dedicated Platform OAuth Endpoints vs Reusing `/auth/oauth/:provider/callback`
- **Decision**: Introduce dedicated backend routes `/auth/platform/oauth/*` (`providers`, `:provider/begin`, `:provider/link/begin`, `start`, `:provider/callback`, `complete`) with path-scoped cookie `platform_oauth_state` (`Path=/auth/platform/oauth`).
- **Rationale**: Separates Google/Meta Authorized Redirect URIs from per-app broker callbacks and avoids cookie/state collisions across concurrent Console and client-app tabs.

### T2. `providerScope` Separation (`platform:google` & `platform:facebook:<ACCOUNT_FACEBOOK_CLIENT_ID>`)
- **Decision**: Settled technical choice — Console Google uses `'platform:google'`; Console Facebook uses `'platform:facebook:' + ACCOUNT_FACEBOOK_CLIENT_ID`.
- **Rationale**: Isolates Console/ADMIN authentication from client-app OAuth identities, binds Facebook ASIDs to the Meta App ID, and excludes `'platform:*'` from client-app `linkedAccounts` (`UsersService.findById`).

### T3. Dual-Layer PKCE (Browser-to-Auth + Auth-to-Google `code_verifier`) & One-Time `platform_oauth_code`
- **Decision**: Browser uses `browserVerifier` (`sessionStorage`) + `S256` `browserChallenge` for `platform_oauth_code`; for Google, backend generates `upstreamCodeVerifier` stored server-side in `pendingStates[nonce]` (never in state JWT or cookie), sends `code_challenge` + `S256` to Google auth, and sends **`code_verifier: upstreamCodeVerifier`** in `POST https://oauth2.googleapis.com/token`. Zero JWTs in URLs.

### T4. Shared Presentational Components + Separated Containers vs Merged Component
- **Decision**: Extract `AuthCardLayout`, `CredentialsForm`, `SocialProviderSection`, `AccountLinkProofPanel`, `ProviderIcon`, composed separately by `AuthScreen.tsx` and `ClientSignIn.tsx`.

### T5. `ADMIN` Social Login & Role Integrity Policy
- **Decision**: First-time OAuth user creation ALWAYS hardcodes `Role.USER`. Existing `ADMIN` accounts NEVER accept unverified email-matched social login; require `ACCOUNT_LINK_REQUIRED` password proof or `/console/account` `link/begin` + `linkToken` (`type === 'platform'`).

### T6. OAuth-Only Existing Account Collision — MVP Limitation & Safe Recovery
- **Decision**: When email matches an existing real `User` with `passwordHash === null` and no active `platform` `linkToken`, return `409 ACCOUNT_LINK_REQUIRED` (anti-enumeration), never auto-link, and guide user to sign in with their original OAuth method.

### T7. Owner's Synthetic Private `.invalid` `User.email` Design for Facebook (Console & Client Apps)
- **Decision**: Implement the Owner's chosen low-friction design across **both** Platform Console Facebook (`resolvePlatformUser`) and Client-App Facebook (`resolve`):
  - **First-time Facebook OAuth** (when no `(FACEBOOK, providerScope, providerUserId)` exists and no real `User` matches `claimedEmail`):
    1. Generate deterministic internal synthetic `User.email`:
       `fb.<sha256_hex(providerScope + ':' + providerUserId).slice(0, 32)>@oauth.invalid`.
    2. Create `User` with `email = syntheticEmail`, `role = Role.USER`, `passwordHash = null`, **`emailVerifiedAt = null`**, `tenantId = null`.
    3. Create `OAuthIdentity` with `email = claimedEmail || null` (keeping Facebook's claimed email solely in `OAuthIdentity.email`; works seamlessly even if Facebook returns no email).
    4. Require zero extra user-facing login steps.
  - **Existing real `User` collision**: Lookup real `User` by normalized `claimedEmail` excluding internal synthetic `@oauth.invalid` addresses (`NOT LIKE '%@oauth.invalid'`, preserving `@test.invalid`/`@identity.invalid` test fixtures). If a real `User` exists, return `409 ACCOUNT_LINK_REQUIRED` — never auto-link and never create a duplicate synthetic user.
  - **Unblocked Google / Email-Password Signup**: Subsequent Google (`email_verified = true`) or `POST /auth/register` with `claimedEmail` finds zero collision in `User.email` and succeeds cleanly without squatting DoS.
  - **Downstream Protection**: Public APIs, JWTs, Console UI, `auth-client`, and `demo-service` serialize synthetic users as `email: null` + `emailVerified: false` (never `.invalid`, never promoting unverified `claimedEmail` into `email`), while blocking `POST /auth/account/password` (`401` when `emailVerifiedAt === null`).
- **Alternatives Considered**:
  - *Storing unverified Facebook `claimedEmail` directly in `User.email`*: Rejected — creates a `User.email @unique` squatting DoS blocking legitimate Google/password owners.
  - *Blocking first-time Facebook login unless email is verified via OTP*: Rejected by Owner — adds login friction.

### T8. Frontend Routing Fix (`App.tsx`), Router-Aware Callback Transition & Topbar Parity
- **Decision**:
  1. `AuthScreen` and `MyAccountPage` use React Router `navigate(..., { replace: true })` (never raw `window.history.replaceState` on Console routes) + `handledCodeRef` (`useRef`) guaranteeing **exactly-once** `POST /auth/platform/oauth/complete`.
  2. `App.tsx` latches `platformCallbackActive = true` when `?platform_oauth_code` or `?platform_oauth_error` appears on `path="/"` after `initializing`, calling `onCallbackFinished()` → `navigate('/console/dashboard', { replace: true })`.
  3. `MyAccountPage` provides `/console/account` social linking via `POST /auth/platform/oauth/:provider/link/begin` (`@Auth()`).
  4. Topbar parity settled: both `AuthScreen` and `ClientSignIn` show only `LanguageSwitcher` while API is online; `AuthScreen` shows `StatusPill` only when API is offline/degraded.

---

## 4. Existing Facebook Records — Non-Destructive Audit & Remediation

- **Strict Rule**: **Zero destructive migrations and zero blind `emailVerifiedAt` downgrades or blind `User.email` rewrites** on existing database rows. Legacy users who previously signed in via Facebook (when `oauth.service.ts:362` marked `isEmailVerified: true`) may already have a real `User.email`, `emailVerifiedAt != null`, or `passwordHash != null`.
- **Read-Only Audit Classification** (run by System Admin / DB operator if desired, zero writes):
  - Identify legacy Facebook-only accounts lacking password or Google verification:
    `User` rows where `email NOT LIKE '%@oauth.invalid'` AND `passwordHash IS NULL` AND `emailVerifiedAt IS NOT NULL` AND `EXISTS (OAuthIdentity WHERE userId = User.id AND provider = 'FACEBOOK')` AND `NOT EXISTS (OAuthIdentity WHERE userId = User.id AND provider = 'GOOGLE')`.
  - **Category A (Default — Grandfathered)**: Accounts where `User.email` matches `OAuthIdentity.email` and no conflicting real signup/claim exists. Keep intact (`grandfathering`) so existing sessions, apps, and tenant memberships continue working without disruption.
  - **Category B (Exception — Remediation Only with Owner Approval)**: Accounts with an explicit collision report or suspected unverified claim. Remediate case-by-case via targeted admin action / verified email proof, never via bulk automated downgrade.

---

## 5. Unresolved Tradeoffs (Documented Transparently)

1. **Nullable `email: string | null` on Public Profiles & `AppUserProfile` for Synthetic Facebook Users**: Existing non-synthetic users continue receiving `email: string` with 100% backward compatibility, while first-time Facebook users post-007 have `email: null` and `emailVerified: false`; client integrations reading `AppUserProfile` must be null-safe on `email`.
2. **Facebook-First Users Blocked from Setting Password (`401`) or Email-Based Recovery**: Because `emailVerifiedAt` remains `null`, Facebook-first synthetic users cannot use `POST /auth/account/password` or email-based linking until a future separate verified-email-binding (e.g., email OTP) feature is introduced.
3. **Linking Google onto a Synthetic Facebook User Keeps `User.email` Immutable in 007 MVP**: Linking Google via `/console/account` attaches `OAuthIdentity(GOOGLE, 'platform:google', sub)` so the user can sign in with Google, while `User.email` remains the synthetic `.invalid` address during 007 MVP to avoid side effects on `AppUser.email` unique keys and active tokens.
4. **Separate Accounts if Same Person Uses Facebook First, Then Google Later**: Because auto-merging is strictly prohibited and Facebook does not occupy `User.email`, a person who first creates a synthetic Facebook account and later signs in independently via Google (`email_verified = true`) receives two distinct `User` accounts unless they explicitly link via `/console/account`.
5. **Grandfathered Legacy Facebook Records**: Pre-007 Facebook records retain their historical `User.email` and `emailVerifiedAt` unless explicitly audited and remediated by Owner decision.
