# Auth Service Client SDK (`auth-service-client`)

SDK dành cho ứng dụng khách độc lập. Auth Service có thể vận hành và public mà không cần cài hoặc chạy Demo Service. Khi tích hợp trên server công khai, đặt `AUTH_SERVICE_URL` tới Auth Service có thể truy cập từ backend ứng dụng và `REDIRECT_URI` tới callback HTTPS của chính ứng dụng đó.

Bộ thư viện chính thức tích hợp xác thực và bảo vệ API bằng **Auth Service** cho các ứng dụng **NestJS** (`auth-service-client/nest`).

---

## 1. Cấu hình trên Developer Console

1. Truy cập Developer Console của Auth Service (`https://sso.toolhub.app/`). Khi phát triển Auth Service trên máy cá nhân, có thể dùng `http://localhost:2410`.
2. Tạo Application mới và lấy thông tin nội bộ của Auth Service:
   - `AppID`: Định danh ứng dụng trong Auth Service (ví dụ: `app_1234567890abcdef12345678`), thuộc chủ sở hữu ứng dụng (`Application.userId`).
   - `AppToken`: Khóa bí mật máy chủ backend của Auth Service (ví dụ: `apt_1234567890abcdef...`), chỉ lưu ở backend.
3. Khai báo **Allowed Redirect URIs**:
   - Thêm URL callback backend của ứng dụng vào allowlist, ví dụ: `http://localhost:3001/auth/callback` (local) hoặc `https://<public-domain>/auth/callback` (staging/production; bắt buộc HTTPS ngoài `localhost`/`127.0.0.1`).
4. Bật và cấu hình Provider (tùy chọn, độc lập với `AppID/AppToken`):
   - Email/mật khẩu hoạt động mặc định trên trang đăng nhập tập trung của Auth Service.
   - **Ứng dụng mới dùng Google/Facebook qua Auth Service** khi credential trung tâm đã sẵn sàng. Chủ app không cần tạo Client ID/Secret. Nếu cần dùng credential đã nhập cho app, chọn chế độ đó trong mục OAuth; `AppID/AppToken` nội bộ vẫn chỉ ở backend ứng dụng.

---

## 2. Cài đặt SDK

Gói SDK được phân phối dưới dạng file tarball chuẩn (`.tgz`) phiên bản 1.1.0:

```bash
# Cài đặt trực tiếp từ endpoint Auth Service (kèm dotenv):
npm install dotenv https://sso.toolhub.app/sdk/auth-service-client-1.1.0.tgz

# Hoặc tải file tarball về thư mục dự án và cài đặt (đường dẫn cục bộ):
npm install dotenv ./auth-service-client-1.1.0.tgz
```

---

## 3. Cấu hình Môi trường (`.env`)

Tạo file `.env` tại thư mục gốc backend (AppToken là khóa bí mật máy chủ, tuyệt đối không đưa ra frontend hay commit lên git):

```env
PORT=3001
AUTH_SERVICE_URL=https://sso.toolhub.app
APP_ID=app_1234567890abcdef12345678
APP_TOKEN=apt_1234567890abcdef...
# Local dev: http://localhost:3001/auth/callback
# Public deployment / tunnel: https://your-app.example.com/auth/callback (phải khớp Allowed Redirect URIs)
REDIRECT_URI=http://localhost:3001/auth/callback
NODE_ENV=development
```

> **Triển khai qua domain / tunnel công khai (Dynamic Public Callback):** Chỉ cần cập nhật `REDIRECT_URI=https://<public-domain>/auth/callback` trong `.env` và đăng ký chính xác URL đó trong **Allowed Redirect URIs** trên Developer Console. `AuthModule.forRoot` dùng `publicAppUrl: new URL(process.env.REDIRECT_URI!).origin` để tự động đồng bộ Origin kiểm tra CSRF và callback mà không cần sửa code. Ngoài `localhost`/`127.0.0.1`, Auth Service bắt buộc callback phải là `https://`.

---

## 4. Tích hợp NestJS (`auth-service-client/nest`)

### Bước 1: Đăng ký `AuthModule` trong `app.module.ts`

`AuthModule` tự động quản lý route khởi tạo đăng nhập tập trung (`GET /auth/login`), các route direct provider cũ (`GET /auth/login/google`, `GET /auth/login/facebook`), callback đổi mã lấy cookie phiên HttpOnly và đăng xuất an toàn chống Forced-Logout CSRF:

```typescript
import 'dotenv/config';
import { Module } from '@nestjs/common';
import { AuthModule } from 'auth-service-client/nest';
import { AppController } from './app.controller.js';

@Module({
  imports: [
    AuthModule.forRoot({
      authServiceUrl: process.env.AUTH_SERVICE_URL!,
      appId: process.env.APP_ID!,
      appToken: process.env.APP_TOKEN!,
      redirectUri: process.env.REDIRECT_URI!,
      publicAppUrl: new URL(process.env.REDIRECT_URI!).origin,
      successRedirect: '/profile', // Tự động chuyển hướng về đây sau khi đăng nhập thành công
    }),
  ],
  controllers: [AppController],
})
export class AppModule {}
```

