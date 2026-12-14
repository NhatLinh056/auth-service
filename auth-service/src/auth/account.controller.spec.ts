import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountController } from './account.controller.js';

describe('AccountController profile projection', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('masks private Facebook email and labels its claim unverified', async () => {
    vi.stubEnv('ACCOUNT_FACEBOOK_CLIENT_ID', 'fb-client');
    vi.stubEnv('ACCOUNT_FACEBOOK_CLIENT_SECRET', 'fb-secret');
    const prisma = { user: { findUnique: vi.fn().mockResolvedValue({
      id: 'user-1', email: `fb.${'a'.repeat(32)}@oauth.invalid`, name: 'Person',
      passwordHash: null, emailVerifiedAt: null,
      identities: [{
        provider: 'FACEBOOK', providerScope: 'platform:facebook:fb-client',
        email: 'claimed@example.com',
      }],
    }) } };
    const controller = new AccountController(prisma as any);
    const result = await controller.profile({ sub: 'user-1', type: 'platform' } as any);
    expect(result).toMatchObject({
      email: null, claimedEmail: 'claimed@example.com', claimedEmailVerified: false,
      emailVerified: false, linkedPlatformProviders: ['facebook'],
    });
    expect(JSON.stringify(result)).not.toContain('@oauth.invalid');
  });
});
