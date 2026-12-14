export const PLATFORM_OAUTH_LOGIN_VERIFIER_KEY = 'platform_oauth_verifier';
export const PLATFORM_OAUTH_LINK_VERIFIER_KEY = 'platform_oauth_link_verifier';

export interface PlatformOAuthCallbackQuery {
  code: string | null;
  error: string | null;
}

export interface StorageLike {
  getItem(key: string): string | null;
  removeItem(key: string): void;
}

export type PlatformOAuthCallbackOutcome<TResult> =
  | { status: 'idle' }
  | { status: 'duplicate' }
  | { status: 'oauth_error'; errorCode: string }
  | { status: 'missing_verifier' }
  | { status: 'completed'; result: TResult }
  | { status: 'account_link_required'; code: string; verifier: string; message?: string }
  | { status: 'failed'; message?: string };

export function parsePlatformOAuthCallback(search: string): PlatformOAuthCallbackQuery {
  const params = new URLSearchParams(search || '');
  return {
    code: params.get('platform_oauth_code'),
    error: params.get('platform_oauth_error'),
  };
}

export function hasPlatformOAuthCallbackParams(search: string): boolean {
  const parsed = parsePlatformOAuthCallback(search);
  return Boolean(parsed.code || parsed.error);
}

export function nextPlatformCallbackLatch(
  currentActive: boolean,
  pathname: string,
  search: string,
): boolean {
  if (pathname !== '/') return false;
  if (hasPlatformOAuthCallbackParams(search)) return true;
  return currentActive;
}

export function shouldRenderAuthScreenAtRoot(params: {
  isAuthenticated: boolean;
  search: string;
  platformCallbackActive: boolean;
}): boolean {
  if (!params.isAuthenticated) return true;
  return params.platformCallbackActive || hasPlatformOAuthCallbackParams(params.search);
}

export async function runPlatformOAuthCallbackOnce<TResult>(options: {
  search: string;
  handledCodeRef: { current: string | null };
  handledErrorRef?: { current: string | null };
  verifierStorageKey: string;
  storage: StorageLike;
  clearUrl: () => void;
  complete: (payload: { code: string; verifier: string }) => Promise<TResult>;
}): Promise<PlatformOAuthCallbackOutcome<TResult>> {
  const { code, error } = parsePlatformOAuthCallback(options.search);

  if (error) {
    if (options.handledErrorRef && options.handledErrorRef.current === error) {
      return { status: 'duplicate' };
    }
    if (options.handledErrorRef) {
      options.handledErrorRef.current = error;
    }
    options.storage.removeItem(options.verifierStorageKey);
    options.clearUrl();
    return { status: 'oauth_error', errorCode: error };
  }

  if (!code) {
    return { status: 'idle' };
  }

  if (options.handledCodeRef.current === code) {
    return { status: 'duplicate' };
  }
  options.handledCodeRef.current = code;

  const verifier = options.storage.getItem(options.verifierStorageKey);
  options.storage.removeItem(options.verifierStorageKey);
  options.clearUrl();

  if (!verifier) {
    return { status: 'missing_verifier' };
  }

  try {
    const result = await options.complete({ code, verifier });
    return { status: 'completed', result };
  } catch (err: any) {
    if (err?.data?.code === 'ACCOUNT_LINK_REQUIRED') {
      return {
        status: 'account_link_required',
        code,
        verifier,
        message: err?.message,
      };
    }
    return {
      status: 'failed',
      message: err?.message,
    };
  }
}

export async function createPkcePair(): Promise<{ verifier: string; codeChallenge: string }> {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const verifier = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const codeChallenge = btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return { verifier, codeChallenge };
}
