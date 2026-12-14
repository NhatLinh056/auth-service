# Feature Specification: Đăng nhập tập trung và cấp credential OAuth riêng cho từng app

**Feature ID**: `006-central-login-provider-provisioning`  
**Created**: 2026-12-10  
**Status**: Superseded in part by Feature 010 (Owner requested closing obsolete direction, 2026-12-12). One-button login remains implemented; mandatory per-app Google/Meta credentials are obsolete. Automatic provider-client creation (T012) was **not implemented** and remains unsupported/unverified, not PASS. Historical spec retained for traceability.  
**Input**: Demo Service có một nút Đăng nhập dẫn tới Auth Service. Tại đó người dùng chọn tài khoản độc lập, Google hoặc Facebook. Mỗi app có Google Client ID/Secret và Meta App ID/Secret riêng, thuộc tài khoản Google/Meta của Owner. Người cấu hình có thể tự nhập credential hoặc bấm Create để tự cấp trong Auth Service và sử dụng ngay khi provider cho phép. AppID/AppToken của Auth Service thuộc tài khoản chủ ứng dụng.

## User Scenarios & Testing

### User Story 1 — Một nút đăng nhập cho ứng dụng khách (Priority: P1)

Người dùng bấm **Đăng nhập** trên Demo Service, tới trang Auth Service và phải chủ động xác thực lại bằng email/mật khẩu (hoặc tạo tài khoản) hoặc Google/Facebook nếu phương thức đó khả dụng — không dùng phiên Console sẵn có (không SSO / không nút tiếp tục phiên hiện tại). Đăng nhập xong, họ quay lại Demo Service với mã dùng một lần và phiên riêng của ứng dụng đó; phiên Console nếu đang mở vẫn độc lập. Mô hình này dùng được cho ứng dụng khách khác.

**Independent Test**: Hoàn tất luồng email/mật khẩu, kiểm tra hồ sơ và API bảo vệ. Kiểm tra Google/Facebook bằng môi trường thử, ghi rõ live OAuth đã xác minh hay chưa.

**Acceptance Scenarios**:

1. **Given** Demo Service có AppID/AppToken hợp lệ và callback được cho phép, **when** người dùng bấm Đăng nhập, **then** trình duyệt tới trang đăng nhập tập trung gắn với Demo Service.
2. **Given** người dùng đăng nhập bằng email/mật khẩu thành công, **when** Auth Service hoàn tất, **then** họ quay lại Demo Service và gọi được API bảo vệ.
3. **Given** Google hoặc Facebook đã cấu hình và bật cho app, **when** người dùng chọn phương thức đó, **then** luồng quay lại đúng app và không lộ token qua URL.
4. **Given** provider bị tắt, lỗi hoặc người dùng hủy, **when** luồng kết thúc, **then** không có phiên app mới và người dùng thấy thông báo để thử lại.
5. **Given** mã đăng nhập, state hoặc callback không hợp lệ, **when** client hoàn tất luồng, **then** yêu cầu bị từ chối; mã không dùng lại được.

### User Story 2 — Xác minh khả năng cấp credential Google/Meta tự động (Priority: P1)

Owner cần biết có thể tạo Google OAuth client và Meta Facebook Login app **riêng cho từng app**, trong chính tài khoản của mình, bằng Auth Service hay không. Kết quả phải có bằng chứng từ API chính thức và quyền truy cập thực tế trước khi hứa hẹn nút Create.

**Independent Test**: Lập bảng cho từng provider: API tạo mới đúng loại credential, quyền cần có, redirect URI, cách nhận secret, giới hạn và điều kiện phát hành. Thử trên tài khoản thử do Owner cấp quyền khi có thể; phân biệt `SUPPORTED`, `UNSUPPORTED`, `NOT VERIFIED`.

**Acceptance Scenarios**:

