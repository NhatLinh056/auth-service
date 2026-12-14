# Tasks: Đăng nhập tập trung và cấu hình OAuth riêng

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [contracts/login-and-provider.md](contracts/login-and-provider.md)  
**Status**: Draft cho triển khai; Owner chưa nghiệm thu task/feature. Create tự động bị chặn bởi cổng khả thi.

## Phase 1: Setup

Không thêm dependency, database model hoặc hạ tầng. Xác nhận `auth-client` là nguồn SDK và Demo dùng tarball ở `auth-service/public/sdk/` trước khi thay đổi.

- [x] T001 Đối chiếu phiên bản SDK trong `auth-client/package.json`, `demo-service/package.json` và tarball `auth-service/public/sdk/auth-service-client-1.1.0.tgz`; ghi cách đồng bộ tại `specs/006-central-login-provider-provisioning/verification.md`.

## Phase 2: User Story 2 — Kiểm chứng cấp credential tự động (P1)

**Goal**: Kết luận riêng cho Google/Meta bằng chứng đúng loại API và quyền cấp phát.  
**Independent Test**: Người khác đọc bằng chứng có thể phân biệt API cấp client/app mới với API quản lý tài nguyên khác; không cần triển khai UI.

- [x] T002 [US2] Kiểm tra tài liệu và quyền cấp **Google Sign-In web OAuth client** trong tài khoản thử; ghi API tạo, secret, consent, redirect, quyền, link nguồn và `SUPPORTED`/`UNSUPPORTED`/`NOT VERIFIED` vào `specs/006-central-login-provider-provisioning/research.md` mà không ghi secret.
- [x] T003 [US2] Kiểm tra tài liệu và quyền cấp **Meta Facebook Login app** trong tài khoản thử; ghi API tạo app, App Secret, Facebook Login, live mode, quyền, link nguồn và trạng thái vào `specs/006-central-login-provider-provisioning/research.md`; không coi `owned_apps` là API tạo app mới.
- [x] T004 [US2] Ghi bảng quyết định từng provider, bằng chứng kiểm thử thật hoặc lý do `NOT VERIFIED`, giới hạn và phương án trình Owner tại `specs/006-central-login-provider-provisioning/research.md`; dừng nhánh Create chưa qua cổng theo `plan.md`.

**Checkpoint**: Có kết luận minh bạch. Nghiên cứu không được biến thành tuyên bố Create đã khả thi.

## Phase 3: User Story 1 — Một nút đăng nhập tập trung (P1, MVP)

**Goal**: Demo mở trang chọn phương thức ở Auth Service bằng một nút; callback và các API Demo tiếp tục chạy.  
**Independent Test**: Từ Demo chưa đăng nhập tới trang Auth Service, hoàn tất email/mật khẩu, về Demo, gọi API bảo vệ; state sai bị từ chối.

- [x] T005 [US1] Viết test thất bại cho `GET /auth/login` trong `auth-client/src/nest/auth-nest.spec.ts`: gọi `beginLogin` không có provider, lưu `auth_tx` ký/HttpOnly/SameSite, trả 302 tới trang flow; kiểm tra lỗi tạo flow không đặt session và route direct cũ còn hoạt động.
- [x] T006 [US1] Thêm `GET /auth/login` trong `auth-client/src/nest/auth-callback.controller.ts` bằng `AuthClient.beginLogin(redirectUri)`; dùng chính tùy chọn cookie hiện có, giữ `/auth/login/google`, `/facebook` và callback.
- [x] T007 [US1] Chạy `npm --prefix auth-client test` và `npm --prefix auth-client run build`; build/pack SDK từ `auth-client/`, cập nhật `auth-service/public/sdk/auth-service-client-1.1.0.tgz` và cài lại dependency Demo theo `demo-service/package.json`; không đổi version nếu hợp đồng tương thích được xác nhận.
- [x] T008 [US1] Viết test thất bại trong `demo-service/src/auth-client/public-login.spec.ts` cho màn hình chưa xác thực có đúng một nút Đăng nhập dẫn đến `/auth/login`; không còn lựa chọn provider trực tiếp; Profile/Logout/API bảo vệ vẫn có mặt.
- [x] T009 [US1] Đổi `demo-service/public/index.html` và `demo-service/public/app.js` sang một nút `/auth/login`; cập nhật VI/EN và `demo-service/public/style.css` khi cần; bỏ logic tải provider chỉ phục vụ hai nút cũ.
- [x] T010 [US1] Chạy test liên quan ở `demo-service/src/auth-client/public-login.spec.ts`, `demo-service/src/demo/demo-auth.integration.spec.ts` và SDK; kiểm tra callback state sai/replay, token app khác, Logout và `/auth/protected`; ghi `PASS`/`NOT RUN` vào `specs/006-central-login-provider-provisioning/verification.md`.

