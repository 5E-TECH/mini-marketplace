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
});
