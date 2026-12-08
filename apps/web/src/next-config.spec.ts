import { getPathMatch } from 'next/dist/shared/lib/router/utils/path-match';
import nextConfig from '../next.config';

async function notFoundRewrite() {
  const rewrites = await nextConfig.rewrites?.();
  if (!rewrites || Array.isArray(rewrites)) throw new Error('rewrites {afterFiles} shaklida kutilgan');
  const rule = rewrites.afterFiles?.[0];
  if (!rule) throw new Error("afterFiles bo'sh");
  return {
    match: getPathMatch(rule.source, { removeUnnamedParams: true, strict: true }),
    destination: rule.destination,
  };
}

describe('next.config: tilsiz manzil → global 404', () => {
  it("birinchi bo'lagi til bo'lmagan manzil /_not-found ga yuboriladi", async () => {
    const { match, destination } = await notFoundRewrite();
    expect(destination).toBe('/_not-found');
    for (const path of ['/foo.png', '/favicon.ico', '/api/x', '/feeds/meta.xml', '/uzx/a.png', '/russian']) {
      expect(match(path), path).toBeTruthy();
    }
  });

  it("til bilan boshlangan sahifalar va Next ichki yo'llari tegilmaydi", async () => {
    const { match } = await notFoundRewrite();
    for (const path of ['/uz', '/ru', '/uz/ui-kit', '/ru/catalog/kiyim', '/uz/a.png', '/_next/static/chunks/a.js']) {
      expect(match(path), path).toBe(false);
    }
  });

  it('FE-14: sitemap fayllari (/sitemap/<fayl>.xml) dinamik route ga yetadi; /sitemapx — 404', async () => {
    const { match } = await notFoundRewrite();
    for (const path of ['/sitemap/pages.xml', '/sitemap/products-12.xml']) expect(match(path), path).toBe(false);
    // /sitemap.xml va /robots.txt — statik route (afterFiles dan oldin), boshqa nomlar global 404 ga
    for (const path of ['/sitemapx/a.xml', '/sitemaps/a.xml', '/sitemap/a/b.xml', '/sitemap/pages', '/sitemap'])
      expect(match(path), path).toBeTruthy();
  });
});

describe('next.config: metadata <head> da (FE-14)', () => {
  it('har qanday User-Agent (brauzer, Googlebot, Telegram) — metadata oqim bilan <body> ga emas, <head> ga', () => {
    const bots = nextConfig.htmlLimitedBots;
    expect(bots).toBeInstanceOf(RegExp);
    for (const ua of [
      'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36',
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      'TelegramBot (like TwitterBot)',
    ]) {
      expect(bots?.test(ua), ua).toBe(true);
    }
  });
});
