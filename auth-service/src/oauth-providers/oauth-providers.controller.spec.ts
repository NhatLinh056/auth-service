import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlatformAuthGuard } from '../common/guards/platform-auth.guard.js';
import { OAuthProviderType, Role } from '../generated/prisma/enums.js';
import type { JwtPayload } from '../common/strategies/jwt.strategy.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OAuthProvidersController } from './oauth-providers.controller.js';
import {
  OAuthProvidersService,
  SanitizedOAuthProvider,
} from './oauth-providers.service.js';

describe('OAuthProvidersController', () => {
  let controller: OAuthProvidersController;
  let mockService: {
    findAllByApplication: ReturnType<typeof vi.fn>;
    findByProvider: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    toggle: ReturnType<typeof vi.fn>;
  };

  const mockUser: JwtPayload = {
    sub: 'user-uuid-1',
    email: 'user@example.com',
    role: Role.USER,
  };

  const sampleSanitized: SanitizedOAuthProvider = {
    id: 'prov-1',
    applicationId: 'app-uuid-1',
    provider: OAuthProviderType.GOOGLE,
    name: 'Google',
    isEnabled: true,
    isConfigured: true,
    clientId: 'google-client-id',
    clientSecret: null,
    callbackUrl: 'http://localhost:3000/auth/oauth/google/callback',
    hasSecret: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    mockService = {
      findAllByApplication: vi.fn(),
      findByProvider: vi.fn(),
      update: vi.fn(),
      toggle: vi.fn(),
    };
    controller = new OAuthProvidersController(
      mockService as unknown as OAuthProvidersService,
    );
  });

  it('nên được khởi tạo thành công', () => {
    expect(controller).toBeDefined();
  });

  describe('findAll', () => {
    it('nên gọi service.findAllByApplication và trả về danh sách sanitized', async () => {
      mockService.findAllByApplication.mockResolvedValue([sampleSanitized]);

      const result = await controller.findAll('app-uuid-1', mockUser);
      expect(result).toEqual([sampleSanitized]);
      expect(mockService.findAllByApplication).toHaveBeenCalledWith('app-uuid-1', mockUser);
    });
  });

  describe('findByProvider', () => {
    it('nên gọi service.findByProvider với đúng tham số', async () => {
      mockService.findByProvider.mockResolvedValue(sampleSanitized);

      const result = await controller.findByProvider('app-uuid-1', 'google', mockUser);
      expect(result).toEqual(sampleSanitized);
      expect(mockService.findByProvider).toHaveBeenCalledWith('app-uuid-1', 'google', mockUser);
    });
  });

  describe('update', () => {
    it('nên gọi service.update với đúng body DTO', async () => {
      const dto = { clientId: 'updated-id', isEnabled: true };
      mockService.update.mockResolvedValue({ ...sampleSanitized, ...dto });

      const result = await controller.update('app-uuid-1', 'google', dto, mockUser);
      expect(result.clientId).toBe('updated-id');
      expect(mockService.update).toHaveBeenCalledWith('app-uuid-1', 'google', dto, mockUser);
    });
  });

  describe('toggle', () => {
    it('nên gọi service.toggle để đổi trạng thái', async () => {
      mockService.toggle.mockResolvedValue({ ...sampleSanitized, isEnabled: false });

      const result = await controller.toggle('app-uuid-1', 'google', mockUser);
      expect(result.isEnabled).toBe(false);
      expect(mockService.toggle).toHaveBeenCalledWith('app-uuid-1', 'google', mockUser);
    });
  });

  describe('HTTP API strict per-app credential enforcement (fresh app + global env)', () => {
    let app: INestApplication;
    let prismaMock: any;
    let googleRow: any;

    beforeEach(async () => {
      process.env.GOOGLE_CLIENT_ID = 'global-google-client-id';
      process.env.GOOGLE_CLIENT_SECRET = 'global-google-client-secret';
      process.env.FACEBOOK_CLIENT_ID = 'global-fb-app-id';
      process.env.FACEBOOK_CLIENT_SECRET = 'global-fb-app-secret';

      googleRow = {
        id: 'prov-google-fresh',
        applicationId: 'app-fresh-1',
        provider: OAuthProviderType.GOOGLE,
        name: 'Google',
        isEnabled: false,
        clientId: null,
        clientSecret: null,
        callbackUrl: 'http://localhost:3000/auth/oauth/google/callback',
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      prismaMock = {
        application: {
          findUnique: vi.fn(async ({ where }: any) =>
            where.id === 'app-fresh-1'
              ? { id: 'app-fresh-1', appId: 'app_fresh_1', userId: mockUser.sub, status: 'ACTIVE' }
              : null,
          ),
          findMany: vi.fn(async () => []),
        },
        oAuthProvider: {
          findMany: vi.fn(async () => [googleRow]),
          findUnique: vi.fn(async () => googleRow),
          create: vi.fn(),
          update: vi.fn(async ({ data }: any) => {
            googleRow = { ...googleRow, ...data, updatedAt: new Date() };
            return googleRow;
          }),
        },
      };

      const moduleRef = await Test.createTestingModule({
        controllers: [OAuthProvidersController],
        providers: [
          OAuthProvidersService,
          { provide: PrismaService, useValue: prismaMock },
        ],
      })
        .overrideGuard(PlatformAuthGuard)
        .useValue({
          canActivate: (ctx: any) => {
            const req = ctx.switchToHttp().getRequest();
            req.user = mockUser;
            return true;
          },
        })
        .compile();

      app = moduleRef.createNestApplication();
      app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
      await app.init();
    });

    it('rejects POST /toggle and PATCH { isEnabled: true } with 400 on a fresh app even when global env vars are set, and allows enabling after per-app credentials are saved', async () => {
      try {
        const listRes = await request(app.getHttpServer())
          .get('/applications/app-fresh-1/auth-methods')
          .expect(200);
        expect(listRes.body[0]).toMatchObject({
          provider: 'GOOGLE',
          isEnabled: false,
          isConfigured: false,
          hasSecret: false,
          clientId: null,
        });

        await request(app.getHttpServer())
          .post('/applications/app-fresh-1/auth-methods/google/toggle')
          .expect(400);

        await request(app.getHttpServer())
          .patch('/applications/app-fresh-1/auth-methods/google')
          .send({ isEnabled: true })
          .expect(400);

        expect(prismaMock.oAuthProvider.update).not.toHaveBeenCalled();

        const configuredRes = await request(app.getHttpServer())
          .patch('/applications/app-fresh-1/auth-methods/google')
          .send({
            clientId: 'fresh-app-google-id',
            clientSecret: 'fresh-app-google-secret',
            isEnabled: true,
          })
          .expect(200);

        expect(configuredRes.body).toMatchObject({
          isEnabled: true,
          isConfigured: true,
          hasSecret: true,
          clientId: 'fresh-app-google-id',
        });

        const disabledRes = await request(app.getHttpServer())
          .post('/applications/app-fresh-1/auth-methods/google/toggle')
          .expect(200);
        expect(disabledRes.body.isEnabled).toBe(false);
        expect(disabledRes.body.isConfigured).toBe(true);
      } finally {
        await app.close();
      }
    });
  });
});
