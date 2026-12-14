import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import bcrypt from 'bcrypt';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OAuthProvidersService } from '../oauth-providers/oauth-providers.service.js';
import { UsersService } from '../users/users.service.js';
import { AuthService } from './auth.service.js';
import { buildSyntheticFacebookEmail } from './synthetic-email.js';

describe('AuthService', () => {
  let service: AuthService;

  const mockUsersService = {
    findByEmail: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  };

  const mockJwtService = {
    signAsync: vi.fn().mockResolvedValue('mocked_jwt_token_xyz'),
  };

  const mockOAuthProvidersService = {
    getPublicProviders: vi.fn().mockResolvedValue([
      { provider: 'google', name: 'Google', enabled: true },
      { provider: 'facebook', name: 'Facebook', enabled: false },
    ]),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: UsersService,
          useValue: mockUsersService,
        },
        {
          provide: JwtService,
          useValue: mockJwtService,
        },
        {
          provide: OAuthProvidersService,
          useValue: mockOAuthProvidersService,
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getPublicProviders', () => {
    it('should delegate to oauthProvidersService.getPublicProviders', async () => {
      const res = await service.getPublicProviders();
      expect(res).toHaveLength(2);
      expect(mockOAuthProvidersService.getPublicProviders).toHaveBeenCalledOnce();
    });
  });

  describe('register', () => {
    it('should throw ConflictException if email already exists', async () => {
      mockUsersService.findByEmail.mockResolvedValue({
        id: '123',
        email: 'exist@example.com',
      });

      await expect(
        service.register({
          email: 'exist@example.com',
          password: 'password123',
          name: 'Test',
        }),
      ).rejects.toThrow(ConflictException);

      expect(mockUsersService.findByEmail).toHaveBeenCalledWith('exist@example.com');
      expect(mockUsersService.create).not.toHaveBeenCalled();
    });

    it('should hash password and create user successfully', async () => {
      mockUsersService.findByEmail.mockResolvedValue(null);
      mockUsersService.create.mockResolvedValue({
        id: 'new-uuid-456',
        email: 'new@example.com',
        passwordHash: 'hashed_password_val',
        name: 'New User',
        role: 'USER',
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const spyBcrypt = vi.spyOn(bcrypt, 'hash');

      const result = await service.register({
        email: 'new@example.com',
        password: 'plainpassword',
        name: 'New User',
      });

      expect(spyBcrypt).toHaveBeenCalledWith('plainpassword', 10);
      expect(mockUsersService.create).toHaveBeenCalled();
      expect(result).toHaveProperty('id', 'new-uuid-456');
      expect(result).toHaveProperty('email', 'new@example.com');
      expect(result).not.toHaveProperty('passwordHash');
    });

    it('rejects @oauth.invalid synthetic emails with 400 BadRequestException', async () => {
      const synthetic = buildSyntheticFacebookEmail('platform:facebook:1', 'fb-1');
      await expect(
        service.register({
          email: synthetic,
          password: 'password123',
          name: 'Attacker',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.register({
          email: 'ADMIN@OAUTH.INVALID',
          password: 'password123',
        }),
      ).rejects.toThrow(BadRequestException);

      expect(mockUsersService.create).not.toHaveBeenCalled();
    });

    it('preserves @test.invalid compatibility for E2E test fixtures', async () => {
      mockUsersService.findByEmail.mockResolvedValue(null);
      mockUsersService.create.mockResolvedValue({
        id: 'test-fixture-user',
        email: 'fixture@test.invalid',
        passwordHash: 'hashed_pw',
        name: 'Fixture',
        role: 'USER',
        emailVerifiedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const created = await service.register({
        email: 'fixture@test.invalid',
        password: 'password123',
        name: 'Fixture',
      });
      expect(created.email).toBe('fixture@test.invalid');
    });
  });

  describe('login', () => {
    it('should throw UnauthorizedException if user not found', async () => {
      mockUsersService.findByEmail.mockResolvedValue(null);

      await expect(
        service.login({
          email: 'notfound@example.com',
          password: 'password123',
        }),
      ).rejects.toThrow(UnauthorizedException);

      expect(mockUsersService.findByEmail).toHaveBeenCalledWith('notfound@example.com');
    });

    it('should throw UnauthorizedException if password does not match', async () => {
      mockUsersService.findByEmail.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        passwordHash: 'real_hash',
      });

      vi.spyOn(bcrypt, 'compare').mockImplementation(async () => false);

      await expect(
        service.login({
          email: 'user@example.com',
          password: 'wrongpassword',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should return accessToken and safe user when credentials are valid', async () => {
      mockUsersService.findByEmail.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        name: 'John Doe',
        role: 'USER',
        passwordHash: 'real_hash',
      });

      vi.spyOn(bcrypt, 'compare').mockImplementation(async () => true);

      const result = await service.login({
        email: 'user@example.com',
        password: 'correctpassword',
      });

      expect(result).toHaveProperty('accessToken', 'mocked_jwt_token_xyz');
      expect(result.user).toHaveProperty('id', 'user-1');
      expect(result.user).toHaveProperty('email', 'user@example.com');
      expect(result.user).not.toHaveProperty('passwordHash');
      expect(mockJwtService.signAsync).toHaveBeenCalledWith({
        sub: 'user-1',
        email: 'user@example.com',
        emailVerified: false,
        role: 'USER',
        type: 'platform',
      });
      expect(result.user).toHaveProperty('emailVerified', false);
    });
  });

  describe('issuePlatformSession', () => {
    it('projects synthetic Facebook internal email to null and emailVerified: false in JWT and response user', async () => {
      const synthetic = buildSyntheticFacebookEmail('platform:facebook:fb-id', 'fb-user-1');
      const result = await service.issuePlatformSession({
        id: 'fb-user-id',
        email: synthetic,
        name: 'FB Person',
        role: 'USER',
        emailVerifiedAt: null,
        tenantId: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      expect(mockJwtService.signAsync).toHaveBeenCalledWith({
        sub: 'fb-user-id',
        email: null,
        emailVerified: false,
        role: 'USER',
        type: 'platform',
      });
      expect(result.user.email).toBeNull();
      expect(result.user.emailVerified).toBe(false);
    });
  });

  describe('setPassword', () => {
    it('blocks OAuth-only unverified account (synthetic FB without passwordHash or emailVerifiedAt) with 401', async () => {
      mockUsersService.findById.mockResolvedValueOnce({
        id: 'fb-user-id',
        email: buildSyntheticFacebookEmail('platform:facebook:fb', '1'),
        passwordHash: null,
        emailVerifiedAt: null,
      });

      await expect(
        service.setPassword('fb-user-id', { password: 'NewPassword123!' }),
      ).rejects.toThrow(UnauthorizedException);
      expect(mockUsersService.update).not.toHaveBeenCalled();
    });

    it('allows verified OAuth-only account to set an initial password', async () => {
      mockUsersService.findById.mockResolvedValueOnce({
        id: 'google-user-id',
        email: 'verified@example.com',
        passwordHash: null,
        emailVerifiedAt: new Date(),
      });
      mockUsersService.update.mockResolvedValueOnce({});

      const res = await service.setPassword('google-user-id', { password: 'NewPassword123!' });
      expect(res.message).toContain('Đã cập nhật mật khẩu');
      expect(mockUsersService.update).toHaveBeenCalled();
    });
  });

  describe('verifyCredentials', () => {
    it('returns safe user without passwordHash and NEVER signs a JWT for valid credentials', async () => {
      mockUsersService.findByEmail.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        name: 'John Doe',
        role: 'USER',
        passwordHash: 'real_hash',
      });

      vi.spyOn(bcrypt, 'compare').mockImplementation(async () => true);

      const safeUser = await (service as any).verifyCredentials({
        email: '  USER@Example.com ',
        password: 'correctpassword',
      });

      expect(mockUsersService.findByEmail).toHaveBeenCalledWith('user@example.com');
      expect(safeUser).toMatchObject({ id: 'user-1', email: 'user@example.com', role: 'USER' });
      expect(safeUser).not.toHaveProperty('passwordHash');
      expect(mockJwtService.signAsync).not.toHaveBeenCalled();
    });

    it('rejects missing user, OAuth-only account without passwordHash, and invalid password without signing JWT', async () => {
      mockUsersService.findByEmail.mockResolvedValueOnce(null);
      await expect(
        (service as any).verifyCredentials({ email: 'missing@example.com', password: 'pw' }),
      ).rejects.toThrow(UnauthorizedException);

      mockUsersService.findByEmail.mockResolvedValueOnce({
        id: 'oauth-only',
        email: 'oauth@example.com',
        passwordHash: null,
      });
      await expect(
        (service as any).verifyCredentials({ email: 'oauth@example.com', password: 'pw' }),
      ).rejects.toThrow(UnauthorizedException);

      mockUsersService.findByEmail.mockResolvedValueOnce({
        id: 'user-1',
        email: 'user@example.com',
        passwordHash: 'real_hash',
      });
      vi.spyOn(bcrypt, 'compare').mockImplementation(async () => false);
      await expect(
        (service as any).verifyCredentials({ email: 'user@example.com', password: 'wrong' }),
      ).rejects.toThrow(UnauthorizedException);

      expect(mockJwtService.signAsync).not.toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    it('should return a success message', () => {
      const result = service.logout();

      expect(result).toHaveProperty('message');
      expect(typeof result.message).toBe('string');
      expect(result.message).toContain('Đăng xuất thành công');
    });
  });
});