### Phase 3B: Explicit Per-App Re-Authentication (No Console SSO — Owner Decision 2026-12-11)

- [x] T015 [US1] Cập nhật test thất bại trước (TDD) trong `auth-service/src/auth/login-flow.service.spec.ts` và cập nhật hợp đồng E2E trong `auth-service/test/login-flow.e2e-spec.ts`: `POST /auth/flows/:id/session` từ chối `403 Forbidden` (fail closed), `finish()` không ký/trả platform JWT (chỉ trả `redirectUrl`), giữ xác minh `ACCOUNT_LINK_REQUIRED`, và kiểm tra bất biến `ClientSignIn.tsx` không chứa `continueSession`/link Console/`localStorage`.
- [x] T016 [US1] Cập nhật `auth-service/src/auth/login-flow.service.ts` và `auth-service/src/auth/login-flow.controller.ts`: `finish()` chỉ trả `{ redirectUrl }`, `session()` ném `ForbiddenException` (`403`), giữ route `/auth/flows/:id/session` sau `@Auth()`.
- [x] T017 [US1] Tinh gọn `auth-service/frontend/src/components/auth/ClientSignIn.tsx` và `auth-service/frontend/src/styles/style.css` (bỏ `continueSession`, `useAuth`, link quản lý Console, và ghi `auth_token`/`auth_user`; bố cục email/mật khẩu, phân cách social, tạo tài khoản & quay về là link phụ; giữ `ACCOUNT_LINK_REQUIRED`), build ra `auth-service/public/`.
- [x] T018 [US1] Cập nhật `auth-service/README.md` và `.gitignore`, chạy test/lint/build cho `auth-service`, `auth-service/frontend`, `auth-client`, `demo-service` và ghi kết quả `PASS`/`NOT RUN`/`NOT VERIFIED` vào `specs/006-central-login-provider-provisioning/verification.md`.

**Checkpoint**: MVP dùng email/mật khẩu và trang chọn phương thức tập trung; Google/Meta chỉ được báo live `PASS` khi thử thật.

## Phase 4: User Story 3 — Nhập tay và Create có điều kiện (P2)

**Goal**: Đường nhập tay còn hoạt động; Create chỉ được đưa vào kế hoạch thực thi sau khi qua cổng.  
**Independent Test**: Chủ app lưu Client ID/Secret riêng, người không sở hữu bị từ chối, cấu hình app khác không bị thay đổi.

- [x] T011 [US3] Kiểm tra hồi quy nhập tay, toggle, quyền App Owner/Admin và isolation trong `auth-service/src/oauth-providers/oauth-providers.service.spec.ts` cùng `auth-service/frontend/src/components/features/applications/AppOAuthSubTab.tsx`; ghi kết quả ở `specs/006-central-login-provider-provisioning/verification.md`.
- [ ] T012 [US3] **Chỉ khi provider có `SUPPORTED` và Owner duyệt**: bổ sung hợp đồng API, quyền tài khoản ngoài, secret storage, lỗi/đối soát và test live vào `specs/006-central-login-provider-provisioning/contracts/login-and-provider.md`; cập nhật `plan.md` và mở rộng `tasks.md` thành các task triển khai cụ thể. Nếu không qua cổng, ghi `NOT VERIFIED`/`UNSUPPORTED` và không tạo endpoint/nút Create hoạt động. *(Gate blocked: Google = `NOT VERIFIED` [no documented public API found; no live Owner account test], Meta = `NOT VERIFIED` [no documented public API found; no live Owner account test]; Create not implemented.)*

