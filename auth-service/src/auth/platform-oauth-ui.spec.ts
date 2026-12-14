import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  nextPlatformCallbackLatch,
  runPlatformOAuthCallbackOnce,
  shouldRenderAuthScreenAtRoot,
} from '../../frontend/src/utils/platform-oauth-callback.js';

function callbackHarness() {
  const values = new Map([['verifier', 'v'.repeat(43)]]);
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    removeItem: (key: string) => { values.delete(key); },
  };
  const handledCodeRef = { current: null as string | null };
  const clearUrl = vi.fn();
  const complete = vi.fn().mockResolvedValue({ accessToken: 'jwt' });
  return { storage, handledCodeRef, clearUrl, complete };
}

describe('platform OAuth callback UI state', () => {
  it.each(['/', '/console/account'])('completes a callback only once at %s', async () => {
    const harness = callbackHarness();
    const options = {
      search: '?platform_oauth_code=single-use-code',
      verifierStorageKey: 'verifier',
      ...harness,
    };
    const first = runPlatformOAuthCallbackOnce(options);
    const second = runPlatformOAuthCallbackOnce(options);
    expect(await first).toMatchObject({ status: 'completed' });
    expect(await second).toMatchObject({ status: 'duplicate' });
    expect(harness.complete).toHaveBeenCalledExactlyOnceWith({
      code: 'single-use-code', verifier: 'v'.repeat(43),
    });
    expect(harness.clearUrl).toHaveBeenCalledTimes(1);
  });

  it('keeps the login screen visible while account proof is pending', async () => {
    const harness = callbackHarness();
    harness.complete.mockRejectedValue({ data: { code: 'ACCOUNT_LINK_REQUIRED' } });
    const result = await runPlatformOAuthCallbackOnce({
      search: '?platform_oauth_code=collision', verifierStorageKey: 'verifier', ...harness,
    });
    expect(result).toMatchObject({ status: 'account_link_required', code: 'collision' });
    expect(nextPlatformCallbackLatch(true, '/', '')).toBe(true);
    expect(shouldRenderAuthScreenAtRoot({
      isAuthenticated: true, search: '', platformCallbackActive: true,
    })).toBe(true);
  });

  it('consumes verifier and reports provider cancellation without calling complete', async () => {
    const harness = callbackHarness();
    const result = await runPlatformOAuthCallbackOnce({
      search: '?platform_oauth_error=access_denied', verifierStorageKey: 'verifier', ...harness,
    });
    expect(result).toMatchObject({ status: 'oauth_error', errorCode: 'access_denied' });
    expect(harness.storage.getItem('verifier')).toBeNull();
    expect(harness.complete).not.toHaveBeenCalled();
  });

  it('uses router replacement for Console callbacks', () => {
    const files = [
      '../../frontend/src/App.tsx',
      '../../frontend/src/components/auth/AuthScreen.tsx',
      '../../frontend/src/components/features/account/MyAccountPage.tsx',
    ];
    for (const file of files) {
      const source = readFileSync(new URL(file, import.meta.url), 'utf8');
      expect(source).toMatch(/navigate\([^\n]+\{ replace: true \}\)/);
      expect(source).not.toContain('window.history.replaceState');
    }
  });
});
