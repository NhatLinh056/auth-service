# Auth Service

Dịch vụ định danh trung tâm (Centralized Identity Provider): NestJS, Prisma 7, PostgreSQL và Developer Console React.

- **Developer Console public:** https://sso.toolhub.app/
- **Swagger API Docs public:** https://sso.toolhub.app/api
- **Health Check public:** https://sso.toolhub.app/health
- **Local:** http://localhost:2410

Trên server hiện tại, `PORT=2410` là cổng nội bộ và `AUTH_PUBLIC_URL=https://sso.toolhub.app` là origin HTTPS bên ngoài; Nginx chuyển HTTPS tới Auth Service. Console React được build vào `public/` và phục vụ cùng origin với API; Demo Service không phải thành phần bắt buộc của Auth Service. Không đưa `.env` thật lên GitHub.

## Khởi chạy Nhanh

Yêu cầu: PostgreSQL đang chạy và đã tạo database (mặc định: `CREATE DATABASE auth_service_db;`).

```powershell
# Cài phụ thuộc và cấu hình môi trường
npm install
if (-not (Test-Path .env)) { Copy-Item .env.example .env }

# Sinh Prisma Client và áp dụng migration
npx prisma generate --config prisma7.config.ts
npx prisma migrate deploy --config prisma7.config.ts

# Chạy API và Developer Console
npm run start:dev
```

## Triển khai trên server

Auth Service đang chạy sau Nginx tại `https://sso.toolhub.app/`; cổng Node nội bộ là `2410`. Giữ `.env` thật trên server, không tải lên GitHub. Dùng Node.js 24.x, PostgreSQL và một process PM2 fork.

```sh
cd ~/auth-service
npm ci --include=dev
./node_modules/.bin/prisma generate --config prisma7.config.ts
./node_modules/.bin/prisma migrate status --config prisma7.config.ts
npm run build
pm2 start ecosystem.config.cjs --only auth-service
curl -fsS http://127.0.0.1:2410/health
curl -fsS https://sso.toolhub.app/health
```

Chỉ chạy `prisma migrate deploy --config prisma7.config.ts` khi đã xem migration còn chờ và sao lưu database. Không chạy `seed`, `migrate dev` hoặc `db push` trên database public. Nếu sửa frontend, chạy `npm --prefix frontend run build`, tải asset mới vào `public/assets/` trước rồi tải `public/index.html` cuối cùng; không cần restart PM2 chỉ vì đổi file tĩnh.

## Nguyên tắc Kiến trúc & Bảo mật Cốt lõi

- **Mô hình Danh tính Độc lập:** `User` là thực thể định danh trung tâm toàn hệ sinh thái; `AppUser` là thành viên riêng trong từng ứng dụng khách. Quyền của Chủ ứng dụng (`isAppOwner`) và Chủ doanh nghiệp (`isTenantOwner`) tách rời tuyệt đối.
- **Multi-tenant Độc lập:** Mỗi User thuộc tối đa 1 Tenant (`User.tenantId` nullable); người chưa có tenant vẫn sử dụng ứng dụng bình thường. Tenant Owner có toàn quyền duyệt/loại thành viên và chuyển giao sở hữu.
- **Chống Chiếm đoạt Tài khoản (Anti-Takeover):** Tuyệt đối không tự gộp tài khoản khi đăng nhập OAuth trùng email (`ACCOUNT_LINK_REQUIRED`). Bắt buộc xác nhận mật khẩu hoặc phiên đăng nhập cũ để liên kết an toàn.
- **Service Handshake:** Kiểm soát giao tiếp Microservice qua header `X-App-Id` và `X-App-Token` 256-bit.

## Bảng Tra cứu API Chính

### 1. Xác thực & Tài khoản Nền tảng (Platform Auth & Account)

| Method | Endpoint | Quyền | Mô tả |
|---|---|---|---|
| `POST` | `/auth/register` | Public | Đăng ký tài khoản nền tảng mới |
| `POST` | `/auth/login` | Public | Đăng nhập tài khoản nền tảng, trả JWT |
| `GET` | `/auth/account` | Bearer (User) | Lấy thông tin tài khoản hiện hành |
| `POST` | `/auth/account/password` | Bearer (User) | Đổi mật khẩu hoặc tạo mật khẩu cho tài khoản OAuth |

