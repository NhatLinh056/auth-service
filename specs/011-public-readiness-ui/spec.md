# Feature 011 — Giao diện thống nhất và chuẩn bị triển khai public

## Trạng thái

Auth Service đã được Owner đưa lên `https://sso.toolhub.app/` và xác nhận health 200, Google Console đăng nhập được. Bản sửa giao diện tích hợp ngày 2026-12-14 mới build tại máy, chưa cập nhật lên server; nghiệm thu Facebook và luồng Demo hoàn chỉnh vẫn mở.

## Mục tiêu

- Auth Service là hệ thống chính; Demo Service chỉ minh họa tích hợp một nút đăng nhập.
- Các trang Console dùng cùng kiểu tiêu đề, khoảng cách và màu hiện có. Không đổi luồng đăng nhập hay quyền.
- Các trang đăng nhập, tổng quan, ứng dụng, tích hợp, tài khoản, doanh nghiệp và quản trị dùng tên chức năng và câu hướng dẫn nhất quán, dễ hiểu; thuật ngữ API chỉ xuất hiện khi cần cấu hình kỹ thuật.
- Tài liệu và mẫu môi trường phản ánh chế độ Google/Facebook dùng chung (`SHARED`) của Auth Service; app vẫn có thể chọn credential riêng.
- Có hướng dẫn triển khai lần đầu bằng WinSCP/PuTTY, bắt đầu bằng xác định OS, domain và HTTPS; không ghi secret vào repo.
- Spec cũ sai với hướng hiện tại được đánh dấu superseded, giữ lịch sử và phân biệt phần chưa kiểm chứng.

## Tiêu chí chấp nhận

1. Quickstart và trang Tenant dùng kiểu tiêu đề nhất quán với Console, vẫn đọc được ở màn hình nhỏ.
2. Backend chạy cổng 2410; production có thể bind loopback sau reverse proxy và có thể cấu hình `HOST` cho môi trường khác.
3. README không còn nói app mới bắt buộc nhập Google/Meta credential riêng.
4. Hướng dẫn triển khai nêu rõ dữ liệu cần hỏi giảng viên, lệnh kiểm tra OS và trình tự build/migrate an toàn.
5. Build/test liên quan có bằng chứng; OAuth thật và triển khai public giữ `NOT VERIFIED` cho tới khi chạy thực tế.
6. Điều hướng, tiêu đề trang, trạng thái trống/lỗi và nhãn hành động nhất quán giữa bản tiếng Việt và tiếng Anh; lời hướng dẫn không nhầm credential của ứng dụng với Google/Meta, hoặc người dùng toàn hệ thống với người dùng từng ứng dụng.

## Ngoài phạm vi

Không đổi 8 model, không migration mới, không reset/seed dữ liệu, không đăng nhập vào server và không tự động tạo OAuth client trên Google/Meta.
