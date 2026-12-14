# Data Model: Unified Login UI & Platform Google/Facebook Sign-In

**Feature ID**: `007-unified-login-platform-oauth`  
**Date**: 2026-12-11 (Updated for Owner's synthetic private `.invalid` `User.email` Facebook decision)  
**Schema Policy**: **Zero Prisma schema changes, zero migrations**. All 8 canonical models (`User`, `Tenant`, `TenantJoinRequest`, `TenantAuditLog`, `Application`, `AppUser`, `OAuthIdentity`, `OAuthProvider`) remain unchanged.

---

## 1. Persistent Entities (Unchanged Prisma Schema)

| Model | Vai trò trong Feature 007 | Ràng buộc & Bất biến |
|---|---|---|
| `User` | Danh tính trung tâm nền tảng (`id`, `email`, `passwordHash?`, `name?`, `role`, `emailVerifiedAt?`, `tenantId?`) | `User.email` (`@unique`, `NOT NULL`): chuẩn hóa `trim().toLowerCase()`. Với đăng ký / Google (`email_verified = true`): lưu email thật và `emailVerifiedAt = now()`. Với **Facebook lần đầu** (không trùng `User` thật): gán **email tổng hợp nội bộ tất định** `fb.<sha256_hex(providerScope + ':' + providerUserId).slice(0, 32)>@oauth.invalid`, `role = Role.USER`, `passwordHash = null`, **`emailVerifiedAt = null`**, `tenantId = null`. Đăng nhập lại cùng danh tính Facebook hoặc liên kết Facebook **không bao giờ** chuyển `emailVerifiedAt` thành khác `null`. `POST /auth/register` chặn mọi email thuộc vùng tên `@oauth.invalid` (`400`, giữ nguyên tương thích cho fixture `@test.invalid`). `AuthService.setPassword()` chặn tài khoản chưa có mật khẩu khi `emailVerifiedAt === null`. |
| `OAuthIdentity` | Liên kết Google/Facebook vào `User` qua khóa duy nhất `@@unique([provider, providerScope, providerUserId])` | `OAuthIdentity.email` lưu email do nhà cung cấp trả về (là nơi **duy nhất** giữ email Facebook tự khai báo chưa xác minh mà không chiếm `User.email`; có thể `null` nếu Facebook không cấp email). Khóa `(provider, providerScope, providerUserId)` cho phép đăng nhập lại cùng nhà cung cấp với 0 bước phụ ngay cả khi `User.emailVerifiedAt === null`. |
| `Application` | Ứng dụng khách (`appId`, `appToken`, `userId`, `allowedRedirectUris`, `status`) | **Không bị đọc hoặc ghi** bởi luồng OAuth nền tảng Console. |
| `OAuthProvider` | Cấu hình Google/Facebook riêng theo từng `Application` | **Không bị đọc hoặc ghi** bởi luồng OAuth nền tảng Console; không fallback sang `ACCOUNT_GOOGLE_*` hay `ACCOUNT_FACEBOOK_*`. |
| `AppUser` | Thành viên của `User` trong từng `Application` (`@@unique([applicationId, email])`, `@@unique([applicationId, userId])`) | Với tài khoản Facebook tổng hợp, `AppUser.email` lưu `user.email` (`fb.<hash>@oauth.invalid`), **không** lưu email tự khai báo chưa xác minh → ngăn tài khoản Facebook tổng hợp chiếm chỗ ràng buộc duy nhất `AppUser.email` của người dùng Google/mật khẩu thật trong cùng ứng dụng. Không bao giờ được tạo bởi luồng đăng nhập Console. |
| `Tenant` / `TenantJoinRequest` / `TenantAuditLog` | Multi-tenant độc lập | Người dùng OAuth Console mới (`tenantId = null`) vẫn đăng nhập Console, tạo/xin gia nhập Tenant và tạo Application bình thường. Audit log (`TenantAuditLog.reason`) phải thay thế địa chỉ `.invalid` bằng `user.name || user.id` trước khi ghi/hiển thị. |

---

## 2. Synthetic Email & Public Projection Rules

### 2.1. Deterministic Synthetic Email Format (`synthetic-email.ts`)
- **Builder**: `buildSyntheticFacebookEmail(providerScope: string, providerUserId: string): string`
  - `digest = sha256("${providerScope}:${providerUserId}").hex().slice(0, 32)`
  - Output: `fb.${digest}@oauth.invalid`
  - **Tính chất**: Tất định, không va chạm giữa các `providerScope` / `providerUserId` khác nhau, nằm trong vùng tên RFC 2606 `.invalid` vĩnh viễn không định tuyến, không để lộ raw `providerScope` hay Facebook ASID.
- **Detector**: `isSyntheticEmail(email?: string | null): boolean` → kiểm tra chuẩn hóa lowercase khớp chính xác vùng tên tổng hợp `/^fb\.[a-f0-9]{32}@oauth\.invalid$/i` (không khớp nhầm với `@test.invalid` hay `@identity.invalid` dùng trong E2E test của repo).
- **Registration Guard**: `AuthService.register()` từ chối `400 Bad Request` nếu email người dùng nhập thuộc vùng tên `@oauth.invalid` (`/@oauth\.invalid$/i`).

### 2.2. Public JSON & JWT Projection Rules (Zero `.invalid` Leakage)

| Nguồn nội bộ DB | `email` công khai (JSON & JWT) | `emailVerified` | `emailVerifiedAt` | `claimedEmail` *(chỉ `GET /auth/account` / self-profile)* |
|---|---|---|---|---|
| `User` có email thật, `emailVerifiedAt != null` | `user.email` *(string, tương thích ngược 100%)* | `true` | ISO timestamp | Không cần / `null` |
| `User` có email thật, `emailVerifiedAt === null` *(VD: đăng ký mật khẩu hoặc legacy chưa xác minh)* | `user.email` *(string)* | `false` | `null` | Không cần / `null` |
| `User` có `isSyntheticEmail(user.email) === true` *(Facebook mới)* | **`null`** *(tuyệt đối không trả `.invalid` và không đưa `OAuthIdentity.email` vào `email`)* | **`false`** | **`null`** | `identity.email ?? null` *(chỉ trả kèm nhãn rõ ràng chưa xác minh ở tự phục vụ Console; không dùng trong JWT hay public `AppUser`)* |

- **`UsersService.findById(..., 'app_user')` `linkedAccounts`**:
  - Mỗi phần tử trả về `{ provider, email, emailVerified }` với `emailVerified: identity.provider === 'GOOGLE'`.

---

## 3. Canonical `providerScope` Separation Matrix

| Ngữ cảnh đăng nhập | Provider | `OAuthIdentity.providerScope` | Lý do & Bảo toàn tương thích |
|---|---|---|---|
| **Auth Service Console (Platform)** | `GOOGLE` | `'platform:google'` | Tách biệt khỏi phạm vi `'google'` của client app; chống dùng danh tính app khách để bypass `ACCOUNT_LINK_REQUIRED` trên Console (đặc biệt bảo vệ `ADMIN`); bền vững trước xoay vòng `ACCOUNT_GOOGLE_CLIENT_ID` vì Google `sub` cố định toàn cục. |
| **Auth Service Console (Platform)** | `FACEBOOK` | `'platform:facebook:' + ACCOUNT_FACEBOOK_CLIENT_ID` | Tách biệt khỏi client app và gắn chặt với Meta App ID của Console (do Meta cấp App-Scoped User ID riêng theo từng App ID). |
| **Client Application (App A / B)** | `GOOGLE` | `'google'` *(giữ nguyên)* | Bảo toàn tương thích ngược với Feature 006 và `UsersService.findById` (`linkedAccounts` filter tự động loại trừ `'platform:*'`). |
| **Client Application (App A / B)** | `FACEBOOK` | `app.oauthProvider.clientId` *(giữ nguyên)* | Gắn theo Meta App ID riêng của từng ứng dụng khách. |

---

## 4. Transient In-Memory Platform OAuth State Structures

Tương tự `LoginFlowService` và `OAuthGrantsService`, trạng thái ngắn hạn của OAuth nền tảng Console lưu trong bộ nhớ tiến trình đơn (fail closed khi tiến trình khởi động lại; giới hạn tối đa `10,000` mục mỗi map):

1. **`PlatformOAuthTicket`**: `{ intent: 'login' | 'link', linkUserId?: string, provider: OAuthProviderType, challenge: string, expires: number }` (TTL `60s`, dùng 1 lần).
2. **`PlatformOAuthStatePayload` (JWT 10m) & `pendingStates`**:
   - JWT `state` chứa `{ mode: 'platform', intent, linkUserId?, provider, nonce, codeChallenge }` (**tuyệt đối không** chứa `upstreamCodeVerifier`), gắn cookie `platform_oauth_state` (`HttpOnly`, `SameSite=Lax`, `Secure` ở prod, `Path=/auth/platform/oauth`, `Max-Age=600`).
   - `pendingStates.get(nonce)` lưu `{ expiresAt: number; upstreamCodeVerifier?: string }` trên server; với `GOOGLE`, `upstreamCodeVerifier` được gửi làm **`code_verifier`** tới `POST https://oauth2.googleapis.com/token`.
3. **`PendingPlatformOAuthCode`**: `{ intent: 'login' | 'link', linkUserId?: string, provider, providerScope, profile: NormalizedOAuthProfile, codeChallenge, expires: number, attempts: number, busy: boolean }` (TTL khởi tạo `60s`, gia hạn `300s` khi `ACCOUNT_LINK_REQUIRED`, tối đa `5` lần thử sai).

---

## 5. Identity Resolution Matrix & Legacy Facebook Audit

### 5.1. Identity Resolution Decision Table (`resolvePlatformUser` & `resolve`, Transaction `Serializable`)

| Tình huống dữ liệu & ngữ cảnh | Bằng chứng | Hành vi hệ thống | `User.email` trong DB | `emailVerifiedAt` & `email` công khai |
|---|---|---|---|---|
| Google `isEmailVerified === false` | Bất kỳ | Từ chối fail closed | Không đổi | Không đổi |
| Đã có `OAuthIdentity(GOOGLE, scope, sub)` gắn `User U` | PKCE `verifier` | Đăng nhập thẳng `U`; đồng bộ `identity.email`; nếu `!U.emailVerifiedAt && !isSyntheticEmail(U.email) && U.email === email` thì ghi `emailVerifiedAt = now()` | Giữ nguyên `U.email` | Đã xác minh (nếu `U.email` thật) |
| Đã có `OAuthIdentity(FACEBOOK, scope, sub)` gắn `User U` | PKCE `verifier` | Đăng nhập thẳng `U` (0 bước phụ); đồng bộ `identity.email = claimedEmail \|\| null` | Giữ nguyên `U.email` | `U.emailVerifiedAt` **không đổi**; nếu `.invalid` → public `email = null`, `emailVerified = false` |
| Chưa có `OAuthIdentity` & chưa có `User` thật trùng email — **Google** (`isEmailVerified = true`) | PKCE `verifier` | Tạo `User` mới (`role = USER`, `passwordHash = null`, `tenantId = null`) + `OAuthIdentity` (bỏ qua mọi `User` tổng hợp `.invalid` trước đó) | Email thật từ Google | `emailVerifiedAt = now()`; public `email = user.email`, `emailVerified = true` |
| Chưa có `OAuthIdentity` & chưa có `User` thật trùng `claimedEmail` — **Facebook** (`isEmailVerified = false`) | PKCE `verifier` | Tạo `User` mới (`role = USER`, `passwordHash = null`, `tenantId = null`) + `OAuthIdentity(email = claimedEmail \|\| null)` — không thêm bước phụ | **`fb.<hash>@oauth.invalid`** *(tất định)* | `emailVerifiedAt = null`; public **`email = null`**, **`emailVerified = false`** |
| Facebook #2 khác `providerUserId` cùng `claimedEmail` khi chưa có `User` thật | PKCE `verifier` | Không auto-link; tạo `User` tổng hợp `.invalid` riêng theo `(providerScope, providerUserId)` của Facebook #2 | **`fb.<hash2>@oauth.invalid`** | `emailVerifiedAt = null`; public `email = null`, `emailVerified = false` |
| Trùng email `User U` **thật** (`!isSyntheticEmail(U.email)`, `USER` hoặc `ADMIN`) khi `intent === 'login'` | Không có `password` và không có `linkToken` | Ném `409 Conflict` (`ACCOUNT_LINK_REQUIRED`), không tạo `OAuthIdentity` và không tạo user tổng hợp | Giữ nguyên `U.email` | Không đổi |
| Trùng email `User U` **thật** khi `intent === 'login'` hoặc `intent === 'link'` | Đúng `password` **hoặc** `linkToken` `type === 'platform'` khớp `U.id` | Tạo `OAuthIdentity` gắn `U.id`; Google cập nhật `emailVerifiedAt` nếu null & khớp email thật; **Facebook không đổi `emailVerifiedAt`**; bảo toàn `U.role` | Giữ nguyên `U.email` | Google: verified; Facebook: giữ nguyên trạng thái của `U` |
| Linking Google từ `/console/account` (`intent === 'link'`) trên `User U` đang mang `.invalid` | `linkToken` `type === 'platform'` khớp `linkUserId` | Tạo `OAuthIdentity(GOOGLE, 'platform:google', sub)` gắn `U.id`; giữ `U.email` bất biến trong 007 MVP (tradeoff đã ghi nhận) | Giữ nguyên `fb.<hash>@oauth.invalid` | Giữ `emailVerifiedAt = null` cho tới khi có luồng xác minh/đổi email riêng |

### 5.2. Read-Only Legacy Facebook Records Audit Criteria (Zero Destructive Migration)
- **Mục tiêu rà soát chỉ đọc** (không `UPDATE`, không `DELETE`, không hạ cấp mù `emailVerifiedAt`):
  - Lọc các `User` tạo trước Feature 007: `email NOT LIKE '%@oauth.invalid'` AND `passwordHash IS NULL` AND `emailVerifiedAt IS NOT NULL` AND có ít nhất 1 `OAuthIdentity(provider = 'FACEBOOK')` AND chưa có `OAuthIdentity(provider = 'GOOGLE')`.
- **Chính sách xử lý**: Mặc định giữ nguyên (`grandfathering`) để bảo toàn tính liên tục của tài khoản, ứng dụng (`Application.userId`) và Tenant (`Tenant.ownerUserId`); chỉ xử lý từng bản ghi ngoại lệ khi có yêu cầu đối soát và phê duyệt trực tiếp từ Owner.
