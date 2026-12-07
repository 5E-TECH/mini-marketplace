import { Inter, Manrope } from 'next/font/google';

/*
 * Shriftlar build paytida yuklab olinadi va saytning o'zidan beriladi (Google'ga so'rov ketmaydi).
 * display: swap — shrift kechiksa ham matn darhol ko'rinadi; fallback o'lchami moslanadi, sakrash kam.
 */
export const inter = Inter({
  subsets: ['latin', 'cyrillic'],
  variable: '--font-inter',
  display: 'swap',
});

export const manrope = Manrope({
  subsets: ['latin', 'cyrillic'],
  weight: ['600', '700', '800'],
  variable: '--font-manrope',
  display: 'swap',
});
