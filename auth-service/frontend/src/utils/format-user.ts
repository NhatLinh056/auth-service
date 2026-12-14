const SYNTHETIC_EMAIL_PATTERN = /^fb\.[a-f0-9]{32}@oauth\.invalid$/i;

export function isSyntheticDisplayEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return SYNTHETIC_EMAIL_PATTERN.test(normalized) || normalized.endsWith('.invalid');
}

export function formatUserIdentifier(
  user: { email?: string | null; name?: string | null } | null | undefined,
  lang: 'vi' | 'en' = 'vi',
): string {
  if (user?.email && !isSyntheticDisplayEmail(user.email)) {
    return user.email;
  }
  if (user?.name && user.name.trim()) {
    return user.name.trim();
  }
  return lang === 'en' ? 'No verified email' : 'Chưa có email xác minh';
}
