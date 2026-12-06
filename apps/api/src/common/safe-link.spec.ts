import { isSafeLink } from './safe-link.js';

describe('Xavfsiz havola', () => {
  it.each(['/promotions', '/catalog/kiyim?sort=new', 'https://t.me/nafis_uz', 'https://nafis.uz/uz/product/kurtka#rasm'])('%s — ruxsat', (link) => {
    expect(isSafeLink(link)).toBe(true);
  });

  it.each([
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    ' javascript:alert(1)',
    'data:text/html;base64,PHNjcmlwdD4=',
    'http://nafis.uz',
    '//evil.example/x',
    '/\\evil.example',
    'https://user:parol@nafis.uz',
    'vbscript:msgbox',
    'promotions',
    '/aksiya\nSet-Cookie: x=1',
    '',
  ])('%j — rad', (link) => {
    expect(isSafeLink(link)).toBe(false);
  });
});
