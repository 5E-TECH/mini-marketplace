/** Admin tanlaydigan rang formati: '#RRGGBB' (API katta harflarda beradi) */
const HEX_COLOR = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;

/**
 * Shu yorqinlikdan oshsa fon «och»: matn to'q (ink), tugma brend rangida oq matn bilan; aks holda matn oq,
 * tugma oq fonda banner rangi bilan. Chegara — oq matn banner rangida WCAG 4.5:1 ni beradigan eng och fon:
 * (1 + 0.05) / (L + 0.05) = 4.5 → L ≈ 0.183. Undan ochroq fonda sarlavha ink (katta matn, ≥ 3.9:1),
 * tugma brend/oq (12.3:1). API istalgan '#RRGGBB' ni qabul qiladi — masalan, #2E8B57 da oq tugma 4.25:1 bo'lardi.
 */
const LIGHT_THRESHOLD = 1.05 / 4.5 - 0.05;

/** '#RRGGBB' bo'lsa — o'zi, aks holda null (noto'g'ri qiymat CSS ga tushmaydi). */
export function parseColor(value: string | null | undefined): string | null {
  return value && HEX_COLOR.test(value.trim()) ? value.trim() : null;
}

/** WCAG nisbiy yorqinlik (0 — qora, 1 — oq); format noto'g'ri bo'lsa — null. */
export function relativeLuminance(value: string): number | null {
  const match = HEX_COLOR.exec(value.trim());
  if (!match) return null;
  const [r, g, b] = match.slice(1).map((hex) => {
    const channel = parseInt(hex, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Fon ochmi (ustidagi matn to'q bo'lishi kerakmi). Rang yo'q yoki noto'g'ri — standart brend (to'q) foni.
 * Masalan: «Qum rang» — och, «Toʻq yashil», «Terrakota», «Qora» — to'q.
 */
export function isLightColor(value: string | null | undefined): boolean {
  const luminance = value ? relativeLuminance(value) : null;
  return luminance !== null && luminance > LIGHT_THRESHOLD;
}
