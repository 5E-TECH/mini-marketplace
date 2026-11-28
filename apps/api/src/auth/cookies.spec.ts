import { readCookie } from './cookies.js';

describe('readCookie', () => {
  it('kerakli cookie‘ni topadi, qolganlariga tegmaydi', () => {
    const req = { headers: { cookie: 'theme=dark; nafis_admin=abc%2Bdef; other=1' } };
    expect(readCookie(req, 'nafis_admin')).toBe('abc+def');
    expect(readCookie(req, 'theme')).toBe('dark');
    expect(readCookie(req, 'yoq')).toBeUndefined();
  });

  it('cookie yo‘q yoki buzilgan → xato otmaydi', () => {
    expect(readCookie({ headers: {} }, 'nafis_admin')).toBeUndefined();
    expect(readCookie({ headers: { cookie: 'nafis_admin=%E0%A4%A' } }, 'nafis_admin')).toBe('%E0%A4%A');
    expect(readCookie({ headers: { cookie: 'bad; nafis_admin_x=1' } }, 'nafis_admin')).toBeUndefined();
  });
});
