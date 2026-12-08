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

  it('sensorli ekranda matn maydonlari 16 px — iOS fokusda sahifani kattalashtirmaydi', () => {
    const touch = adminTheme({ touch: true, reducedMotion: false }).components;
    expect(touch?.Input?.inputFontSize).toBe(16);
    expect(touch?.InputNumber?.inputFontSize).toBe(16);
    expect(touch?.DatePicker?.inputFontSize).toBe(16);
    expect(touch?.Select?.fontSize).toBe(16);
    // Select chekinishi global 22 px qatordan hisoblanadi: 16 px matn qatori ham 22 px — Input bilan bir xil 44 px
    expect(16 * (touch?.Select?.lineHeight ?? 0)).toBe(22);
    expect(touch?.Mentions?.fontSize).toBe(16);

    const desktop = adminTheme({ touch: false, reducedMotion: false }).components;
    expect(desktop?.Input).toBeUndefined();
    expect(desktop?.Select).toBeUndefined();
  });
});
