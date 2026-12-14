import { Controller, Get, Header, NotFoundException } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Auth } from '../common/decorators/auth.decorator.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { JwtPayload } from '../common/strategies/jwt.strategy.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { hasOAuthCredentials } from './oauth-config-policy.js';
import { isSyntheticEmail, toPublicUserEmail } from './synthetic-email.js';

@ApiTags('account')
@ApiBearerAuth()
@Controller('auth/account')
export class AccountController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Auth()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Lấy thông tin tài khoản cá nhân' })
  @ApiResponse({
    status: 200,
    description: 'Trả về thông tin profile và trạng thái mật khẩu',
  })
  @ApiResponse({ status: 401, description: 'Chưa xác thực (Thiếu hoặc sai Bearer token)' })
  async profile(@CurrentUser() user: JwtPayload) {
    const found = await this.prisma.user.findUnique({
      where: { id: user.sub },
      select: {
        id: true,
        email: true,
        name: true,
        passwordHash: true,
        emailVerifiedAt: true,
        identities: {
          select: { provider: true, providerScope: true, email: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!found) throw new NotFoundException('Account no longer exists');

    const fbClientId = process.env.ACCOUNT_FACEBOOK_CLIENT_ID?.trim() || '';
    const fbClientSecret = process.env.ACCOUNT_FACEBOOK_CLIENT_SECRET?.trim() || '';
    const currentPlatformFbScope = hasOAuthCredentials({
      clientId: fbClientId,
      clientSecret: fbClientSecret,
    })
      ? `platform:facebook:${fbClientId}`
      : null;

    const identities = found.identities ?? [];
    const linkedPlatformProviders: ('google' | 'facebook')[] = [];
    if (
      identities.some(
        (identity) =>
          identity.provider === 'GOOGLE' && identity.providerScope === 'platform:google',
      )
    ) {
      linkedPlatformProviders.push('google');
    }
    if (
      currentPlatformFbScope &&
      identities.some(
        (identity) =>
          identity.provider === 'FACEBOOK' &&
          identity.providerScope === currentPlatformFbScope,
      )
    ) {
      linkedPlatformProviders.push('facebook');
    }

    const currentFacebookIdentity = currentPlatformFbScope
      ? identities.find(
          (identity) =>
            identity.provider === 'FACEBOOK' &&
            identity.providerScope === currentPlatformFbScope &&
            Boolean(identity.email),
        )
      : undefined;

    const claimedEmail = isSyntheticEmail(found.email)
      ? (currentFacebookIdentity?.email ?? null)
      : null;

    return {
      id: found.id,
      email: toPublicUserEmail(found.email),
      claimedEmail,
      claimedEmailVerified: false,
      name: found.name,
      hasPassword: Boolean(found.passwordHash),
      emailVerified: Boolean(found.emailVerifiedAt),
      emailVerifiedAt: found.emailVerifiedAt ?? null,
      linkedPlatformProviders,
    };
  }
}
