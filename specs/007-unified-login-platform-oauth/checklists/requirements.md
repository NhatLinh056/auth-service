# Specification Quality Checklist: Giao diện đăng nhập thống nhất và đăng nhập Google/Facebook cho Auth Service Console

**Purpose**: Validate specification completeness and quality before proceeding to planning  
**Created**: 2026-12-11  
**Updated**: 2026-12-11 (Updated for Owner's synthetic `.invalid` Facebook email decision)  
**Feature**: [spec.md](../spec.md)

## Content Quality

- [x] No implementation details (languages, frameworks, APIs)
- [x] Focused on user value and business needs
- [x] Written for non-technical stakeholders
- [x] All mandatory sections completed

## Requirement Completeness

- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Requirements are testable and unambiguous
- [x] Success criteria are measurable
- [x] Success criteria are technology-agnostic (no implementation details)
- [x] All acceptance scenarios are defined
- [x] Edge cases are identified
- [x] Scope is clearly bounded
- [x] Dependencies and assumptions identified

## Feature Readiness

- [x] All functional requirements have clear acceptance criteria
- [x] User scenarios cover primary flows
- [x] Feature meets measurable outcomes defined in Success Criteria
- [x] No implementation details leak into specification

## Notes

- Toàn bộ câu hỏi mở trước đó đã được **chốt đầy đủ** dựa trên quyết định của Owner và đánh giá kỹ thuật:
  - Tài khoản Facebook lần đầu tạo `User` vai trò `USER` với email tổng hợp nội bộ tất định trong vùng tên `.invalid`, `emailVerifiedAt = null`, chỉ lưu email tự khai báo ở `OAuthIdentity.email`, không thêm bước phụ lúc đăng nhập và không chặn tài khoản Google/mật khẩu thật cùng email.
  - Bảo toàn hợp đồng công khai an toàn với `email: string | null`, cờ `emailVerified: boolean`, cấm để lộ `.invalid` ở mọi bề mặt Console/API/JWT/SDK/Demo UI.
  - Không migration phá hủy hay hạ cấp mù bản ghi Facebook cũ; chỉ đối soát chỉ đọc.
  - Toàn bộ 22 yêu cầu chức năng (`FR-001`–`FR-022`) và 8 tiêu chí đo lường (`SC-001`–`SC-008`) không lộ framework/stack/REST endpoint cụ thể và không còn dấu `[NEEDS CLARIFICATION]`.

### Bảng rà soát độ phủ (`speckit-clarify` Taxonomy Coverage Summary)

| Danh mục (`speckit-clarify`) | Trạng thái | Ghi chú áp dụng trong `spec.md` |
|---|---|---|
| Functional Scope & Behavior | Resolved | Chốt 5 User Stories (P1–P3), tách biệt Google vs Facebook tổng hợp `.invalid` và liên kết tại Tài khoản cá nhân |
| Domain & Data Model | Resolved | Giữ cố định 8 model, 0 migration, `User.email` tổng hợp `.invalid` + `emailVerifiedAt = null` + `OAuthIdentity.email` + `AppUser.email` an toàn |
| Interaction & UX Flow | Resolved | Thống nhất thẻ `ClientSignIn`, giữ riêng kết quả phiên, không lộ `.invalid`, callback & linking đồng bộ bộ định tuyến |
| Non-Functional Quality Attributes | Clear | Mobile 320px+, keyboard/ARIA accessibility, PKCE hai lớp, giới hạn 5 lần thử, chặn đăng ký `.invalid` |
| Integration & External Dependencies | Clear | Tách `ACCOUNT_GOOGLE`/`ACCOUNT_FACEBOOK` khỏi credential từng app; dẫn chứng Meta Graph `/me` |
| Edge Cases & Failure Handling | Clear | Phủ đủ 12 edge cases gồm Facebook không email/có email, Google cùng email không bị chặn, legacy Facebook không hạ cấp mù |
| Constraints & Tradeoffs | Resolved | Ghi nhận đầy đủ 5 tradeoffs (nullable `email`, khóa đặt mật khẩu, bất biến `User.email` khi link Google, 2 tài khoản nếu FB trước Google, legacy grandfathering) |
| Terminology & Consistency | Clear | Chuẩn hóa thuật ngữ xuyên suốt `FR-001`–`FR-022` và `SC-001`–`SC-008` |
| Completion Signals | Clear | `SC-001`–`SC-008` gắn kết quả quan sát được và phân biệt `PASS` / `NOT RUN` / `NOT VERIFIED` |
| Misc / Placeholders | Clear | 0 placeholder `[NEEDS CLARIFICATION]` hoặc `TODO` còn sót |
