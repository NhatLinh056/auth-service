import {
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { AppStatus, Role } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { JwtPayload } from '../common/strategies/jwt.strategy.js';
import { CreateApplicationDto } from './dto/create-application.dto.js';
import { UpdateApplicationDto } from './dto/update-application.dto.js';

import { OAuthProvidersService } from '../oauth-providers/oauth-providers.service.js';
import { validateOAuthRedirectUri } from '../auth/oauth-config-policy.js';
import { toPublicUserEmail } from '../auth/synthetic-email.js';

@Injectable()
export class ApplicationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly oauthProvidersService: OAuthProvidersService,
  ) {}

  private projectAppOwner<T extends { user?: { email?: string | null } | null }>(app: T): T {
    if (!app?.user) return app;
    return {
      ...app,
      user: {
        ...app.user,
        email: toPublicUserEmail(app.user.email),
      },
    };
  }

  /**
   * Sinh mã AppID ngẫu nhiên theo chuẩn định danh bảo mật:
   * - Tiền tố: 'app_'
   * - Entropy: 12 bytes ngẫu nhiên từ CSPRNG (24 ký tự hex)
   * - Định dạng: app_[0-9a-f]{24} (ví dụ: app_a1b2c3d4e5f6789012345678)
   */
  generateAppId(): string {
    return `app_${randomBytes(12).toString('hex')}`;
  }

  /**
   * Sinh mã AppID duy nhất, tự động kiểm tra chống trùng lặp trong cơ sở dữ liệu.
   * Thử lại tối đa maxRetries lần để đảm bảo không bị xung đột khóa duy nhất.
   */
  async generateUniqueAppId(maxRetries = 5): Promise<string> {
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      const appId = this.generateAppId();
      const existing = await this.prisma.application.findUnique({
        where: { appId },
      });

      if (!existing) {
        return appId;
      }
    }

    throw new InternalServerErrorException(
      'Không thể sinh mã AppID độc nhất sau nhiều lần thử',
    );
  }

  /**
   * Sinh mã AppToken bảo mật cao cấp dành cho xác thực ứng dụng/microservice:
   * - Tiền tố: 'apt_' (Application Token)
   * - Thuật toán: Node.js CSPRNG crypto.randomBytes(32)
   * - Độ dài entropy: 32 bytes (256 bits) tương đương 64 ký tự hexadecimal
   * - Định dạng: apt_[0-9a-f]{64} (tổng 68 ký tự)
   * - Đảm bảo khả năng chống brute-force, không thể đảo ngược hoặc dự đoán trước
   */
  generateAppToken(): string {
    return `apt_${randomBytes(32).toString('hex')}`;
  }

  /**
   * Tạo ứng dụng mới:
   * - Nếu là ADMIN và có chỉ định userId, kiểm tra tính tồn tại của user đó và gán sở hữu.
   * - Ngược lại, ứng dụng luôn thuộc về tài khoản người dùng hiện tại (currentUser.sub).
   * - Tự động sinh appId độc nhất và appToken bảo mật.
   */
  async create(createAppDto: CreateApplicationDto, currentUser: JwtPayload) {
    let targetUserId = currentUser.sub;

    if (createAppDto.userId && currentUser.role === Role.ADMIN) {
      const targetUser = await this.prisma.user.findUnique({
        where: { id: createAppDto.userId },
      });

      if (!targetUser) {
        throw new NotFoundException('Không tìm thấy người dùng được chỉ định');
      }

      targetUserId = createAppDto.userId;
    }

    const appId = await this.generateUniqueAppId();
    const appToken = this.generateAppToken();

    const app = await this.prisma.application.create({
      data: {
        name: createAppDto.name,
        appId,
        appToken,
        status: AppStatus.ACTIVE,
        userId: targetUserId,
      },
    });

    await this.oauthProvidersService.createDefaultProviders(app.id, undefined, 'SHARED');

    return app;
  }

  /**
   * Lấy danh sách ứng dụng:
   * - Nếu là ADMIN: Lấy tất cả các ứng dụng trong hệ thống.
   * - Nếu là USER thường: Chỉ lấy các ứng dụng do chính mình sở hữu (userId = currentUser.sub).
   */
  async findAll(currentUser: JwtPayload) {
    const where = currentUser.role === Role.ADMIN ? {} : { userId: currentUser.sub };

    const apps = await this.prisma.application.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            name: true,
          },
        },
      },
    });
    return apps.map((app) => this.projectAppOwner(app));
  }

  /**
   * Lấy chi tiết ứng dụng theo ID:
   * - Ném 404 NotFoundException nếu không tìm thấy ứng dụng.
   * - Nếu là USER thường: chỉ được xem ứng dụng của chính mình, ngược lại ném 403 ForbiddenException.
   * - Nếu là ADMIN: được xem chi tiết bất kỳ ứng dụng nào.
   */
  async findById(id: string, currentUser: JwtPayload) {
    const application = await this.prisma.application.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            name: true,
          },
        },
      },
    });

    if (!application) {
      throw new NotFoundException('Không tìm thấy ứng dụng với ID này');
    }

    if (currentUser.role !== Role.ADMIN && application.userId !== currentUser.sub) {
      throw new ForbiddenException('Bạn không có quyền truy cập ứng dụng của người khác');
    }

    return this.projectAppOwner(application);
  }

  /**
   * Cập nhật thông tin ứng dụng:
   * - Ném 404 NotFoundException nếu không tìm thấy ứng dụng.
   * - Nếu là USER thường: chỉ được cập nhật ứng dụng của chính mình, ngược lại ném 403 ForbiddenException.
   * - Nếu là ADMIN: được cập nhật bất kỳ ứng dụng nào.
   */
  async update(
    id: string,
    updateAppDto: UpdateApplicationDto,
    currentUser: JwtPayload,
  ) {
    const existingApp = await this.prisma.application.findUnique({
      where: { id },
    });

    if (!existingApp) {
      throw new NotFoundException('Không tìm thấy ứng dụng với ID này');
    }

    if (currentUser.role !== Role.ADMIN && existingApp.userId !== currentUser.sub) {
      throw new ForbiddenException('Bạn không có quyền cập nhật ứng dụng của người khác');
    }

    if (updateAppDto.allowedRedirectUris !== undefined) {
      updateAppDto.allowedRedirectUris.forEach(validateOAuthRedirectUri);
    }

    const updated = await this.prisma.application.update({
      where: { id },
      data: {
        ...(updateAppDto.allowedRedirectUris !== undefined && { allowedRedirectUris: [...new Set(updateAppDto.allowedRedirectUris)] }),
        ...(updateAppDto.name !== undefined && { name: updateAppDto.name }),
        ...(updateAppDto.status !== undefined && { status: updateAppDto.status }),
        ...(updateAppDto.adminEmails !== undefined && { adminEmails: [...new Set(updateAppDto.adminEmails.map(e => e.trim().toLowerCase()))] }),
      },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            name: true,
          },
        },
      },
    });
    return this.projectAppOwner(updated);
  }

  /**
   * Xem danh sách người dùng cuối (khách hàng) của ứng dụng.
   * Tuân thủ nguyên tắc Tối thiểu hóa Dữ liệu (Data Minimization):
   * Lấy danh sách thành viên thuộc ứng dụng (AppUser).
   * Trả về phương thức đăng nhập gần nhất thực tế (lastLoginMethod: GOOGLE, FACEBOOK, PASSWORD, PLATFORM_SESSION, hoặc null).
   * Không làm lộ danh tính OAuth hoặc thông tin nhạy cảm cấp platform của User.
   */
  async getAppUsers(id: string, currentUser: JwtPayload) {
    await this.findById(id, currentUser);
    const appUsers = await this.prisma.appUser.findMany({
      where: { applicationId: id },
      orderBy: { createdAt: 'desc' },
    });

    return appUsers.map((au) => ({
      ...au,
      email: toPublicUserEmail(au.email),
      provider: au.lastLoginMethod || null,
      lastLoginMethod: au.lastLoginMethod || null,
    }));
  }

  /**
   * Xóa một AppUser khỏi ứng dụng:
   * - Kiểm tra quyền truy cập ứng dụng (chủ sở hữu hoặc ADMIN).
   * - Tìm AppUser theo id và applicationId.
   * - Xóa quan hệ AppUser, bảo toàn tài khoản User toàn hệ thống.
   */
  async deleteAppUser(id: string, appUserId: string, currentUser: JwtPayload) {
    await this.findById(id, currentUser);

    const appUser = await this.prisma.appUser.findFirst({
      where: { id: appUserId, applicationId: id },
    });

    if (!appUser) {
      throw new NotFoundException('Không tìm thấy người dùng này trong ứng dụng');
    }

    await this.prisma.appUser.delete({
      where: { id: appUserId },
    });

    return {
      message: 'Xóa người dùng khỏi ứng dụng thành công',
    };
  }

  /**
   * Xóa ứng dụng:
   * - Ném 404 NotFoundException nếu không tìm thấy ứng dụng.
   * - Nếu là USER thường: chỉ được xóa ứng dụng của chính mình, ngược lại ném 403 ForbiddenException.
   * - Nếu là ADMIN: được phép xóa bất kỳ ứng dụng nào.
   */
  async delete(id: string, currentUser: JwtPayload) {
    const existingApp = await this.prisma.application.findUnique({
      where: { id },
    });

    if (!existingApp) {
      throw new NotFoundException('Không tìm thấy ứng dụng với ID này');
    }

    if (currentUser.role !== Role.ADMIN && existingApp.userId !== currentUser.sub) {
      throw new ForbiddenException('Bạn không có quyền xóa ứng dụng của người khác');
    }

    const deletedApp = await this.prisma.application.delete({
      where: { id },
    });

    return {
      message: 'Xóa ứng dụng thành công',
      application: deletedApp,
    };
  }

  /**
   * Cấp lại mã AppToken cho ứng dụng:
   * - Ném 404 NotFoundException nếu không tìm thấy ứng dụng.
   * - Nếu là USER thường: chỉ được cấp lại token cho ứng dụng của chính mình, ngược lại ném 403 ForbiddenException.
   * - Nếu là ADMIN: được phép cấp lại token cho bất kỳ ứng dụng nào.
   * - Sinh mã appToken mới an toàn 256 bits CSPRNG và cập nhật vào database.
   */
  async regenerateAppToken(id: string, currentUser: JwtPayload) {
    const existingApp = await this.prisma.application.findUnique({
      where: { id },
    });

    if (!existingApp) {
      throw new NotFoundException('Không tìm thấy ứng dụng với ID này');
    }

    if (currentUser.role !== Role.ADMIN && existingApp.userId !== currentUser.sub) {
      throw new ForbiddenException(
        'Bạn không có quyền cấp lại token cho ứng dụng của người khác',
      );
    }

    const appToken = this.generateAppToken();

    const updated = await this.prisma.application.update({
      where: { id },
      data: { appToken },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            name: true,
          },
        },
      },
    });
    return this.projectAppOwner(updated);
  }
}
