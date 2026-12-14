# Verification — Feature 012

## PASS tại máy — 2026-12-12

- TDD: test mới thất bại vì thiếu `recordAppLogin`; sau thay đổi, hai file test liên quan qua 13/13. Test xác nhận mã sai/ký token thất bại không ghi thời gian và update bị giới hạn theo AppUser + appId.
- Backend: `npm exec -- vitest run --reporter=dot` — 35 file, 469 test PASS; `npm --prefix auth-service run build` và `run lint` exit 0.
- Frontend: `npm --prefix auth-service/frontend run build` exit 0; `run lint` exit 0 với các cảnh báo React hiện có. Build cập nhật `public/index.html` và asset.
- `prisma migrate status` trước khi áp dụng chỉ liệt kê migration mới, DB `auth_service_db` tại `localhost:5432`; `prisma migrate deploy` áp dụng migration bổ sung cột thành công; status sau đó báo schema up to date. Không reset/seed.
- `git diff --check` cho source trong phạm vi không có lỗi whitespace.
- Đối chiếu [quy tắc redirect URI của Google](https://developers.google.com/identity/protocols/oauth2/web-server#uri-validation): host IP công khai dạng số bị từ chối; localhost là ngoại lệ. Hướng dẫn UI và triển khai đã cập nhật, không hứa Google OAuth hoạt động public trên IP thuần.

## NOT VERIFIED

- Chưa thao tác trình duyệt có đăng nhập để đối chiếu bố cục ở desktop/mobile hoặc tạo lần đăng nhập thật để nhìn timestamp trong bảng.
- Chưa triển khai và chưa kiểm thử IP public/HTTPS/Google/Meta trên host giảng viên. Không có domain và chưa yêu cầu public ở thời điểm này.

## Ghi chú dữ liệu

`lastLoginAt` của AppUser cũ là `null` cho tới lần đổi mã đăng nhập ứng dụng thành công tiếp theo. `createdAt` giữ nguyên và hiển thị làm ngày tham gia.
