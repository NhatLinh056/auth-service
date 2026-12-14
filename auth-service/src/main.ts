import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { join } from 'node:path';
import { AppModule } from './app.module.js';
import { getAuthPublicUrl, getCorsOrigins } from './auth/oauth-public-url.js';

async function bootstrap() {
  getAuthPublicUrl();
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // --- Kích hoạt CORS ---
  app.enableCors({
    origin: getCorsOrigins(),
    credentials: true,
  });

  // --- Cấu hình Validation toàn cục ---
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // --- Cấu hình Phục vụ Static WebApp Dashboard ---
  app.useStaticAssets(join(process.cwd(), 'public'), {
    prefix: '/dashboard/',
  });
  app.useStaticAssets(join(process.cwd(), 'public'));

  // --- Cấu hình Swagger ---
  if (process.env.NODE_ENV !== 'production' || process.env.ENABLE_SWAGGER === 'true') {
    const config = new DocumentBuilder()
      .setTitle('Auth Service API')
      .setDescription('Trung tâm Xác thực & Quản trị Danh tính Tập trung (Centralized Identity & Multi-tenant Platform)')
      .setVersion('2.0')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api', app, document);
  }

  await app.listen(
    process.env.PORT || 2410,
    process.env.HOST || (process.env.NODE_ENV === 'production' ? '127.0.0.1' : '0.0.0.0'),
  );
}
await bootstrap();
