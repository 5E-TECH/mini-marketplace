/**
 * Banner foni va matn rangi — saytdagi qoida bilan bir xil (apps/web/src/lib/color.ts, BannerSlider.tsx):
 * fon och bo'lsa sarlavha to'q (ink), tugma brend rangida oq matn bilan; to'q bo'lsa sarlavha oq, tugma oq fonda
 * banner rangi bilan. Fon berilmasa — brend rangi.
 */

const HEX_COLOR = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;

export const BRAND_COLOR = '#1F3A2E';
const INK = '#16181D';
const WHITE = '#FFFFFF';

/** Oq matn 4.5:1 beradigan eng och fon: (1 + 0.05) / (L + 0.05) = 4.5 → L ≈ 0.183 (sayt bilan bir xil) */
const LIGHT_THRESHOLD = 1.05 / 4.5 - 0.05;

/** WCAG AA: oddiy matn (tugma) 4.5:1, katta matn (sarlavha — 22 px+ qalin) 3:1 */
export const MIN_TEXT_CONTRAST = 4.5;
export const MIN_LARGE_TEXT_CONTRAST = 3;

/** Maketdagi tayyor ranglar (AdminBanners) */
export const BANNER_COLORS = [
  { value: '#1F3A2E', label: 'Toʻq yashil' },
  { value: '#EDE7DF', label: 'Qum rang' },
  { value: '#C73E15', label: 'Terrakota' },
  { value: '#16181D', label: 'Qora' },
] as const;

/** '#RRGGBB' bo'lsa — katta harflarda (API shunday saqlaydi), aks holda null */
export function parseColor(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  return HEX_COLOR.test(trimmed) ? trimmed.toUpperCase() : null;
}

/** WCAG nisbiy yorqinlik (0 — qora, 1 — oq) */
export function relativeLuminance(color: string): number {
  const match = HEX_COLOR.exec(color.trim());
  if (!match) return 0;
  const [r, g, b] = match.slice(1).map((hex) => {
    const channel = parseInt(hex, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [light, dark] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

export interface BannerPalette {
  background: string;
  /** Sarlavha rangi */
  text: string;
  buttonBackground: string;
  buttonText: string;
  light: boolean;
  /** Sarlavha (katta matn) va tugma matni kontrasti */
  titleContrast: number;
  buttonContrast: number;
  /** Ikkalasi ham WCAG AA dan o'tadi */
  sufficient: boolean;
}

export function bannerPalette(backgroundColor: string | null | undefined): BannerPalette {
  const background = parseColor(backgroundColor) ?? BRAND_COLOR;
  const light = relativeLuminance(background) > LIGHT_THRESHOLD;
  const text = light ? INK : WHITE;
  const buttonBackground = light ? BRAND_COLOR : WHITE;
  const buttonText = light ? WHITE : background;
  const titleContrast = contrastRatio(text, background);
  const buttonContrast = contrastRatio(buttonText, buttonBackground);
  return {
    background,
    text,
    buttonBackground,
    buttonText,
    light,
    titleContrast,
    buttonContrast,
    sufficient: titleContrast >= MIN_LARGE_TEXT_CONTRAST && buttonContrast >= MIN_TEXT_CONTRAST,
  };
}

/** «4,6:1» */
export const formatRatio = (ratio: number) => `${(Math.floor(ratio * 10) / 10).toFixed(1).replace('.', ',')}:1`;
