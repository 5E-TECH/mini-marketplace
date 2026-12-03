import { CreateBucketCommand, HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';
import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';

/**
 * Fayl xotirasi (S3 standarti: MinIO yoki boshqa S3-mos xizmat).
 * Rasm yuklash va siqish keyingi kartalarda shu servis ustiga quriladi.
 */
@Injectable()
export class StorageService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(StorageService.name);
  readonly client: S3Client;
  readonly bucket: string;
  private readonly publicBase: string;

  constructor(config: ConfigService<Env, true>) {
    this.bucket = config.get('S3_BUCKET', { infer: true });
    const publicUrl = config.get('MEDIA_PUBLIC_URL', { infer: true });
    this.publicBase = (publicUrl ?? `${config.get('S3_ENDPOINT', { infer: true })}/${this.bucket}`).replace(/\/+$/, '');
    this.client = new S3Client({
      endpoint: config.get('S3_ENDPOINT', { infer: true }),
      region: config.get('S3_REGION', { infer: true }),
      forcePathStyle: true,
      credentials: {
        accessKeyId: config.get('S3_ACCESS_KEY', { infer: true }),
        secretAccessKey: config.get('S3_SECRET_KEY', { infer: true }),
      },
      maxAttempts: 2,
    });
  }

  /** Fayl kalitidan ochiq manzil (sayt va admin rasmni shu manzildan oladi) */
  publicUrl(key: string): string {
    return `${this.publicBase}/${key.split('/').map(encodeURIComponent).join('/')}`;
  }

  /** Bucket bo'lmasa yaratadi. Xotira hali tayyor bo'lmasa ilova baribir ishga tushadi. */
  async onApplicationBootstrap() {
    try {
      await this.ping();
    } catch (error) {
      if (this.isNotFound(error)) {
        try {
          await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
          this.logger.log(`«${this.bucket}» bucket yaratildi`);
        } catch (createError) {
          this.logger.warn(`«${this.bucket}» bucketni yaratib bo'lmadi: ${(createError as Error).message}`);
        }
        return;
      }
      this.logger.warn(`Fayl xotirasiga ulanib bo'lmadi: ${(error as Error).message}`);
    }
  }

  onModuleDestroy() {
    this.client.destroy();
  }

  async ping(): Promise<void> {
    await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
  }

  private isNotFound(error: unknown) {
    const e = error as { name?: string; $metadata?: { httpStatusCode?: number } };
    return e?.name === 'NotFound' || e?.name === 'NoSuchBucket' || e?.$metadata?.httpStatusCode === 404;
  }
}
