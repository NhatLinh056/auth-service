# Hệ thống Xác thực Microservices

**Auth Service là ứng dụng chính**: backend định danh, API và Developer Console cùng chạy trên một origin. **Demo Service chỉ là ứng dụng khách mẫu** dùng SDK; không cần triển khai Demo để Auth Service hoạt động.

Kiến trúc định danh tập trung (Centralized Identity Provider) và ứng dụng khách (Client Service) xây dựng trên nền tảng NestJS, Prisma 7 và PostgreSQL.

## 1. Dịch vụ & Địa chỉ Truy cập

| Dịch vụ | Vai trò | Địa chỉ | Tài liệu |
|---|---|---|---|
| **Auth Service** | Identity Provider trung tâm, Developer Console, Multi-tenant | https://sso.toolhub.app/ (public); http://localhost:2410 (local) | [Xem chi tiết](auth-service/README.md) |
| **Demo Service** | Client Microservice tích hợp OAuth & API bảo vệ | http://localhost:3001 | [Xem chi tiết](demo-service/README.md) |

- **Swagger API Docs (Auth Service):** https://sso.toolhub.app/api
- **Health Check (public):** https://sso.toolhub.app/health
- **Handshake Status (Demo Service):** http://localhost:3001/status
- **API Bảo vệ minh họa:** `GET http://localhost:3001/auth/protected` (Yêu cầu Bearer JWT)

---

## 2. Tổng hợp API Hệ thống

| Phân hệ | Cổng | API tiêu biểu | Chi tiết |
|---|---|---|---|
| **Định danh & OAuth** | Port 2410 | `/auth/login`, `/auth/flows`, `/auth/oauth/exchange`, `/users/verify-app-user` | [Auth API](auth-service/README.md#1-xác-thực--tài-khoản-nền-tảng-platform-auth--account) |
| **Quản lý Ứng dụng** | Port 2410 | `/applications`, `/applications/:id/auth-methods` (Google / Facebook) | [App API](auth-service/README.md#3-quản-lý-ứng-dụng-khách-developer-console) |
| **Doanh nghiệp (Multi-tenant)** | Port 2410 | `/tenants`, `/tenants/:id/transfer`, `/tenants/join`, `/tenants/audit` | [Tenant API](auth-service/README.md#4-quản-lý-doanh-nghiệp-multi-tenant--memberships) |
| **Quản trị Nền tảng** | Port 2410 | `/users`, `/tenants/:id/admin-transfer`, `/tenants/audit` | [Admin API](auth-service/README.md#5-quản-trị-nền-tảng-platform-super-admin) |
| **Ứng dụng Khách Demo** | Port 3001 | `/status`, `/auth/login`, `/auth/callback`, `/auth/logout`, `/auth/protected` | [Demo API](demo-service/README.md#2-bảng-tra-cứu-api) |

---

## 3. Phân quyền Độc lập 4 Cấp

Hệ thống phân tách quyền theo nguyên tắc độc lập hoàn toàn, không chồng chéo:
- **Super Admin (`Role.ADMIN`):** Quản trị toàn platform, xem audit toàn hệ thống, can thiệp chuyển chủ tenant kèm lý do. Token ứng dụng bị chặn hoàn toàn khỏi cấp này.
- **Application Owner (`isAppOwner`):** Quản lý cấu hình ứng dụng khách, AppID/AppToken và phương thức OAuth trong Developer Console.
- **Tenant Owner (`isTenantOwner`):** Quản lý nội bộ doanh nghiệp, duyệt/loại thành viên và chuyển giao quyền chủ sở hữu.
- **End-User (`Role.USER`):** Khách hàng của ứng dụng hoặc thành viên doanh nghiệp. Người dùng chưa có doanh nghiệp (`tenantId: null`) vẫn sử dụng ứng dụng bình thường.

---

## 4. Nguyên tắc Bảo mật Cốt lõi

1. **OAuth 2.0 + PKCE (S256) & State:** Tuyệt đối không truyền JWT qua URL. Sử dụng mã code dùng 1 lần (TTL 60s) trao đổi an toàn qua backend.
2. **Chống Chiếm đoạt Tài khoản (Anti-Account Takeover):** Không tự động gộp tài khoản khi trùng email. Yêu cầu xác nhận mật khẩu hoặc phiên đăng nhập cũ (`ACCOUNT_LINK_REQUIRED`).
3. **Service-to-Service Trust:** Mọi giao tiếp giữa Demo Service và Auth Service đều được bảo vệ bằng header `X-App-Id` và `X-App-Token` 256-bit.
4. **App-scoped Token:** JWT cấp cho ứng dụng khách bị cô lập chặt chẽ theo `appId`, chống tấn công IDOR và dùng token chéo ứng dụng.

---

## 5. Triển khai & Khởi chạy trên Máy khác

Yêu cầu hệ thống: Node.js 24.x (phiên bản đã kiểm thử khi triển khai) và PostgreSQL. Khi chạy local, tạo sẵn database, mặc định là `auth_service_db`.

```sql
-- Chạy lệnh tạo database trong PostgreSQL nếu chưa có:
CREATE DATABASE auth_service_db;
```

### Bước 1: Khởi chạy Auth Service (Port 2410)
```powershell
cd auth-service
npm install
if (-not (Test-Path .env)) { Copy-Item .env.example .env }

# Sinh client và áp dụng migration database
npx prisma generate --config prisma7.config.ts
npx prisma migrate deploy --config prisma7.config.ts

npm run start:dev
```

### Bước 2: Khởi chạy Demo Service (Port 3001)
Mở Terminal thứ 2:
```powershell
cd demo-service
npm install
if (-not (Test-Path .env)) { Copy-Item .env.example .env }

npm run start:dev
```

> **Kết nối Microservice:** Mở [Developer Console](https://sso.toolhub.app/), tạo ứng dụng mới và khai báo callback trong **Allowed Redirect URIs** (ví dụ `http://localhost:3001/auth/callback` khi chạy local; ứng dụng public cần callback HTTPS). Copy `AppID` và `AppToken` vào backend của ứng dụng khách; Demo chỉ là ví dụ. Nút `GET /auth/login` mở trang đăng nhập chung của Auth Service. Google/Facebook có thể dùng credential chung của Auth Service khi phương thức tương ứng đã bật; chủ app cũng có thể chọn credential riêng. Xem [hướng dẫn SDK NestJS](auth-client/README.md) và [hướng dẫn triển khai](specs/011-public-readiness-ui/deploy.md).

**Trạng thái nghiệm thu:** HTTPS, health/database, giao diện build và SDK public đã được kiểm tra. Luồng đăng nhập Google/Facebook từ một ứng dụng NestJS mới và vận hành dài hạn vẫn cần kiểm thử thực tế; xem [bằng chứng](specs/011-public-readiness-ui/verification.md).