1. **Given** chưa có bằng chứng API phù hợp, **when** đánh giá tính khả thi, **then** không coi API tạo tài nguyên khác là bằng chứng tạo Google Sign-In client hoặc Facebook Login app.
2. **Given** một provider thiếu API hoặc quyền phù hợp, **when** đánh giá xong, **then** nhánh Create của provider đó dừng và trình Owner phương án đổi phạm vi; không báo “tạo thành công” giả.
3. **Given** API và quyền phù hợp đã được xác minh, **when** Owner duyệt tiếp phạm vi, **then** lập hợp đồng tích hợp và kiểm thử thực tế cho provider đó.

### User Story 3 — Hai cách cấu hình provider cho từng app (Priority: P2)

Chủ app có thể **tự nhập Client ID/Secret** lấy từ tài khoản Google/Meta của Owner, hoặc bấm **Create** để Auth Service cấp riêng bộ mới. Nhập tay dùng được ngay sau khi kiểm tra cấu hình. Nút Create chỉ thực hiện cấp tự động sau khi User Story 2 chứng minh được đường cấp phát chính thức và Owner duyệt. Credential được tạo gắn riêng với đúng app và chỉ báo dùng được khi điều kiện của provider đã đạt.

**Independent Test**: Nhập tay credential cho một app và đăng nhập thử. Nếu Create khả thi, tạo tự động cho app khác; kiểm tra hai bộ riêng, callback đúng, quyền xem/sửa và lỗi provider.

**Acceptance Scenarios**:

1. **Given** chủ app đã có credential Google/Meta riêng, **when** họ nhập Client ID/Secret và lưu, **then** cấu hình được kiểm tra và phương thức được bật khi hợp lệ; không cần nút Create.
2. **Given** Owner đã kết nối tài khoản và cấp đúng quyền, **when** chủ app bấm Create, **then** app có credential riêng và trạng thái phản ánh việc đăng nhập đã sẵn sàng hay còn cần xác minh.
3. **Given** người không sở hữu app nhập credential hoặc bấm Create, **when** Auth Service kiểm tra quyền, **then** thao tác bị từ chối.
4. **Given** lần tạo lỗi hoặc bị từ chối, **when** người dùng thử lại, **then** không tạo bản ghi trùng hoặc ghi đè credential đang dùng; đường nhập tay vẫn có sẵn.
5. **Given** provider yêu cầu kiểm duyệt, live mode hoặc domain hợp lệ, **when** credential được cấp nhưng chưa đạt điều kiện đó, **then** UI không báo “dùng được ngay” cho mọi người dùng.

### Edge Cases

- Người dùng đang có phiên Console / Auth Service ở trình duyệt khi sang ứng dụng khách khác vẫn phải xác thực lại tường minh tại trang client login (không có nút tiếp tục phiên Console, không silent SSO; client flow không ghi `auth_token`/`auth_user` vào `localStorage` của Auth Service).
- AppID/AppToken của Auth Service đã có nhưng Google/Meta chưa cấu hình cho riêng app đó: email/mật khẩu vẫn hoạt động; ứng dụng mới mặc định tắt Google/Facebook và không kế thừa credential toàn cục từ môi trường Auth Service; provider chỉ xuất hiện và cho phép bật khi ứng dụng đó đã có cặp Client ID/Secret riêng hợp lệ.
- Người dùng chưa thuộc tenant vẫn đăng nhập được; token app khác không dùng được ở Demo Service.
- Email trùng giữa tài khoản độc lập và Google/Meta phải qua xác minh liên kết tài khoản hiện có (`ACCOUNT_LINK_REQUIRED`):
  - Tài khoản đã có mật khẩu: nhập mật khẩu hiện tại để liên kết.
  - Tài khoản chỉ dùng OAuth (`passwordHash = null`) nhưng **đã có** phiên Auth Service platform sẵn trong trình duyệt lúc tải trang: có thể xác nhận bằng `linkToken`.
  - **Quyết định đã được Owner phê duyệt cho MVP (không phải blocker của phạm vi no-SSO)**: vì màn hình Console (`AuthScreen.tsx`) chỉ đăng nhập bằng email/mật khẩu (không có nút OAuth), `AuthContext` không đồng bộ `localStorage` giữa các tab, và client login flow không phát hành platform JWT, nên tài khoản chỉ dùng OAuth chưa có mật khẩu hoặc phiên platform sẵn trong trình duyệt sẽ tiếp tục đăng nhập bằng phương thức OAuth ban đầu và **chưa hỗ trợ tự liên kết thêm nhà cung cấp OAuth thứ hai** khi trùng email trong bản hiện tại. Lưu ý: toàn bộ feature `006-central-login-provider-provisioning` **chưa đóng** vì nhánh provider Create (`FR-006`/`FR-007`) và kiểm chứng OAuth thật vẫn đang chờ hoàn tất.
