# Contract: centralized login and provider configuration

## Client SDK / Demo

| Request | Bên gọi | Kết quả | Lỗi cần xử lý |
|---|---|---|---|
| `GET /auth/login` tại app khách | Browser | 302 tới `authorizeUrl` của `POST /auth/flows`; cookie `auth_tx` ký, HttpOnly, SameSite=Lax, Secure ở production | Nếu không tạo được flow: không có phiên mới; thông báo thử lại |
| `GET /auth/callback?code=...&state=...` tại app khách | Auth Service redirect | Kiểm tra cookie/state, đổi code server-to-server, đặt `app_session`, 302 về trang app | Mã/state/cookie sai hoặc hết hạn: xóa transaction, không đặt phiên |
| `POST /auth/logout` tại app khách | Browser | Xóa session cookie theo chính sách CSRF hiện có | Origin sai: 403 |

`GET /auth/login/google` và `/auth/login/facebook` vẫn tồn tại cho client tích hợp cũ. Demo chỉ liên kết tới `/auth/login`. `AppToken` không nằm trong URL, HTML hoặc JavaScript client.

## Auth Service

`POST /auth/flows` tiếp tục kiểm tra `X-App-Id`, `X-App-Token`, callback allowlist, state và PKCE. `ClientSignIn` hiển thị email/mật khẩu và provider bật cho app, không có nút tiếp tục bằng phiên Console hay liên kết quản lý Console, và không ghi `auth_token`/`auth_user`. `POST /auth/flows/:id/password` và `POST /auth/flows/:id/oauth/complete` chỉ trả `{ redirectUrl }` chứa code dùng một lần và `state` (không phát hành hoặc trả platform JWT). `POST /auth/flows/:id/session` giữ route sau `@Auth()` (`401` khi thiếu/sai token hoặc token `app_user`) và luôn từ chối fail closed `403 Forbidden` đối với platform JWT để đảm bảo mỗi ứng dụng khách phải xác thực lại độc lập.

`PATCH /applications/:id/auth-methods/:provider` và `POST /applications/:id/auth-methods/:provider/toggle` là đường nhập tay và bật/tắt Client ID/Secret riêng của app và phải giữ. Quyền App Owner/Admin được kiểm tra ở backend. Ứng dụng mới luôn khởi tạo Google và Facebook ở trạng thái tắt (`isEnabled: false`) và không fallback sang biến môi trường nền tảng toàn cục; cả `toggle` lẫn `PATCH` (`isEnabled: true`) phải trả về `400 Bad Request` nếu ứng dụng chưa cấu hình đủ cặp Client ID & Client Secret riêng hợp lệ.

## Create provider gate

Chưa định nghĩa endpoint Create. Chỉ bổ sung hợp đồng request/response, cách xác thực tài khoản Google/Meta, lưu/luân chuyển secret, xử lý tạo dở và trạng thái sẵn sàng sau khi [research.md](../research.md) xác nhận `SUPPORTED` và Owner duyệt. Một endpoint giả sẽ vi phạm spec FR-007.
