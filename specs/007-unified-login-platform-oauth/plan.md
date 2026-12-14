# Implementation Plan: Giao diện đăng nhập thống nhất và đăng nhập Google/Facebook cho Auth Service Console

**Branch**: `main` (Feature ID: `007-unified-login-platform-oauth`) | **Date**: 2026-12-11 (Updated for Owner's synthetic private `.invalid` `User.email` Facebook decision) | **Spec**: [spec.md](spec.md)

## Summary

Thống nhất giao diện đăng nhập giữa Auth Service Console (`AuthScreen`) và trang đăng nhập ứng dụng khách (`ClientSignIn`) bằng bộ thành phần trình bày dùng chung lấy cảm hứng từ `ClientSignIn` (bổ sung song ngữ VI/EN, hiện/ẩn mật khẩu, tối ưu di động & accessibility, thanh trên cùng tối giản chỉ hiện chỉ báo API khi ngoại tuyến/suy giảm), đồng thời giữ tách biệt tuyệt đối hai container và kết quả phiên. Bổ sung luồng đăng nhập và liên kết Google/Facebook cho Auth Service Console qua `/auth/platform/oauth/*` dùng riêng `ACCOUNT_GOOGLE_*` / `ACCOUNT_FACEBOOK_*`, PKCE hai lớp (bao gồm gửi `code_verifier` tới `https://oauth2.googleapis.com/token`), tách `providerScope` (`'platform:google'` và `'platform:facebook:' + ACCOUNT_FACEBOOK_CLIENT_ID`), sửa định tuyến `App.tsx` + mở `/console/account` linking chạy đúng một lần. Áp dụng quyết định của Owner cho đăng nhập Facebook lần đầu ở cả Console và app khách: tạo `User` vai trò `USER` với email nội bộ tổng hợp tất định `fb.<sha256_32>@oauth.invalid`, `emailVerifiedAt = null`, lưu email khai báo chỉ trong `OAuthIdentity.email`, không thêm bước phụ lúc đăng nhập, không làm tắc tài khoản Google thật cùng email, chặn đặt mật khẩu khi `emailVerifiedAt = null`, tuyệt đối không lộ `.invalid` hay đánh dấu nhầm email tự khai báo ở API/JWT/Console UI/`auth-client`/`demo-service`, và không migration phá hủy hay hạ cấp mù dữ liệu Facebook cũ.

## Technical Context

**Language/Version**: Node.js v18+, TypeScript, ESM/NodeNext (bắt buộc đuôi `.js` trong import backend `auth-service`).  
**Primary Dependencies**: NestJS v12+, `@nestjs/jwt`, `axios`, `bcrypt`, `class-validator` ở backend; React 18, TypeScript, Vite, `react-router-dom` ở `auth-service/frontend` (build sang `auth-service/public/`); cập nhật tương thích tối thiểu trên `auth-client` (build + đồng bộ tarball SDK nếu đổi `AppUserProfile`) và `demo-service/public/app.js`.  
**Storage**: PostgreSQL + Prisma 7 (`@prisma/client@7.10.1`, `prisma7.config.ts`) giữ nguyên cố định 8 model hiện có (0 migration); trạng thái ngắn hạn của OAuth nền tảng lưu in-memory trong tiến trình đơn có giới hạn dung lượng và TTL.  
**Testing**: Vitest trong `auth-service`, `auth-client`, và `demo-service` (cùng E2E `auth-service/test/*.e2e-spec.ts` dùng DB E2E riêng), Vite build cho frontend, NestJS lint & build cho backend.  
**Target Platform**: Trình duyệt desktop và mobile (`320px+`), backend Node.js/NestJS.  
**Project Type**: Identity Provider (`auth-service`), SDK client (`auth-client`) và Demo app (`demo-service` — chỉ chỉnh hiển thị hồ sơ an toàn, không thêm DB User hay logic thương mại).  
**Performance Goals**: `GET /auth/platform/oauth/providers` dưới 50ms ở local (đọc env, không query DB); không tăng độ trễ luồng email/mật khẩu.  
**Constraints**: Không thay đổi 8 model dữ liệu, không migration phá hủy hay hạ cấp mù bản ghi cũ, không lưu `AppToken`/secret trong client bundle hay tài liệu, không truyền JWT qua URL, không lộ `.invalid` ra API/JWT/UI, không tự gộp email trùng, không Console SSO cho ứng dụng khách.  
**Scale/Scope**: Module `auth` + `users` + `applications` + `tenants` (chỉ projection/masking email công khai và format audit log), `frontend/` Console, plus cập nhật kiểu `AppUserProfile` (`auth-client`) và hiển thị hồ sơ an toàn (`demo-service`).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Nguyên tắc Hiến pháp v2.0 | Đánh giá Pre-Design | Đánh giá Post-Design | Bằng chứng thiết kế |
|---|---|---|---|
| **I. Centralized Identity & Multi-tenant v2.0 Invariants** | **PASS** | **PASS** | Giữ đúng 8 model (`User`, `Tenant`, `TenantJoinRequest`, `TenantAuditLog`, `Application`, `AppUser`, `OAuthIdentity`, `OAuthProvider`); 0 migration; `User.tenantId` nullable cho user OAuth mới; email tổng hợp `.invalid` dùng chính cột `User.email` hiện có; không thêm bảng hay quan hệ tenant/app mới. |
| **II. Independent Four-Tier Authorization** | **PASS** | **PASS** | `User.role` luôn lấy từ DB; OAuth mới luôn gán `Role.USER`; `ADMIN` hiện hữu chỉ dùng social login sau khi liên kết qua mật khẩu hoặc `/link/begin` (`PlatformAuthGuard`) + `linkToken` `type === 'platform'`; chặn `app_user` token ở cả `PlatformAuthGuard` và `/complete`; `AppListPage` kiểm tra sở hữu bằng `app.userId === user.id`. |
| **III. OAuth 2.0 PKCE, Token Security & Anti-Account Takeover** | **PASS** | **PASS** | Browser PKCE (`S256`), Google upstream PKCE (`code_challenge` + `code_verifier` tại token endpoint), signed state JWT + cookie `platform_oauth_state` + `nonce` 1 lần, `platform_oauth_code` 1 lần, 0 token trong URL, Facebook `isEmailVerified = false` / `emailVerifiedAt = null` + `.invalid` không chiếm chỗ `User.email`, `ACCOUNT_LINK_REQUIRED` cho mọi `User` thật trùng email kể cả `ADMIN`. |
| **IV. Service-to-Service Trust & App-Scoped Token Isolation** | **PASS** | **PASS** | Tách `ACCOUNT_GOOGLE_*`/`ACCOUNT_FACEBOOK_*` khỏi `OAuthProvider` từng app; tách `providerScope` (`platform:google`, `platform:facebook:<clientId>`); giữ `X-App-Id`/`X-App-Token`, `app_user` isolation, `AppUser.email` giữ `.invalid` (không chiếm chỗ email thật trong app), không Console SSO ở `ClientSignIn`. |
| **V. Zero Destructive Migrations & Evidence-Based Verification** | **PASS** | **PASS** | 0 migration, 0 hạ cấp mù dữ liệu Facebook cũ (chỉ audit chỉ đọc); kế hoạch unit/E2E tests và build đầy đủ cho `auth-service`, `auth-client`, `demo-service`; phân biệt `PASS`, `NOT RUN`, `NOT VERIFIED`. |

## Phase 0 & Phase 1 Design Overview

### 1. Backend Design (`auth-service/src/`)

- **`auth/synthetic-email.ts`** *(NEW)*:
  - `buildSyntheticFacebookEmail(providerScope, providerUserId)` → `fb.${sha256("${providerScope}:${providerUserId}").slice(0, 32)}@oauth.invalid`.
  - `isSyntheticEmail(email)` → `/^fb\.[a-f0-9]{32}@oauth\.invalid$/i.test(email.trim())` (giữ nguyên tương thích cho `@test.invalid` / `@identity.invalid` trong E2E suite hiện tại).
  - `toPublicUserEmail(email)` → `isSyntheticEmail(email) ? null : email`.
- **`auth/oauth-public-url.ts` & `auth/oauth.service.ts`**:
  - Thêm `getPlatformOAuthCallbackUrl(provider)`.
  - `exchangeCodeForProfile(..., codeVerifier?: string)`: gửi `code_verifier` cho Google khi có `codeVerifier`; sửa Facebook từ `isEmailVerified: true` thành **`isEmailVerified: false`** và cho phép `email` tùy chọn (`data.email ? data.email.toLowerCase().trim() : ''`, vì `OAuthIdentity.email` là nullable và `User.email` dùng `.invalid`).
  - `handleCallback()`: chỉ bắt buộc `profile.isEmailVerified === true` với Google; giữ `isEmailVerified: false` với Facebook.
  - Tái dùng `buildProviderAuthorizationUrl()` kèm `code_challenge` + `code_challenge_method=S256` cho Google.
- **`auth/auth.service.ts`**:
  - `register()`: từ chối `400 Bad Request` nếu email thuộc `@oauth.invalid` (`/@oauth\.invalid$/i`).
  - `issuePlatformSession(safeUser)`: dự phóng `email: toPublicUserEmail(safeUser.email)`, `emailVerified: Boolean(safeUser.emailVerifiedAt)`, ký JWT `{ sub: safeUser.id, email: toPublicUserEmail(safeUser.email), emailVerified: Boolean(safeUser.emailVerifiedAt), role: safeUser.role, type: 'platform' }`.
  - Giữ `setPassword()` kiểm tra `!user.emailVerifiedAt` → chặn đặt mật khẩu `401` cho tài khoản Facebook tổng hợp.
- **`auth/shared-identity.service.ts`**:
  - Áp dụng đồng bộ quy tắc mới cho **cả `resolve()` (client app) và `resolvePlatformUser()` (Console)**:
    - Nếu là Google: bắt buộc `isEmailVerified === true`.
    - Nếu là Facebook: `isEmailVerified === false`.
    - Tìm `OAuthIdentity` theo `(provider, providerScope, providerUserId)`: nếu thấy → cập nhật `identity.email` (giữ `claimedEmail || null` với Facebook) và trả `User` mà **không đổi `emailVerifiedAt`** đối với Facebook.
    - Nếu chưa thấy `OAuthIdentity`:
      - Nếu có `claimedEmail`: tìm `User` **thật** (`email: { equals: claimedEmail, mode: 'insensitive' }` và `NOT: { email: { endsWith: '@oauth.invalid' } }`, `take: 2`). Nếu thấy `User` thật và `provenUserId !== user.id` → ném `409 ACCOUNT_LINK_REQUIRED` (yêu cầu `password` hoặc `linkToken`); liên kết thành công giữ nguyên `User.email` thật và **không** nâng `emailVerifiedAt` nếu provider là Facebook.
      - Nếu không có `User` thật trùng (kể cả khi trước đó có Facebook khác cùng `claimedEmail` đã dùng `.invalid`): tạo mới `User` với `role: Role.USER`, `passwordHash: null`, `tenantId: null`:
        - Google → `email = claimedEmail`, `emailVerifiedAt = new Date()`.
        - Facebook → `email = buildSyntheticFacebookEmail(providerScope, profile.providerUserId)`, `emailVerifiedAt = null`, `OAuthIdentity.email = claimedEmail || null`.
    - Client app `resolve()` tạo/cập nhật `AppUser` với `email: user.email` (tổng hợp `.invalid` nếu user tổng hợp, tránh va chạm `@@unique([applicationId, email])` với user thật), nhưng giá trị trả về ra API/JWT đi qua `toPublicUserEmail(user.email)` → `email: null`, `emailVerified: false`.
    - `resolvePlatformUser()` không bao giờ đọc `Application` hay tạo `AppUser`, chỉ chấp nhận `linkToken` `type === 'platform'`.
- **`auth/platform-oauth.service.ts` & `auth/platform-oauth.controller.ts`** *(NEW, đăng ký trong `AuthModule`)*:
  - Đọc riêng `ACCOUNT_GOOGLE_*` / `ACCOUNT_FACEBOOK_*` qua `hasOAuthCredentials()`, tính `providerScope` (`'platform:google'` / `'platform:facebook:' + clientId`), quản lý `tickets` (`intent: 'login' | 'link'`, `linkUserId?`), `pendingStates` (`upstreamCodeVerifier` server-only cho Google), `pendingCodes` (60s/300s, max 5 lần thử, cờ `busy`), và 6 endpoint `/auth/platform/oauth/*`.
- **Downstream Public Projection & Audit Masking**:
  - `auth/account.controller.ts`: `GET /auth/account` trả `{ id, email: toPublicUserEmail(found.email), claimedEmail, name, hasPassword, emailVerified: Boolean(found.emailVerifiedAt), emailVerifiedAt: found.emailVerifiedAt, linkedPlatformProviders }`.
  - `auth/oauth-grants.service.ts` & `common/strategies/jwt.strategy.ts`: dự phóng `email: toPublicUserEmail(...)` và `emailVerified: Boolean(...)` trong `app_user` JWT, exchange response và `JwtStrategy.validate()`.
  - `users/users.service.ts` & `users/users.controller.ts`: `findById` (`platform` & `app_user`), `findAll`, `getMe`, `verifyAppUser`, `getUserById`, `updateUser` trả `email: toPublicUserEmail(...)`, `emailVerified`, `emailVerifiedAt`; `linkedAccounts` thêm `emailVerified: identity.provider === 'GOOGLE'`.
  - `applications/applications.service.ts`: `getAppUsers` dự phóng `email: toPublicUserEmail(au.email)`, `emailVerified` (hoặc tra `user.emailVerifiedAt`); owner email trong `findAll`/`findById`/`update` dùng `toPublicUserEmail`.
  - `tenants/tenants.service.ts`: masked/public projection cho owner/member `email` và dùng `user.name || user.id` trong `TenantAuditLog.reason` nếu `isSyntheticEmail(user.email)`.

### 2. Frontend, SDK & Demo UI Design

- **Shared Auth UI (`auth-service/frontend/src/components/auth/`)**:
  - `AuthCardLayout.tsx`, `CredentialsForm.tsx`, `SocialProviderSection.tsx`, `AccountLinkProofPanel.tsx`, `ProviderIcon.tsx`.
  - `App.tsx`: thêm `platformCallbackActive` latch + `onCallbackFinished` (`navigate('/console/dashboard', { replace: true })`), không dùng `window.history.replaceState` trên route Console.
  - `AuthScreen.tsx` & `MyAccountPage.tsx`: dùng `navigate(..., { replace: true })` + `handledCodeRef` đảm bảo `/complete` chạy **đúng một lần**. Topbar chỉ hiện `LanguageSwitcher` khi API online, hiện `StatusPill` chỉ khi offline/suy giảm.
- **Safe Null-Email Display Across Console (`auth-service/frontend/src/`)**:
  - Tạo helper dùng chung `formatUserIdentifier(user, lang)` (ưu tiên `user.email` → `user.name` → nhãn bản địa hóa `"Chưa có email xác minh"` / `"No verified email"`) và cập nhật: `MyAccountPage.tsx` (hiển thị `"Chưa có email xác minh"` + badge `Unverified`, dòng phụ `claimedEmail` nếu có với nhãn chưa xác minh, khóa nút đặt mật khẩu khi `!hasPassword && !emailVerified`, thêm phần **Liên kết Google / Facebook**), `AppListPage.tsx` (đối chiếu chủ sở hữu bằng `app.userId === user?.id`), `Topbar.tsx`, `RoleDashboard.tsx` (bỏ fallback `'user@example.com'`), `AuthContext.tsx`, `UsersTab.tsx`, `AppUsersSubTab.tsx`, `AdminTenantsPage.tsx`, `AppDetailPage.tsx`, `TenantMemberView.tsx`, `TenantOwnerView.tsx`, `PendingRequestCard.tsx`, `AssignRoleModal.tsx`, `TransferOwnerModal.tsx`.
  - `ClientSignIn.tsx`: chuyển sang bộ thành phần chia sẻ + `LanguageSwitcher` + `translations.ts` VI/EN, giữ nguyên 100% bất biến không Console SSO.
- **Client SDK & Demo Service (`auth-client` & `demo-service`)**:
  - `auth-client/src/client.ts`: cập nhật `AppUserProfile` (`email: string | null`, `emailVerified?: boolean`, `emailVerifiedAt?: string | null`), build và đồng bộ tarball SDK `auth-service/public/sdk/auth-service-client-1.1.0.tgz` + cài lại ở `demo-service` khi triển khai.
  - `demo-service/public/app.js` & `demo-service/src/demo/demo.controller.ts`: xử lý `user.email === null` (không hiển thị `.invalid`, hiển thị `"Chưa có email xác minh"` / `"No verified email"`), và phân biệt trạng thái **Phiên đã xác thực (`Session Authenticated`)** với **`emailVerified`** (`Verified` / `Unverified`) thay vì gán nhãn tĩnh `"Verified"`.

## Project Structure

### Documentation (this feature)

```text
specs/007-unified-login-platform-oauth/
├── spec.md                                          # Feature specification (all decisions settled, 0 blockers)
├── checklists/
│   └── requirements.md                              # Spec quality checklist + clarify coverage matrix
├── research.md                                      # Phase 0: official sources, downstream impact, legacy audit, tradeoffs
├── data-model.md                                    # Phase 1: 8-model invariants, .invalid synthetic email, projection & audit
├── contracts/
│   └── unified-login-and-platform-oauth.md          # Phase 1: platform OAuth, public email, SDK/Demo & UI contracts
├── quickstart.md                                    # Phase 1: runnable validation & acceptance checklist
└── plan.md                                          # This file (Phase 2 tasks.md NOT created yet)
```

### Source Code (repository root)

```text
auth-service/
├── src/
│   ├── auth/
│   │   ├── synthetic-email.ts                       # NEW: buildSyntheticFacebookEmail, isSyntheticEmail, toPublicUserEmail
│   │   ├── synthetic-email.spec.ts                  # NEW: unit tests for deterministic @oauth.invalid helpers
│   │   ├── auth.module.ts                           # Register PlatformOAuthController & PlatformOAuthService
│   │   ├── auth.service.ts                          # Reject @oauth.invalid on register; issuePlatformSession() projection
│   │   ├── auth.service.spec.ts                     # Unit tests for @oauth.invalid rejection & setPassword guard
│   │   ├── account.controller.ts                    # emailVerified, claimedEmail, linkedPlatformProviders (no .invalid)
│   │   ├── oauth-public-url.ts                      # Add getPlatformOAuthCallbackUrl()
│   │   ├── oauth-public-url.spec.ts                 # Unit tests for platform callback URL generation
│   │   ├── oauth.service.ts                         # Google upstream code_verifier + Facebook isEmailVerified: false
│   │   ├── oauth.service.spec.ts                    # Unit tests for Google code_verifier & FB isEmailVerified: false
│   │   ├── oauth-grants.service.ts                  # Project email: toPublicUserEmail() & emailVerified in app JWT/exchange
│   │   ├── oauth-grants.service.spec.ts             # Unit tests for app JWT/exchange public email projection
│   │   ├── shared-identity.service.ts               # Synthetic @oauth.invalid FB creation + non-blocking Google in resolve & resolvePlatformUser
│   │   ├── shared-identity.service.spec.ts          # NEW: unit tests for synthetic FB, unblocked Google, collision & role tests
│   │   ├── platform-oauth.controller.ts             # NEW: /auth/platform/oauth/* (incl. link/begin)
│   │   ├── platform-oauth.service.ts                # NEW: env config, tickets, state, upstream PKCE, codes
│   │   ├── platform-oauth.service.spec.ts           # NEW: unit tests (Google PKCE, FB @oauth.invalid, admin/link, replay)
│   │   ├── platform-oauth-ui.spec.ts                # NEW: unit tests for router-aware callback helper & navigate replace:true
│   │   └── login-flow.service.spec.ts               # Update UI invariant tests across shared components/i18n
│   ├── common/strategies/jwt.strategy.ts            # Project email: toPublicUserEmail() & emailVerified
│   ├── users/
│   │   ├── users.service.ts                         # Project public email, emailVerified, linkedAccounts[].emailVerified
│   │   ├── users.service.spec.ts                    # Unit tests for synthetic email null projection & linkedAccounts
│   │   ├── users.controller.ts                      # Safe email projection on getMe, verifyAppUser, getAll, getUserById, updateUser
│   │   └── users.controller.spec.ts                 # Unit tests for nullable email & emailVerified responses
│   ├── applications/applications.service.ts         # Safe email projection on getAppUsers & app owner views
│   ├── tenants/
│   │   ├── tenants.service.ts                       # Safe email projection & audit log actor naming without .invalid
│   │   └── tenants.service.spec.ts                  # Unit tests for audit log actor naming without .invalid
│   └── oauth-providers/oauth-providers.service.spec.ts # Verify ACCOUNT_* never enables per-app OAuth
├── test/
│   ├── platform-oauth.e2e-spec.ts                   # NEW: E2E on separate DB (mocked provider exchange)
│   ├── login-flow.e2e-spec.ts                       # Verify non-SSO & client-app FB isolation
│   ├── shared-identity.e2e-spec.ts                  # Align linkedAccounts[].emailVerified & client FB @oauth.invalid expectations
│   └── centralized-identity.e2e-spec.ts             # Align client FB @oauth.invalid & emailVerifiedAt expectations
├── frontend/
│   └── src/
│       ├── App.tsx                                  # platformCallbackActive latch + onCallbackFinished
│       ├── types/auth.types.ts                      # Widen email: string | null + emailVerified
│       ├── utils/
│       │   ├── format-user.ts                       # NEW: null-safe formatUserIdentifier (never renders .invalid)
│       │   └── platform-oauth-callback.ts           # NEW: pure callback state transition & exactly-once guard helper
│       ├── components/
│       │   ├── auth/                                # AuthCardLayout, CredentialsForm, SocialProviderSection, AccountLinkProofPanel, ProviderIcon, AuthScreen, ClientSignIn
│       │   ├── layout/Topbar.tsx                    # Null-safe email display
│       │   ├── modals/AssignRoleModal.tsx & TransferOwnerModal.tsx
│       │   ├── tabs/UsersTab.tsx
│       │   └── features/
│       │       ├── account/MyAccountPage.tsx        # claimedEmail hint, password block, Link Google/FB controls
│       │       ├── applications/AppListPage.tsx, AppDetailPage.tsx, AppUsersSubTab.tsx
│       │       ├── dashboard/RoleDashboard.tsx
│       │       ├── admin/AdminTenantsPage.tsx
│       │       └── my-tenant/TenantMemberView.tsx, TenantOwnerView.tsx, PendingRequestCard.tsx
│       ├── contexts/AuthContext.tsx                 # establishSession + null-safe toast
│       ├── services/auth.service.ts & account.service.ts
│       ├── i18n/translations.ts                     # Unified EN/VI keys incl. unverified email labels
│       └── styles/style.css
└── public/                                          # Rebuilt frontend bundle + synced SDK tarball
auth-client/
└── src/
    ├── client.ts                                    # Widen AppUserProfile.email: string | null + emailVerified
    ├── client.spec.ts                               # Unit tests for nullable AppUserProfile.email
    └── nest/auth-nest.spec.ts                       # Nest adapter verification tests with nullable email
demo-service/
├── src/demo/
│   ├── demo.controller.ts                           # Pass emailVerified safely
│   ├── demo.controller.spec.ts                      # Unit tests for nullable email & emailVerified
│   └── demo-auth.integration.spec.ts                # Integration tests for Demo auth & profile
└── public/app.js                                    # Handle email === null & distinguish Session Auth vs emailVerified
```

**Structure Decision**: Trọng tâm triển khai nằm ở `auth-service/` (backend + Console frontend), kèm chỉnh sửa tối thiểu và tương thích ngược cho `AppUserProfile` ở `auth-client` và hiển thị hồ sơ an toàn ở `demo-service` (0 bảng DB mới, 0 logic thương mại).

## Verification Strategy

1. **Backend Unit Tests (`auth-service`)**: Chạy Vitest trên `platform-oauth.service.spec.ts`, `shared-identity.service.spec.ts`, `login-flow.service.spec.ts`, `oauth.service.spec.ts`, `oauth-providers.service.spec.ts`, `auth.service.spec.ts`, `users.service.spec.ts`:
   - Google upstream PKCE (`code_challenge` + `S256` ở auth URL và `code_verifier` tại `https://oauth2.googleapis.com/token`).
   - Facebook lần đầu tạo `User` với `fb.<sha256_32>@oauth.invalid`, `emailVerifiedAt: null`, `OAuthIdentity.email = claimedEmail`, không lộ `.invalid` trong JWT/API công khai (`email: null`, `emailVerified: false`); đăng nhập lại cùng Facebook thành công; `POST /auth/account/password` trả `401`.
   - Sau Facebook tổng hợp, tài khoản Google (`email_verified = true`) hoặc `POST /auth/register` cùng claimed email **không bị chặn** và không tự gộp; `POST /auth/register` với `@oauth.invalid` bị từ chối `400` (giữ nguyên tương thích `@test.invalid`); trùng `User` thật trả `409 ACCOUNT_LINK_REQUIRED`; hai Facebook khác nhau cùng claimed email không tự gộp; `AppUser.email` không chiếm chỗ email thật trong app.
   - `ADMIN` chặn trước liên kết, chỉ dùng được sau liên kết có xác minh qua mật khẩu hoặc `/link/begin` + `linkToken`; chặn `app_user` token.
   - `TenantAuditLog` không chứa chuỗi `@oauth.invalid`.
2. **Backend E2E Tests (Dedicated E2E DB)**: Chạy `platform-oauth.e2e-spec.ts`, `login-flow.e2e-spec.ts`, `shared-identity.e2e-spec.ts`, và `centralized-identity.e2e-spec.ts` với PostgreSQL test riêng (`DATABASE_URL` test), xác minh toàn bộ luồng Facebook `@oauth.invalid` + Google không bị chặn + `/console/account` `ADMIN` linking + cô lập client app không Console SSO + tương thích toàn bộ test `@test.invalid`. Kiểm chứng truy vấn đối soát legacy Facebook chỉ đọc (0 sửa dữ liệu cũ).
3. **SDK & Demo Tests + Builds**:
   - `npm --prefix auth-client test` và `npm --prefix auth-client run build` (cùng đồng bộ tarball sang `auth-service/public/sdk/` và cài lại ở `demo-service` khi triển khai).
   - `npm --prefix auth-service/frontend run build` (+ sync `public/`), `npm --prefix auth-service run lint`, `npm --prefix auth-service run build`, `npm --prefix demo-service run build` và Vitest của `demo-service`.
4. **Frontend Router Transition & Browser/Mobile/A11y/i18n**:
   - Test frontend xác nhận `navigate(..., { replace: true })` + `platformCallbackActive` + `handledCodeRef` chạy `/complete` **đúng một lần** cho `/` và `/console/account`, và không hiển thị `.invalid` trên Console/Demo UI ở cả EN/VI (`320px`–`1440px`). Phân biệt rõ `PASS` (mocked OAuth) với `NOT VERIFIED` (live Google/Meta OAuth).

## Complexity Tracking

Không có ngoại lệ Hiến pháp. Rủi ro, kiểm soát và tradeoffs được ghi nhận đầy đủ:
- **Dữ liệu tổng hợp `.invalid` lọt ra API/JWT/UI/Audit**: Cô lập qua `toPublicUserEmail()`, `formatUserIdentifier()`, `AppListPage` dùng `userId` thay `email`, `TenantAuditLog` dùng `name || id`, và test assertion cấm `.invalid` ở mọi đầu ra công khai.
- **5 Tradeoffs chưa đổi trong 007 MVP** (xem chi tiết tại `research.md` §5): (1) `email: string | null` cho tài khoản Facebook tổng hợp mới; (2) khóa đặt mật khẩu (`401`) khi `emailVerifiedAt = null` cho tới khi có luồng OTP xác minh email riêng; (3) link Google từ `/console/account` giữ `User.email` bất biến trong 007; (4) tạo 2 tài khoản riêng nếu user tự vào Facebook trước rồi tự vào Google sau mà không liên kết; (5) dữ liệu Facebook cũ được grandfather, chỉ đối soát chỉ đọc.
- **Google upstream PKCE & `App.tsx` router sync**: Đã khóa bằng `upstreamCodeVerifier` server-side + `navigate(..., { replace: true })` + `platformCallbackActive` + `handledCodeRef`.
## Credential ownership and cutover plan (2026-12-12)

The runtime already separates credential sources: `PlatformOAuthService` reads `ACCOUNT_*` from the Auth Service process; client OAuth reads each application's `OAuthProvider` row. The Owner identified the current `ACCOUNT_*` values as credentials of another seeded application (AppSeed), and supplied a newly created Google Client ID/Secret pair for Auth Service. The correction is a controlled credential cutover, not a new OAuth implementation or a database migration. No real credential values belong in this plan.

| Boundary | Credential owner and storage | Callback registered with provider | Session/result |
|---|---|---|---|
| Auth Service Console | Dedicated Google Web OAuth client and dedicated Meta app; four `ACCOUNT_*` variables in Auth Service server environment | `${AUTH_PUBLIC_URL}/auth/platform/oauth/{provider}/callback` | Platform session; `User` and `OAuthIdentity`, no `AppUser` from Console login |
| AppSeed client application | Its Google client and Meta app; its own `OAuthProvider` rows (verify these are configured before changing `ACCOUNT_*`) | `${AUTH_PUBLIC_URL}/auth/oauth/{provider}/callback` | AppSeed-specific authorization code and app-scoped session; `AppUser` |
| Demo Service, if distinct from AppSeed | Its own provider credentials in its `OAuthProvider` rows | `${AUTH_PUBLIC_URL}/auth/oauth/{provider}/callback` | Demo-specific authorization code and app-scoped session; `AppUser` |
| Other client app | Its own Google client and Meta app; its own `OAuthProvider` rows | Same Auth Service broker endpoint, registered on that app's provider credential | App-specific code and session; its own `AppUser` |

### Ordered cutover

1. **Read-only inventory:** Treat the Owner's AppSeed ownership statement as the source of truth. Verify separately whether AppSeed has its old provider credentials in its own `OAuthProvider` rows; do not assume replacing `ACCOUNT_*` preserves AppSeed login. Record only equality and configured/disabled status; never copy IDs, secrets, tokens, or `.env` values into docs or logs. Check the effective `AUTH_PUBLIC_URL` and whether the running process uses the intended environment. Audit counts of `OAuthIdentity` in `platform:google` and `platform:facebook:<old Meta App ID>`; identify any Console Facebook-only users who lack a proven alternate sign-in, without publishing personal data. Do not change existing records.
2. **Use the Owner's newly created Auth Service Google credential:** Confirm the Google client is type `Web application` and register the exact Console callback for local and any deployed HTTPS origin. Privately replace the old AppSeed pair in `ACCOUNT_GOOGLE_*` with the Owner's new Auth Service pair in the server secret store or local ignored `.env`; set `AUTH_PUBLIC_URL` explicitly. Restart Auth Service and test Console Google sign-in, callback, role preservation, and absence of an `AppUser` side effect. Verify that any existing Google identity still resolves correctly; if it does not, stop and investigate instead of merging by email.
3. **Bridge Facebook-only Console accounts before Meta cutover:** While the old Meta credential remains available, users who can sign in only with that Facebook identity must sign in and link a working alternate method through `/console/account`. A Facebook synthetic account without verified email cannot safely set a password as a shortcut. If any account cannot establish alternate proof, hold the Meta cutover and define an individually approved recovery path. Do not auto-link by email or rewrite `providerScope`.
4. **Create Console Meta credential:** Create a dedicated Meta app with Facebook Login and register the exact Console callback. Replace `ACCOUNT_FACEBOOK_*`, restart Auth Service, and test fresh Console login plus deliberate linking from an already authenticated Console account. Because `providerScope` includes the Meta App ID, treat the new Facebook identity as a new provider identity; link through the existing proof flow. Preserve AppSeed's and Demo's independent `OAuthProvider` configuration and test their sign-in after cutover where enabled.
5. **Document and gate:** Correct `.env.example` and relevant quickstart wording so `GOOGLE_*`/`FACEBOOK_*` are described as optional seed inputs for the seeded application, while `ACCOUNT_*` are Console-only. Run automated isolation tests and a real browser check for Console and each affected client app. Record `PASS`, `NOT RUN`, or `NOT VERIFIED` separately. No feature closure until the Owner accepts live-provider evidence.

**Rollback:** If a new provider credential fails, restore the previously known server configuration only as a short-lived recovery measure while investigating; keep AppSeed and Demo credentials in their own rows. Do not delete old OAuth identities or rewrite database records. If the old Meta credential's ownership boundary is unacceptable for continued use, leave Console Facebook disabled and use the already verified alternate sign-in until the new Meta path works.

**Constitution check:** Eight models unchanged; no migration; no email-based auto-merge; platform and app JWT boundaries unchanged; secrets remain server-side. Existing local `.env` values and live-provider ownership are not evidence of successful cutover until checked through the provider consoles and end-to-end login.
