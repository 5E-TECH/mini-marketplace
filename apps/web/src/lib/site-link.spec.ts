import { resolveSiteLink } from './site-link';

describe('admin havolasi', () => {
  it('sayt yo‘li — til bilan ochiladi, https — tashqi', () => {
    expect(resolveSiteLink('/promotions?promotion=1')).toEqual({ external: false, path: '/promotions?promotion=1' });
    expect(resolveSiteLink('https://t.me/nafis')).toEqual({ external: true, href: 'https://t.me/nafis' });
    expect(resolveSiteLink('HTTPS://nafis.uz/x')).toEqual({ external: true, href: 'HTTPS://nafis.uz/x' });
  });

  it('boshqasi havola emas: bo‘sh, //, http, javascript:', () => {
    for (const path of [null, undefined, '', '//evil.test', 'http://nafis.uz', 'javascript:alert(1)', 'catalog']) {
      expect(resolveSiteLink(path)).toBeNull();
    }
  });
});
