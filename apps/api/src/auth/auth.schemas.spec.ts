import { loginSchema, newPassword } from './auth.schemas.js';

const messages = (value: string) => {
  const result = newPassword.safeParse(value);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
};

describe('yangi parol talablari', () => {
  it.each([
    ['Abc12345', []],
    ['Parol-2026', []],
    ['oʻzbekcha1', []],
    ['Abc1234', ["Kamida 8 belgi bo'lishi kerak"]],
    ['Faqatharflar', ["Kamida bitta raqam bo'lishi kerak"]],
    ['12345678', ["Kamida bitta harf bo'lishi kerak"]],
    ['a1'.repeat(65), ["Ko'pi bilan 128 belgi"]],
  ])('%s → %o', (value, expected) => {
    expect(messages(value)).toEqual(expected);
  });
});

describe('kirish formasi', () => {
  it('login kichik harfga o‘tadi, remember standart false', () => {
    expect(loginSchema.parse({ login: '  Admin ', password: 'x' })).toEqual({ login: 'admin', password: 'x', remember: false });
  });

  it('ortiqcha maydon → rad', () => {
    expect(loginSchema.safeParse({ login: 'a', password: 'b', role: 'ADMIN' }).success).toBe(false);
  });
});
