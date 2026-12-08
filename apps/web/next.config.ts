import type { NextConfig } from 'next';
import { LOCALES } from './src/i18n/config';

/** Rasmlar MinIO/CDN dan keladi: manzil MEDIA_PUBLIC_URL dan olinadi. */
function mediaPattern(): URL | null {
  try {
    return new URL(process.env.MEDIA_PUBLIC_URL ?? 'http://localhost:9100/nafis-media');
  } catch {
    return null;
  }
}

const media = mediaPattern();

/**
 * Mahalliy MinIO (localhost, 10.x, 192.168.x, …) — Next 16 optimizatori bunday manzildan rasm olmaydi
 * (SSRF himoyasi), Docker ichida esa localhost umuman MinIO emas. Shunda rasm brauzerga to'g'ridan-to'g'ri
 * beriladi; serverda (CDN, ochiq domen) — optimizatsiya (AVIF/WebP, o'lchamlar) ishlaydi.
 */
function isPrivateHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '');
  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '::1' ||
    /^(127|10)\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^(minio|host\.docker\.internal)$/.test(host)
  );
}

const nextConfig: NextConfig = {
  // Docker image uchun: kerakli fayllar .next/standalone ga yig'iladi
  output: 'standalone',
  poweredByHeader: false,
  reactStrictMode: true,
  /*
   * Metadata (title, kanonik, hreflang, og:*) har doim `<head>` da (FE-14). Standartda Next uni `generateMetadata`
   * sahifadan kech tugasa `<body>` ga oqim bilan yuboradi — Googlebot ham shunday oladi, `<body>` dagi kanonikni esa
   * Google hisobga olmaydi. Sahifalarda `loading.tsx` yo'q: javob baribir sahifa ma'lumotini kutadi, metadata
   * o'sha so'rovlardan (React `cache`) — kutish deyarli qo'shilmaydi.
   */
  htmlLimitedBots: /.*/,
  // `next dev` repoga AGENTS.md yozmasin
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    // app/global-not-found.tsx: noma'lum manzil uchun to'liq server render qilingan 404 (ildiz layout [locale] da)
    globalNotFound: true,
  },
  async rewrites() {
    return {
      beforeFiles: [],
      /*
       * Fayl va statik yo'llardan (public/, /icon.svg, /healthz) keyin, [locale] dan oldin tekshiriladi.
       * Proxy o'tkazib yuboradigan manzil (/foo.png, /favicon.ico, /api/x) [locale] ga tushsa, ildiz layout
       * notFound() chaqiradi va Next bo'sh xato qobig'ini qaytaradi. Shuning uchun birinchi bo'lagi til
       * bo'lmagan har qanday manzil to'g'ridan-to'g'ri global 404 ga (global-not-found.tsx, status 404) boradi.
       * Istisno: aynan `/sitemap/<fayl>.xml` (FE-14) — dinamik route, afterFiles undan oldin tekshiriladi;
       * `/sitemap/a/b.xml` kabi chuqurroq manzil global 404 ga.
       */
      afterFiles: [
        {
          source: `/:first((?!(?:${LOCALES.join('|')}|_next)(?:/|$)|sitemap/[^/]+\\.xml$)[^/]+)/:rest*`,
          destination: '/_not-found',
        },
      ],
      fallback: [],
    };
  },
  images: {
    unoptimized: media ? isPrivateHost(media.hostname) : false,
    formats: ['image/avif', 'image/webp'],
    remotePatterns: media
      ? [
          {
            protocol: media.protocol.replace(':', '') as 'http' | 'https',
            hostname: media.hostname,
            port: media.port,
            pathname: `${media.pathname.replace(/\/$/, '')}/**`,
          },
        ]
      : [],
  },
};

export default nextConfig;
