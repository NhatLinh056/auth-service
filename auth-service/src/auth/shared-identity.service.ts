import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma, Role, type User } from '../generated/prisma/client.js';
import { OAuthProviderType } from '../generated/prisma/enums.js';
import { isTransactionConflict } from '../prisma/transaction-errors.js';
import { setTimeout as retryDelay } from 'node:timers/promises';
import type { OAuthCallbackResult } from './oauth.service.js';
import {
  buildSyntheticFacebookEmail,
  isReservedSyntheticDomain,
  isSyntheticEmail,
  toPublicUserEmail,
} from './synthetic-email.js';

export interface AccountLinkProof {
  password?: string;
  linkToken?: string;
}

export interface PlatformOAuthIdentityContext {
  provider: OAuthProviderType;
  providerScope: string;
  profile: OAuthCallbackResult['profile'];
}

@Injectable()
export class SharedIdentityService {
  constructor(private readonly prisma: PrismaService, private readonly jwt: JwtService) {}

  async recordAppLogin(memberId: string, appId: string): Promise<void> {
    const result = await this.prisma.appUser.updateMany({
      where: { id: memberId, application: { appId } },
      data: { lastLoginAt: new Date() },
    });
    if (result.count !== 1) throw new UnauthorizedException('Application membership no longer exists');
  }

  async membershipForUser(userId: string, appId: string, expectedMembershipId?: string, loginMethod?: string) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.prisma.$transaction(async db => {
          const user = await db.user.findUnique({ where: { id: userId } });
          const app = await db.application.findUnique({ where: { appId } });
          if (!user || !app || app.status !== 'ACTIVE') throw new UnauthorizedException('Account or application is no longer available');
          let member = await db.appUser.findUnique({ where: { applicationId_userId: { applicationId: app.id, userId } } });
          if (expectedMembershipId && member?.id !== expectedMembershipId) throw new UnauthorizedException('Application membership no longer exists');
          const role = Role.USER;
          if (!member) {
            const legacy = await db.appUser.findUnique({ where: { applicationId_email: { applicationId: app.id, email: user.email } } });
            if (legacy) throw new ConflictException('Cần đăng nhập bằng phương thức OAuth ban đầu để xác minh thành viên cũ');
            member = await db.appUser.create({ data: { applicationId: app.id, userId, email: user.email, name: user.name, role, lastLoginMethod: loginMethod || null } });
          } else {
            const updateData: { role?: Role; lastLoginMethod?: string } = {};
            if (member.role !== Role.USER) updateData.role = Role.USER;
            if (loginMethod && member.lastLoginMethod !== loginMethod) updateData.lastLoginMethod = loginMethod;
            if (Object.keys(updateData).length > 0) {
              member = await db.appUser.update({ where: { id: member.id }, data: updateData });
            }
          }
          return {
            id: member.id, userId, email: toPublicUserEmail(user.email),
            emailVerified: Boolean(user.emailVerifiedAt),
            emailVerifiedAt: user.emailVerifiedAt ?? null,
            name: user.name, role: Role.USER,
            avatarUrl: member.avatarUrl, tenantId: user.tenantId,
            lastLoginMethod: member.lastLoginMethod || loginMethod || null,
            provider: member.lastLoginMethod || loginMethod || null,
          };
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      } catch (error) {
        if (attempt < 3 && (isTransactionConflict(error) || error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) {
          await retryDelay(25 * (attempt + 1)); continue;
        }
        throw error;
      }
    }
  }

  private linkRequired(): never {
    throw new ConflictException({
      code: 'ACCOUNT_LINK_REQUIRED',
      message: 'Email đã có tài khoản. Xác nhận bằng mật khẩu hiện tại hoặc phiên đăng nhập trước khi liên kết.',
    });
  }

  private assertProviderVerificationPolicy(context: PlatformOAuthIdentityContext): {
    isGoogle: boolean;
    claimedEmail: string;
  } {
    const isGoogle = context.provider === OAuthProviderType.GOOGLE;
    const claimedEmail = (context.profile.email || '').trim().toLowerCase();
    if (isGoogle && (!context.profile.isEmailVerified || !claimedEmail)) {
      throw new UnauthorizedException('Verified OAuth email required');
    }
    return { isGoogle, claimedEmail };
  }

