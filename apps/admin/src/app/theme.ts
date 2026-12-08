import type { ThemeConfig } from 'antd';

/** Maket ranglari (docs/design/Admin*.dc.html). CSS'dagi `--adm-*` o'zgaruvchilari bilan bir xil. */
export const COLORS = {
  ink: '#16181D',
  muted: '#5B6070',
  subtle: '#9298A3',
  primary: '#1F3A2E',
  danger: '#C73E15',
  success: '#1A6942',
  border: '#DAD7CF',
  borderSoft: '#E4E2DC',
  background: '#F6F5F2',
} as const;

export const FONT_FAMILY = "'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

export interface AdminThemeOptions {
  /** Telefon yoki sensorli ekran: boshqaruv elementlari 44 px (bosish uchun yetarli nishon) */
  touch: boolean;
  /** `prefers-reduced-motion` — Ant Design animatsiyalari o'chadi */
  reducedMotion: boolean;
}

/**
 * Sensorli ekranda matn kiritiladigan maydonlar 16 px: iOS Safari 16 px dan kichik maydonga fokus
 * tushganda sahifani kattalashtiradi (tepadagi qator va pastki menyu joyidan siljiydi).
 */
const TOUCH_INPUT_FONT_SIZE = 16;
/** Ant Design'ning 14 px matn uchun qator balandligi (`fontHeight`) */
const TOUCH_SELECT_LINE = 22;

function touchInputs(): ThemeConfig['components'] {
  const input = { inputFontSize: TOUCH_INPUT_FONT_SIZE };
  return {
    Input: input,
    InputNumber: input,
    DatePicker: input,
    // Select maydoni AutoComplete, Cascader va TreeSelect'da ham shu. Uning ichki chekinishi global qator
    // balandligidan (14 px × 1.5714 ≈ 22 px) hisoblanadi: 16 px matn ham 22 px qatorda bo'lmasa, Select Input va
    // tugmadan 3 px baland chiqadi
    Select: { fontSize: TOUCH_INPUT_FONT_SIZE, lineHeight: TOUCH_SELECT_LINE / TOUCH_INPUT_FONT_SIZE },
    Mentions: { fontSize: TOUCH_INPUT_FONT_SIZE },
  };
}

/** Ant Design mavzusi (maket ranglari). */
export function adminTheme({ touch, reducedMotion }: AdminThemeOptions): ThemeConfig {
  return {
    token: {
      colorPrimary: COLORS.primary,
      colorLink: COLORS.primary,
      colorError: COLORS.danger,
      colorSuccess: COLORS.success,
      colorText: COLORS.ink,
      colorTextSecondary: COLORS.muted,
      colorTextTertiary: COLORS.subtle,
      // Izoh matnlari (Result, forma yordami) o'qiladigan bo'lsin: #9298A3 fonda 2.7:1, #5B6070 — 5.8:1
      colorTextDescription: COLORS.muted,
      colorBorder: COLORS.border,
      colorBorderSecondary: COLORS.borderSoft,
      colorBgLayout: COLORS.background,
      fontFamily: FONT_FAMILY,
      fontSize: 14,
      borderRadius: 10,
      borderRadiusLG: 16,
      controlHeight: touch ? 44 : 40,
      controlHeightLG: 48,
      motion: !reducedMotion,
    },
    components: {
      Button: { fontWeight: 600 },
      ...(touch ? touchInputs() : {}),
    },
  };
}
