import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { SESSION_COOKIE } from './auth/auth.constants.js';
import { resolveAdminOrigins } from './auth/csrf.js';
import { z } from 'zod';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { rejectNulInUrl } from './common/nul-byte.js';
import { requestIdMiddleware } from './common/request-id.js';
import { uzLocaleError } from './common/uz-text.js';
import { createValidationPipe } from './common/validation.js';
import type { Env } from './config/env.js';

const DEV_ORIGINS = ['http://localhost:3000', 'http://localhost:5173'];

/** main.ts va e2e testlar uchun umumiy sozlama — test ham aynan shu ilovani tekshiradi. */
export function configureApp(app: NestExpressApplication) {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const isProduction = config.get('NODE_ENV', { infer: true }) === 'production';
  const origins = config.get('CORS_ORIGINS', { infer: true });
  const adminOrigins = resolveAdminOrigins({
    NODE_ENV: config.get('NODE_ENV', { infer: true }),
    ADMIN_ORIGINS: config.get('ADMIN_ORIGINS', { infer: true }),
  });

  // Maydon xatolari oʻzbekcha, ʻ va ʼ bilan (masalan: «Juda kichik: kutilgan string >=1 belgi boʻlishi kerak»)
  z.config({ localeError: uzLocaleError });

  app.set('trust proxy', 1);
  app.use(requestIdMiddleware);
  app.use(helmet());
  // Admin panel cookie bilan ishlaydi (credentials), shuning uchun uning manzili ham ro'yxatda
  const siteOrigins = origins.length ? origins : isProduction ? [] : DEV_ORIGINS;
  const allowedOrigins = [...new Set([...siteOrigins, ...adminOrigins])];
  app.enableCors({
    origin: allowedOrigins.length ? allowedOrigins : false,
    credentials: true,
  });
  // Manzildagi `%00` — 400, marshrutga va bazaga yetmasdan (CORS sarlavhalari javobda qoladi)
  app.use(rejectNulInUrl);
  app.useBodyParser('json', { limit: '2mb' });
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new HttpExceptionFilter());
  app.enableShutdownHooks();

  if (config.get('SWAGGER_ENABLED', { infer: true }) ?? !isProduction) {
    const document = new DocumentBuilder()
      .setTitle('Tarvuz market API')
      .setDescription('Doʻkon sayti va admin panel uchun API. Xatolar formati: `{ statusCode, code, message, fields?, path, requestId, timestamp }`.')
      .setVersion('0.1')
      .addCookieAuth(SESSION_COOKIE, { type: 'apiKey', in: 'cookie', name: SESSION_COOKIE, description: 'POST /admin/auth/login dan keyin brauzer oʻzi yuboradi' })
      .build();
    SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, document));
  }
}