- Provider từ chối quyền, hết hạn phiên, mất kết nối hoặc yêu cầu xác minh bổ sung: không đánh dấu credential sẵn sàng.
- App đã có credential nhập tay: Create không âm thầm thay thế; người dùng phải chọn thao tác thay thế rõ ràng nếu sau này được hỗ trợ.

## Requirements

### Functional Requirements

- **FR-001**: Demo Service, SDK (`auth-client`) và tài liệu/Quickstart tích hợp MUST quảng bá một nút/hành động đăng nhập duy nhất (`GET /auth/login`) mở trang đăng nhập chung của Auth Service; các route direct Google/Facebook (`/auth/login/google`, `/auth/login/facebook`, `GET /auth/oauth/:provider`) chỉ giữ lại để tương thích ngược, kèm hướng dẫn dynamic public callback (`REDIRECT_URI` & `AUTH_PUBLIC_URL`). Lựa chọn email/mật khẩu, Google, Facebook nằm ở Auth Service. Mọi client login flow mới MUST yêu cầu người dùng chủ động xác thực lại (email/mật khẩu hoặc Google/Facebook); MUST NOT cho phép tiếp tục bằng phiên Console hay silent session (`POST /auth/flows/:id/session` từ chối fail closed `403`, không hiển thị nút `continueSession` hoặc liên kết quản lý Console trong trang client login).
- **FR-002**: Auth Service MUST khởi tạo ứng dụng mới với Google/Facebook ở trạng thái tắt (`isEnabled: false`), MUST NOT dùng credential toàn cục của nền tảng làm fallback cho Application OAuth provider, và MUST chỉ hiển thị Google/Facebook trên trang đăng nhập khi ứng dụng đó đã có cặp Client ID/Secret riêng hợp lệ và được bật; email/mật khẩu không phụ thuộc Google/Meta.
- **FR-003**: Đăng nhập thành công MUST trả người dùng về đúng app khởi tạo qua `redirectUrl` chứa `code`/`state` dùng một lần; client login flow MUST NOT phát hành hoặc trả platform JWT (`accessToken`/`user`) hay ghi `auth_token`/`auth_user` vào storage của Console. App từ chối token của app khác.
- **FR-004**: `AppID/AppToken` của Auth Service MUST tiếp tục thuộc `Application.userId`; AppToken chỉ ở backend. Không tạo lại cơ chế cấp AppID/AppToken đã có.
- **FR-005**: Chủ app MUST luôn có cách tự nhập và cập nhật Client ID/Secret Google/Meta riêng cho app. Backend (`PATCH`/`toggle`) và Console UI (`AppOAuthSubTab`) MUST từ chối bật provider cho đến khi ứng dụng có đủ cặp Client ID & Client Secret riêng hợp lệ (tuyệt đối không fallback sang env toàn cục). Nếu Create được triển khai, nó cấp một bộ riêng cho app. Credential bên ngoài thuộc tài khoản Owner, không thuộc người dùng cuối.
- **FR-006**: Trước khi triển khai Create cho từng provider, MUST xác minh API chính thức, quyền cấp phát, cách lấy secret, redirect URI và điều kiện để người dùng thật đăng nhập; lưu bằng chứng và kết luận.
- **FR-007**: Khi FR-006 chưa đạt, nút Create của provider đó MUST không thực hiện cấp tự động hoặc tuyên bố “sử dụng ngay”; đường nhập tay vẫn hoạt động. Mọi đổi phạm vi cần Owner duyệt.
- **FR-008**: Chỉ App Owner hoặc System Admin hợp lệ được nhập, tạo hoặc cập nhật provider của app; thao tác Create không ghi đè credential hiện có ngoài ý muốn.
- **FR-009**: Luồng mới MUST giữ callback allowlist, state gắn trình duyệt, PKCE, mã dùng một lần, JWT theo app và `ACCOUNT_LINK_REQUIRED` (không tự gộp email). Giữ nguyên prompt của provider ngoài (Google/Facebook): khi vào app khác, người dùng chủ động chọn lại phương thức trên trang Auth Service nhưng không bắt Google/Facebook hỏi lại mật khẩu vì phiên của chính provider có thể vẫn còn hiệu lực.
- **FR-010**: Demo Service MUST giữ Profile, Logout và một API minh họa được bảo vệ; không thêm database User hoặc nghiệp vụ tenant.