### 2. Tích hợp Ứng dụng & Luồng OAuth (Client Apps & OAuth Flows)

| Method | Endpoint | Quyền | Mô tả |
|---|---|---|---|
| `GET` | `/auth/verify-service` | `X-App-Id`, `X-App-Token` | Xác thực danh tính Microservice |
| `GET` | `/auth/providers` | `X-App-Id`, `X-App-Token` | Danh sách provider OAuth đang bật của ứng dụng |
| `POST` | `/auth/flows` | `X-App-Id`, `X-App-Token` | Khởi tạo phiên Centralized Login Flow |
| `GET` | `/auth/flows/:id` | Public | Thông tin hiển thị của Login Flow |
| `POST` | `/auth/flows/:id/password` | Public | Đăng nhập email/mật khẩu trong luồng tập trung (trả `redirectUrl` chứa `code`/`state`, không trả platform JWT) |
| `POST` | `/auth/flows/:id/session` | Bearer (User) | Bị vô hiệu hóa (trả `403 Forbidden`, fail closed) — mỗi app khách yêu cầu xác thực lại độc lập, không SSO bằng phiên Console |
| `POST` | `/auth/flows/:id/oauth/:provider/begin` | Public | Bắt đầu OAuth trong luồng tập trung |
| `POST` | `/auth/flows/:id/oauth/complete` | Public | Hoàn tất OAuth và liên kết danh tính an toàn (trả `redirectUrl` chứa `code`/`state`) |
| `GET` | `/auth/oauth/:provider` | Public | Bắt đầu luồng Direct OAuth (PKCE, state) |
| `GET` | `/auth/oauth/:provider/callback` | OAuth Provider | Callback điều hướng từ Google / Facebook |
| `POST` | `/auth/oauth/exchange` | `X-App-Id`, `X-App-Token` | Đổi mã đăng nhập dùng 1 lần lấy App JWT |
| `GET` | `/users/verify-app-user` | `X-App-Id`, `X-App-Token` + Bearer | Xác thực JWT ứng dụng và trả context quyền |

### 3. Quản lý Ứng dụng Khách (Developer Console)

| Method | Endpoint | Quyền | Mô tả |
|---|---|---|---|
| `GET` | `/applications` | Bearer (User / Admin) | Danh sách ứng dụng |
| `POST` | `/applications` | Bearer (User) | Tạo ứng dụng khách mới |
| `GET` | `/applications/:id` | Bearer (Owner / Admin) | Chi tiết cấu hình ứng dụng |
| `PATCH` | `/applications/:id` | Bearer (Owner / Admin) | Cập nhật tên, danh sách Allowed Redirect URIs |
| `DELETE` | `/applications/:id` | Bearer (Owner / Admin) | Xóa ứng dụng |
| `POST` | `/applications/:id/regenerate-token` | Bearer (Owner / Admin) | Cấp lại AppToken bảo mật |
| `GET` | `/applications/:id/users` | Bearer (Owner / Admin) | Danh sách người dùng của ứng dụng |
| `GET` | `/applications/:id/auth-methods` | Bearer (Owner / Admin) | Danh sách phương thức OAuth và nguồn credential của app |
| `PATCH` | `/applications/:id/auth-methods/:provider` | Bearer (Owner / Admin) | Cập nhật Client ID / Secret riêng của app (từ chối `400` nếu bật khi chưa đủ cặp) |
| `POST` | `/applications/:id/auth-methods/:provider/toggle` | Bearer (Owner / Admin) | Bật / tắt phương thức OAuth (từ chối `400` nếu nguồn credential đã chọn chưa sẵn sàng) |

> **Nguồn credential:** Ứng dụng mới chọn `SHARED` cho Google/Facebook và dùng credential trung tâm của Auth Service khi cặp tương ứng đã sẵn sàng. Chủ app có thể chọn `APP_CONFIGURED` để nhập cặp riêng. API và Console UI chỉ cho bật provider khi nguồn đang chọn có đủ credential; không tự chuyển nguồn khi thiếu cấu hình.

### 4. Quản lý Doanh nghiệp (Multi-tenant & Memberships)

