# Implementation Plan: Đăng nhập tập trung và cấu hình OAuth riêng

**Working branch**: `main` (không tạo branch mới) | **Feature ID**: `006-central-login-provider-provisioning` | **Date**: 2026-12-10 | **Spec**: [spec.md](spec.md)

## Summary

Triển khai một điểm bắt đầu đăng nhập ở Demo Service, dùng luồng tập trung hiện có của Auth Service. Giữ đường nhập credential Google/Meta riêng từng app. Nghiên cứu khả năng cấp tự động từng provider trước; chưa triển khai Create khi chưa có API/quyền chính thức và Owner duyệt.

## Technical Context

**Language/Version**: Node.js v18+, TypeScript, ESM/NodeNext.  
**Primary Dependencies**: NestJS, `auth-service-client/nest`; React/Vite cho trang đăng nhập tập trung đã có; HTML/CSS/JS cho Demo Portal.  
**Storage**: PostgreSQL/Prisma 7 với 8 model hiện có; giao dịch login ngắn hạn ở bộ nhớ như hiện tại; cookie giao dịch và cookie phiên ở client.  
**Testing**: Vitest trong `auth-client`, `auth-service`, `demo-service`; build từng package; E2E trên DB riêng nếu chạy.  
**Target Platform**: Trình duyệt desktop/mobile, backend NestJS.  
**Project Type**: SDK client, Auth Service, ứng dụng demo.  
**Constraints**: Không migration phá hủy hoặc model mới; AppToken chỉ ở backend; không đổi cơ chế token, PKCE, state, callback allowlist, liên kết tài khoản.  
**Scale/Scope**: Một endpoint đăng nhập SDK, một nút ở Demo, đánh giá cấp credential cho hai provider.

## Constitution Check

**Trước thiết kế: PASS**. Một nút login dùng `POST /auth/flows`, giữ `X-App-Id`/`X-App-Token` ở backend, mã 60 giây dùng một lần và JWT theo app. Không đổi tám model, quyền App Owner/Tenant Owner hoặc chính sách `ACCOUNT_LINK_REQUIRED`.  
**Sau thiết kế: PASS có điều kiện**. Nhánh Create chỉ được lập kế hoạch chi tiết và triển khai khi nghiên cứu chứng minh API phù hợp và Owner duyệt. Không coi Meta Business `owned_apps` hay Google Workforce OAuth Client API là API cấp Facebook Login app/Google Sign-In client.

## Phase 0: Research and Decision Gate

1. Ghi bằng chứng hiện trạng và tài liệu chính thức trong [research.md](research.md). Với từng provider, xác định API tạo đúng loại client/app, quyền truy cập, lấy secret, callback, điều kiện production và điều khoản dùng API.
2. Nếu có tài liệu API phù hợp, kiểm tra trên tài khoản **thử nghiệm** do Owner cấp theo cách an toàn; không đưa token/secret vào báo cáo. Kết luận từng provider `SUPPORTED`, `UNSUPPORTED` hoặc `NOT VERIFIED`.
3. Chỉ khi `SUPPORTED` và Owner duyệt tiếp, cập nhật plan, contracts và tasks cho provider đó với endpoint, quyền, lỗi, rollback/đối soát và test live. Nếu `UNSUPPORTED` hoặc `NOT VERIFIED`, giữ nhập tay và dừng nhánh Create. Không thay thế bằng automation trình duyệt hay tuyên bố nút Create hoạt động.

## Phase 1: Implementable Design

### Login initiation

