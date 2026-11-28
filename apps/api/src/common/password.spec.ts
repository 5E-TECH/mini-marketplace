import { hashPassword, verifyPassword } from './password.js';

describe('parol hash (Argon2id)', () => {
  it('ochiq parol saqlanmaydi, PHC formatida argon2id', async () => {
    const hash = await hashPassword('Nafis-2026!');
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/);
    expect(hash).not.toContain('Nafis-2026!');
  });

  it('bir xil parol har safar boshqa hash beradi (tuz)', async () => {
    expect(await hashPassword('parol')).not.toBe(await hashPassword('parol'));
  });

  it('to‘g‘ri parol → true, noto‘g‘ri → false', async () => {
    const hash = await hashPassword('Nafis-2026!');
    expect(await verifyPassword('Nafis-2026!', hash)).toBe(true);
    expect(await verifyPassword('nafis-2026!', hash)).toBe(false);
    expect(await verifyPassword('', hash)).toBe(false);
  });

  it('buzilgan hash → false, xato otilmaydi', async () => {
    expect(await verifyPassword('x', 'not-a-hash')).toBe(false);
    expect(await verifyPassword('x', '$2b$10$abcdefghijklmnopqrstuv')).toBe(false);
  });

  it('1000 belgili parol osilib qolmaydi', async () => {
    const long = 'a'.repeat(1000);
    const started = Date.now();
    const hash = await hashPassword(long);
    expect(await verifyPassword(long, hash)).toBe(true);
    expect(Date.now() - started).toBeLessThan(2_000);
  });
});