### Key Entities

- **Application**: App khách, `AppID/AppToken`, chủ sở hữu và callback được phép; giữ mô hình hiện tại.
- **OAuthProvider**: Cấu hình Google/Facebook theo từng Application; giữ mô hình hiện tại.
- **Login Flow**: Phiên đăng nhập ngắn hạn gắn với đúng app và trình duyệt; giữ cơ chế hiện tại.

## Success Criteria

### Measurable Outcomes

- **SC-001**: 100% lần bấm Đăng nhập trên màn hình chưa xác thực của Demo Service tới trang lựa chọn Auth Service; không còn nút Google/Facebook trực tiếp ở màn hình Demo, và trang client login của Auth Service không có nút Continue with existing account, silent SSO hay link quản lý Console.
- **SC-002**: Email/mật khẩu hoàn tất và truy cập hồ sơ cùng API bảo vệ trong một lượt; client login flow chỉ trả `redirectUrl` (không trả platform JWT); `POST /auth/flows/:id/session` và callback/state sai đều bị từ chối.
- **SC-003**: Mỗi provider có kết luận khả thi riêng với nguồn chính thức, quyền cần thiết và kết quả thử thực tế hoặc `NOT VERIFIED`.
- **SC-004**: Chủ app có thể cấu hình thủ công Google/Meta cho app của mình. Nếu Create được duyệt và triển khai, hai app thử có hai bộ credential bên ngoài khác nhau; chủ app A không xem/sửa bộ của B.
- **SC-005**: Kiểm thử tự động và build của phần thay đổi đều `PASS`; OAuth thật chỉ `PASS` sau khi kiểm chứng với tài khoản thử thật.

## Approaches & Decision

- **Dùng chung credential cấp nền tảng**: app mới dùng Google/Meta nhanh, nhưng không đáp ứng mỗi app có bộ riêng.
- **Tạo riêng qua console rồi nhập vào Auth Service**: khả thi theo tài liệu hiện có và được giữ làm lựa chọn cho chủ app.
- **Tạo riêng bằng API chính thức**: đúng ý nút Create nếu provider cho phép; chọn làm hướng mục tiêu bổ sung, với cổng kiểm chứng khả thi bắt buộc trước triển khai.

## Assumptions & Dependencies

- Owner chưa có quyền hoặc tài liệu API cấp phát Google Sign-In client và Meta Facebook Login app; nghiên cứu tài liệu công khai trước, rồi dùng tài khoản thử do Owner chủ động cấp nếu cần.
- Chưa chốt phương án thay thế nếu một trong hai provider không có API/quyền phù hợp.
- Auth Service đã có luồng đăng nhập tập trung và SDK có khả năng bắt đầu luồng này; Demo Service hiện dùng nút Google/Facebook đi thẳng.
- Giữ đúng tám model hiện có, không migration phá hủy; không đổi đặc tả tenant và quyền độc lập.