- Thêm `GET /auth/login` trong `auth-client/src/nest/auth-callback.controller.ts`. Handler dùng `AuthClient.beginLogin(redirectUri)` **không truyền provider**; ký transaction bằng `signTransaction`, lưu trong cookie `auth_tx` với thuộc tính bảo mật đang dùng, rồi redirect 302 tới `authorizeUrl`.
- `demo-service/package.json` đang dùng SDK từ tarball `auth-service/public/sdk/auth-service-client-1.1.0.tgz`; sau khi sửa SDK phải build/pack, cập nhật tarball theo quy trình repo và cài lại dependency Demo trước khi kiểm thử.
- Giữ `GET /auth/login/google` và `/facebook` cho ứng dụng cũ, giữ `GET /auth/callback` để xác minh state, đổi mã backend-to-backend và tạo `app_session`.
- Demo Portal thay hai nút provider bằng một nút trỏ đến `/auth/login`. Không gọi `/auth/providers` chỉ để quyết định nút login; trang `ClientSignIn` hiện có hiển thị những provider đang bật.
- `AuthClient.beginLogin` và `POST /auth/flows` đã có. Auth Service `ClientSignIn` giữ làm UI chung hiển thị `appName`, `destination` và `providers` theo từng flow; mọi flow đăng nhập app mới yêu cầu người dùng chủ động xác thực lại qua email/mật khẩu hoặc Google/Facebook đang bật.
- **Không SSO bằng phiên Console (Owner đã chốt)**:
  - Frontend `ClientSignIn.tsx`: bỏ nút `continueSession` ("Continue with existing account"), bỏ liên kết quản lý Console (`/#account`, `/`), chỉ đọc `useAuth()` để hỗ trợ `linkToken` xác nhận liên kết tài khoản khi trong trình duyệt lúc tải trang đã có sẵn phiên platform (`ACCOUNT_LINK_REQUIRED` sau khi đã chọn provider), không hiển thị nút dùng phiên trên màn hình đăng nhập mặc định, và không ghi `auth_token`/`auth_user` vào `localStorage` trong `finish()`. **Giới hạn hiện tại**: vì Console chỉ hỗ trợ email/mật khẩu (`AuthScreen.tsx`), `AuthContext` không đồng bộ qua tab (`storage` event) và client flow không phát hành platform JWT, tài khoản chỉ dùng OAuth chưa có sẵn phiên platform chưa thể tự liên kết thêm provider OAuth thứ hai cho tới khi Owner duyệt cơ chế xác thực riêng. Bố cục rõ ràng: form email/mật khẩu là lựa chọn chính, dải phân cách trực quan trước các nút Google/Facebook, và hai link phụ ở footer cho tạo tài khoản / quay về ứng dụng.
  - Backend `LoginFlowService` / `LoginFlowController`: `finish()` chỉ trả `{ redirectUrl }` chứa authorization code một lần và `state` (không ký hoặc trả platform JWT); `POST /auth/flows/:id/session` giữ route sau `@Auth()` để tương thích kiểm thử/từ chối tường minh nhưng luôn ném `403 Forbidden` (fail closed, không hoàn tất client flow bằng platform JWT).
  - Giữ nguyên phiên Console đang mở độc lập, giữ luồng xác minh liên kết `ACCOUNT_LINK_REQUIRED` (không tự gộp email), và giữ nguyên prompt provider ngoài (`oauth.service.ts`) theo quyết định đã chốt của Owner (không ép Google/Facebook hỏi lại mật khẩu; chỉ chặn dùng phiên Auth Service/Console để hoàn tất flow app mà không chọn phương thức).

### Provider configuration

- Giữ `PATCH /applications/:id/auth-methods/:provider`, `POST /applications/:id/auth-methods/:provider/toggle` và màn hình cấu hình nhập tay `AppOAuthSubTab.tsx`; quyền App Owner/Admin hiện có.
- **Chính sách credential riêng cho từng app (Owner correction 2026-12-11)**:
  - `OAuthProvidersService`: loại bỏ hoàn toàn fallback sang `getPlatformCredentials()` trong `createDefaultProviders`, `sanitize`, `update`, `toggle`, `getInternalConfig`, `getPublicProviders` và xóa method `getPlatformCredentials()` không còn caller. Ứng dụng mới luôn khởi tạo `isEnabled: false` cho Google/Facebook; `toggle` và `update({ isEnabled: true })` từ chối `400 Bad Request` nếu chưa có đủ cặp Client ID/Secret riêng hợp lệ trên bản ghi của app. Giữ nguyên cơ chế `ACCOUNT_LINK_REQUIRED` và `prisma/seed.mjs`.
  - `AppOAuthSubTab.tsx`: vô hiệu hóa công tắc row và checkbox kích hoạt trong modal cùng giải thích rõ khi app chưa có đủ cặp Client ID & Client Secret riêng.
  - `QuickstartPage.tsx` và READMEs (`README.md`, `auth-client/README.md`, `auth-service/README.md`, `demo-service/README.md`): quảng bá một nút `GET /auth/login` kèm ví dụ frontend, ghi rõ 5 tuyến `/auth/*` trong đó `/auth/login/google` và `/auth/login/facebook` chỉ để tương thích ngược, bổ sung hướng dẫn dynamic public callback (`REDIRECT_URI` / `AUTH_PUBLIC_URL`), và ghi rõ app mới mặc định tắt OAuth.
