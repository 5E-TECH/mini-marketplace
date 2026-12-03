import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

const VERSION = 'v1';
const ALGORITHM = 'aes-256-gcm';

/**
 * Sozlamalarda saqlanadigan maxfiy qiymatlar (bot tokeni, API kalitlari) uchun shifrlash.
 * Bazadagi nusxa yoki zaxira nusxa sizib chiqsa ham qiymat o'qilmaydi. Kalit `AUTH_SECRET` dan olinadi —
 * u almashtirilsa, eski qiymatlar o'qilmaydi va ularni qayta kiritish kerak bo'ladi.
 */
export class SecretBox {
  private readonly key: Buffer;

  constructor(secret: string, purpose = 'nafis-settings') {
    this.key = Buffer.from(hkdfSync('sha256', secret, 'nafis', purpose, 32));
  }

  /** `v1.<iv>.<tag>.<shifr>` (base64url) */
  seal(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv(ALGORITHM, this.key, iv);
    const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return [VERSION, iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.');
  }

  /** Buzilgan yoki boshqa kalit bilan shifrlangan qiymat — null (xato emas) */
  open(sealed: string | null | undefined): string | null {
    if (!sealed) return null;
    const [version, iv, tag, encrypted] = sealed.split('.');
    if (version !== VERSION || !iv || !tag || encrypted === undefined) return null;
    try {
      const decipher = createDecipheriv(ALGORITHM, this.key, Buffer.from(iv, 'base64url'));
      decipher.setAuthTag(Buffer.from(tag, 'base64url'));
      return Buffer.concat([decipher.update(Buffer.from(encrypted, 'base64url')), decipher.final()]).toString('utf8');
    } catch {
      return null;
    }
  }
}
