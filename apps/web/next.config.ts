import type { NextConfig } from 'next';

/** Rasmlar MinIO/CDN dan keladi: manzil MEDIA_PUBLIC_URL dan olinadi. */
function mediaPattern(): URL | null {
  try {
    return new URL(process.env.MEDIA_PUBLIC_URL ?? 'http://localhost:9100/nafis-media');
  } catch {
    return null;
  }
}

const media = mediaPattern();

const nextConfig: NextConfig = {
  // Docker image uchun: kerakli fayllar .next/standalone ga yig'iladi
  output: 'standalone',
  poweredByHeader: false,
  reactStrictMode: true,
  // `next dev` repoga AGENTS.md yozmasin
  agentRules: false,
  experimental: { agentUpgrade: false },
  images: {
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