- Ghi nhãn rõ `AppID/AppToken` nội bộ và `Client ID/Secret` bên ngoài trong hướng dẫn. Hiện `ApplicationsService.create` đã tạo AppID/AppToken, gán `Application.userId` cho người tạo (Admin có thể chỉ định userId).
- Nút Create cho Google/Meta là **cổng chưa qua**. Chưa định nghĩa endpoint hay lưu token quản trị provider khi chưa xác minh API và được Owner duyệt. Trạng thái UI không được gợi ý tính năng đã chạy.

## Design Artifacts

- [research.md](research.md): bằng chứng và trạng thái khả thi.
- [data-model.md](data-model.md): thực thể hiện hữu, không migration.
- [contracts/login-and-provider.md](contracts/login-and-provider.md): hợp đồng login mới và ranh giới cấu hình provider.
- [quickstart.md](quickstart.md): cách nghiệm thu mà không dùng credential thật trong tài liệu.

## Project Structure

```text
auth-client/src/nest/auth-callback.controller.ts     # route bắt đầu login tập trung
auth-client/src/nest/auth-nest.spec.ts                 # kiểm tra cookie, redirect, callback
demo-service/public/index.html                       # một nút login
demo-service/public/app.js                           # chuyển hướng và trạng thái UI
demo-service/public/style.css                        # kiểu nút hiện có, chỉnh tối thiểu
demo-service/src/auth-client/public-login.spec.ts    # kiểm tra giao diện/login route
auth-service/public/sdk/auth-service-client-1.1.0.tgz # gói SDK Demo đang dùng; cần đồng bộ sau sửa SDK
auth-service/frontend/src/components/auth/ClientSignIn.tsx  # trang chọn phương thức (không SSO Console, không ghi auth_token)
auth-service/frontend/src/styles/style.css                   # style phân cách social & link phụ cho ClientSignIn
auth-service/public/                                         # asset frontend build phục vụ trực tiếp từ NestJS
auth-service/src/auth/login-flow.controller.ts               # giữ route /session fail-closed 403
auth-service/src/auth/login-flow.service.ts                  # finish() chỉ trả redirectUrl; session() throw 403
auth-service/src/auth/login-flow.service.spec.ts             # unit test không platform JWT, /session 403, account-link, UI invariants
auth-service/test/login-flow.e2e-spec.ts                     # E2E spec khớp hợp đồng không Console SSO
auth-service/src/oauth-providers/oauth-providers.service.ts  # nhập tay, cô lập per-app (không global fallback)
auth-service/frontend/src/components/features/applications/AppOAuthSubTab.tsx  # khóa/giải thích toggle khi chưa đủ cặp per-app
auth-service/frontend/src/components/features/quickstart/QuickstartPage.tsx     # một nút GET /auth/login, ví dụ frontend, 5 tuyến, callback động
```

**Structure Decision**: Tái dùng SDK adapter và Auth Service hiện có; không thêm service, bảng hoặc dependency cho luồng demo. Nhánh provider Create sẽ có cấu trúc riêng sau cổng khả thi.

## Verification

1. Kiểm thử SDK: `/auth/login` tạo flow bằng app headers tại backend, cookie transaction an toàn, redirect đúng, callback state sai và replay bị từ chối; route direct OAuth cũ còn hoạt động.
2. Kiểm thử Demo: chỉ một nút đăng nhập ở màn hình chưa xác thực, đăng nhập email/mật khẩu quay lại, Profile/Logout/API bảo vệ còn hoạt động, app sai bị từ chối.
3. Kiểm thử provider: cấu hình nhập tay vẫn hoạt động; Google/Facebook mock `PASS` không được ghi thành live OAuth `PASS`. Mọi E2E dùng DB riêng.
4. Chạy test và build cho các package bị sửa. Ghi `PASS`, `NOT RUN`, `NOT VERIFIED` đúng bằng chứng; không đóng feature trước Owner nghiệm thu.

## Complexity Tracking

Không có ngoại lệ hiến pháp. Rủi ro chính là khả năng cấp credential Google/Meta tự động chưa được chứng minh; cổng Phase 0 ngăn code hoặc UI hứa quá khả năng thực tế.
