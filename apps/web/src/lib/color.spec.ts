import { isLightColor, parseColor, relativeLuminance } from './color';

describe('banner foni rangi', () => {
  it('admin ranglari: «Qum rang» — och (matn to‘q), qolganlari — to‘q (matn oq)', () => {
    expect(isLightColor('#1F3A2E')).toBe(false); // Toʻq yashil (brend)
    expect(isLightColor('#16181D')).toBe(false); // Qora
    expect(isLightColor('#C73E15')).toBe(false); // Terrakota
    expect(isLightColor('#EDE7DF')).toBe(true); // Qum rang
    expect(isLightColor('#ffffff')).toBe(true);
    expect(isLightColor('#F4F3EF')).toBe(true);
  });

  it('o‘rta tusli rang: oq matn 4.5:1 dan past bo‘lsa — och fon (matn to‘q, tugma brend rangida)', () => {
    expect(isLightColor('#2E8B57')).toBe(true); // L ≈ 0.197: oq bilan 4.25:1 bo'lardi
    expect(isLightColor('#7A7A7A')).toBe(true); // L ≈ 0.195: oq bilan 4.29:1
    expect(isLightColor('#767676')).toBe(false); // L ≈ 0.181: oq bilan 4.54:1 — yetarli
    const contrastWithWhite = (hex: string) => 1.05 / ((relativeLuminance(hex) ?? 0) + 0.05);
    for (const hex of ['#2E8B57', '#7A7A7A', '#767676', '#C73E15', '#1F3A2E']) {
      if (!isLightColor(hex)) expect(contrastWithWhite(hex)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('nisbiy yorqinlik (WCAG): oq — 1, qora — 0', () => {
    expect(relativeLuminance('#FFFFFF')).toBeCloseTo(1, 5);
    expect(relativeLuminance('#000000')).toBe(0);
    expect(relativeLuminance('#1F3A2E')).toBeCloseTo(0.0351, 3);
    expect(relativeLuminance('qizil')).toBeNull();
  });

  it("rang yo'q yoki noto'g'ri — standart brend (to'q) fon, CSS ga tushmaydi", () => {
    expect(isLightColor(null)).toBe(false);
    expect(isLightColor(undefined)).toBe(false);
    expect(isLightColor('')).toBe(false);
    expect(isLightColor('white')).toBe(false);
    expect(parseColor('#1F3A2E')).toBe('#1F3A2E');
    expect(parseColor(' #ede7df ')).toBe('#ede7df');
    for (const bad of [null, '', 'red', '#FFF', '#1F3A2E80', 'url(x)', '#1F3A2E; color: red']) {
      expect(parseColor(bad)).toBeNull();
    }
  });
});
