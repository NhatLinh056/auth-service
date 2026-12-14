# Verification — Feature 011

## Quickstart callback hiển thị trên public (2026-12-14)

- PASS tại máy: helper chọn callback đã đăng ký dùng HTTPS khi Auth Service chạy public; nếu ứng dụng chỉ có callback local thì trả URL ví dụ HTTPS và cờ `isExample`. Auth Service chạy local vẫn cho xem callback local tương ứng. Test mới kiểm tra cả ba trường hợp.
- Mẫu `.env` dùng chung không còn ép cổng Demo `3001`; mỗi ứng dụng tự cấu hình cổng riêng. Chú thích callback hiển thị theo VI/EN và cho biết URL đang là ví dụ hay URL đã đăng ký.
- PASS tại máy: frontend build/lint sau khi cập nhật. URL callback Google/Meta dạng `<provider>` được bỏ khỏi checklist; chủ app xem callback chính xác ở Cài đặt đăng nhập khi dùng credential riêng.
- NOT VERIFIED: server hiện còn tham chiếu asset `index-aTl9mlMl.js`; bản Quickstart mới cần tải JS/CSS và `index.html` build mới lên server rồi kiểm tra trình duyệt.

## Xác minh bản public sau khi Owner tải UI (2026-12-14)

- PASS: `https://sso.toolhub.app/health` trả 200 với `database: connected`; HTML công khai tham chiếu `index-aTl9mlMl.js` và `index-DVZSTFFt.css`.
- PASS: JS/CSS công khai đều trả 200; SHA-256 của cả hai khớp file build local. Endpoint `/auth/platform/oauth/providers` trả Google và Facebook `enabled: true`.
- PASS: SDK tarball `https://sso.toolhub.app/sdk/auth-service-client-1.1.0.tgz` trả 200 và SHA-256 khớp tarball local. `npm test` trong `auth-client`: 54/54 pass. `npm run test:smoke`: dựng NestJS app độc lập từ tarball, compile/boot, đăng nhập tập trung với mock Auth Service, guard và CSRF đều pass.
- NOT VERIFIED: chưa chạy vòng đăng nhập thật qua Google/Facebook từ một ứng dụng NestJS mới trên HTTPS; chưa xác minh cấu hình AppID/AppToken/callback của ứng dụng thực tế. PM2 và tài nguyên máy chủ không thể kiểm tra từ bên ngoài chỉ qua `/health`; cần chủ server kiểm tra khi nghiệm thu vận hành.

## Đồng nhất giao diện Console (2026-12-14)

- PASS tại máy: rà các route React đang dùng (`/`, `/console/dashboard`, `/console/applications`, chi tiết ứng dụng với Người dùng/Cách đăng nhập/Cài đặt, `/console/quickstart`, `/console/my-tenant`, `/console/admin/users`, `/console/admin/tenants`, `/console/account`) và các hộp thoại liên quan. Sửa từ ngữ VI/EN, trạng thái chờ/trống và nhãn điều hướng; bỏ địa chỉ callback thô khỏi màn hình đăng nhập ứng dụng; bỏ khu vực nút bị khóa lặp lại khi đang chờ gia nhập. Rà giao diện Demo Service và đồng bộ nhãn với Console; vẫn chỉ có một nút đăng nhập.
- PASS: `npm run build` trong `auth-service/frontend`, exit 0, TypeScript/Vite tạo `public/index.html` và asset mới; `npm run lint` exit 0 với cảnh báo React sẵn có. `node --check demo-service/public/app.js` và `git diff --check` trong phạm vi UI/Feature 011 đều exit 0 (thông báo chuyển LF→CRLF không phải lỗi).
- NOT VERIFIED: chưa mở trực quan tất cả vai trò/trạng thái trên trình duyệt và chưa cập nhật bản build này lên `sso.toolhub.app`. Không đánh dấu Google/Facebook/Demo end-to-end hoặc bản public mới là PASS.

## Cập nhật UI tích hợp (2026-12-14)

- PASS tại máy: `npm run build` trong `auth-service/frontend` (TypeScript và Vite, exit 0); `npm run lint` exit 0, còn cảnh báo React hiện có. Hai lựa chọn cấu hình Google/Facebook hiển thị đồng thời với mô tả cho chủ ứng dụng; callback của Google/Meta chỉ hiện khi chọn cấu hình riêng.
- Bằng chứng Owner cung cấp: `https://sso.toolhub.app/health` trả 200 với database connected; Google đăng nhập Console thành công sau khi cấu hình HTTPS callback; PM2 báo `auth-service` online. Đây là trạng thái server trước bản sửa UI này.
- NOT VERIFIED: bản UI mới chưa tải lên server; Facebook thật và vòng đăng nhập hoàn chỉnh của Demo Service qua HTTPS chưa có bằng chứng kiểm thử đủ để xác nhận. Công cụ duyệt web của phiên này không truy cập được `sso.toolhub.app` để kiểm chứng độc lập.

## PASS tại máy (2026-12-12)

- `npm --prefix auth-service/frontend run build`: exit 0, TypeScript và Vite build; tạo `public/index.html` và hai asset hash hiện hành. Vite cảnh báo chunk JS >500 kB, không phải lỗi build.
- `npm --prefix auth-service run build`: exit 0.
- `npm exec -- vitest run` trong `auth-service`: 35 file, 466 test pass, exit 0.
- `npm --prefix auth-service run lint`: exit 0. `npm --prefix auth-service/frontend run lint`: exit 0 nhưng còn cảnh báo React trong các component hiện có. `npm --prefix demo-service run build`: exit 0.
- `git diff --check --` cho các source/doc đã sửa: exit 0; các cảnh báo LF→CRLF là thông báo line ending. `git diff --check` toàn repo còn trailing whitespace trong spec cũ, không sửa ngoài phạm vi.
- README và `.env.example` đã được đối chiếu với mã: Demo dùng `PUBLIC_URL`, Auth Service dùng `AUTH_PUBLIC_URL`, cổng nội bộ 2410.
- File kế hoạch root `AUDIT_AND_PLAN.md` không còn tham chiếu và đã xóa. Các asset build hash untracked không được `public/index.html` tham chiếu đã xóa; hai asset hiện hành được giữ.
- PM2 preparation: `node --check auth-service/ecosystem.config.cjs` PASS; assert local confirms `dist/main.js`, one fork instance, port 2410. `npm --prefix auth-service run build` PASS after updating `start:prod` to explicit `.js`. No remote command executed.

## NOT VERIFIED tại thời điểm 2026-12-12

- Đăng nhập Google/Facebook thật, account linking, nhãn consent của provider, luồng nhiều app.
- Kiểm tra trực quan tất cả Console page ở desktop/mobile có tài khoản đăng nhập; CSS chỉ mới qua build.
- OS server, DNS/domain, quyền quản trị, TLS, kết nối PostgreSQL, migration và smoke test trên host do giảng viên cấp. Không truy cập hay triển khai server trong đợt này.
- TOOLHUB public HTTPS origin mapped to port 2410, required `HOST` interface and ownership/state of the supplied database remain unconfirmed. Teacher's PM2 file excerpt is for another `server.js` application and was not run.

## Ghi chú trước khi public (2026-12-12)

Owner thử local OAuth và UI; xác định OS/domain/quyền bằng bước 1 trong [deploy.md](deploy.md); kiểm tra backup DB, callback và TLS trước khi chạy migration production. Feature 008 T008/T009 và Feature 010 vẫn mở cho nghiệm thu thật.
