import { Global, Inject, Logger, Module, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import type { Env } from '../config/env.js';

export const REDIS = Symbol('REDIS');

/** Redis xatolarini logga yozadi, lekin bir xil xatoni har soniyada takrorlamaydi. */
export function attachRedisLogging(client: Redis, logger: Logger, name: string) {
  let lastError = '';
  client.on('error', (error: Error) => {
    if (error.message === lastError) return;
    lastError = error.message;
    logger.error(`${name}: Redis bilan aloqa yo'q — ${error.message}`);
  });
  client.on('ready', () => {
    if (lastError) logger.log(`${name}: Redis bilan aloqa tiklandi`);
    lastError = '';
  });
}

/**
 * Kesh va tezkor tekshiruvlar uchun Redis klienti.
 * Redis o'chiq bo'lsa buyruqlar navbatda kutib qolmaydi — darhol xato qaytaradi,
 * shuning uchun asosiy so'rovlar osilib qolmaydi.
 */
@Global()
@Module({
  providers: [
    {
      provide: REDIS,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const client = new Redis(config.get('REDIS_URL', { infer: true }), {
          enableOfflineQueue: false,
          maxRetriesPerRequest: 1,
          connectTimeout: 5_000,
          lazyConnect: false,
        });
        attachRedisLogging(client, new Logger('Redis'), 'kesh');
        return client;
      },
    },
  ],
  exports: [REDIS],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async onApplicationShutdown() {
    await this.redis.quit().catch(() => this.redis.disconnect());
  }
}
