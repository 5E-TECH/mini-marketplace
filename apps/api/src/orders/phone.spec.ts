import { maskPhone, normalizeUzPhone } from './phone.js';

describe('telefon raqami', () => {
  it.each([
    ['901234567', '+998901234567'],
    ['+998 90 123-45-67', '+998901234567'],
    ['998901234567', '+998901234567'],
    ['(90) 123 45 67', '+998901234567'],
    ['8 90 123 45 67', '+998901234567'],
  ])('%s → %s', (input, expected) => {
    expect(normalizeUzPhone(input)).toBe(expected);
  });

  it.each(['12345', '90123456a', '+7 999 123 45 67', '9012345678901', '', 'abc'])('%s → null', (input) => {
    expect(normalizeUzPhone(input)).toBeNull();
  });

  it('logda yashirilgan ko‘rinish', () => {
    expect(maskPhone('+998901234567')).toBe('+998 90 *** ** 67');
  });
});
