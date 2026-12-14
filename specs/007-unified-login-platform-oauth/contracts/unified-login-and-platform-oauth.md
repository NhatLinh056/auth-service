# Contract: Unified Login UI & Platform Google/Facebook OAuth

**Feature ID**: `007-unified-login-platform-oauth`  
**Date**: 2026-12-11 (Updated for Owner's synthetic private `.invalid` `User.email` Facebook decision)  
**Scope**: Backend REST API cho OAuth nền tảng Auth Service Console, hợp đồng public email/verified an toàn, đồng bộ client app Facebook, hợp đồng client SDK / Demo UI và hợp đồng định tuyến/tách container trên giao diện.

---

## 1. New Platform OAuth Endpoints (`/auth/platform/oauth`)

Mọi endpoint dưới đây thuộc phạm vi **Auth Service Console (Platform)** và **tuyệt đối không** yêu cầu `X-App-Id` / `X-App-Token`, không đọc bảng `OAuthProvider` của ứng dụng khách và không phát hành token `app_user`.

| Method & Path | Quyền | Request | Response thành công | Lỗi & Fail-Closed |
|---|---|---|---|---|
| `GET /auth/platform/oauth/providers` | Public (`Cache-Control: no-store`) | Không | `200 OK`: `[{ provider: 'google', name: 'Google', enabled: boolean }, { provider: 'facebook', name: 'Facebook', enabled: boolean }]` (không trả `clientId` hay `clientSecret`) | `enabled: false` nếu env `ACCOUNT_*` thiếu, thiếu 1 vế hoặc là chuỗi giữ chỗ mẫu |
| `POST /auth/platform/oauth/:provider/begin` | Public | `{ codeChallenge: string }` (`^[A-Za-z0-9_-]{43}$`) | `201 Created`: `{ startUrl: "${AUTH_PUBLIC_URL}/auth/platform/oauth/start?ticket=..." }` (`intent: 'login'`) | `400`: provider không hỗ trợ, `codeChallenge` sai chuẩn, `ACCOUNT_<PROVIDER>` chưa cấu hình, hoặc quá `10,000` ticket |
| `POST /auth/platform/oauth/:provider/link/begin` | `@Auth()` (`PlatformAuthGuard` — chỉ JWT `type === 'platform'`) | `{ codeChallenge: string }` (`^[A-Za-z0-9_-]{43}$`) | `201 Created`: `{ startUrl: "${AUTH_PUBLIC_URL}/auth/platform/oauth/start?ticket=..." }` (`intent: 'link'`, `linkUserId: currentUser.sub`) | `401` thiếu/sai token; `403` với `app_user` token; `400` provider chưa cấu hình hoặc `codeChallenge` sai chuẩn |
| `GET /auth/platform/oauth/start?ticket=...` | Public (`Cache-Control: no-store`, `Referrer-Policy: no-referrer`) | Query `ticket` dùng một lần | Đặt cookie `platform_oauth_state` (`HttpOnly`, `SameSite=Lax`, `Secure` ở prod, `Path=/auth/platform/oauth`, `Max-Age=600`). Với Google: sinh `upstreamCodeVerifier` lưu server-side tại `pendingStates[nonce]` và gửi `code_challenge` + `code_challenge_method=S256` tới Google. `302` tới Google/Facebook | `401`: `ticket` thiếu, hết hạn (60s) hoặc đã sử dụng; `400`: `ACCOUNT_<PROVIDER>` bị tắt/thiếu |
| `GET /auth/platform/oauth/:provider/callback` | Public (Provider Callback) | Query `{ code?, state?, error?, error_description? }` + Cookie `platform_oauth_state` | Xóa cookie `platform_oauth_state`, xác thực state/nonce, đổi code server-to-server (gửi `code_verifier` tới `https://oauth2.googleapis.com/token` với Google; giữ `isEmailVerified = false` với Facebook), lưu `code` (60s), `302` tới `${AUTH_PUBLIC_URL}/?platform_oauth_code=<code>` (hoặc `/console/account?platform_oauth_code=<code>` khi `intent === 'link'`, kèm `Cache-Control: no-store`, `Referrer-Policy: no-referrer`) | Cookie/state sai/thiếu/hết hạn/dùng lại/sai provider: `401`. `query.error`: `302` kèm `?platform_oauth_error=oauth_cancelled`. Google `email_verified !== true`: `?platform_oauth_error=oauth_email_unverified`. Lỗi khác: `?platform_oauth_error=oauth_failed` |
| `POST /auth/platform/oauth/complete` | Public (`HttpCode: 200`, `Cache-Control: no-store`) | `{ code, verifier, password?, linkToken? }` (`ConfirmOAuthDto`) | `intent === 'login'`: `200 OK` `{ accessToken, user }` (`type: 'platform'`; với user tổng hợp Facebook mới: `email: null`, `emailVerified: false`, `emailVerifiedAt: null`, `role: 'USER'`). `intent === 'link'`: bắt buộc `linkToken` (`type === 'platform'`, `sub === linkUserId`), trả `200 OK` `{ linked: true, provider, user }` | `401`: `code`/`verifier` sai/hết hạn, sai `password`, `linkToken` thiếu/sai/`app_user`/`sub !== linkUserId`. `409`: `{ code: 'ACCOUNT_LINK_REQUIRED', message: '...' }` (chỉ khi trùng `User` **thật** ở `intent === 'login'`, gia hạn `code` lên 300s trong tối đa 5 lần thử) hoặc identity đã gắn user khác |

### 1.2. Public Email & Token Serialization Contract (Zero `.invalid` Leakage)
- Mọi API công khai và JWT phải áp dụng hàm chuẩn hóa `toPublicUserEmail(user.email)`:
  - Nếu `!isSyntheticEmail(user.email)`: trả `email: user.email` (`string`, giữ nguyên tương thích ngược 100%) và `emailVerified: Boolean(user.emailVerifiedAt)`.
  - Nếu `isSyntheticEmail(user.email)` (tức `fb.<hash>@oauth.invalid`):
    - **Tuyệt đối** trả **`email: null`**, **`emailVerified: false`**, **`emailVerifiedAt: null`** trong JWT payload (`platform` & `app_user` JWT, `JwtStrategy.validate()`), `POST /auth/platform/oauth/complete`, `POST /auth/oauth/exchange`, `GET /users/me`, `GET /users/verify-app-user`, `GET /auth/account`, `GET /users`, `GET /users/:id`, `GET /applications/:id/users`, và mọi projection owner/member của Tenant/Application.
    - **Cấm tuyệt đối** trả `fb.<hash>@oauth.invalid` ra bên ngoài và **cấm tuyệt đối** đưa email Facebook chưa xác minh (`OAuthIdentity.email`) vào trường `email` công khai.
    - **Ngoại lệ tự phục vụ có nhãn rõ**: Chỉ `GET /auth/account` (và tùy chọn `GET /users/me`) được trả thêm trường tách biệt `claimedEmail: string | null` (lấy từ `OAuthIdentity.email` khi `isSyntheticEmail`), chỉ để giao diện tài khoản hiển thị chú thích `"Email từ Facebook (chưa xác minh)"`.
    - **`UsersService.findById(..., 'app_user')` `linkedAccounts`**: Mỗi phần tử có `{ provider, email, emailVerified }` với `emailVerified: identity.provider === 'GOOGLE'`.
    - **`TenantAuditLog`**: Không ghi chuỗi `.invalid` vào `reason`; dùng `user.name || user.id` khi `isSyntheticEmail(user.email)`.

### Quy tắc bảo mật bổ sung
- **Zero Token in URL**: Redirect callback chỉ mang `platform_oauth_code=<code>` (256-bit base64url, dùng 1 lần); tuyệt đối không chứa JWT hay email.
- **Google Upstream PKCE Complete**: Gửi `code_challenge` + `S256` ở `/start` và **bắt buộc** truyền `code_verifier` trong `POST https://oauth2.googleapis.com/token` tại `/callback` (không lưu verifier trong JWT/cookie).
- **Anti-Enumeration trên `ACCOUNT_LINK_REQUIRED`**: Payload `409` trả `{ code: 'ACCOUNT_LINK_REQUIRED', message: '...' }` và không tiết lộ `hasPassword`.

---

## 2. Environment Configuration Contract (`auth-service`)

| Biến môi trường | Phạm vi sử dụng | Quy tắc kiểm tra | Ranh giới cách ly |
|---|---|---|---|
| `ACCOUNT_GOOGLE_CLIENT_ID`, `ACCOUNT_GOOGLE_CLIENT_SECRET` | Chỉ Auth Service Console (`PlatformOAuthService`) | Đủ cả 2 giá trị khác rỗng và không phải chuỗi giữ chỗ (`hasOAuthCredentials`) | **Không** làm fallback cho bất kỳ `Application` / `OAuthProvider` nào |
| `ACCOUNT_FACEBOOK_CLIENT_ID`, `ACCOUNT_FACEBOOK_CLIENT_SECRET` | Chỉ Auth Service Console (`PlatformOAuthService`) | Đủ cả 2 giá trị khác rỗng và không phải chuỗi giữ chỗ (`hasOAuthCredentials`) | **Không** làm fallback cho bất kỳ `Application` / `OAuthProvider` nào; `ACCOUNT_FACEBOOK_CLIENT_ID` tham gia cấu thành `providerScope` |
| `AUTH_PUBLIC_URL` | Gốc công khai sinh callback OAuth | HTTPS ở production (HTTP chỉ cho `localhost`/`127.0.0.1` ngoài prod) | Callback cần đăng ký: `${AUTH_PUBLIC_URL}/auth/platform/oauth/google/callback` và `${AUTH_PUBLIC_URL}/auth/platform/oauth/facebook/callback` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `FACEBOOK_CLIENT_ID`, `FACEBOOK_CLIENT_SECRET` | Legacy/inactive trong `.env.example` | Không dùng làm fallback cho client app và không dùng cho Console OAuth | Tách bạch để tránh nhầm lẫn vận hành |

---

## 3. Preserved & Compatible Existing Contracts + Client SDK / Demo Service

### 3.1. Existing Auth Service Endpoints
- **`POST /auth/register`**: Từ chối `400 Bad Request` nếu email đăng ký thuộc vùng tên `@oauth.invalid` (`/@oauth\.invalid$/i`).
- **`POST /auth/login`**: Trả `{ accessToken, user }` với `email` thật và `emailVerified`.
- **`GET /auth/account`** (`@Auth()`, `Cache-Control: no-store`): Trả `{ id, email: string | null, claimedEmail: string | null, name, hasPassword, emailVerified: boolean, emailVerifiedAt: Date | null, linkedPlatformProviders: ('google' | 'facebook')[] }`.
- **`POST /auth/account/password`** (`@Auth()`): Tiếp tục **chặn `401 Unauthorized`** khi tài khoản chưa có mật khẩu và `emailVerifiedAt === null` (chặn đặt mật khẩu cho tài khoản Facebook tổng hợp).
- **Client Login Flow & Direct OAuth (`POST /auth/flows`, `POST /auth/oauth/exchange`, `GET /users/verify-app-user`)**:
  - Giữ nguyên `POST /auth/flows/:id/session` luôn trả `403 Forbidden`, không Console SSO, ứng dụng mới mặc định tắt Google/Facebook.
  - **Đồng bộ Facebook trên ứng dụng khách**: `OAuthService.exchangeCodeForProfile()` trả `isEmailVerified: false` và cho phép `email` tùy chọn với Facebook; `SharedIdentityService.resolve()` tạo `User` với `fb.<hash>@oauth.invalid` + `emailVerifiedAt = null` + `OAuthIdentity.email` (khi chưa có `User` thật), giữ `AppUser.email = user.email`, còn JWT/`exchange`/`verify-app-user` trả `email: null`, `emailVerified: false`.

### 3.2. Client SDK (`auth-client`) & Demo Service (`demo-service`) Contract
- **`auth-client` (`AppUserProfile`)**:
  - Mở rộng kiểu `email: string | null` (tương thích ngược hoàn toàn với mọi user có email thật) và bổ sung `emailVerified?: boolean`, `emailVerifiedAt?: string | null`.
- **`demo-service` (`GET /auth/me`, `GET /auth/protected`, `demo-service/public/app.js`)**:
  - Không bao giờ hiển thị `fb.<hash>@oauth.invalid`.
  - Khi `user.email === null`: hiển thị tên người dùng (hoặc `"Người dùng Facebook"` / `"Facebook User"`), dòng email hiển thị `"Chưa có email xác minh"` / `"No verified email"`, và tách rõ nhãn **Phiên đăng nhập (`Session Authenticated`)** với **Trạng thái email (`emailVerified ? Verified : Unverified`)** thay vì hiển thị tĩnh `"Verified"`.

---

## 4. Frontend Routing, Shared UI & Container Isolation Contract

### 4.1. `App.tsx` Routing & State Transition Rule (Router-Aware, Exactly-Once)
- Trong `AppContent`, sau khi hoàn tất `initializing`:
  - Tại `<Route path="/" ...>`: khi `new URLSearchParams(location.search)` chứa `platform_oauth_code` hoặc `platform_oauth_error`, `AppContent` bật latch `platformCallbackActive = true` và render `<AuthScreen onCallbackFinished={handlePlatformCallbackFinished} />` thay vì `<Navigate to="/console/dashboard" replace />`.
  - **Bắt buộc dùng React Router `navigate(..., { replace: true })`** (tuyệt đối không dùng `window.history.replaceState` trên route Console) để xóa `?platform_oauth_code` / `?platform_oauth_error` ngay khi bắt đầu xử lý callback, giúp `location.search` đồng bộ ngay lập tức.
  - `AuthScreen` và `MyAccountPage` dùng `handledCodeRef` (`useRef<string | null>(null)`) đảm bảo `POST /auth/platform/oauth/complete` chạy **đúng một lần** cho mỗi `platform_oauth_code` (kể cả dưới React StrictMode và sau `establishSession` re-render).
  - Khi `AuthScreen` hoàn tất `establishSession` (hoặc hủy bỏ), gọi `onCallbackFinished()` để tắt `platformCallbackActive` và `navigate('/console/dashboard', { replace: true })`.
  - Tuyến `/?signin=<flowId>` tiếp tục tách biệt hoàn toàn bên ngoài `<Routes>` tới `<ClientSignIn flowId={flowId} />`.

### 4.2. Shared Presentational Components (`auth-service/frontend/src/components/auth/`)

| Component | Trách nhiệm | Ràng buộc bảo mật & UI |
|---|---|---|
| `AuthCardLayout` | Khung `.auth-screen`, `.auth-topbar` (`LanguageSwitcher` đồng nhất; Console chỉ hiện thêm `StatusPill` khi API offline/suy giảm), `.auth-card`, thanh tải trên thẻ, biểu trưng thương hiệu, tiêu đề, banner lỗi `role="alert"` và chân thẻ | Thuần trình bày (stateless), không đọc `localStorage`, không gọi API; responsive >= 320px, ngắt dòng an toàn |
| `CredentialsForm` | Form email/mật khẩu, trường tên tùy chọn khi đăng ký ở Console, `PasswordInput` (hiện/ẩn mật khẩu), nút gửi `aria-busy` | Dùng `translations.ts` cho toàn bộ nhãn/placeholder/aria-label; không tự quản lý điều hướng |
| `SocialProviderSection` | Dải phân cách `.client-signin-divider` và danh sách nút `.btn-social-provider` cho Google/Facebook | Tự ẩn hoàn toàn (kể cả dải phân cách) khi mảng provider khả dụng rỗng |
| `AccountLinkProofPanel` | Khối hướng dẫn `ACCOUNT_LINK_REQUIRED`, form nhập mật khẩu hiện tại, nút tùy chọn xác nhận bằng phiên platform sẵn có (chỉ khi `existingSessionEmail` hoặc `existingSessionLabel` được truyền), thông báo giới hạn MVP cho tài khoản chỉ dùng OAuth và nút quay lại chọn phương thức khác | Không hiển thị nút dùng phiên nếu prop phiên không được truyền; không lộ `.invalid` |
| `ProviderIcon` | Biểu tượng SVG chuẩn hóa cho Google và Facebook | `aria-hidden="true"`, kích thước đồng nhất |

### 4.3. Container Separation & Safe Email Display (`AuthScreen` vs `MyAccountPage` vs `ClientSignIn`)

| Khía cạnh | `AuthScreen` (`/`) | `MyAccountPage` & Console Views (`/console/*`) | `ClientSignIn` (`/?signin=<flowId>`) |
|---|---|---|---|
| **Session Storage PKCE Key** | `platform_oauth_verifier` | `platform_oauth_link_verifier` | `signin_${flowId}` |
| **URL Query Cleanup & Exactly-Once Guard** | `handledCodeRef` + `navigate('/', { replace: true })` | `handledCodeRef` + `navigate('/console/account', { replace: true })` | `replaceState({}, '', '/?signin=' + encodeURIComponent(flowId))` (tách ngoài `<Routes>`) |
| **API Khởi tạo & Hoàn tất** | `GET /auth/platform/oauth/providers`, `POST .../begin`, `POST .../complete` | `GET /auth/account`, `POST .../link/begin` (`@Auth()`), `POST .../complete` kèm `linkToken` | `GET /auth/flows/:id`, `POST /auth/flows/:id/oauth/:provider/begin`, `POST /auth/flows/:id/oauth/complete` |
| **Hiển thị Email & Quyền** | Không lưu `.invalid` vào UI | Dùng helper `formatUserIdentifier`: khi `email === null`, hiện `"Chưa có email xác minh"` + badge `Unverified`; `MyAccountPage` chỉ hiện `claimedEmail` ở dòng phụ kèm nhãn chưa xác minh; khóa đặt mật khẩu khi `!hasPassword && !emailVerified`; `AppListPage` đối chiếu chủ sở hữu bằng `app.userId === user.id` | Hiển thị `formatUserIdentifier(user)` nếu đang ở `ACCOUNT_LINK_REQUIRED`; không lộ `.invalid` |
| **Kết quả thành công / Console SSO** | `AuthContext.establishSession(accessToken, user)` → `/console/dashboard` | Làm mới `GET /auth/account`; giữ phiên hiện tại | **CHỈ** `window.location.assign(result.redirectUrl)`; cấm `continueSession`, `/session`, ghi `auth_token` hay link Console |