  private async runSerializableWithRetry<T>(
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    // Retry unique-key/serialization races without creating duplicate accounts.
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        return await this.prisma.$transaction(operation, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          timeout: 15000,
        });
      } catch (error) {
        if (isTransactionConflict(error)) {
          if (attempt < 4) {
            await retryDelay(25 * (attempt + 1) + Math.random() * 25);
            continue;
          }
          throw new ConflictException('Concurrent account update; please retry');
        }
        if (
          attempt < 4 &&
          error instanceof Prisma.PrismaClientKnownRequestError &&
          ['P2002', 'P2034'].includes(error.code)
        ) {
          continue;
        }
        throw error;
      }
    }
    throw new ConflictException('Concurrent account update; please retry');
  }

  private async resolveIdentityUser(
    tx: Prisma.TransactionClient,
    context: PlatformOAuthIdentityContext,
    proof: AccountLinkProof,
    provenUserId?: string,
  ): Promise<User> {
    const { provider, providerScope, profile } = context;
    const { isGoogle, claimedEmail } = this.assertProviderVerificationPolicy(context);
    const nextIdentityEmail = claimedEmail || null;
    const identityKey = { provider, providerScope, providerUserId: profile.providerUserId };
    const identity = await tx.oAuthIdentity.findUnique({
      where: { provider_providerScope_providerUserId: identityKey },
      include: { user: true },
    });

    let user = identity?.user || null;
    if (identity && identity.email !== nextIdentityEmail) {
      await tx.oAuthIdentity.update({ where: { id: identity.id }, data: { email: nextIdentityEmail } });
    }
    if (user && provenUserId && user.id !== provenUserId) {
      throw new ConflictException('Phương thức OAuth này đã liên kết với một tài khoản khác');
    }
    if (
      user &&
      isGoogle &&
      profile.isEmailVerified &&
      !user.emailVerifiedAt &&
      !isSyntheticEmail(user.email) &&
      user.email.trim().toLowerCase() === claimedEmail
    ) {
      user = await tx.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } });
    }

    if (!user) {
      const googleOwners = isGoogle
        ? await tx.oAuthIdentity.groupBy({
            where: { provider: OAuthProviderType.GOOGLE, providerUserId: profile.providerUserId },
            by: ['userId'],
            orderBy: { userId: 'asc' },
            take: 2,
          })
        : [];
      const alternateFacebookScope = provider === OAuthProviderType.FACEBOOK
        ? (providerScope.startsWith('platform:facebook:')
          ? providerScope.slice('platform:facebook:'.length)
          : `platform:facebook:${providerScope}`)
        : null;
      const facebookOwners = alternateFacebookScope
        ? await tx.oAuthIdentity.groupBy({
            where: {
              provider: OAuthProviderType.FACEBOOK,
              providerScope: alternateFacebookScope,
              providerUserId: profile.providerUserId,
            },
            by: ['userId'],
            orderBy: { userId: 'asc' },
            take: 2,
          })
        : [];
      if (googleOwners.length > 1) {
        throw new ConflictException('Tài khoản Google đã liên kết với nhiều người dùng; cần xác minh thủ công');
      }
      if (facebookOwners.length > 1) {
        throw new ConflictException('Facebook identity belongs to multiple Users in the same Meta app');
      }
      const googleOwnerId = googleOwners[0]?.userId;
      const scopeOwnerId = googleOwnerId || facebookOwners[0]?.userId;
      if (scopeOwnerId && provenUserId && scopeOwnerId !== provenUserId) {
        throw new ConflictException('Phương thức OAuth đã liên kết với một người dùng khác');
      }
      const candidates = provenUserId
        ? await tx.user.findMany({ where: { id: provenUserId } })
        : scopeOwnerId
          ? await tx.user.findMany({ where: { id: scopeOwnerId } })
        : claimedEmail && !isReservedSyntheticDomain(claimedEmail)
          ? await tx.user.findMany({
              where: {
                email: { equals: claimedEmail, mode: 'insensitive' },
                NOT: { email: { endsWith: '@oauth.invalid', mode: 'insensitive' } },
              },
              take: 2,
            })
          : [];
      if (candidates.length > 1) {
        throw new ConflictException('Có tài khoản cũ trùng email không phân biệt hoa thường; cần quản trị viên xử lý');
      }
      user = candidates[0] || null;
      if (user && provenUserId !== user.id && scopeOwnerId !== user.id) {
        if (!proof.password) this.linkRequired();
        if (!user.passwordHash || !await bcrypt.compare(proof.password, user.passwordHash)) {
          throw new UnauthorizedException('Không thể xác nhận tài khoản để liên kết');
        }
      }
      if (!user) {
        user = await tx.user.create({
          data: isGoogle
            ? {
                email: claimedEmail,
                name: profile.name || null,
                role: Role.USER,
                emailVerifiedAt: new Date(),
              }
            : {
                email: buildSyntheticFacebookEmail(providerScope, profile.providerUserId),
                passwordHash: null,
                name: profile.name || null,
                role: Role.USER,
                emailVerifiedAt: null,
                tenantId: null,
              },
        });
      } else if (
        isGoogle &&
        profile.isEmailVerified &&
        !isSyntheticEmail(user.email) &&
        user.email.trim().toLowerCase() === claimedEmail &&
        !user.emailVerifiedAt
      ) {
        user = await tx.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } });
      }
      await tx.oAuthIdentity.create({
        data: { ...identityKey, email: nextIdentityEmail, userId: user.id },
      });
    }

    return user;
  }

  async resolve(context: OAuthCallbackResult, proof: AccountLinkProof = {}) {
    this.assertProviderVerificationPolicy(context);
    return this.runSerializableWithRetry(async tx => {
      const app = await tx.application.findUnique({ where: { id: context.applicationId } });
      if (!app || app.appId !== context.appId || app.status !== 'ACTIVE') {
        throw new UnauthorizedException('Application is no longer available');
      }
      let provenUserId: string | undefined;
      if (proof.linkToken) {
        let payload: any;
        try { payload = await this.jwt.verifyAsync(proof.linkToken); }
        catch { throw new UnauthorizedException('Invalid account-link session'); }
        if (payload.type === 'platform' && typeof payload.sub === 'string') {
          const user = await tx.user.findUnique({ where: { id: payload.sub } });
          provenUserId = user?.id;
        } else if (payload.type === 'app_user' && payload.appId === context.appId) {
          const membership = await tx.appUser.findFirst({
            where: { id: payload.sub, applicationId: context.applicationId },
          });
          provenUserId = membership?.userId || undefined;
        }
        if (!provenUserId) throw new UnauthorizedException('Account-link session no longer exists');
      }

      const user = await this.resolveIdentityUser(tx, context, proof, provenUserId);
      const { provider, profile } = context;

      let membership = await tx.appUser.findUnique({
        where: { applicationId_userId: { applicationId: app.id, userId: user.id } },
      });
      if (!membership) {
        const existingEmail = await tx.appUser.findUnique({
          where: { applicationId_email: { applicationId: app.id, email: user.email } },
        });
        if (existingEmail) {
          throw new ConflictException('Thành viên trùng email chưa được xác minh; hãy đăng nhập bằng phương thức ban đầu');
        }
      }
      const role = Role.USER;
      membership = membership
        ? await tx.appUser.update({
            where: { id: membership.id },
            data: { userId: user.id, role: Role.USER, lastLoginMethod: provider },
          })
        : await tx.appUser.create({
            data: {
              applicationId: app.id,
              userId: user.id,
              email: user.email,
              name: user.name,
              avatarUrl: profile.avatarUrl,
              role: Role.USER,
              lastLoginMethod: provider,
            },
          });
      return {
        id: membership.id,
        userId: user.id,
        email: toPublicUserEmail(user.email),
        emailVerified: Boolean(user.emailVerifiedAt),
        emailVerifiedAt: user.emailVerifiedAt ?? null,
        name: user.name,
        role,
        avatarUrl: profile.avatarUrl || membership.avatarUrl,
        provider,
        lastLoginMethod: membership.lastLoginMethod || provider,
      };
    });
  }

  async resolvePlatformUser(
    context: PlatformOAuthIdentityContext,
    proof: AccountLinkProof = {},
    options?: { expectedUserId?: string },
  ) {
    this.assertProviderVerificationPolicy(context);
    return this.runSerializableWithRetry(async tx => {
      let provenUserId: string | undefined;
      if (proof.linkToken) {
        let payload: any;
        try { payload = await this.jwt.verifyAsync(proof.linkToken); }
        catch { throw new UnauthorizedException('Invalid account-link session'); }
        if (payload.type !== 'platform' || typeof payload.sub !== 'string') {
          throw new UnauthorizedException('Platform session required for account linking');
        }
        const linkedOwner = await tx.user.findUnique({ where: { id: payload.sub } });
        provenUserId = linkedOwner?.id;
        if (!provenUserId) throw new UnauthorizedException('Account-link session no longer exists');
      }

      if (options?.expectedUserId && provenUserId !== options.expectedUserId) {
        throw new UnauthorizedException('Invalid account-link session');
      }

      const user = await this.resolveIdentityUser(tx, context, proof, provenUserId);
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { passwordHash: _, ...safeUser } = user;
      return {
        ...safeUser,
        email: toPublicUserEmail(safeUser.email),
        emailVerified: Boolean(safeUser.emailVerifiedAt),
      };
    });
  }
}
