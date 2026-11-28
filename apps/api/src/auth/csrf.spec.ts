import { isTrustedRequestOrigin, resolveAdminOrigins } from './csrf.js';

function req(method: string, headers: Record<string, string>, host = 'api.nafis.uz', protocol = 'https') {
  const lower = Object.fromEntries(Object.entries({ host, ...headers }).map(([key, value]) => [key.toLowerCase(), value]));
  return { method, protocol, get: (name: string) => lower[name.toLowerCase()] };
}

const admin = ['https://admin.nafis.uz'];

describe('CSRF: so‘rov manzili', () => {
  it('admin panel va API‘ning o‘zidan → ruxsat', () => {
    expect(isTrustedRequestOrigin(req('POST', { origin: 'https://admin.nafis.uz' }), admin)).toBe(true);
    expect(isTrustedRequestOrigin(req('POST', { origin: 'https://api.nafis.uz' }), admin)).toBe(true);
  });

  it('begona sayt (Origin yoki Referer) → rad', () => {
    expect(isTrustedRequestOrigin(req('POST', { origin: 'https://evil.example' }), admin)).toBe(false);
    expect(isTrustedRequestOrigin(req('DELETE', { referer: 'https://evil.example/x' }), admin)).toBe(false);
    // Sayt ham begona: admin cookie'si bilan o'zgartirish faqat admin paneldan
    expect(isTrustedRequestOrigin(req('POST', { origin: 'https://nafis.uz' }), admin)).toBe(false);
    expect(isTrustedRequestOrigin(req('POST', { origin: 'null' }), admin)).toBe(false);
  });

  it('o‘qish so‘rovlari va brauzer bo‘lmagan mijoz (Origin/Referer yo‘q) → ruxsat', () => {
    expect(isTrustedRequestOrigin(req('GET', { origin: 'https://evil.example' }), admin)).toBe(true);
    expect(isTrustedRequestOrigin(req('POST', {}), admin)).toBe(true);
  });

  it('ADMIN_ORIGINS bo‘sh: ishlab chiqishda Vite manzili, productionda hech narsa', () => {
    expect(resolveAdminOrigins({ NODE_ENV: 'development', ADMIN_ORIGINS: [] })).toEqual(['http://localhost:5173']);
    expect(resolveAdminOrigins({ NODE_ENV: 'production', ADMIN_ORIGINS: [] })).toEqual([]);
    expect(resolveAdminOrigins({ NODE_ENV: 'production', ADMIN_ORIGINS: admin })).toEqual(admin);
  });
});
