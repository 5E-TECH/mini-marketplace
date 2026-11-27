import { ConsoleLogger, Logger, LogLevel } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { EnvValidationError, validateEnv } from './config/env.js';

const LEVELS: LogLevel[] = ['fatal', 'error', 'warn', 'log', 'debug'];

function createLogger() {
  const wanted = (process.env.LOG_LEVEL ?? 'log') as LogLevel;
  const index = LEVELS.includes(wanted) ? LEVELS.indexOf(wanted) : LEVELS.indexOf('log');
  return new ConsoleLogger({
    json: process.env.NODE_ENV === 'production',
    logLevels: LEVELS.slice(0, index + 1),
  });
}

async function bootstrap() {
  // Muhit o'zgaruvchilari Nest yuklanishidan oldin tekshiriladi: xato bo'lsa faqat aniq ro'yxat chiqadi.
  // Muhitdagi qiymatlar .env dagidan ustun (Docker/serverda .env fayl bo'lmaydi).
  try {
    process.loadEnvFile();
  } catch {
    // .env yo'q
  }
  validateEnv(process.env);

  const { AppModule } = await import('./app.module.js');
  const { configureApp } = await import('./app.setup.js');

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: createLogger(),
    abortOnError: false,
  });
  configureApp(app);

  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port, '0.0.0.0');
  new Logger('Bootstrap').log(`API ishga tushdi: http://localhost:${port} (Swagger: /docs, holat: /health)`);
}

try {
  await bootstrap();
} catch (error) {
  if (error instanceof EnvValidationError) {
    console.error(`\n${error.message}\n`);
  } else {
    console.error(error);
  }
  process.exit(1);
}
