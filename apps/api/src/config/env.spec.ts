import { EnvValidationError, validateEnv } from './env.js';

const valid = {
  DATABASE_URL: 'postgresql://nafis:nafis@localhost:5433/nafis',
  REDIS_URL: 'redis://localhost:6380',
  S3_ENDPOINT: 'http://localhost:9100',
  S3_ACCESS_KEY: 'nafis',
  S3_SECRET_KEY: 'nafis-secret',
  S3_BUCKET: 'nafis-media',
  AUTH_SECRET: 'dev-only-auth-secret-0123456789abcdef0123',
};

describe('validateEnv', () => {
  it("to'liq .env bilan standart qiymatlarni qo'yadi", () => {
    const env = validateEnv(valid);
    expect(env.PORT).toBe(4000);
    expect(env.NODE_ENV).toBe('development');
    expect(env.CORS_ORIGINS).toEqual([]);
    expect(env.SWAGGER_ENABLED).toBeUndefined();
  });

  it("CORS_ORIGINS va SWAGGER_ENABLED ni o'qiydi", () => {
    const env = validateEnv({ ...valid, CORS_ORIGINS: 'https://nafis.uz, https://admin.nafis.uz', SWAGGER_ENABLED: 'false' });
    expect(env.CORS_ORIGINS).toEqual(['https://nafis.uz', 'https://admin.nafis.uz']);
    expect(env.SWAGGER_ENABLED).toBe(false);
  });

  it('majburiy kalit yetishmasa, qaysi kalit ekanini aytadi (TC3)', () => {
    const { DATABASE_URL: _omit, ...rest } = valid;
    expect(() => validateEnv(rest)).toThrow(EnvValidationError);
    try {
      validateEnv(rest);
    } catch (error) {
      expect((error as EnvValidationError).problems).toEqual([expect.stringMatching(/^DATABASE_URL: majburiy/)]);
      expect((error as Error).message).toContain('DATABASE_URL');
    }
  });

  it("bo'sh qiymat berilmagan deb hisoblanadi (KEY=)", () => {
    const env = validateEnv({ ...valid, SWAGGER_ENABLED: '', CORS_ORIGINS: '', PORT: ' ' });
    expect(env.SWAGGER_ENABLED).toBeUndefined();
    expect(env.CORS_ORIGINS).toEqual([]);
    expect(env.PORT).toBe(4000);
  });

  it('TELEGRAM_API_URL: bo‘sh — standart (berilmagan), noto‘g‘ri manzil — rad', () => {
    expect(validateEnv({ ...valid, TELEGRAM_API_URL: '' }).TELEGRAM_API_URL).toBeUndefined();
    expect(validateEnv({ ...valid, TELEGRAM_API_URL: 'http://127.0.0.1:4590' }).TELEGRAM_API_URL).toBe('http://127.0.0.1:4590');
    expect(() => validateEnv({ ...valid, TELEGRAM_API_URL: 'api.telegram' })).toThrow(/TELEGRAM_API_URL: to'liq manzil/);
  });

  it("bo'sh majburiy kalit — yetishmayapti deb aytiladi", () => {
    expect(() => validateEnv({ ...valid, S3_BUCKET: '' })).toThrow(/S3_BUCKET: majburiy/);
  });

  it("bir nechta xatoni birdaniga ko'rsatadi", () => {
    try {
      validateEnv({ ...valid, REDIS_URL: 'not a url', S3_BUCKET: '  ', PORT: 'abc' });
      expect.unreachable();
    } catch (error) {
      const keys = (error as EnvValidationError).problems.map((problem) => problem.split(':')[0]);
      expect(keys.sort()).toEqual(['PORT', 'REDIS_URL', 'S3_BUCKET']);
    }
  });

  it('AUTH_SECRET: qisqa bo‘lsa yoki productionda namunadagi qiymat bo‘lsa — rad', () => {
    expect(() => validateEnv({ ...valid, AUTH_SECRET: 'qisqa' })).toThrow(/AUTH_SECRET: kamida 32 belgili/);
    expect(() => validateEnv({ ...valid, NODE_ENV: 'production' })).toThrow(/AUTH_SECRET: productionda namunadagi/);
    expect(validateEnv({ ...valid, NODE_ENV: 'production', AUTH_SECRET: 'x'.repeat(48), SITE_URL: 'https://nafis.uz' }).AUTH_SECRET).toHaveLength(48);
  });

  it('SITE_URL: ishlab chiqishda standart; productionda localhost — rad (reklama havolalari shu bilan yasaladi)', () => {
    expect(validateEnv(valid).SITE_URL).toBe('http://localhost:3000');
    const production = { ...valid, NODE_ENV: 'production', AUTH_SECRET: 'x'.repeat(48) };
    expect(() => validateEnv(production)).toThrow(/SITE_URL: productionda saytning haqiqiy manzili kerak/);
    expect(() => validateEnv({ ...production, SITE_URL: 'http://127.0.0.1:3000' })).toThrow(/SITE_URL/);
    expect(() => validateEnv({ ...valid, SITE_URL: 'nafis.uz' })).toThrow(/SITE_URL: URL formatida/);
    expect(validateEnv({ ...production, SITE_URL: 'https://nafis.uz' }).SITE_URL).toBe('https://nafis.uz');
  });

  it('ADMIN_ORIGINS vergul bilan o‘qiladi', () => {
    expect(validateEnv({ ...valid, ADMIN_ORIGINS: 'https://admin.nafis.uz' }).ADMIN_ORIGINS).toEqual(['https://admin.nafis.uz']);
  });
});