### Bước 2: Bảo vệ API với `AuthGuard` và nhận profile qua `@CurrentUser()` trong Controller

```typescript
import { Controller, Get, UseGuards } from '@nestjs/common';
import { AuthGuard, CurrentUser, type AppUserProfile } from 'auth-service-client/nest';

@Controller()
export class AppController {
  // Tuyến /profile được bảo vệ bởi AuthGuard (chuyển hướng về đây sau khi đăng nhập thành công)
  @Get('profile')
  @UseGuards(AuthGuard)
  getProfile(@CurrentUser() user: AppUserProfile) {
    return {
      message: 'Đăng nhập thành công!',
      user,
    };
  }

  // Tuyến API nội bộ được bảo vệ bởi AuthGuard (tự động xác minh trực tuyến fail-closed)
  @Get('api/protected')
  @UseGuards(AuthGuard)
  getProtectedResource(@CurrentUser() user: AppUserProfile) {
    return {
      message: 'Xác thực thành công!',
      user,
    };
  }
}
```

### Bước 3: Một nút Đăng nhập trên Frontend (One-Button Login)

Khuyến nghị mọi ứng dụng mới chỉ đặt **một nút Đăng nhập duy nhất** trỏ tới `GET /auth/login` để mở trang đăng nhập chung của Auth Service (người dùng chủ động chọn email/mật khẩu hoặc Google/Facebook nếu app đã cấu hình và bật):

```html
<!-- Một nút duy nhất mở trang đăng nhập chung của Auth Service -->
<a href="/auth/login" class="btn-login">Đăng nhập</a>

<!-- Đăng xuất an toàn (POST cùng origin xóa cookie HttpOnly app_session) -->
<script>
  async function logout() {
    await fetch('/auth/logout', { method: 'POST', credentials: 'include' });
    window.location.reload();
  }
</script>
```

---

## 5. Bảng Tra cứu 5 Tuyến đường do SDK Tự động Cung cấp (`/auth/*`)

Khi đăng ký `AuthModule`, SDK tự động cung cấp `AuthCallbackController` quản lý 5 tuyến xác thực sau:

| Method | Endpoint | Mô tả & Chức năng |
|---|---|---|
| `GET` | `/auth/login` | **Khuyến nghị (Mặc định):** Khởi tạo luồng đăng nhập tập trung (`POST /auth/flows`), mở trang đăng nhập chung của Auth Service (email/mật khẩu + Google/Facebook đang bật của app) |
| `GET` | `/auth/callback` | Callback nhận code và state, tự động đổi token và chuyển hướng tới `successRedirect` |
| `POST` | `/auth/logout` | Đăng xuất phiên người dùng (tự động kiểm tra Origin / Fetch Metadata chống Forced-Logout CSRF và xóa cookies) |
| `GET` | `/auth/login/google` | **Chỉ giữ tương thích ngược (Direct OAuth):** Chuyển hướng thẳng tới Google nếu app đã bật Google bằng nguồn credential đã chọn |
| `GET` | `/auth/login/facebook` | **Chỉ giữ tương thích ngược (Direct OAuth):** Chuyển hướng thẳng tới Facebook nếu app đã bật Facebook bằng nguồn credential đã chọn |

> **Lưu ý:** Các tuyến như `/profile` hay `/api/protected` là do lập trình viên tự khai báo trong controller của ứng dụng và gắn `@UseGuards(AuthGuard)`. SDK chỉ tự động cung cấp 5 tuyến `/auth/*` trên. Luôn ưu tiên một nút đăng nhập trỏ tới `GET /auth/login`; các route `/auth/login/google` và `/auth/login/facebook` chỉ giữ cho tích hợp cũ.

---

## 6. Bảo Mật & Fail-Closed

1. **PKCE S256 & State Chống Replay**: SDK tự sinh mã kiểm tra PKCE SHA-256 và `state` chống CSRF. Phiên transaction được ký HMAC-SHA256 lưu trong cookie HttpOnly của trình duyệt và xóa ngay khi đổi code.
2. **Authorization Code TTL 60s**: Mã đổi một lần duy nhất theo chuẩn bảo mật backend-to-backend.
3. **Chính Sách CSRF**: Bearer header miễn nhiễm CSRF; đối với session cookie, các unsafe methods (`POST`, `PUT`, `PATCH`, `DELETE`) bắt buộc kiểm tra Origin / Fetch Metadata (`Sec-Fetch-Site: same-origin` hoặc khớp app origin tin cậy).
4. **Xác Minh Trực Tuyến Fail-Closed**: `AuthGuard` tự động xác thực token với Auth Service qua `GET /users/verify-app-user`. Khi Auth Service không phản hồi hoặc token không hợp lệ/sai app/bị thu hồi, Guard từ chối truy cập ngay lập tức.
