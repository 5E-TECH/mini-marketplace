import { isSafeLink, SAFE_LINK_MESSAGE } from './safe-link.js';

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

  it('xato xabaridagi misol havola — yangi brend nomi bilan (admin xabari bilan bir xil matn), o‘zi ham ruxsat', () => {
    expect(SAFE_LINK_MESSAGE).toBe('Havola https:// yoki / bilan boshlanishi kerak (masalan, /promotions yoki https://t.me/tarvuz_market)');
    expect(isSafeLink('https://t.me/tarvuz_market')).toBe(true);
  });
});
