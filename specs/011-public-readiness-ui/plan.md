# Kế hoạch kỹ thuật — Feature 011

## Phạm vi sửa

1. Dùng token CSS và cấu trúc header sẵn có cho Quickstart/Tenant; giữ nguyên logic React.
2. Cho NestJS bind `HOST`; mặc định production là `127.0.0.1`, development là `0.0.0.0`. HTTPS do reverse proxy đảm trách.
3. Đồng bộ `.env.example`, README và hướng dẫn triển khai theo shared OAuth. Không thêm biến secret vào frontend.
4. Giữ Demo Service độc lập: mẫu `.env` không giả định một AppID seed cụ thể.
5. Đánh dấu Feature 006 superseded ở phần credential per-app bắt buộc/Create chưa có API; 007–010 giữ các gate QA còn mở.
6. Rà các route React thực tế và chỉnh copy ở sidebar, breadcrumb, trang tổng quan, ứng dụng/tích hợp, tài khoản, doanh nghiệp và quản trị theo một bộ thuật ngữ. Giữ CSS token và component hiện có; chỉ sửa điều khiển tương tác khi phát hiện bất tiện cụ thể. Kiểm tra bản VI/EN và build/lint frontend.

## Kiểm tra hiến pháp

Giữ nguyên NestJS/Prisma/PostgreSQL và 8 model. Không đụng DB hay hợp đồng OAuth, PKCE, state, AppToken. Các thay đổi chỉ là giao diện, cấu hình bind và tài liệu.

## Kiểm chứng

Build frontend/backend, chạy test backend liên quan, kiểm tra diff và đường dẫn tài liệu. Kiểm tra trình duyệt, provider thật, HTTPS và server chỉ được đánh dấu PASS sau khi có môi trường/credential hợp lệ.

## TOOLHUB / PM2 preparation (2026-12-12)

The teacher's partial sample runs a different `server.js` app at port 2999. Use a separate `auth-service/ecosystem.config.cjs` for this ESM project: one fork process, `dist/main.js`, port 2410, no secrets. `cwd` ensures `dotenv/config` loads the server-side `.env`. `HOST` stays in `.env` until TOOLHUB confirms whether its HTTPS gateway connects to loopback or the network interface. Public URL, HTTPS route and database ownership remain unverified; no remote changes are authorized by this preparation.
