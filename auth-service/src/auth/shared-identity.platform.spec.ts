import { UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { OAuthProviderType } from '../generated/prisma/enums.js';
import { SharedIdentityService } from './shared-identity.service.js';

function harness(tokenPayload?: object) {
  const tx = {
    oAuthIdentity: {
      findUnique: vi.fn().mockResolvedValue(null),
      groupBy: vi.fn().mockResolvedValue([]),
      create: vi.fn().mockResolvedValue({ id: 'identity-1' }),
    },
    user: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue({ id: 'owner-1' }),
      create: vi.fn().mockImplementation(async ({ data }) => ({ id: 'new-user', ...data })),
    },
    application: { findUnique: vi.fn() },
    appUser: { create: vi.fn() },
  };
  const prisma = { $transaction: vi.fn(async (run) => run(tx)) };
  const jwt = { verifyAsync: vi.fn().mockResolvedValue(tokenPayload) };
  return { tx, service: new SharedIdentityService(prisma as any, jwt as any) };
}

describe('platform identity isolation', () => {
  it('links the Console Google identity to the sole User already proven by the same Google sub', async () => {
    const { tx, service } = harness();
    const existing = {
      id: 'google-user', email: 'person@example.com', role: 'USER',
      passwordHash: null, emailVerifiedAt: new Date('2025-01-01T00:00:00.000Z'),
    };
    tx.oAuthIdentity.groupBy.mockResolvedValue([{ userId: existing.id }]);
    tx.user.findMany.mockResolvedValue([existing]);
    const result = await service.resolvePlatformUser({
      provider: OAuthProviderType.GOOGLE,
      providerScope: 'platform:google',
      profile: {
        providerUserId: 'same-google-sub', email: existing.email,
        name: 'Person', isEmailVerified: true,
      },
    });
    expect(tx.oAuthIdentity.groupBy).toHaveBeenCalledWith({
      where: { provider: OAuthProviderType.GOOGLE, providerUserId: 'same-google-sub' },
      by: ['userId'], orderBy: { userId: 'asc' }, take: 2,
    });
    expect(tx.oAuthIdentity.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      providerScope: 'platform:google', userId: existing.id,
    }) });
    expect(tx.user.create).not.toHaveBeenCalled();
    expect(result).toMatchObject({ id: existing.id, email: existing.email });
  });

  it('refuses automatic Console linking when one Google sub belongs to multiple Users', async () => {
    const { tx, service } = harness();
    tx.oAuthIdentity.groupBy.mockResolvedValue([{ userId: 'user-one' }, { userId: 'user-two' }]);
    await expect(service.resolvePlatformUser({
      provider: OAuthProviderType.GOOGLE,
      providerScope: 'platform:google',
      profile: {
        providerUserId: 'ambiguous-google-sub', email: 'person@example.com',
        name: 'Person', isEmailVerified: true,
      },
    })).rejects.toThrow();
    expect(tx.oAuthIdentity.create).not.toHaveBeenCalled();
    expect(tx.user.create).not.toHaveBeenCalled();
  });

  it('refuses a platform session for another User when the Google sub proves an existing User', async () => {
    const { tx, service } = harness({ type: 'platform', sub: 'owner-1' });
    tx.oAuthIdentity.groupBy.mockResolvedValue([{ userId: 'google-user' }]);
    await expect(service.resolvePlatformUser({
      provider: OAuthProviderType.GOOGLE,
      providerScope: 'platform:google',
      profile: {
        providerUserId: 'same-google-sub', email: 'person@example.com',
        name: 'Person', isEmailVerified: true,
      },
    }, { linkToken: 'other-platform-session' })).rejects.toThrow();
    expect(tx.oAuthIdentity.create).not.toHaveBeenCalled();
  });

  it('creates a Facebook USER with a private synthetic email and no email verification', async () => {
    const { tx, service } = harness();
    const result = await service.resolvePlatformUser({
      provider: OAuthProviderType.FACEBOOK,
      providerScope: 'platform:facebook:fb-client',
      profile: {
        providerUserId: 'facebook-person',
        email: 'claimed@example.com',
        name: 'Facebook Person',
        isEmailVerified: false,
      },
    });
    expect(tx.user.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      email: expect.stringMatching(/^fb\.[a-f0-9]{32}@oauth\.invalid$/),
      emailVerifiedAt: null,
      passwordHash: null,
      tenantId: null,
      role: 'USER',
    }) });
    expect(tx.oAuthIdentity.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      email: 'claimed@example.com', userId: 'new-user',
    }) });
    expect(result).toMatchObject({ email: null, emailVerified: false, role: 'USER' });
    expect(tx.application.findUnique).not.toHaveBeenCalled();
    expect(tx.appUser.create).not.toHaveBeenCalled();
  });

  it('links the same Facebook app-scoped ID from a legacy scope to shared Auth Service scope', async () => {
    const { tx, service } = harness();
    const existing = {
      id: 'legacy-facebook-user', email: 'fb.legacy@oauth.invalid', role: 'USER',
      passwordHash: null, emailVerifiedAt: null,
    };
    tx.oAuthIdentity.groupBy.mockResolvedValue([{ userId: existing.id }]);
    tx.user.findMany.mockResolvedValue([existing]);
    const result = await service.resolvePlatformUser({
      provider: OAuthProviderType.FACEBOOK,
      providerScope: 'platform:facebook:fb-client',
      profile: {
        providerUserId: 'same-fb-app-scoped-id', email: 'unverified@example.com',
        name: 'Facebook Person', isEmailVerified: false,
      },
    });
    expect(tx.oAuthIdentity.groupBy).toHaveBeenCalledWith({
      where: {
        provider: OAuthProviderType.FACEBOOK,
        providerScope: 'fb-client',
        providerUserId: 'same-fb-app-scoped-id',
      },
      by: ['userId'], orderBy: { userId: 'asc' }, take: 2,
    });
    expect(tx.oAuthIdentity.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      providerScope: 'platform:facebook:fb-client', userId: existing.id,
    }) });
    expect(tx.user.create).not.toHaveBeenCalled();
    expect(result.id).toBe(existing.id);
  });

  it('creates a verified Google USER without an application membership', async () => {
    const { tx, service } = harness();
    const result = await service.resolvePlatformUser({
      provider: OAuthProviderType.GOOGLE,
      providerScope: 'platform:google',
      profile: {
        providerUserId: 'google-person', email: 'person@example.com',
        name: 'Google Person', isEmailVerified: true,
      },
    });
    expect(tx.user.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      email: 'person@example.com', role: 'USER', emailVerifiedAt: expect.any(Date),
    }) });
    expect(result).toMatchObject({ email: 'person@example.com', emailVerified: true, role: 'USER' });
    expect(tx.appUser.create).not.toHaveBeenCalled();
  });

  it('requires proof before linking to an existing ADMIN with the same Google email', async () => {
    const { tx, service } = harness();
    tx.user.findMany.mockResolvedValue([{ id: 'admin-1', email: 'person@example.com', role: 'ADMIN', passwordHash: 'hash' }]);
    await expect(service.resolvePlatformUser({
      provider: OAuthProviderType.GOOGLE,
      providerScope: 'platform:google',
      profile: {
        providerUserId: 'google-person', email: 'person@example.com',
        name: 'Person', isEmailVerified: true,
      },
    })).rejects.toMatchObject({ response: expect.objectContaining({ code: 'ACCOUNT_LINK_REQUIRED' }) });
    expect(tx.oAuthIdentity.create).not.toHaveBeenCalled();
    expect(tx.user.create).not.toHaveBeenCalled();
  });

  it('still requires proof for a different Google sub when the matching-email User has no password', async () => {
    const { tx, service } = harness();
    tx.user.findMany.mockResolvedValue([{
      id: 'existing-user', email: 'person@example.com', role: 'USER', passwordHash: null,
    }]);
    await expect(service.resolvePlatformUser({
      provider: OAuthProviderType.GOOGLE,
      providerScope: 'platform:google',
      profile: {
        providerUserId: 'different-google-sub', email: 'person@example.com',
        name: 'Person', isEmailVerified: true,
      },
    })).rejects.toMatchObject({ response: expect.objectContaining({ code: 'ACCOUNT_LINK_REQUIRED' }) });
    expect(tx.oAuthIdentity.create).not.toHaveBeenCalled();
  });

  it('rejects app-scoped tokens before linking a Console identity', async () => {
    const { tx, service } = harness({ type: 'app_user', sub: 'member-1', appId: 'other-app' });
    await expect(service.resolvePlatformUser({
      provider: OAuthProviderType.GOOGLE,
      providerScope: 'platform:google',
      profile: {
        providerUserId: 'google-person', email: 'person@example.com',
        name: 'Person', isEmailVerified: true,
      },
    }, { linkToken: 'app-scoped-token' })).rejects.toThrow(UnauthorizedException);
    expect(tx.oAuthIdentity.findUnique).not.toHaveBeenCalled();
    expect(tx.user.create).not.toHaveBeenCalled();
  });

  it('rejects a valid platform token for a different account', async () => {
    const { tx, service } = harness({ type: 'platform', sub: 'owner-1' });
    await expect(service.resolvePlatformUser({
      provider: OAuthProviderType.GOOGLE,
      providerScope: 'platform:google',
      profile: {
        providerUserId: 'google-person', email: 'person@example.com',
        name: 'Person', isEmailVerified: true,
      },
    }, { linkToken: 'owner-token' }, { expectedUserId: 'other-owner' }))
      .rejects.toThrow(UnauthorizedException);
    expect(tx.oAuthIdentity.findUnique).not.toHaveBeenCalled();
  });

  it('links Facebook to a proven ADMIN without changing role or email verification', async () => {
    const { tx, service } = harness({ type: 'platform', sub: 'admin-1' });
    const admin = {
      id: 'admin-1', email: 'admin@example.com', role: 'ADMIN',
      emailVerifiedAt: new Date('2025-01-01T00:00:00.000Z'), passwordHash: 'existing-hash',
    };
    tx.user.findUnique.mockResolvedValue(admin);
    tx.user.findMany.mockResolvedValue([admin]);
    const result = await service.resolvePlatformUser({
      provider: OAuthProviderType.FACEBOOK,
      providerScope: 'platform:facebook:fb-client',
      profile: {
        providerUserId: 'facebook-person', email: 'unverified@example.com',
        name: 'Facebook Person', isEmailVerified: false,
      },
    }, { linkToken: 'admin-platform-token' }, { expectedUserId: 'admin-1' });
    expect(result).toMatchObject({ id: 'admin-1', role: 'ADMIN', emailVerified: true });
    expect(tx.user.create).not.toHaveBeenCalled();
    expect(tx.oAuthIdentity.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      userId: 'admin-1', email: 'unverified@example.com',
    }) });
  });
});
