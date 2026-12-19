# Hệ thống Xác thực Microservices

Dịch vụ định danh tập trung (Centralized Identity Provider) cho nhiều ứng dụng, xây dựng bằng NestJS, Prisma 7 và PostgreSQL.

- **Auth Service** là ứng dụng chính: backend định danh, REST API và Developer Console (React) chạy chung một origin.
- **Auth Client SDK** (`auth-service-client`) giúp ứng dụng NestJS tích hợp đăng nhập chỉ với vài dòng cấu hình.
- **Demo Service** là ứng dụng khách mẫu dùng SDK. Auth Service hoạt động độc lập, không cần triển khai Demo.

## 1. Cấu trúc kho mã

| Thư mục | Vai trò | Tài liệu |
|---|---|---|
| [`auth-service/`](auth-service) | Identity Provider, Developer Console, quản lý Application, Tenant và quản trị hệ thống | [README](auth-service/README.md) |
| [`auth-client/`](auth-client) | SDK `auth-service-client` (client REST và adapter NestJS `auth-service-client/nest`) | [README](auth-client/README.md) |
| [`demo-service/`](demo-service) | Ứng dụng khách mẫu: đăng nhập, profile, logout và một API được bảo vệ | [README](demo-service/README.md) |

## 2. Địa chỉ truy cập

| Dịch vụ | Public | Local |
|---|---|---|
| Developer Console | https://sso.toolhub.app/ | http://localhost:2410 |
| Swagger API Docs | https://sso.toolhub.app/api | http://localhost:2410/api |
| Health Check | https://sso.toolhub.app/health | http://localhost:2410/health |
| Demo Service | — | http://localhost:3001 |

Demo Service cung cấp `GET /status` (kiểm tra kết nối với Auth Service) và `GET /auth/protected` (API minh họa, yêu cầu Bearer JWT hoặc phiên đăng nhập).

## 3. Tổng hợp API

| Phân hệ | API tiêu biểu | Chi tiết |
|---|---|---|
| Định danh & OAuth | `/auth/login`, `/auth/flows`, `/auth/oauth/exchange`, `/users/verify-app-user` | [Auth API](auth-service/README.md#1-xác-thực--tài-khoản-nền-tảng-platform-auth--account) |
| Quản lý ứng dụng | `/applications`, `/applications/:id/auth-methods` | [App API](auth-service/README.md#3-quản-lý-ứng-dụng-khách-developer-console) |
| Doanh nghiệp (Tenant) | `/tenants`, `/tenants/join`, `/tenants/:id/transfer`, `/tenants/audit` | [Tenant API](auth-service/README.md#4-quản-lý-doanh-nghiệp-multi-tenant--memberships) |
| Quản trị nền tảng | `/users`, `/tenants/:id/admin-transfer`, `/tenants/audit` | [Admin API](auth-service/README.md#5-quản-trị-nền-tảng-platform-super-admin) |
| Demo Service | `/status`, `/auth/login`, `/auth/callback`, `/auth/logout`, `/auth/protected` | [Demo API](demo-service/README.md#2-bảng-tra-cứu-api) |

## 4. Mô hình phân quyền

Các vai trò được kiểm tra độc lập từ database, không vai trò nào kéo theo vai trò khác:

- **System Admin (`Role.ADMIN`):** quản trị toàn nền tảng, xem audit toàn hệ thống, chuyển chủ tenant kèm lý do. Token ứng dụng khách không dùng được cho cấp này.
- **App Owner (`Application.userId`):** quản lý cấu hình ứng dụng, AppID/AppToken, Allowed Redirect URIs và phương thức đăng nhập Google/Facebook.
- **Tenant Owner (`Tenant.ownerUserId`):** duyệt hoặc loại thành viên, chuyển giao quyền sở hữu doanh nghiệp.
- **User (`Role.USER`):** người dùng cuối. Mỗi User thuộc tối đa một Tenant (`User.tenantId` có thể `null`); người chưa có tenant vẫn đăng nhập và dùng ứng dụng bình thường.

## 5. Nguyên tắc bảo mật

1. **OAuth 2.0 + PKCE (S256) và state gắn trình duyệt:** không truyền JWT qua URL; ứng dụng nhận authorization code dùng một lần (TTL 60 giây) rồi đổi lấy token ở backend.
2. **Chống chiếm đoạt tài khoản:** không tự gộp tài khoản khi trùng email. Việc liên kết danh tính cần xác nhận mật khẩu hoặc phiên đăng nhập cũ (`ACCOUNT_LINK_REQUIRED`).
3. **Xác thực service-to-service:** backend ứng dụng khách gọi Auth Service bằng header `X-App-Id` và `X-App-Token`. AppToken chỉ nằm ở backend.
4. **JWT theo từng ứng dụng:** token gắn với `appId`, chặn dùng token chéo ứng dụng và truy cập trái phép (IDOR).
5. **Redirect allowlist:** callback phải khớp chính xác danh sách Allowed Redirect URIs của Application.

## 6. Chạy trên máy local

Yêu cầu: Node.js 24.x và PostgreSQL. Tạo database trước (mặc định `auth_service_db`):

```sql
CREATE DATABASE auth_service_db;
```

### Bước 1: Auth Service (cổng 2410)

```powershell
cd auth-service
npm install
if (-not (Test-Path .env)) { Copy-Item .env.example .env }

npx prisma generate --config prisma7.config.ts
npx prisma migrate deploy --config prisma7.config.ts

npm run start:dev
```

Mở http://localhost:2410, đăng ký tài khoản, tạo Application và thêm callback vào **Allowed Redirect URIs** (ví dụ `http://localhost:3001/auth/callback`).

### Bước 2: Demo Service (cổng 3001, tùy chọn)

```powershell
cd demo-service
npm install
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
# Điền APP_ID và APP_TOKEN của Application vừa tạo vào .env
npm run start:dev
```

Nút **Đăng nhập** trên Demo gọi `GET /auth/login` và mở trang đăng nhập chung của Auth Service (email/mật khẩu, Google hoặc Facebook tùy phương thức đang bật). Google/Facebook có thể dùng credential chung của Auth Service hoặc credential riêng do App Owner cấu hình.

## 7. Tích hợp vào ứng dụng của bạn

- **NestJS:** dùng SDK, xem [auth-client/README.md](auth-client/README.md).
- **Framework khác:** gọi REST API trực tiếp, xem [hướng dẫn tích hợp REST](auth-service/README.md#hướng-dẫn-tích-hợp-rest-cho-backend-ngoài-framework-agnostic).
- **Triển khai server:** xem [auth-service/README.md](auth-service/README.md#triển-khai-trên-server).

Ứng dụng public cần dùng callback HTTPS. Không đưa file `.env` thật, AppToken hay OAuth secret lên GitHub.
