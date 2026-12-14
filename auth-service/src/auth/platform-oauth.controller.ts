import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';
import type { Request, Response } from 'express';
import { Auth } from '../common/decorators/auth.decorator.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import type { JwtPayload } from '../common/strategies/jwt.strategy.js';
import { ConfirmOAuthDto } from './dto/exchange-oauth.dto.js';
import { PlatformOAuthService } from './platform-oauth.service.js';

export class BeginPlatformOAuthDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  codeChallenge: string;
}

@ApiTags('platform-oauth')
@Controller('auth/platform/oauth')
export class PlatformOAuthController {
  constructor(private readonly platformOAuth: PlatformOAuthService) {}

  @Get('providers')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Lấy danh sách phương thức OAuth khả dụng cho Auth Service Console' })
  @ApiResponse({ status: 200, description: 'Danh sách provider Google/Facebook và trạng thái enabled' })
  getProviders() {
    return this.platformOAuth.getPublicProviders();
  }

  @Post(':provider/begin')
  @Public()
  @HttpCode(HttpStatus.CREATED)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Khởi tạo PKCE ticket đăng nhập Console qua OAuth' })
  begin(@Param('provider') provider: string, @Body() dto: BeginPlatformOAuthDto) {
    return this.platformOAuth.begin(provider, dto.codeChallenge, { intent: 'login' });
  }

  @Post(':provider/link/begin')
  @Auth()
  @ApiBearerAuth()
  @HttpCode(HttpStatus.CREATED)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Khởi tạo PKCE ticket liên kết Google/Facebook từ /console/account' })
  linkBegin(
    @Param('provider') provider: string,
    @Body() dto: BeginPlatformOAuthDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.platformOAuth.begin(provider, dto.codeChallenge, {
      intent: 'link',
      linkUserId: user.sub,
    });
  }

  @Get('start')
  @Public()
  @ApiOperation({ summary: 'Chuyển hướng sang Google/Facebook kèm cookie platform_oauth_state' })
  async start(@Query('ticket') ticket: string, @Res() res: Response) {
    const result = await this.platformOAuth.start(ticket);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.cookie('platform_oauth_state', result.state, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/auth/platform/oauth',
      maxAge: 600_000,
    });
    return res.redirect(result.url);
  }

  @Get(':provider/callback')
  @Public()
  @ApiOperation({ summary: 'Nhận callback OAuth từ Google/Facebook cho Auth Service Console' })
  async callback(
    @Param('provider') provider: string,
    @Query() query: { code?: string; state?: string; error?: string; error_description?: string },
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const rawCookies = typeof req?.headers?.cookie === 'string' ? req.headers.cookie : '';
    const cookieState = rawCookies
      .split(';')
      .map((entry) => entry.trim())
      .find((entry) => entry.startsWith('platform_oauth_state='))
      ?.slice('platform_oauth_state='.length);

    res.clearCookie('platform_oauth_state', { path: '/auth/platform/oauth' });
    const { redirectUrl } = await this.platformOAuth.handleCallback(provider, query, cookieState);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    return res.redirect(redirectUrl);
  }

  @Post('complete')
  @Public()
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Hoàn tất đăng nhập hoặc liên kết OAuth Console qua mã dùng một lần' })
  complete(@Body() dto: ConfirmOAuthDto) {
    return this.platformOAuth.complete({
      code: dto.code,
      verifier: dto.verifier,
      password: dto.password,
      linkToken: dto.linkToken,
    });
  }
}
