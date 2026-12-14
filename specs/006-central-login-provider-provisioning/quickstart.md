# Quickstart validation

## Prerequisites

- Cài dependency hiện có cho `auth-client`, `auth-service`, `demo-service`; dùng DB thử riêng cho E2E.
- Tạo AppID/AppToken của Demo dưới tài khoản chủ app; đưa AppToken vào backend Demo, thêm `http://localhost:3001/auth/callback` vào allowlist.
- Không đặt credential thật, `.env`, AppToken hoặc kết quả chứa secret vào tài liệu/commit.

## Automated checks

Chạy từ repo root sau khi triển khai:

```powershell
npm --prefix auth-client test
npm --prefix auth-client run build
npm --prefix auth-service run lint
npm --prefix auth-service run build
npm --prefix demo-service run build
```

Để chạy Vitest của Demo và Auth Service (hai package không có script `test`), vào đúng thư mục tương ứng rồi chạy `npx vitest run` với tập test liên quan. Trước đó phải đồng bộ tarball SDK tại `auth-service/public/sdk/auth-service-client-1.1.0.tgz` và cài lại dependency Demo theo plan. Ghi lệnh thực chạy; không báo `PASS` khi chỉ đọc tài liệu.

## Browser scenarios

1. Vào `http://localhost:3001` khi chưa đăng nhập: thấy đúng một nút Đăng nhập. Bấm nút: tới `http://localhost:3000/?signin=...` và thấy email/mật khẩu cùng provider đang bật.
2. Đăng nhập bằng tài khoản độc lập: quay về Demo, hồ sơ và `GET /auth/protected` thành công; Logout xong API bị từ chối.
3. Hủy hoặc sửa state/code tại callback: không tạo phiên. Thử token của app khác: bị từ chối.
4. Nhập credential provider riêng của app bằng giao diện hiện có; thử đăng nhập Google/Facebook chỉ khi có tài khoản thử và môi trường phù hợp. Ghi `NOT VERIFIED` nếu không chạy live OAuth.
5. Nghiên cứu Create cho từng provider theo [research.md](research.md); ghi `SUPPORTED`, `UNSUPPORTED` hoặc `NOT VERIFIED`. Chưa bấm hoặc trình diễn Create như một tính năng hoạt động khi cổng chưa qua.
