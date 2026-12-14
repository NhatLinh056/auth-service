import { OAuthProviderType } from '../generated/prisma/enums.js';

/** Canonical public origin of Auth Service, independent of the internal listen port. */
export function getAuthPublicUrl(): string {
  const configured = process.env.AUTH_PUBLIC_URL;
  if (process.env.NODE_ENV === 'production' && !configured) {
    throw new Error('AUTH_PUBLIC_URL is required in production');
  }
  const value = configured || `http://localhost:${process.env.PORT || '2410'}`;
  let url: URL;
  try { url = new URL(value); } catch { throw new Error('Invalid AUTH_PUBLIC_URL'); }
  const local = ['localhost', '127.0.0.1'].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
      !(url.protocol === 'https:' || (url.protocol === 'http:' && local && process.env.NODE_ENV !== 'production'))) {
    throw new Error('AUTH_PUBLIC_URL must be an HTTPS origin (HTTP is allowed for local development)');
  }
  return url.origin;
}

export function getCorsOrigins(): string[] | true {
  const configured = process.env.CORS_ORIGIN?.split(',').map(origin => origin.trim()).filter(Boolean);
  if (configured?.length) {
    if (process.env.NODE_ENV === 'production' && configured.includes('*')) {
      throw new Error('CORS_ORIGIN must list explicit origins in production');
    }
    return configured;
  }
  return process.env.NODE_ENV === 'production' ? [getAuthPublicUrl()] : true;
}

export function getOAuthCallbackUrl(provider: OAuthProviderType): string {
  return `${getAuthPublicUrl()}/auth/oauth/${provider.toLowerCase()}/callback`;
}

export function getPlatformOAuthCallbackUrl(provider: OAuthProviderType): string {
  return `${getAuthPublicUrl()}/auth/platform/oauth/${provider.toLowerCase()}/callback`;
}
