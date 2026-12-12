import './auth.css';
import { ConfigProvider, type ThemeConfig } from 'antd';
import { useMemo, type ReactNode } from 'react';
import { BRAND_NAME, Logo } from '@/components/Logo';
import { TOUCH_QUERY, useIsMobile, useMediaQuery } from '@/hooks/useMediaQuery';

/**
 * Maketdagi o'lchamlar: maydon 48 px / 12 px burchak, asosiy tugma 52 px / 14 px, yorliq 14 px qalin.
 * Maydon matni maketda 15 px, telefonda 16 px: undan kichigida iOS Safari maydonga bosilganda sahifani kattalashtiradi.
 */
const authTheme = (touch: boolean): ThemeConfig => ({
  // «Parol yangilandi» xabari: Ant Design to'q yashil asosdan xira kulrang fon chiqaradi — maketdagi och yashil
  token: { colorSuccessBg: '#e6f2eb', colorSuccessBorder: '#b5d6c2' },
  components: {
    Input: { borderRadiusLG: 12, fontSizeLG: touch ? 16 : 15, paddingInlineLG: 14 },
    Button: { controlHeightLG: 52, borderRadiusLG: 14, fontSizeLG: 16, primaryShadow: 'none' },
    Form: { itemMarginBottom: 18, verticalLabelPadding: '0 0 6px' },
  },
});

/** Pastki «© 2026 Tarvuz market» (sahifa ochilgan yil) */
const YEAR = new Date().getFullYear();

interface AuthLayoutProps {
  /** Yashil paneldagi katta matn */
  tagline: string;
  lead: string;
  children: ReactNode;
}

/**
 * Kirish va parolni tiklash sahifalari (maket: AdminLogin, AdminReset): chapda yashil panel, o'ngda forma.
 * Telefonda (< 900 px) yashil panel tepada ixcham — forma birinchi ekranda, klaviatura tugmani yopmaydi.
 * Sahifa o'z formasini `.adm-auth__panel` ichida beradi (400 px).
 */
export function AuthLayout({ tagline, lead, children }: AuthLayoutProps) {
  const mobile = useIsMobile();
  const coarse = useMediaQuery(TOUCH_QUERY);
  const touch = mobile || coarse;
  const theme = useMemo(() => authTheme(touch), [touch]);
  return (
    <ConfigProvider theme={theme}>
      <div className="adm-auth">
        <header className="adm-auth__brand">
          <Logo onDark size="lg" />
          <div className="adm-auth__pitch">
            <p className="adm-auth__tagline">{tagline}</p>
            <p className="adm-auth__lead">{lead}</p>
          </div>
          <span className="adm-auth__copy">
            © {YEAR} {BRAND_NAME}
          </span>
        </header>
        <main className="adm-auth__main">{children}</main>
      </div>
    </ConfigProvider>
  );
}
