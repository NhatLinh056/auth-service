import { createHash } from 'node:crypto';

const SYNTHETIC_FB_EMAIL_REGEX = /^fb\.[a-f0-9]{32}@oauth\.invalid$/i;
const RESERVED_SYNTHETIC_DOMAIN_REGEX = /@oauth\.invalid$/i;

/**
 * Sinh địa chỉ email tổng hợp nội bộ tất định cho tài khoản Facebook lần đầu
 * không trùng với User thật nào, tránh va chạm unique index và tách biệt khỏi email thật.
 */
export function buildSyntheticFacebookEmail(
  providerScope: string,
  providerUserId: string,
): string {
  const digest = createHash('sha256')
    .update(`${providerScope}:${providerUserId}`)
    .digest('hex')
    .slice(0, 32);
  return `fb.${digest}@oauth.invalid`;
}

/**
 * Kiểm tra chính xác định dạng email tổng hợp nội bộ của Facebook (`fb.<32hex>@oauth.invalid`),
 * không khớp nhầm với fixture `@test.invalid` hoặc `@identity.invalid`.
 */
export function isSyntheticEmail(email?: string | null): boolean {
  return Boolean(email && SYNTHETIC_FB_EMAIL_REGEX.test(email.trim()));
}

/**
 * Kiểm tra email thuộc vùng tên nội bộ dành riêng `@oauth.invalid` bị cấm đăng ký công khai.
 */
export function isReservedSyntheticDomain(email?: string | null): boolean {
  return Boolean(email && RESERVED_SYNTHETIC_DOMAIN_REGEX.test(email.trim()));
}

/**
 * Chuẩn hóa email công khai cho JWT/API: trả về `null` nếu là email tổng hợp nội bộ.
 */
export function toPublicUserEmail(email?: string | null): string | null {
  return !email || isSyntheticEmail(email) ? null : email;
}
