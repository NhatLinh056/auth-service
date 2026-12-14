# Tasks — Feature 011

- [x] T001 [UI] Đồng bộ header Quickstart/Tenant trong CSS và kiểm tra build frontend.
- [x] T002 [Deploy] Bind production qua loopback, thêm cấu hình mẫu và kiểm tra build/test backend.
- [x] T003 [Docs] Sửa README shared OAuth, mẫu Demo và hướng dẫn WinSCP/PuTTY không chứa secret.
- [x] T004 [Spec] Đánh dấu phần spec cũ bị thay thế; giữ các gate QA chưa hoàn thành.
- [x] T005 [Verify] Chạy kiểm tra cuối, ghi PASS/NOT VERIFIED và những điều kiện trước khi public.
- [x] T006 [Deploy prep] Tạo PM2 config riêng cho Auth Service, không dùng `server.js`/cổng 2999 của mẫu; kiểm tra cú pháp local.
- [x] T007 [External gate] TOOLHUB đã cấp `https://sso.toolhub.app/` qua Nginx tới cổng 2410; Owner kiểm tra `/health` và database public, Codex kiểm tra lại HTTPS/asset/SDK sau khi tải UI.
- [x] T008 [UI] Làm rõ lựa chọn cấu hình Google/Facebook dùng chung hoặc riêng, phân biệt AppID/AppToken với Client ID/Secret và hai loại callback; bỏ hướng dẫn localhost đã cũ ở Quickstart. Build và lint frontend.
- [x] T009 [UI] Rà toàn bộ trang React đang dùng và giao diện Demo Service; thống nhất tên chức năng, tiêu đề, lời hướng dẫn, trạng thái trống/lỗi, nhãn điều hướng VI/EN; kiểm tra build/lint và ghi rõ phần chưa thử trực quan.
- [x] T010 [UI] Trên Quickstart public, ưu tiên callback HTTPS của ứng dụng; không dùng callback localhost của Demo làm ví dụ cho app mới. Ghi rõ URL ví dụ và dẫn chủ app tới Cài đặt đăng nhập để lấy callback Google/Meta riêng.
- [x] T011 [UI] Bỏ `PORT=3001` của Demo khỏi mẫu `.env` tích hợp dùng chung; chú thích callback theo ngôn ngữ đang chọn và theo URL thật/ví dụ.
