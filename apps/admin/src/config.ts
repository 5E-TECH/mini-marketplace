const withoutTrailingSlash = (value: string) => value.replace(/\/+$/, '');

/** Muhit sozlamalari (build paytida `VITE_*` dan olinadi, .env.example ga qarang). */
export const config = {
  apiUrl: withoutTrailingSlash(import.meta.env.VITE_API_URL || 'http://localhost:4000'),
  siteUrl: withoutTrailingSlash(import.meta.env.VITE_SITE_URL || 'http://localhost:3000'),
} as const;
