# Quickstart Validation: Unified Login UI & Platform Google/Facebook Sign-In

**Feature ID**: `007-unified-login-platform-oauth`  
**Date**: 2026-12-11 (Updated for Owner's synthetic private `.invalid` `User.email` Facebook decision)  
**References**: [spec.md](spec.md) · [data-model.md](data-model.md) · [contracts/unified-login-and-platform-oauth.md](contracts/unified-login-and-platform-oauth.md)

---

## 1. Prerequisites & Safe Environment Setup

- Sử dụng các biến môi trường tách biệt trong `auth-service/.env` (tuyệt đối **không** ghi secret thật vào tài liệu, log hoặc commit):
  - `AUTH_PUBLIC_URL=http://localhost:2410` (hoặc `https://<auth-domain>` khi chạy công khai)
  - `ACCOUNT_GOOGLE_CLIENT_ID=<your-platform-google-client-id>`
  - `ACCOUNT_GOOGLE_CLIENT_SECRET=<your-platform-google-client-secret>`
  - `ACCOUNT_FACEBOOK_CLIENT_ID=<your-platform-facebook-app-id>`
  - `ACCOUNT_FACEBOOK_CLIENT_SECRET=<your-platform-facebook-app-secret>`
- Khi kiểm thử live OAuth (tùy chọn với tài khoản thử do Owner cung cấp), đăng ký chính xác hai Authorized Redirect URIs sau trong Google Cloud Console / Meta App Dashboard của riêng nền tảng:
  - `${AUTH_PUBLIC_URL}/auth/platform/oauth/google/callback`
  - `${AUTH_PUBLIC_URL}/auth/platform/oauth/facebook/callback`
- Sử dụng một PostgreSQL database riêng cho E2E (`DATABASE_URL` test); **không** reset hay seed đè database phát triển hiện tại.

### Lỗi thường gặp khi thử trực tiếp

- Google `Error 400: redirect_uri_mismatch`: mở đúng OAuth client có ID trong `ACCOUNT_GOOGLE_CLIENT_ID`, loại **Web application**, rồi thêm chính xác `http://localhost:2410/auth/platform/oauth/google/callback` vào **Authorized redirect URIs**. Callback `/auth/oauth/google/callback` của ứng dụng khách là đường dẫn khác. Khi dùng tên miền công khai, thay toàn bộ origin bằng `AUTH_PUBLIC_URL` HTTPS và đăng ký URL mới tại Google.
- Facebook trùng email: Auth Service yêu cầu mật khẩu tài khoản đã có hoặc một phiên Console hợp lệ trước khi liên kết. Tài khoản chỉ dùng OAuth có thể đăng nhập bằng phương thức cũ rồi bấm liên kết Facebook tại `/console/account`. Không tự gộp tài khoản chỉ vì email trùng.
- Mở giao diện Console bằng cùng origin với `AUTH_PUBLIC_URL`; ví dụ dùng `http://localhost:2410`, vì trình duyệt lưu PKCE verifier trong `sessionStorage` theo origin. Mở qua Vite `http://localhost:5173` rồi quay về `:3000` sẽ mất verifier.

---

## 2. Automated Verification Commands (Sau khi triển khai)

Chạy từ thư mục gốc repository (PowerShell):

```powershell
# 1. Client SDK tests & build (nếu cập nhật AppUserProfile trong auth-client)
npm --prefix auth-client test
npm --prefix auth-client run build

# 2. Frontend typecheck & Vite build (+ đồng bộ asset sang auth-service/public/)
npm --prefix auth-service/frontend run build

# 3. Backend lint & NestJS build + Demo Service build
npm --prefix auth-service run lint
npm --prefix auth-service run build
npm --prefix demo-service run build

# 4. Vitest unit tests trọng tâm trong auth-service
Push-Location auth-service
npx vitest run src/auth/synthetic-email.spec.ts src/auth/oauth-public-url.spec.ts src/auth/platform-oauth.service.spec.ts src/auth/platform-oauth-ui.spec.ts src/auth/shared-identity.service.spec.ts src/auth/login-flow.service.spec.ts src/auth/oauth.service.spec.ts src/auth/auth.service.spec.ts src/auth/oauth-grants.service.spec.ts src/users/users.service.spec.ts src/users/users.controller.spec.ts src/tenants/tenants.service.spec.ts src/oauth-providers/oauth-providers.service.spec.ts
Pop-Location
```

Với E2E (chỉ chạy khi trỏ tới database test riêng theo quy chuẩn repo):

```powershell
Push-Location auth-service
npx vitest run test/platform-oauth.e2e-spec.ts test/login-flow.e2e-spec.ts test/shared-identity.e2e-spec.ts test/centralized-identity.e2e-spec.ts
Pop-Location
```

---

## 3. End-to-End Acceptance Scenarios

Thực hiện lần lượt 10 nhóm kiểm chứng dưới đây đối chiếu với [contracts/unified-login-and-platform-oauth.md](contracts/unified-login-and-platform-oauth.md) và [data-model.md](data-model.md):

1. **UI Parity (`/` vs `/?signin=<flowId>`)**:
   - Mở `http://localhost:2410/` (chưa đăng nhập) và `http://localhost:3001` → bấm **Đăng nhập** để tới `http://localhost:2410/?signin=<flowId>`.
   - Đối chiếu cả hai màn hình: cùng bố cục thẻ thương hiệu, thanh trên cùng chỉ hiển thị bộ chuyển đổi ngôn ngữ VI/EN đồng nhất khi API hoạt động bình thường (Console chỉ hiện `StatusPill` khi API offline/suy giảm), nút hiện/ẩn mật khẩu, liên kết chuyển sang tạo tài khoản ở chân thẻ, dải phân cách và nút Google/Facebook (khi bật).
   - Xác nhận Console dẫn tới `/console/dashboard`, còn luồng client app chỉ chuyển hướng về `http://localhost:3001/auth/callback?code=...&state=...` mà không ghi `auth_token` hay `auth_user`.
2. **Thiếu hoặc giữ chỗ `ACCOUNT_GOOGLE` / `ACCOUNT_FACEBOOK`**:
   - Xóa hoặc đặt giá trị giữ chỗ cho `ACCOUNT_GOOGLE_*` / `ACCOUNT_FACEBOOK_*`; tải lại Console `/`.
   - Kỳ vọng: nút provider chưa cấu hình bị ẩn (ẩn luôn dải phân cách nếu cả hai đều tắt), đăng nhập/đăng ký email/mật khẩu chạy bình thường, và `POST /auth/platform/oauth/google/begin` trả `400`.
3. **Google Platform OAuth thành công, Upstream PKCE `code_verifier` & Exactly-Once Callback**:
   - Đăng nhập Google (mô phỏng hoặc tài khoản thử) bằng email mới với `email_verified = true`.
   - Kỳ vọng: request tới Google chứa `code_challenge` + `code_challenge_method=S256` và `POST https://oauth2.googleapis.com/token` truyền đúng `code_verifier`; callback chỉ chứa `?platform_oauth_code=...` (không JWT trong URL); URL được xóa sạch qua React Router `navigate('/', { replace: true })` (`location.search` rỗng), `POST /auth/platform/oauth/complete` chỉ bắn **đúng 1 lần** kể cả sau `establishSession` re-render, hoàn tất vào `/console/dashboard` với vai trò `USER` (`tenantId: null`, `emailVerified: true`, `emailVerifiedAt != null`), không tạo `AppUser`, và đặt được mật khẩu tại `/console/account`.
4. **Facebook Lần Đầu (Synthetic `.invalid` `User.email`, `emailVerifiedAt = null`, Zero Extra Step & Zero Leakage)**:
   - Đăng nhập Facebook lần đầu vào Console (và kiểm chứng tương ứng trên luồng app khách) khi chưa có `User` thật trùng email.
   - Kỳ vọng: không hỏi thêm bước nào lúc đăng nhập; tạo `User` với `role = USER`, `User.email = fb.<sha256_32>@oauth.invalid`, **`emailVerifiedAt = null`**, và `OAuthIdentity.email` lưu email Facebook khai báo (hoặc `null` nếu không cấp email).
   - Kiểm tra JWT, `POST .../complete`, `GET /auth/account`, `GET /users/me`, `GET /users/verify-app-user`, `Topbar`, `RoleDashboard`, `UsersTab`, `AppUsersSubTab`, `MyAccountPage` và Demo Service UI (`http://localhost:3001`): **không bao giờ** hiển thị `.invalid`, `email` công khai là `null`, `emailVerified` là `false`; `/console/account` hiển thị `"Chưa có email xác minh"` + nhãn chưa xác minh (cùng `claimedEmail` chỉ ở dòng phụ chưa xác minh) và khóa nút đặt mật khẩu (`POST /auth/account/password` trả `401`). Đăng xuất và đăng nhập lại bằng chính Facebook đó: vào thẳng không hỏi bước phụ, `emailVerifiedAt` vẫn là `null`.
5. **Không Chặn Google/Đăng Ký Cùng Claimed Email & Chặn `.invalid` Đăng Ký**:
   - Ngay sau kịch bản 4 (tài khoản Facebook tổng hợp có `claimedEmail = alice@example.com`), thực hiện đăng nhập Google (`email = alice@example.com`, `email_verified = true`) hoặc `POST /auth/register` (`email = alice@example.com`).
   - Kỳ vọng: Google/register thành công tạo tài khoản thật `alice@example.com` độc lập hoàn toàn (không bị chặn bởi user Facebook tổng hợp, không tự gộp ngầm). Thử `POST /auth/register` với `fb.test@oauth.invalid`: bị từ chối `400 Bad Request`. Kiểm tra tạo `AppUser` cho cả user Facebook tổng hợp và user Google thật trong cùng app: `AppUser.email` không va chạm và Demo UI hiển thị đúng từng tài khoản.
6. **Hủy bỏ, lỗi Provider, State sai & Replay**:
   - Hủy tại consent (`?error=access_denied`), Google trả `email_verified = false`, gửi sai cookie `platform_oauth_state` hoặc dùng lại `platform_oauth_code`.
   - Kỳ vọng: không có phiên Console nào được cấp, hiển thị thông báo lỗi rõ ràng và cho phép thử lại.
7. **Trùng email `User` thật (`ACCOUNT_LINK_REQUIRED`) & Giới hạn MVP OAuth-only**:
   - Dùng Google/Facebook Console mang email trùng với một `User` **thật** đã có (`USER` có mật khẩu): hệ thống trả `409 ACCOUNT_LINK_REQUIRED`, không tự gộp và không tạo user tổng hợp; nhập đúng mật khẩu để liên kết thành công (nếu là Facebook, `emailVerifiedAt` giữ nguyên không tự nâng); thử sai 5 lần liên tiếp làm vô hiệu mã tạm.
   - Thử với tài khoản chỉ dùng OAuth có `User` thật chưa đặt mật khẩu và chưa có phiên platform: giữ `ACCOUNT_LINK_REQUIRED`, không gộp ngầm và hiển thị hướng dẫn khôi phục an toàn.
8. **Bảo vệ tài khoản `ADMIN`, Liên kết bằng phiên Platform (`/console/account` + `App.tsx`) & Audit Facebook Cũ**:
   - Tài khoản `ADMIN` hiện hữu thử Google/Facebook lần đầu tại `/` bị chặn bởi `ACCOUNT_LINK_REQUIRED`; sau khi liên kết qua mật khẩu hoặc bấm liên kết tại `/console/account` (`POST /auth/platform/oauth/:provider/link/begin` → callback `/console/account?platform_oauth_code=...` → `navigate('/console/account', { replace: true })` + `complete` **1 lần**), `ADMIN` đăng nhập lại bằng provider đó thành công và giữ nguyên `ADMIN`. Mọi `app_user` token truyền vào `linkToken` hoặc `/link/begin` đều bị trả `401`/`403`.
   - Khi đang có phiên Console, truy cập `/?platform_oauth_code=...` kích hoạt `AuthScreen` xử lý qua `platformCallbackActive` latch thay vì rơi callback và không lặp `/complete`.
   - Chạy kiểm tra đối soát chỉ đọc bản ghi Facebook cũ trước 007: xác nhận 0 migration phá hủy, 0 hạ cấp mù `emailVerifiedAt`.
9. **Bảo toàn cô lập Ứng dụng khách & `providerScope`**:
   - Khi `ACCOUNT_GOOGLE_*` / `ACCOUNT_FACEBOOK_*` đang bật và có phiên Console, ứng dụng khách mới vẫn tắt Google/Facebook; Demo Service vẫn yêu cầu chọn phương thức chủ động (không Console SSO); `providerScope` `'platform:*'` không rò rỉ vào `linkedAccounts` của app khách.
10. **Mobile (`320px`–`375px`), Accessibility & Song ngữ VI/EN**:
    - Thu hẹp viewport xuống `320px`–`375px` trên `/`, `/console/account`, `/?signin=<flowId>` và Demo UI: không tràn ngang, nút >= 44px, tên ứng dụng dài tự ngắt dòng.
    - Điều hướng bàn phím `Tab`/`Enter`, kiểm tra `role="alert"`, chuyển đổi EN ↔ VI đồng bộ cả nhãn email chưa xác minh.

---

## 4. Acceptance Reporting Matrix

| Hạng mục kiểm chứng | Quy tắc ghi trạng thái |
|---|---|
| Unit tests (`vitest`), SDK/Frontend/Backend/Demo build & lint | Chỉ ghi `PASS` khi chạy sau chỉnh sửa cuối cùng và toàn bộ test đạt không bỏ qua assertion |
| E2E tests (`platform-oauth.e2e-spec.ts`, `login-flow.e2e-spec.ts`) | Chạy trên DB riêng; ghi `PASS` kèm tên lệnh hoặc `NOT RUN` nếu không có DB test |
| Google / Facebook OAuth thật trên Console & Demo | Chỉ ghi `PASS` khi chạy end-to-end với tài khoản thử thật và callback công khai; nếu chỉ test bằng mock thì ghi `NOT VERIFIED (mocked OAuth PASS, live provider OAuth NOT VERIFIED)` |
## Credential ownership before live provider testing

- The Owner confirmed the old values under `ACCOUNT_*` belonged to a seeded client application; the newly supplied Google pair belongs to Auth Service Console. Never copy real ID/Secret values into this document.
- Console reads only `ACCOUNT_*`. The seeded application's `GOOGLE_*`/`FACEBOOK_*` environment values are optional seed inputs; each client application's runtime provider configuration is stored in its `OAuthProvider` records.
- For local Console Google login, register `http://localhost:2410/auth/platform/oauth/google/callback` on the dedicated Google Web OAuth client. For client applications, register `http://localhost:2410/auth/oauth/google/callback` on that application's Google client. Set `AUTH_PUBLIC_URL` explicitly and restart Auth Service after changing its environment.
- A Meta App ID change alters `platform:facebook:<clientId>` identity scope. Audit and bridge Facebook-only Console accounts through an existing authenticated method before replacing `ACCOUNT_FACEBOOK_*`; do not rewrite identities based on matching email.
