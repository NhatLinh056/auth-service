# Chuẩn bị public Auth Service bằng WinSCP và PuTTY

Tài liệu này dành cho **Auth Service**. Demo Service là app mẫu và không cần chạy trên server để Auth Service hoạt động. Auth Service hiện phục vụ tại `https://sso.toolhub.app/` qua Nginx tới cổng nội bộ 2410; database public và gói SDK đã qua kiểm tra truy cập. Các bước dưới đây dùng cho lần triển khai/cập nhật tiếp theo. Google OAuth web app không chấp nhận callback có host là IP công khai dạng số. [Quy tắc redirect URI của Google](https://developers.google.com/identity/protocols/oauth2/web-server#uri-validation).

## 1. Xác định máy chủ được cấp

Theo lựa chọn hiện tại của Owner, giữ thông tin SSH/PostgreSQL đang dùng; không gửi lại mật khẩu qua chat hoặc lưu trong repo. Kết nối PuTTY bằng host và user đã được cấp; nhập mật khẩu ở prompt. Cú pháp SSH là `ssh <user>@<ssh-host>`, không đặt mật khẩu trong URL/lệnh. Chạy các lệnh chỉ đọc:

```sh
uname -a
cat /etc/os-release
node --version
npm --version
nginx -v
pm2 --version
pwd
```

Nếu `uname` không tồn tại và màn hình là PowerShell/cmd, đó có thể là Windows Server: dừng tại đây và lấy hướng dẫn riêng cho Windows. Nếu là Linux nhưng không có quyền `sudo`, hỏi giảng viên ai quản lý reverse proxy, HTTPS và service. Hỏi thầy **URL HTTPS chính xác dành cho Auth Service** được ánh xạ tới cổng 2410, quyền dùng hostname đó cho callback Google/Meta, proxy kết nối `127.0.0.1` hay cần `0.0.0.0`, và PostgreSQL database được cấp có riêng/trống hoặc đã có dữ liệu hay không. **HTTP trên IP chưa đáp ứng cấu hình production hiện tại** vì `AUTH_PUBLIC_URL` yêu cầu HTTPS.

File `ecosystem.config_5.js` trong ảnh thuộc một ứng dụng khác (`server.js`, cổng 2999), không dùng nguyên bản. Dự án này có [ecosystem.config.cjs](../../auth-service/ecosystem.config.cjs) riêng: chạy `dist/main.js`, đúng cổng 2410, một process fork. Đuôi `.cjs` phù hợp với `auth-service/package.json` khai báo ESM; không chứa mật khẩu hoặc URL database. Không dùng PM2 cluster/multi-instance: state OAuth và mã đăng nhập dùng một lần hiện lưu trong RAM của một process.

## 2. Chuẩn bị ở máy cá nhân

Trong `auth-service`, chạy `npm ci`, `npx prisma generate --config prisma7.config.ts`, `npm run build`. Trong `auth-service/frontend`, chạy `npm ci` và `npm run build` để tạo `auth-service/public/`. Chạy test local trước khi upload. Không upload `.env` local, `node_modules`, `dist` cũ, log, file backup hay thư mục `.git`.

Trong Auth Service Console, `AppID`/`AppToken` là khóa tích hợp của **ứng dụng khách**. Các biến `ACCOUNT_GOOGLE_*`/`ACCOUNT_FACEBOOK_*` là OAuth credential của **Auth Service** dùng cho Console và app ở chế độ `SHARED`. Không đặt AppToken hoặc OAuth secret vào frontend.

## 3. Linux: tải mã và cấu hình

Dùng WinSCP tải `auth-service` (source, `package.json`, `package-lock.json`, `prisma`, `prisma7.config.ts`, `public`) lên thư mục ứng dụng do giảng viên cho phép. Không chép `.env` local. Trong PuTTY, vào thư mục `auth-service`; tạo `.env` **trên server** từ `.env.example` và điền giá trị riêng:

```dotenv
NODE_ENV=production
PORT=2410
HOST=127.0.0.1
AUTH_PUBLIC_URL=https://<auth-host>
DATABASE_URL=postgresql://<db-user>:<db-password>@<db-host>:5432/<db-name>
JWT_SECRET=<random-secret-at-least-32-characters>
ACCOUNT_GOOGLE_CLIENT_ID=<auth-service-google-client-id>
ACCOUNT_GOOGLE_CLIENT_SECRET=<auth-service-google-secret>
ACCOUNT_FACEBOOK_CLIENT_ID=<auth-service-meta-app-id>
ACCOUNT_FACEBOOK_CLIENT_SECRET=<auth-service-meta-app-secret>
```

Chỉ điền secret thật trên server; khóa `.env` cho tài khoản chạy service (`chmod 600 .env`). Đặt `AUTH_PUBLIC_URL` đúng origin HTTPS, không thêm path hoặc dấu `/` cuối. Nếu database do giảng viên cấp yêu cầu TLS, cấu hình `DATABASE_URL` theo thông số của họ. Sao lưu DB và kiểm tra quyền/đích database trước khi áp dụng migration. Kiểm tra `node --version` trên server trước khi cài package.

```sh
npm ci --include=dev
./node_modules/.bin/prisma generate --config prisma7.config.ts
./node_modules/.bin/prisma migrate status --config prisma7.config.ts
./node_modules/.bin/prisma migrate deploy --config prisma7.config.ts
npm run build
npm prune --omit=dev --omit=optional --no-audit
npm audit --omit=dev --omit=optional --audit-level=high
NODE_ENV=production node dist/main.js
```

Trên host TOOLHUB, `npx` có thể không được cài dù `npm` có sẵn; gọi Prisma CLI từ `node_modules/.bin`. Chạy migration và build trước khi prune. `prisma` là công cụ triển khai và peer tùy chọn của `@prisma/client`, nên prune loại nó khỏi runtime; lần triển khai sau phải chạy lại `npm ci --include=dev` trước khi dùng CLI. Không chạy `npm audit fix --force` trực tiếp trên server.

Không dùng `migrate dev`, `db push` hoặc `seed` trên production. Nếu có migration bất ngờ hoặc lỗi kết nối DB, dừng và đối chiếu với giảng viên trước khi tiếp tục. Sau khi chạy thử, dùng `curl http://127.0.0.1:2410/health` từ chính server; dừng tiến trình thử trước khi cấu hình service. Không mở cổng 2410 ra Internet.

## 4. TOOLHUB: chạy PM2 và HTTPS sau khi thầy xác nhận mapping

Đặt `HOST=127.0.0.1` trong `.env` nếu gateway proxy trên cùng máy kết nối loopback; chỉ dùng `HOST=0.0.0.0` nếu TOOLHUB yêu cầu và đã giới hạn truy cập cổng nội bộ. PM2 khởi động từ thư mục `auth-service` để `dotenv/config` đọc `.env` trên server. Sau khi build, migration đã được duyệt và `curl http://127.0.0.1:2410/health` chạy thử thành công, dùng:

```sh
pm2 start ecosystem.config.cjs --only auth-service
pm2 status
pm2 logs auth-service --lines 80
curl -fsS http://127.0.0.1:2410/health
```

Chỉ sau khi URL HTTPS do TOOLHUB cấp trả `/health` thành công, kiểm tra Console và callback thật. Nếu gửi log cho người khác, xóa token, password và connection URL trước. `pm2 save` chỉ thực hiện sau khi app đã được nghiệm thu và thầy xác nhận cơ chế tự khởi động. [Tài liệu PM2 ecosystem](https://pm2.keymetrics.io/docs/usage/application-declaration/).

## 5. Linux tự quản: systemd và HTTPS

Người quản trị server tạo service systemd với `WorkingDirectory=<absolute-path>/auth-service`, `User=<service-user>`, `Environment=NODE_ENV=production`, `ExecStart=<absolute-path-to-node> <absolute-path>/auth-service/dist/main.js`, `Restart=on-failure`. File `.env` được ứng dụng đọc từ `WorkingDirectory`; tài khoản service phải có quyền đọc. Không chạy ứng dụng bằng root.

Reverse proxy Nginx hoặc proxy của trường nhận HTTPS tại `https://<auth-host>` và chuyển mọi path tới `http://127.0.0.1:2410`; chuyển `Host`, `X-Forwarded-Proto` và `X-Forwarded-For`. Cấp chứng chỉ TLS hợp lệ cho địa chỉ được dùng; với Google Login, `<auth-host>` phải là domain hợp lệ. Nhờ quản trị server thực hiện nếu bạn không có quyền cấu hình Nginx/cert/firewall. Truy cập `https://<auth-host>/health` và Console; không công bố URL HTTP hoặc cổng nội bộ.

## 6. Google/Meta và kiểm thử trước công bố

Trong Google Cloud OAuth client và Meta app của **Auth Service**, khai báo đúng bốn callback:

```text
https://<auth-host>/auth/platform/oauth/google/callback
https://<auth-host>/auth/oauth/google/callback
https://<auth-host>/auth/platform/oauth/facebook/callback
https://<auth-host>/auth/oauth/facebook/callback
```

Google chỉ cần hai URL Google; Meta chỉ cần hai URL Facebook. Kiểm tra OAuth consent/branding của project Google đang chứa Client ID đã cấu hình. Ứng dụng khách có callback riêng, ví dụ `https://<app-host>/auth/callback` hoặc `http://localhost:3001/auth/callback` khi test trên máy cá nhân, được khai báo trong Auth Service Console, **không** thêm vào Google/Meta client dùng chung.

Kiểm thử: Console login bằng email, Google, Facebook; app khách một nút login và chuyển về đúng callback; app khác phải chọn phương thức lại; callback sai, mã dùng lại, provider tắt và token sai app phải bị từ chối. Chỉ đánh dấu `PASS` sau khi thử trên địa chỉ HTTPS thật. Nếu chưa có TLS/OS/quyền server, trạng thái là `NOT VERIFIED`.

Tài liệu tham khảo: [Prisma migrate deploy](https://www.prisma.io/docs/cli/v7/migrate/deploy), [Node.js releases](https://nodejs.org/en/about/previous-releases).

## 7. Thử nhiều ứng dụng khách sau khi Auth Service có HTTPS

1. Tạo Application A và B độc lập trong Console. Mỗi app có AppID/AppToken backend riêng và allowlist callback riêng. Cấu hình Google/Facebook `SHARED` nếu muốn dùng credential của Auth Service; mỗi app không cần tạo Google/Meta client riêng.
2. App A có thể là Demo Service local (`PUBLIC_URL=http://localhost:3001`, callback `http://localhost:3001/auth/callback`); app B là ứng dụng khác dùng SDK hoặc bản Demo chạy ở cổng 3002 với cấu hình/backend riêng. Cả hai backend trỏ `AUTH_SERVICE_URL` tới **URL HTTPS của Auth Service**, không phải SSH host nếu host đó không phải public origin. Đặt AppToken trong backend, frontend chỉ có nút mở `GET /auth/login` của chính app.
3. Trên cùng trình duyệt, đăng nhập A và kiểm tra callback, profile/API bảo vệ. Sang B phải chủ động chọn lại phương thức đăng nhập tại Auth Service. Danh sách AppUser ở A/B tách riêng; `lastLoginAt` cập nhật sau khi đổi mã đăng nhập thành công.
4. Kiểm tra từ chối: callback chưa đăng ký, AppToken sai, mã dùng lại, token A dùng tại B, provider tắt. Không đánh dấu live OAuth `PASS` nếu chưa thử Google/Meta thật và kiểm tra branding/callback trên HTTPS.

Trước khi kết nối database được cấp, xác nhận nó dành riêng cho đồ án hoặc đã có backup và migration history phù hợp. Chạy `npx prisma migrate status --config prisma7.config.ts` trên server trước; **không** chạy `seed`, `migrate dev`, `db push` hoặc `migrate deploy` khi chưa kiểm tra nội dung database và duyệt các migration còn chờ.
