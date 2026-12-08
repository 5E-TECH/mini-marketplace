import { describe, expect, it } from 'vitest';
import { adminTheme, COLORS } from './theme';

describe('adminTheme', () => {
  it('telefon va sensorli ekranda boshqaruv elementlari 44 px, aks holda 40 px', () => {
    expect(adminTheme({ touch: true, reducedMotion: false }).token?.controlHeight).toBe(44);
    expect(adminTheme({ touch: false, reducedMotion: false }).token?.controlHeight).toBe(40);
  });

  it('prefers-reduced-motion — animatsiyalar o‘chadi', () => {
    expect(adminTheme({ touch: false, reducedMotion: true }).token?.motion).toBe(false);
    expect(adminTheme({ touch: false, reducedMotion: false }).token?.motion).toBe(true);
  });

  it('izoh matnlari o‘qiladigan rangda (≥ 4.5:1)', () => {
    expect(adminTheme({ touch: false, reducedMotion: false }).token?.colorTextDescription).toBe(COLORS.muted);
  });
});
