import { readFileSync } from 'node:fs';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OAuthProviderType, Role } from '../generated/prisma/enums.js';
import type { JwtPayload } from '../common/strategies/jwt.strategy.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OAuthProvidersService } from './oauth-providers.service.js';
import { chooseGuideRedirectUri } from '../../frontend/src/components/features/quickstart/redirect-uri.js';

describe('OAuthProvidersService', () => {
  let service: OAuthProvidersService;
  let mockPrismaService: {
    application: {
      findUnique: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
    };
    oAuthProvider: {
      findMany: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
  };

  const mockApp = {
    id: 'app-uuid-1',
    name: 'Order Service',
    appId: 'app_1234567890abcdef12345678',
    status: 'ACTIVE',
    userId: 'user-uuid-1',
  };

  const mockOwnerUser: JwtPayload = {
    sub: 'user-uuid-1',
    email: 'owner@example.com',
    role: Role.USER,
  };

  const mockOtherUser: JwtPayload = {
    sub: 'other-user-uuid',
    email: 'other@example.com',
    role: Role.USER,
  };

  const mockAdminUser: JwtPayload = {
    sub: 'admin-uuid',
    email: 'admin@example.com',
    role: Role.ADMIN,
  };

  const sampleGoogleProvider = {
    id: 'prov-1',
    applicationId: 'app-uuid-1',
    provider: OAuthProviderType.GOOGLE,
    name: 'Google',
    isEnabled: true,
    clientId: 'google-client-id-123',
    clientSecret: 'google-secret-xyz',
    callbackUrl: 'http://localhost:3000/auth/oauth/google/callback',
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const sampleFacebookProvider = {
    id: 'prov-2',
    applicationId: 'app-uuid-1',
    provider: OAuthProviderType.FACEBOOK,
    name: 'Facebook',
    isEnabled: false,
    clientId: null,
    clientSecret: null,
    callbackUrl: 'http://localhost:3000/auth/oauth/facebook/callback',
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    process.env.GOOGLE_CLIENT_ID = 'google-client-id-123';
    process.env.GOOGLE_CLIENT_SECRET = 'google-secret-xyz';
    delete process.env.ACCOUNT_GOOGLE_CLIENT_ID;
    delete process.env.ACCOUNT_GOOGLE_CLIENT_SECRET;
    delete process.env.FACEBOOK_CLIENT_ID;
    delete process.env.FACEBOOK_CLIENT_SECRET;
    delete process.env.ACCOUNT_FACEBOOK_CLIENT_ID;
    delete process.env.ACCOUNT_FACEBOOK_CLIENT_SECRET;

    mockPrismaService = {
      application: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
      },
      oAuthProvider: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
    };
    service = new OAuthProvidersService(mockPrismaService as unknown as PrismaService);
  });

  it('resolves a shared provider from Auth Service credentials without exposing the secret', async () => {
    process.env.ACCOUNT_GOOGLE_CLIENT_ID = 'auth-google-client';
    process.env.ACCOUNT_GOOGLE_CLIENT_SECRET = 'auth-google-secret';
    mockPrismaService.application.findFirst.mockResolvedValue(mockApp);
    mockPrismaService.application.findUnique.mockResolvedValue(mockApp);
    mockPrismaService.oAuthProvider.findUnique.mockResolvedValue({
      ...sampleGoogleProvider, credentialMode: 'SHARED', clientId: null, clientSecret: null,
    });
    const internal = await service.getInternalConfig(mockApp.appId, OAuthProviderType.GOOGLE);
    expect(internal.clientId).toBe('auth-google-client');
    expect(internal.clientSecret).toBe('auth-google-secret');
    const owner = await service.findByProvider(mockApp.id, 'google', mockOwnerUser);
    expect(owner.credentialMode).toBe('SHARED');
    expect(owner.isEnabled).toBe(true);
    expect(owner.clientSecret).toBeNull();
  });

  it('keeps a legacy app configured provider on its own client when central credentials exist', async () => {
    process.env.ACCOUNT_GOOGLE_CLIENT_ID = 'auth-google-client';
    process.env.ACCOUNT_GOOGLE_CLIENT_SECRET = 'auth-google-secret';
    mockPrismaService.application.findFirst.mockResolvedValue(mockApp);
    mockPrismaService.oAuthProvider.findUnique.mockResolvedValue({
      ...sampleGoogleProvider, credentialMode: 'APP_CONFIGURED',
    });
    const internal = await service.getInternalConfig(mockApp.appId, OAuthProviderType.GOOGLE);
    expect(internal.clientId).toBe(sampleGoogleProvider.clientId);
    expect(internal.clientSecret).toBe(sampleGoogleProvider.clientSecret);
  });

  it('publishes a shared provider only while central credentials are ready', async () => {
    mockPrismaService.application.findUnique.mockResolvedValue(mockApp);
    mockPrismaService.oAuthProvider.findMany.mockResolvedValue([{
      ...sampleGoogleProvider, credentialMode: 'SHARED', clientId: null, clientSecret: null,
    }]);
    process.env.ACCOUNT_GOOGLE_CLIENT_ID = 'auth-google-client';
    process.env.ACCOUNT_GOOGLE_CLIENT_SECRET = 'auth-google-secret';
    expect((await service.getPublicProviders(mockApp.appId))[0]?.enabled).toBe(true);
    delete process.env.ACCOUNT_GOOGLE_CLIENT_SECRET;
    expect((await service.getPublicProviders(mockApp.appId))[0]?.enabled).toBe(false);
  });

  it('allows an app owner to switch to shared credentials without deleting stored app credentials', async () => {
    process.env.ACCOUNT_GOOGLE_CLIENT_ID = 'auth-google-client';
    process.env.ACCOUNT_GOOGLE_CLIENT_SECRET = 'auth-google-secret';
    mockPrismaService.application.findUnique.mockResolvedValue(mockApp);
    mockPrismaService.oAuthProvider.findUnique.mockResolvedValue({
      ...sampleGoogleProvider, credentialMode: 'APP_CONFIGURED',
    });
    mockPrismaService.oAuthProvider.update.mockImplementation(async ({ data }) => ({
      ...sampleGoogleProvider, ...data,
    }));
    const result = await service.update(mockApp.id, 'google', { credentialMode: 'SHARED' }, mockOwnerUser);
    expect(result.credentialMode).toBe('SHARED');
    expect(mockPrismaService.oAuthProvider.update).toHaveBeenCalledWith(expect.objectContaining({
      data: { credentialMode: 'SHARED' },
    }));
  });

  it('nên được khởi tạo thành công', () => {
    expect(service).toBeDefined();
  });

  describe('normalizeProvider', () => {
    it('new app uses shared Auth Service credentials only when each provider is ready', async () => {
      process.env.GOOGLE_CLIENT_ID = 'global-google-id';
      process.env.GOOGLE_CLIENT_SECRET = 'global-google-secret';
      process.env.FACEBOOK_CLIENT_ID = 'global-fb-id';
      process.env.FACEBOOK_CLIENT_SECRET = 'global-fb-secret';
      process.env.ACCOUNT_GOOGLE_CLIENT_ID = 'account-google-id';
      process.env.ACCOUNT_GOOGLE_CLIENT_SECRET = 'account-google-secret';

      mockPrismaService.oAuthProvider.findUnique.mockResolvedValue(null);
      mockPrismaService.oAuthProvider.create.mockResolvedValue({});

      await service.createDefaultProviders('fresh-app-uuid', undefined, 'SHARED');

      expect(mockPrismaService.oAuthProvider.create).toHaveBeenCalledTimes(2);
      expect(mockPrismaService.oAuthProvider.create).toHaveBeenNthCalledWith(1, {
        data: expect.objectContaining({
          applicationId: 'fresh-app-uuid',
          provider: OAuthProviderType.GOOGLE,
          credentialMode: 'SHARED',
          isEnabled: true,
        }),
      });
      expect(mockPrismaService.oAuthProvider.create).toHaveBeenNthCalledWith(2, {
        data: expect.objectContaining({
          applicationId: 'fresh-app-uuid',
          provider: OAuthProviderType.FACEBOOK,
          credentialMode: 'SHARED',
          isEnabled: false,
        }),
      });
    });

    it('nên chuẩn hóa đúng chuỗi google và facebook hoa/thường', () => {
      expect(service.normalizeProvider('google')).toBe(OAuthProviderType.GOOGLE);
      expect(service.normalizeProvider('GOOGLE')).toBe(OAuthProviderType.GOOGLE);
      expect(service.normalizeProvider('facebook')).toBe(OAuthProviderType.FACEBOOK);
      expect(service.normalizeProvider('FACEBOOK')).toBe(OAuthProviderType.FACEBOOK);
    });

    it('nên ném BadRequestException nếu truyền provider không hỗ trợ', () => {
      expect(() => service.normalizeProvider('github')).toThrow(BadRequestException);
      expect(() => service.normalizeProvider('microsoft')).toThrow(BadRequestException);
    });
  });

  describe('verifyApplicationAccess', () => {
    it('nên ném NotFoundException nếu Application không tồn tại', async () => {
      mockPrismaService.application.findUnique.mockResolvedValue(null);
      await expect(service.verifyApplicationAccess('invalid-id', mockOwnerUser)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('nên cho phép chủ sở hữu truy cập Application', async () => {
      mockPrismaService.application.findUnique.mockResolvedValue(mockApp);
      const res = await service.verifyApplicationAccess('app-uuid-1', mockOwnerUser);
      expect(res).toEqual(mockApp);
    });

    it('nên cho phép ADMIN truy cập bất kỳ Application nào', async () => {
      mockPrismaService.application.findUnique.mockResolvedValue(mockApp);
      const res = await service.verifyApplicationAccess('app-uuid-1', mockAdminUser);
      expect(res).toEqual(mockApp);
    });

    it('nên ném ForbiddenException nếu User khác cố truy cập Application', async () => {
      mockPrismaService.application.findUnique.mockResolvedValue(mockApp);
      await expect(service.verifyApplicationAccess('app-uuid-1', mockOtherUser)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('findAllByApplication', () => {
    it('nên trả về danh sách provider đã che giấu clientSecret và có cờ hasSecret', async () => {
      mockPrismaService.application.findUnique.mockResolvedValue(mockApp);
      mockPrismaService.oAuthProvider.findMany.mockResolvedValue([
        sampleGoogleProvider,
        sampleFacebookProvider,
      ]);

      const result = await service.findAllByApplication('app-uuid-1', mockOwnerUser);
      expect(result).toHaveLength(2);

      const google = result.find((p) => p.provider === OAuthProviderType.GOOGLE);
      expect(google).toBeDefined();
      expect(google?.clientId).toBe('google-client-id-123');
      expect(google?.hasSecret).toBe(true);
      expect(google?.isConfigured).toBe(true);
      expect(google?.clientSecret).toBeNull();

      const facebook = result.find((p) => p.provider === OAuthProviderType.FACEBOOK);
      expect(facebook).toBeDefined();
      expect(facebook?.clientId).toBeNull();
      expect(facebook?.hasSecret).toBe(false);
      expect(facebook?.isConfigured).toBe(false);
      expect(facebook?.isEnabled).toBe(false);
      expect(facebook?.clientSecret).toBeNull();
    });

    it('ứng dụng chưa có credential riêng luôn trả về isEnabled: false và isConfigured: false dù env toàn cục đã cấu hình', async () => {
      process.env.GOOGLE_CLIENT_ID = 'global-google-id';
      process.env.GOOGLE_CLIENT_SECRET = 'global-google-secret';
      process.env.FACEBOOK_CLIENT_ID = 'global-fb-id';
      process.env.FACEBOOK_CLIENT_SECRET = 'global-fb-secret';

      mockPrismaService.application.findUnique.mockResolvedValue(mockApp);
      mockPrismaService.oAuthProvider.findMany.mockResolvedValue([
        {
          ...sampleGoogleProvider,
          clientId: null,
          clientSecret: null,
          isEnabled: true,
        },
        {
          ...sampleFacebookProvider,
          clientId: null,
          clientSecret: null,
          isEnabled: false,
        },
      ]);

      const result = await service.findAllByApplication('app-uuid-1', mockOwnerUser);
      for (const item of result) {
        expect(item.clientId).toBeNull();
        expect(item.clientSecret).toBeNull();
        expect(item.hasSecret).toBe(false);
        expect(item.isConfigured).toBe(false);
        expect(item.isEnabled).toBe(false);
      }
    });
  });

  describe('findByProvider', () => {
    it('nên tìm thấy provider và trả về dữ liệu an toàn', async () => {
      mockPrismaService.application.findUnique.mockResolvedValue(mockApp);
      mockPrismaService.oAuthProvider.findUnique.mockResolvedValue(sampleGoogleProvider);

      const result = await service.findByProvider('app-uuid-1', 'google', mockOwnerUser);
      expect(result.provider).toBe(OAuthProviderType.GOOGLE);
      expect(result.hasSecret).toBe(true);
      expect(result.clientSecret).toBeNull();
    });

    it('nên ném NotFoundException nếu provider không tồn tại trong DB', async () => {
      mockPrismaService.application.findUnique.mockResolvedValue(mockApp);
      mockPrismaService.oAuthProvider.findUnique.mockResolvedValue(null);

      await expect(
        service.findByProvider('app-uuid-1', 'google', mockOwnerUser),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('getInternalConfig', () => {
    it('nên trả về dữ liệu nội bộ bao gồm clientSecret cho server-side flow', async () => {
      mockPrismaService.application.findFirst.mockResolvedValue(mockApp);
      mockPrismaService.oAuthProvider.findUnique.mockResolvedValue(sampleGoogleProvider);

      const result = await service.getInternalConfig('app_1234567890abcdef12345678', OAuthProviderType.GOOGLE);
      expect(result.clientSecret).toBe('google-secret-xyz');
    });

    it('nên ném NotFoundException nếu provider chưa có cấu hình', async () => {
      mockPrismaService.application.findFirst.mockResolvedValue(mockApp);
      mockPrismaService.oAuthProvider.findUnique.mockResolvedValue(null);

      await expect(
        service.getInternalConfig('app_1234567890abcdef12345678', OAuthProviderType.GOOGLE),
      ).rejects.toThrow(NotFoundException);
    });

    it('không fallback sang platform credentials khi custom null dù env toàn cục tồn tại và DB isEnabled: true', async () => {
      process.env.GOOGLE_CLIENT_ID = 'global-google-id';
      process.env.GOOGLE_CLIENT_SECRET = 'global-google-secret';

      mockPrismaService.application.findFirst.mockResolvedValue(mockApp);
      mockPrismaService.oAuthProvider.findUnique.mockResolvedValue({
        ...sampleGoogleProvider,
        clientId: null,
        clientSecret: null,
        isEnabled: false,
      });

      const disabledResult = await service.getInternalConfig(
        'app_1234567890abcdef12345678',
        OAuthProviderType.GOOGLE,
      );
      expect(disabledResult.isEnabled).toBe(false);
      expect(disabledResult.clientId).toBeNull();
      expect(disabledResult.clientSecret).toBeNull();

      mockPrismaService.oAuthProvider.findUnique.mockResolvedValueOnce({
        ...sampleGoogleProvider,
        clientId: null,
        clientSecret: null,
        isEnabled: true,
      });

      const staleEnabledResult = await service.getInternalConfig(
        'app_1234567890abcdef12345678',
        OAuthProviderType.GOOGLE,
      );
      expect(staleEnabledResult.isEnabled).toBe(false);
      expect(staleEnabledResult.clientId).toBeNull();
      expect(staleEnabledResult.clientSecret).toBeNull();
    });
  });

  describe('update', () => {
    it('nên cập nhật cấu hình và trả về dữ liệu an toàn', async () => {
      mockPrismaService.application.findUnique.mockResolvedValue(mockApp);
      mockPrismaService.oAuthProvider.findUnique.mockResolvedValue(sampleGoogleProvider);
      mockPrismaService.oAuthProvider.update.mockResolvedValue({
        ...sampleGoogleProvider,
        clientId: 'new-google-id',
        clientSecret: 'new-google-secret',
        isEnabled: false,
      });

      const result = await service.update(
        'app-uuid-1',
        'google',
        {
          clientId: 'new-google-id',
          clientSecret: 'new-google-secret',
          isEnabled: false,
        },
        mockOwnerUser,
      );

      expect(result.clientId).toBe('new-google-id');
      expect(result.isEnabled).toBe(false);
      expect(result.hasSecret).toBe(true);
      expect(result.clientSecret).toBeNull();
    });

    it('từ chối bật provider qua update({ isEnabled: true }) khi app chưa có credential riêng dù platform env tồn tại', async () => {
      process.env.GOOGLE_CLIENT_ID = 'global-google-id';
      process.env.GOOGLE_CLIENT_SECRET = 'global-google-secret';

      mockPrismaService.application.findUnique.mockResolvedValue(mockApp);
      mockPrismaService.oAuthProvider.findUnique.mockResolvedValue({
        ...sampleGoogleProvider,
        clientId: null,
        clientSecret: null,
        isEnabled: false,
      });

      await expect(
        service.update('app-uuid-1', 'google', { isEnabled: true }, mockOwnerUser),
      ).rejects.toThrow(BadRequestException);
      expect(mockPrismaService.oAuthProvider.update).not.toHaveBeenCalled();
    });

    it('nên ném NotFoundException nếu cập nhật provider không tồn tại', async () => {
      mockPrismaService.application.findUnique.mockResolvedValue(mockApp);
      mockPrismaService.oAuthProvider.findUnique.mockResolvedValue(null);

      await expect(
        service.update('app-uuid-1', 'google', { isEnabled: true }, mockOwnerUser),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('toggle', () => {
    it('nên đổi trạng thái từ enabled sang disabled thành công', async () => {
      mockPrismaService.application.findUnique.mockResolvedValue(mockApp);
      mockPrismaService.oAuthProvider.findUnique.mockResolvedValue(sampleGoogleProvider);
      mockPrismaService.oAuthProvider.update.mockResolvedValue({
        ...sampleGoogleProvider,
        isEnabled: false,
      });

      const result = await service.toggle('app-uuid-1', 'google', mockOwnerUser);
      expect(result.isEnabled).toBe(false);
    });

    it('nên ném BadRequestException nếu bật provider mà thiếu clientId hoặc clientSecret', async () => {
      mockPrismaService.application.findUnique.mockResolvedValue(mockApp);
      mockPrismaService.oAuthProvider.findUnique.mockResolvedValue(sampleFacebookProvider);

      await expect(
        service.toggle('app-uuid-1', 'facebook', mockOwnerUser),
      ).rejects.toThrow(BadRequestException);
    });

    it('từ chối bật provider qua toggle khi custom credentials null ngay cả khi platform credentials tồn tại', async () => {
      process.env.GOOGLE_CLIENT_ID = 'global-google-id';
      process.env.GOOGLE_CLIENT_SECRET = 'global-google-secret';
      process.env.FACEBOOK_CLIENT_ID = 'global-fb-id';
      process.env.FACEBOOK_CLIENT_SECRET = 'global-fb-secret';

      mockPrismaService.application.findUnique.mockResolvedValue(mockApp);
      mockPrismaService.oAuthProvider.findUnique.mockResolvedValueOnce({
        ...sampleGoogleProvider,
        clientId: null,
        clientSecret: null,
        isEnabled: false,
      });

      await expect(
        service.toggle('app-uuid-1', 'google', mockOwnerUser),
      ).rejects.toThrow(BadRequestException);

      mockPrismaService.oAuthProvider.findUnique.mockResolvedValueOnce({
        ...sampleFacebookProvider,
        clientId: null,
        clientSecret: null,
        isEnabled: false,
      });

      await expect(
        service.toggle('app-uuid-1', 'facebook', mockOwnerUser),
      ).rejects.toThrow(BadRequestException);

      expect(mockPrismaService.oAuthProvider.update).not.toHaveBeenCalled();
    });

    it('cho phép bật provider qua toggle sau khi app đã có đủ Client ID và Client Secret riêng', async () => {
      mockPrismaService.application.findUnique.mockResolvedValue(mockApp);
      const googleWithCustom = {
        ...sampleGoogleProvider,
        isEnabled: false,
      };
      mockPrismaService.oAuthProvider.findUnique.mockResolvedValue(googleWithCustom);
      mockPrismaService.oAuthProvider.update.mockResolvedValue({
        ...googleWithCustom,
        isEnabled: true,
      });

      const result = await service.toggle('app-uuid-1', 'google', mockOwnerUser);
      expect(result.isEnabled).toBe(true);
      expect(result.isConfigured).toBe(true);
      expect(result.hasSecret).toBe(true);
    });
  });

  describe('getPublicProviders', () => {
    it('trả về enabled: false khi provider chưa có credential riêng dù platform credentials tồn tại và DB isEnabled: true', async () => {
      process.env.GOOGLE_CLIENT_ID = 'global-google-id';
      process.env.GOOGLE_CLIENT_SECRET = 'global-google-secret';

      mockPrismaService.application.findUnique.mockResolvedValue(mockApp);
      mockPrismaService.oAuthProvider.findMany.mockResolvedValue([
        {
          ...sampleGoogleProvider,
          clientId: null,
          clientSecret: null,
          isEnabled: true,
        },
      ]);

      const providers = await service.getPublicProviders('app_1234567890abcdef12345678');
      const google = providers.find((p) => p.provider === 'google');
      expect(google?.enabled).toBe(false);
    });

    it('trả về enabled: true chỉ khi provider có per-app credentials hợp lệ và isEnabled: true', async () => {
      mockPrismaService.application.findUnique.mockResolvedValue(mockApp);
      mockPrismaService.oAuthProvider.findMany.mockResolvedValue([
        sampleGoogleProvider,
      ]);

      const providers = await service.getPublicProviders('app_1234567890abcdef12345678');
      const google = providers.find((p) => p.provider === 'google');
      expect(google?.enabled).toBe(true);
    });
  });

  describe('Frontend UI invariants (AppOAuthSubTab & QuickstartPage)', () => {
    it('AppOAuthSubTab.tsx vô hiệu hóa toggle và giải thích rõ khi app chưa có cặp Client ID/Secret riêng', () => {
      const source = readFileSync(
        new URL('../../frontend/src/components/features/applications/AppOAuthSubTab.tsx', import.meta.url),
        'utf8',
      );
      expect(source).toContain('isSelectedReady');
      expect(source).toContain('!isGoogleEnabled && !googleConfigured');
      expect(source).toContain('!isFacebookEnabled && !facebookConfigured');
      expect(source).toContain('badge-unconfigured-google');
      expect(source).toContain('badge-unconfigured-facebook');
      expect(source).toContain('modalHasPerAppPair');
      expect(source).toContain('!modalIsEnabled && !modalHasPerAppPair');
      expect(source).toContain('sharedAvailable');
      expect(source).toContain('modal-provider-mode');
    });

    it('QuickstartPage.tsx quảng bá nút GET /auth/login duy nhất, giữ direct OAuth chỉ để tương thích, có ví dụ frontend và hướng dẫn callback động', () => {
      const source = readFileSync(
        new URL('../../frontend/src/components/features/quickstart/QuickstartPage.tsx', import.meta.url),
        'utf8',
      );
      expect(source).toContain('5 tuyến /auth/* tự động');
      expect(source).toContain("5 Built-in /auth/* Routes");
      expect(source).not.toContain('4 tuyến /auth/* tự động');
      expect(source).not.toContain('4 Built-in /auth/* Routes');
      expect(source).toContain('frontendSnippet');
      const snippetMatch = source.match(/const frontendSnippet =\s*`([\s\S]*?)`;/);
      expect(snippetMatch).not.toBeNull();
      expect(snippetMatch![1]).toContain('<a href="/auth/login"');
      expect(snippetMatch![1]).not.toContain('<button');
      expect(snippetMatch![1].match(/\/auth\/login/g)).toHaveLength(1);
      expect(source).toContain('Chỉ tương thích');
      expect(source).toContain('Compatibility only');
      expect(source).toContain('publicAppUrl: new URL(process.env.REDIRECT_URI!).origin');
      expect(source).toContain('AUTH_PUBLIC_URL');
      expect(source).toContain('chooseGuideRedirectUri');
      expect(source).toContain('Google/Facebook dùng cấu hình chung của Auth Service');
      expect(source).toContain('bạn không cần tự tạo Client ID/Secret');
    });
  });
});

describe('Quickstart callback guide', () => {
  const local = 'http://localhost:3001/auth/callback';
  const publicCallback = 'https://orders.example.com/auth/callback';

  it('prefers the registered HTTPS callback when Auth Service is public', () => {
    expect(chooseGuideRedirectUri([local, publicCallback], 'sso.toolhub.app')).toEqual({
      uri: publicCallback,
      isExample: false,
    });
  });

  it('does not promote a local callback as the public integration example', () => {
    expect(chooseGuideRedirectUri([local], 'sso.toolhub.app')).toEqual({
      uri: 'https://your-app.example.com/auth/callback',
      isExample: true,
    });
  });

  it('uses the registered local callback when Auth Service runs locally', () => {
    expect(chooseGuideRedirectUri([local], 'localhost')).toEqual({
      uri: local,
      isExample: false,
    });
  });
});
