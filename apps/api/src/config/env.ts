import { z } from 'zod';

const url = (example: string) =>
  z
    .string({ error: `majburiy, masalan: ${example}` })
    .trim()
    .min(1, `majburiy, masalan: ${example}`)
    .pipe(
      z.url({ error: `URL formatida boʻlishi kerak, masalan: ${example}` }),
    );

const required = (example: string) =>
  z
    .string({ error: `majburiy, masalan: ${example}` })
    .trim()
    .min(1, `majburiy, masalan: ${example}`);

const csv = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  );

export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    LOG_LEVEL: z.enum(['debug', 'log', 'warn', 'error']).default('log'),
    /** Vergul bilan ajratilgan, masalan: https://tarvuz.uz,https://admin.tarvuz.uz */
    CORS_ORIGINS: csv,
    /** Swagger (/docs). Bo'sh qolsa: productionda o'chiq, qolganida yoqiq. */
    SWAGGER_ENABLED: z.stringbool().optional(),

    DATABASE_URL: url('postgresql://nafis:nafis@localhost:5433/nafis'),
    REDIS_URL: url('redis://localhost:6380'),

    S3_ENDPOINT: url('http://localhost:9100'),
    S3_REGION: z.string().trim().min(1).default('us-east-1'),
    S3_ACCESS_KEY: required('nafis'),
    S3_SECRET_KEY: required('nafis-secret'),
    S3_BUCKET: required('nafis-media'),
    /** Rasmlarning ochiq manzili (CDN yoki nginx). Bo'sh bo'lsa: S3_ENDPOINT/S3_BUCKET */
    MEDIA_PUBLIC_URL: z
      .url({ error: 'URL formatida boʻlishi kerak, masalan: https://cdn.tarvuz.uz' })
      .optional(),

    /** Saytning ochiq manzili — reklama havolalari shu bilan yasaladi (BE-14). Productionda majburiy */
    SITE_URL: z
      .url({ error: 'URL formatida boʻlishi kerak, masalan: https://tarvuz.uz' })
      .default('http://localhost:3000'),

    /** Admin panel manzillari (vergul bilan). Bo'sh bo'lsa ishlab chiqishda http://localhost:5173 */
    ADMIN_ORIGINS: csv,
    /** Parol tiklash kodlarini imzolash uchun maxfiy kalit, kamida 32 belgi */
    AUTH_SECRET: z
      .string({
        error:
          'majburiy, kamida 32 belgili tasodifiy satr (masalan: openssl rand -base64 48)',
      })
      .trim()
      .min(
        32,
        'kamida 32 belgili tasodifiy satr (masalan: openssl rand -base64 48)',
      ),
    /** Aksiyalarni vaqtida yoqish/o'chirish tekshiruvi oralig'i, soniya (0 — o'chiq, faqat testlar uchun) */
    PROMOTION_TICK_SECONDS: z.coerce.number().int().min(0).max(3600).default(30),
    /**
     * Telegram bot tokeni — zaxira: asosiy joyi Sozlamalar › Telegram (bazada shifrlangan).
     * Sozlamalarda token bo'lmasa shu ishlatiladi (buyurtmalar guruhi va parol tiklash kodi uchun).
     */
    TELEGRAM_BOT_TOKEN: z.string().trim().optional(),
    /**
     * Telegram ishlamay qolganda guruhga yetmagan xabarlar shuncha soniyada bir tekshiriladi va Telegram qaytishi
     * bilan o'zi yuboriladi (standart 30; Telegram'ga so'rov 1–10 daqiqada ko'pi bilan bitta). 0 — o'chiq (testlar)
     */
    TELEGRAM_RECOVERY_SECONDS: z.coerce.number().int().min(0).max(3600).default(30),
    /** Rasmni siqish yiqilsa qayta urinish oralig'i, ms (keyingilari ikki barobar). Testlarda qisqa */
    MEDIA_RETRY_DELAY_MS: z.coerce.number().int().min(100).max(600_000).default(5_000),
    /** Meta katalog feed keshi, soniya (Commerce Manager soatda bir oladi). 0 — keshsiz (testlar) */
    FEED_CACHE_SECONDS: z.coerce.number().int().min(0).max(86_400).default(600),
    /** Meta Conversions API: yuborilmasa qayta urinish oralig'i, ms (keyingilari ikki barobar, 5 marta). Testlarda qisqa */
    META_RETRY_DELAY_MS: z.coerce.number().int().min(100).max(3_600_000).default(30_000),
    /** Meta Graph API manzili (odatda o'zgartirilmaydi — https://graph.facebook.com; testlarda soxta server) */
    META_GRAPH_URL: z.url({ error: 'toʻliq manzil boʻlishi kerak, masalan https://graph.facebook.com' }).optional(),
    /** Telegram Bot API manzili (odatda o'zgartirilmaydi; testlarda soxta server) */
    TELEGRAM_API_URL: z.url({ error: 'toʻliq manzil boʻlishi kerak, masalan https://api.telegram.org' }).optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(env.SITE_URL)) {
      ctx.addIssue({
        code: 'custom',
        path: ['SITE_URL'],
        message: 'productionda saytning haqiqiy manzili kerak (masalan, https://tarvuz.uz) — reklama havolalari shu bilan yasaladi',
      });
    }
    if (
      env.NODE_ENV === 'production' &&
      env.AUTH_SECRET.startsWith('dev-only')
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['AUTH_SECRET'],
        message:
          'productionda namunadagi qiymat ishlatilmaydi — yangisini yarating',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export class EnvValidationError extends Error {
  constructor(readonly problems: string[]) {
    super(
      `Muhit oʻzgaruvchilari notoʻgʻri yoki yetishmaydi (.env.example ga qarang):\n` +
        problems.map((problem) => `  - ${problem}`).join('\n'),
    );
    this.name = 'EnvValidationError';
  }
}

/**
 * `process.env` ni tekshiradi. Xato bo'lsa ilova ishga tushmaydi va
 * qaysi kalit yetishmayotgani aniq yoziladi.
 */
export function validateEnv(raw: Record<string, unknown>): Env {
  // `.env` dagi bo'sh qiymat (`KEY=`) berilmagan deb hisoblanadi — standart qiymat ishlaydi
  const cleaned = Object.fromEntries(
    Object.entries(raw).map(([key, value]) => [
      key,
      typeof value === 'string' && value.trim() === '' ? undefined : value,
    ]),
  );
  const result = envSchema.safeParse(cleaned);
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) => {
    const key = issue.path.join('.') || '(umumiy)';
    return `${key}: ${issue.message}`;
  });
  throw new EnvValidationError(problems);
}
