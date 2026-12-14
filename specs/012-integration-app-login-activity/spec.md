# Feature 012 — Tích hợp dễ hiểu và hoạt động đăng nhập theo ứng dụng

**Status**: Implementing locally; no public deployment.

## User stories

1. Chủ ứng dụng nhìn trang Tích hợp và hiểu ngay: tạo app/khai báo callback, cài SDK cho backend, đặt AppID/AppToken ở backend, đặt một nút Login ở frontend. Trang ưu tiên thao tác chính, giải thích rõ Google/Facebook dùng cấu hình chung của Auth Service theo mặc định và credential riêng chỉ là lựa chọn nâng cao.
2. Chủ ứng dụng xem danh sách user của app thấy ngày tham gia và thời điểm đăng nhập gần nhất. Người chưa từng hoàn tất đăng nhập hiển thị “Chưa có dữ liệu”; không lấy `updatedAt` để giả làm lần đăng nhập.
3. Các ví dụ không mặc định coi `localhost` là địa chỉ public. Khi chạy local, URL lấy từ origin thật để test. Chỉ có IP công khai thì Google OAuth chưa thể public vì Google từ chối host IP dạng số ở redirect URI; cần domain/subdomain HTTPS trước khi phát hành Google Login. Không public trong feature này.

## Acceptance

- `lastLoginAt` nullable, thuộc AppUser và chỉ cập nhật khi authorization code đổi thành công cho đúng app; mã sai/hết hạn không ghi thời điểm.
- AppUser cũ giữ dữ liệu và có `lastLoginAt = null` sau migration additive; không reset/seed.
- API App Owner/System Admin trả `createdAt` và `lastLoginAt`, vẫn chặn IDOR.
- Giao diện VI/EN có cột “Ngày tham gia” và “Đăng nhập gần nhất”, format theo ngôn ngữ, trạng thái thiếu dữ liệu rõ ràng.
- Tích hợp vẫn copy được SDK, `.env`, code mẫu; AppToken không hiển thị thật trên frontend.

## Scope limits

Giữ nguyên 8 models, không đổi OAuth/provider contract, không chạy trên public server. Chỉ áp dụng migration cho database local sau khi test và kiểm tra đích.
