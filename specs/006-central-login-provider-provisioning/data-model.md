# Data model

Không đổi schema, không migration. Giữ đúng tám model của constitution.

| Entity | Vai trò trong feature | Ràng buộc |
|---|---|---|
| `User` | Danh tính tập trung | `tenantId` nullable; không tự gộp khi email trùng |
| `Application` | App khách, AppID/AppToken, `userId`, callback allowlist | App Owner độc lập Tenant Owner; AppToken chỉ ở backend |
| `OAuthProvider` | Google/Facebook theo từng Application | Credential nhập tay của app được giữ; không ghi đè khi Create lỗi |
| `AppUser` | Thành viên/token theo app | Không cho token app A truy cập app B |

`LoginFlow` là trạng thái ngắn hạn hiện có trong bộ nhớ, không tạo model mới. Phương án lưu quyền quản trị Google/Meta và bí mật cấp phát tự động chưa xác định; chỉ thiết kế sau khi cổng nghiên cứu qua và Owner duyệt.