| Method | Endpoint | Quyền | Mô tả |
|---|---|---|---|
| `GET` | `/tenants` | Bearer (User) | Danh sách doanh nghiệp công khai |
| `POST` | `/tenants` | Bearer (User) | Tạo doanh nghiệp mới (trở thành Tenant Owner) |
| `GET` | `/tenants/me` | Bearer (User) | Doanh nghiệp của tôi và trạng thái yêu cầu |
| `GET` | `/tenants/:id` | Bearer (User) | Xem chi tiết doanh nghiệp |
| `PATCH` | `/tenants/:id` | Bearer (Tenant Owner) | Cập nhật tên hoặc mô tả doanh nghiệp |
| `DELETE` | `/tenants/:id` | Bearer (Tenant Owner) | Xóa doanh nghiệp (khi không còn thành viên khác) |
| `POST` | `/tenants/:id/transfer` | Bearer (Tenant Owner) | Chuyển quyền chủ doanh nghiệp cho thành viên |
| `DELETE` | `/tenants/:id/members/:userId` | Bearer (Tenant Owner) | Xóa thành viên khỏi doanh nghiệp |
| `POST` | `/tenants/join` | Bearer (User) | Gửi yêu cầu xin gia nhập doanh nghiệp |
| `GET` | `/tenants/join-request/my` | Bearer (User) | Xem yêu cầu gia nhập của bản thân |
| `POST` | `/tenants/join-request/:id/cancel` | Bearer (User) | Hủy yêu cầu gia nhập đang chờ |
| `GET` | `/tenants/:id/join-requests` | Bearer (Tenant Owner) | Danh sách yêu cầu xin gia nhập |
| `POST` | `/tenants/join-requests/:id/approve` | Bearer (Tenant Owner) | Phê duyệt thành viên mới |
| `POST` | `/tenants/join-requests/:id/reject` | Bearer (Tenant Owner) | Từ chối yêu cầu gia nhập |
| `POST` | `/tenants/leave` | Bearer (Member) | Rời khỏi doanh nghiệp |
| `GET` | `/tenants/:id/audit` | Bearer (Tenant Owner) | Xem nhật ký audit của doanh nghiệp |

### 5. Quản trị Nền tảng (Platform Super Admin)

| Method | Endpoint | Quyền | Mô tả |
|---|---|---|---|
| `GET` | `/users` | Bearer (Super Admin) | Danh sách người dùng toàn hệ thống |
| `GET` | `/users/:id` | Bearer (Super Admin) | Chi tiết thông tin người dùng |
| `PATCH` | `/users/:id` | Bearer (Super Admin) | Cập nhật vai trò / thông tin người dùng |
| `DELETE` | `/users/:id` | Bearer (Super Admin) | Xóa người dùng (không xóa tài khoản còn là chủ) |
| `GET` | `/tenants/audit` | Bearer (Super Admin) | Xem toàn bộ nhật ký audit doanh nghiệp |
| `POST` | `/tenants/:id/admin-transfer` | Bearer (Super Admin) | Can thiệp chuyển chủ tenant (kèm lý do) |

## Lưu ý Triển khai