### Phase 4B: Strict Per-App OAuth Credentials & One-Button Quickstart/Docs (Owner Correction 2026-12-11)

- [x] T019 [US3] Loại bỏ fallback sang biến môi trường nền tảng toàn cục cho application OAuth providers trong `auth-service/src/oauth-providers/oauth-providers.service.ts` (`createDefaultProviders`, `sanitize`, `update`, `toggle`, `getInternalConfig`, `getPublicProviders`) và xóa dead method `getPlatformCredentials()`; giữ nguyên `ACCOUNT_LINK_REQUIRED` và account-level env trong `seed.mjs`.
- [x] T020 [US3] Cập nhật `auth-service/frontend/src/components/features/applications/AppOAuthSubTab.tsx` để vô hiệu hóa và giải thích rõ toggle/enable khi ứng dụng chưa có đủ cặp Client ID & Client Secret riêng.
- [x] T021 [US1] Cập nhật `auth-service/frontend/src/components/features/quickstart/QuickstartPage.tsx`, `QuickstartPage.css`, `auth-service/.env.example`, `README.md`, `auth-client/README.md`, `auth-service/README.md`, `demo-service/README.md` (một nút `GET /auth/login`, direct Google/Facebook chỉ để tương thích, ví dụ frontend, 5 tuyến `/auth/*`, hướng dẫn dynamic public callback) và repack `auth-service/public/sdk/auth-service-client-1.1.0.tgz`.
- [x] T022 [US3] Bổ sung test tập trung trong `auth-service/src/oauth-providers/oauth-providers.service.spec.ts`, `oauth-providers.controller.spec.ts`, `configuration-policy.spec.ts` và `auth-client/test-quickstart-nest-smoke.mjs`; build frontend, chạy kiểm thử liên quan và ghi kết quả vào `specs/006-central-login-provider-provisioning/verification.md`.

**Checkpoint**: Nhập tay vẫn dùng được; Create chưa được coi là hoàn tất chỉ vì có task T012.

## Phase 5: Verification and handoff

- [x] T013 Đối chiếu toàn bộ kịch bản trong `specs/006-central-login-provider-provisioning/quickstart.md`; chạy build/test phù hợp và lưu lệnh, mã thoát, kết quả, điều kiện chưa kiểm chứng vào `specs/006-central-login-provider-provisioning/verification.md`.
- [x] T014 Cập nhật hướng dẫn một nút login và phân biệt AppID/AppToken với Google/Meta credential trong `auth-client/README.md`, `demo-service/README.md`, `auth-service/README.md`; chỉ mô tả Create khi provider đã qua cổng và được triển khai.

## Dependencies & Execution Order

- T001 trước T007. T002–T004 là cổng bắt buộc trước T012; chúng không chặn T005–T010.
- T005 trước T006; T006 trước T007; T007 trước T008–T010. T008 trước T009. T009 trước T010.
- T011 độc lập với luồng Demo. T013–T014 sau phần code tương ứng.
- Không giao task triển khai Create cho bất kỳ provider nào khi T004 chưa kết luận `SUPPORTED` và Owner chưa duyệt. Nếu chỉ một provider qua cổng, chỉ mở rộng cho provider đó.

## Implementation Strategy

MVP là T001, T005–T010, T013–T014 cho một nút đăng nhập tập trung. T002–T004 có thể làm trước hoặc xen kẽ theo đúng yêu cầu kiểm chứng trước Create. T011 bảo vệ đường nhập tay hiện có. Sau cổng T012 mới sinh task code Create với tên file, hợp đồng và test chính xác.

## Format Check

14 task, mọi dòng task theo mẫu checkbox + ID + nhãn story (nếu thuộc story) + đường dẫn. Không task nào yêu cầu migration, reset DB, commit hoặc ghi secret vào repo.
