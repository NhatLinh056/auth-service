# Đối chiếu spec với hướng hiện tại

| Feature | Quyết định | Phần còn mở |
|---|---|---|
| 001–005 | Giữ lịch sử hoàn thành | Không mở lại task. |
| 006 | Superseded một phần bởi 010 | T012 tự cấp Google/Meta OAuth client không triển khai vì chưa có API/quyền chính thức được xác minh. Không đánh dấu PASS. |
| 007 | Giữ vì Console OAuth và giao diện chung vẫn liên quan | Các task QA/branding thật còn mở; đoạn yêu cầu bắt buộc credential riêng đã bị 010 thay thế. |
| 008 | Giữ | Kiểm thử browser local và rollout public chờ môi trường. |
| 009 | Giữ | Kiểm thử account linking bằng provider thật. |
| 010 | Giữ | Kiểm thử shared OAuth thật, nhiều app và Owner nghiệm thu. |
| 011 | Đang làm | Giao diện, tài liệu, cấu hình public; server chưa xác định OS/domain. |

Không xóa các spec vì chúng ghi lại quyết định và kết quả kiểm thử; chỉ đánh dấu rõ phần bị thay thế. Không xóa source/API khi chưa chứng minh không còn caller.