- **Build Frontend Console:** Mã nguồn React nằm tại `frontend/`. Chạy `npm --prefix frontend run build`; Vite ghi trực tiếp `index.html` và asset vào `public/`. Khi cập nhật file tĩnh trên server, tải asset mới trước rồi tải `public/index.html` cuối cùng. Không cần khởi động lại PM2 chỉ vì thay file tĩnh.
- **In-Memory State:** Yêu cầu đăng nhập, PKCE state và mã tạm lưu trong bộ nhớ tiến trình (TTL 60s - 300s, tối đa 5 lần thử).
- **Vận hành:** Chạy một process fork bằng [ecosystem.config.cjs](ecosystem.config.cjs); kiểm tra `pm2 status`, log và `https://sso.toolhub.app/health` sau mỗi lần cập nhật backend. Không chạy seed hoặc migration phát triển trên database public. Xem [Triển khai trên server](#triển-khai-trên-server).

---

## Hướng dẫn Tích hợp REST cho Backend Ngoài (Framework Agnostic)

Dành cho bất kỳ backend nào (NestJS, FastAPI, Spring Boot, Go, Express, NextJS, Python, Java, v.v.) muốn sử dụng Auth Service để đăng nhập và bảo vệ API mà không dùng SDK Node.js.

> **Nếu ứng dụng của bạn viết bằng NestJS:** Bạn nên sử dụng gói SDK client chính thức (`auth-service-client` v1.1.0) qua **NestJS Adapter** (`auth-service-client/nest`) gồm `AuthModule`, `AuthGuard`, `@CurrentUser()` cùng controller tự động quản lý đăng nhập tập trung (`GET /auth/login` -> `POST /auth/flows` -> `ClientSignIn`, yêu cầu xác thực lại tường minh trên từng ứng dụng và không SSO bằng phiên Console), direct OAuth cũ, callback và logout. SDK tự động quản lý PKCE/state và xác thực token fail closed. Xem [README SDK](../auth-client/README.md) và mục **Tích hợp** trong Developer Console (`/console/quickstart`).
>
> **Phân biệt credential:** `AppID`/`AppToken` xác thực backend ứng dụng khách với Auth Service. `ACCOUNT_GOOGLE_*` và `ACCOUNT_FACEBOOK_*` là credential của chính Auth Service, dùng cho Console và ứng dụng chọn `SHARED`; secret chỉ ở backend Auth Service. Ứng dụng chọn `APP_CONFIGURED` có thể nhập credential riêng qua `PATCH /applications/:id/auth-methods/:provider`. Chức năng tự tạo Google/Meta OAuth client chưa được triển khai.

### 1. Nguyên tắc bảo mật bắt buộc
- **AppToken ở Backend:** `X-App-Id` và `X-App-Token` chỉ được lưu ở backend (biến môi trường), tuyệt đối không để lộ ra frontend hoặc URL.
- **Redirect URI Allowlist & Dynamic Public Callback:** URL callback phải được khai báo chính xác trong Developer Console (`Allowed Redirect URIs`). Khi triển khai công khai (staging/production/tunnel), đặt `AUTH_PUBLIC_URL=https://<auth-domain>` trên Auth Service (để callback OAuth ngoài tự sinh động theo domain công khai) và đặt `REDIRECT_URI=https://<app-domain>/auth/callback` trên app khách (bắt buộc HTTPS ngoài `localhost`/`127.0.0.1`).
- **PKCE & State:** Mỗi lần đăng nhập sinh một `state` ngẫu nhiên (>= 32 ký tự) và cặp PKCE (verifier 43–128 ký tự base64url, `codeChallenge = base64url(sha256(verifier))`). Lưu trong session trình duyệt.
- **Mã Authorization Code 60s:** Code trả về ở callback có thời hạn 60 giây và chỉ dùng được một lần.
- **Fail Closed:** Khi Auth Service gặp sự cố hoặc timeout, API bảo vệ phải từ chối truy cập (401/403/502).

### 2. Quy trình Tích hợp REST Chuẩn (Khuyến nghị: Một nút Đăng nhập Tập trung)

#### Bước 1A (Khuyến nghị): Khởi tạo Đăng nhập Tập trung (`POST /auth/flows`)
Frontend của ứng dụng khách chỉ cần **một nút Đăng nhập** trỏ về route backend của chính nó (ví dụ `GET /auth/login`). Backend ứng dụng khách tạo `verifier`, `codeChallenge` (S256), `state`, lưu vào cookie phiên HttpOnly, rồi gọi `POST /auth/flows` kèm `X-App-Id`/`X-App-Token`:
```http
POST /auth/flows HTTP/1.1
Host: localhost:2410
Content-Type: application/json
X-App-Id: <APP_ID>
X-App-Token: <APP_TOKEN>

{
  "redirectUri": "https://your-app.example.com/auth/callback",
  "codeChallenge": "<S256_CHALLENGE>",
  "state": "<RANDOM_STATE>"
}
```
Auth Service trả về `{ "authorizeUrl": "<AUTH_PUBLIC_URL>/?signin=<flowId>" }`. Backend app khách chuyển hướng trình duyệt (302) tới `authorizeUrl` — trang đăng nhập chung của Auth Service (email/mật khẩu và Google/Facebook nếu app đó đã cấu hình và bật).

#### Bước 1B (Chỉ giữ tương thích ngược): Direct OAuth Broker (`GET /auth/oauth/:provider`)
Dành cho ứng dụng cũ muốn đi thẳng sang Google hoặc Facebook (yêu cầu provider đã bật và nguồn credential đã chọn sẵn sàng):
```http
GET /auth/oauth/google?app_id=<APP_ID>&redirect_uri=<ENCODED_REDIRECT_URI>&code_challenge=<S256_CHALLENGE>&state=<RANDOM_STATE> HTTP/1.1
Host: localhost:2410
```
*Lưu ý bảo mật*: Endpoint này là Public và chỉ nhận `app_id` (không nhận `AppToken`). `AppToken` được kiểm tra tại Bước 3 khi đổi code.

#### Bước 2: Điều hướng người dùng và nhận Callback
Sau khi người dùng xác thực tại Auth Service (hoặc Google/Facebook), Auth Service chuyển hướng trình duyệt về callback của ứng dụng khách kèm mã authorization code (TTL 60s) và state:
`GET https://your-app.example.com/auth/callback?code=<code>&state=<state>`

#### Bước 3: Đổi Code lấy Token tại Callback (`POST /auth/oauth/exchange`)
Khi Auth Service chuyển hướng về `http://my-service.com/auth/callback?code=<code>&state=<state>`:
1. Backend kiểm tra `state` query param khớp với `state` trong session trình duyệt.
2. Xóa transaction khỏi session (chống dùng lại).
3. Gửi request đổi code:
```http
POST /auth/oauth/exchange HTTP/1.1
Host: localhost:2410
Content-Type: application/json
X-App-Id: <APP_ID>
X-App-Token: <APP_TOKEN>

{
  "code": "<code>",
  "verifier": "<PKCE_VERIFIER>"
}
```
Phản hồi 200:
```json
{
  "accessToken": "eyJhbGciOi...",
  "user": {
    "id": "app_user_id",
    "userId": "platform_user_id",
    "email": "user@example.com",
    "role": "USER",
    "provider": "GOOGLE"
  }
}
```

#### Bước 4: Bảo vệ API ứng dụng (`GET /users/verify-app-user`)
Khi client gọi API có header `Authorization: Bearer <token>`, backend xác thực trực tuyến:
```http
GET /users/verify-app-user HTTP/1.1
Host: localhost:2410
Authorization: Bearer <token>
X-App-Id: <APP_ID>
X-App-Token: <APP_TOKEN>
```
Phản hồi 200:
```json
{
  "id": "app_user_id",
  "userId": "platform_user_id",
  "email": "user@example.com",
  "role": "USER",
  "appRole": "USER",
  "appId": "<APP_ID>",
  "isAppOwner": false,
  "tenantId": null,
  "tenantName": null,
  "isTenantOwner": false
}
```
Nếu mã trả về là 401 hoặc 403, hoặc token `appId` khác `X-App-Id`, backend từ chối truy cập ngay lập tức.

Ứng dụng NestJS nên dùng [SDK](../auth-client/README.md); phần REST ở trên dành cho backend tự tích hợp khi không dùng SDK.
### OAuth credentials for Console and client applications

`ACCOUNT_GOOGLE_CLIENT_ID`/`ACCOUNT_GOOGLE_CLIENT_SECRET` and `ACCOUNT_FACEBOOK_CLIENT_ID`/`ACCOUNT_FACEBOOK_CLIENT_SECRET` are server-only Auth Service credentials. They serve Console login and client applications set to `SHARED`. Register **both** `${AUTH_PUBLIC_URL}/auth/platform/oauth/{provider}/callback` and `${AUTH_PUBLIC_URL}/auth/oauth/{provider}/callback` with the corresponding Google/Meta client. Provider branding comes from the selected Google project or Meta app, so app owners do not need their own project for shared login.

New applications use `SHARED` by default when the central pair is configured. Existing provider rows remain `APP_CONFIGURED`, using their stored ID/Secret until the owner switches mode. The mode identifies credential source, not project ownership: two Google clients in the same project can show the same brand. A provider can be enabled only when its selected source is ready; no automatic fallback. Apply the additive `20261212130000_add_oauth_credential_mode` migration before deploying the backend. Keep real secrets in ignored `.env` or a server secret store; never place them in docs or frontend assets.
