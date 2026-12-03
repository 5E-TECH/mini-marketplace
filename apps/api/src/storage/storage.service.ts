import type { Readable } from 'node:stream';
import {
  CreateBucketCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutBucketPolicyCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';

/** Fayl nomi har yuklashda yangi (uuid) — brauzer va CDN uni bir yil keshlaydi */
export const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';
/** Faqat shu papka hammaga o'qishga ochiq (sayt rasmlari va videolari). Bucketdagi boshqa narsa — yopiq */
export const PUBLIC_PREFIX = 'media/';

/**
 * Fayl xotirasi (S3 standarti: MinIO yoki boshqa S3-mos xizmat).
 * `media/` papkasi — ochiq rasm va video (sayt shu manzildan oladi); bucketning qolgan qismi yopiq.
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

  /** Bucket bo'lmasa yaratadi va o'qishni ochiq qiladi. Xotira hali tayyor bo'lmasa ilova baribir ishga tushadi. */
  async onApplicationBootstrap() {
    try {
      await this.ping();
    } catch (error) {
      if (!this.isNotFound(error)) {
        this.logger.warn(`Fayl xotirasiga ulanib bo'lmadi: ${(error as Error).message}`);
        return;
      }
      try {
        await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
        this.logger.log(`«${this.bucket}» bucket yaratildi`);
      } catch (createError) {
        this.logger.warn(`«${this.bucket}» bucketni yaratib bo'lmadi: ${(createError as Error).message}`);
        return;
      }
    }
    await this.allowPublicRead();
  }

  onModuleDestroy() {
    this.client.destroy();
  }

  async ping(): Promise<void> {
    await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
  }

  async put(key: string, body: Buffer | Readable, contentType: string, contentLength?: number): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: IMMUTABLE_CACHE,
        ...(contentLength !== undefined ? { ContentLength: contentLength } : {}),
      }),
    );
  }

  async get(key: string): Promise<Buffer> {
    const result = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    if (!result.Body) throw new Error(`Fayl bo'sh: ${key}`);
    return Buffer.from(await result.Body.transformToByteArray());
  }

  /** Papkadagi hamma fayl (asl rasm va uning variantlari) */
  async deletePrefix(prefix: string): Promise<number> {
    let deleted = 0;
    let token: string | undefined;
    do {
      const page = await this.client.send(new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, ContinuationToken: token }));
      const keys = (page.Contents ?? []).flatMap((item) => (item.Key ? [{ Key: item.Key }] : []));
      if (keys.length) {
        await this.client.send(new DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: keys, Quiet: true } }));
        deleted += keys.length;
      }
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
    return deleted;
  }

  async list(prefix: string): Promise<string[]> {
    const page = await this.client.send(new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix }));
    return (page.Contents ?? []).flatMap((item) => (item.Key ? [item.Key] : []));
  }

  /**
   * Rasm manzili brauzerda ochilishi uchun — faqat `media/` ichidagi fayllarni o'qish (GetObject);
   * ro'yxat, yozish va boshqa papkalar yopiq. Productionda CDN/nginx orqali bo'lsa ham zarar qilmaydi;
   * S3 «Block Public Access» bo'lsa — ogohlantirish.
   */
  private async allowPublicRead() {
    const policy = {
      Version: '2012-10-17',
      Statement: [{ Effect: 'Allow', Principal: { AWS: ['*'] }, Action: ['s3:GetObject'], Resource: [`arn:aws:s3:::${this.bucket}/${PUBLIC_PREFIX}*`] }],
    };
    try {
      await this.client.send(new PutBucketPolicyCommand({ Bucket: this.bucket, Policy: JSON.stringify(policy) }));
    } catch (error) {
      this.logger.warn(`Rasmlarni ochiq o'qishga ruxsat berib bo'lmadi: ${(error as Error).message}`);
    }
  }

  private isNotFound(error: unknown) {
    const e = error as { name?: string; $metadata?: { httpStatusCode?: number } };
    return e?.name === 'NotFound' || e?.name === 'NoSuchBucket' || e?.$metadata?.httpStatusCode === 404;
  }
}
