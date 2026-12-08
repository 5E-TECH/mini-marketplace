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

/** Ant Design mavzusi. Telefonda boshqaruv elementlari 44 px (bosish uchun yetarli nishon). */
export function adminTheme(mobile: boolean): ThemeConfig {
  return {
    token: {
      colorPrimary: COLORS.primary,
      colorLink: COLORS.primary,
      colorError: COLORS.danger,
      colorSuccess: COLORS.success,
      colorText: COLORS.ink,
      colorTextSecondary: COLORS.muted,
      colorTextTertiary: COLORS.subtle,
      colorBorder: COLORS.border,
      colorBorderSecondary: COLORS.borderSoft,
      colorBgLayout: COLORS.background,
      fontFamily: FONT_FAMILY,
      fontSize: 14,
      borderRadius: 10,
      borderRadiusLG: 16,
      controlHeight: mobile ? 44 : 40,
      controlHeightLG: 48,
    },
    components: {
      Button: { fontWeight: 600 },
    },
  };
}
