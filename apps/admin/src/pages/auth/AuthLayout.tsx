import './auth.css';
import { ConfigProvider, type ThemeConfig } from 'antd';
import type { ReactNode } from 'react';
import { Logo } from '@/components/Logo';

/** Maketdagi o'lchamlar: maydon 48 px / 12 px burchak, asosiy tugma 52 px / 14 px, yorliq 14 px qalin */
const AUTH_THEME: ThemeConfig = {
  // «Parol yangilandi» xabari: Ant Design to'q yashil asosdan xira kulrang fon chiqaradi — maketdagi och yashil
  token: { colorSuccessBg: '#e6f2eb', colorSuccessBorder: '#b5d6c2' },
  components: {
    Input: { borderRadiusLG: 12, fontSizeLG: 15, paddingInlineLG: 14 },
    Button: { controlHeightLG: 52, borderRadiusLG: 14, fontSizeLG: 16, primaryShadow: 'none' },
    Form: { itemMarginBottom: 18, verticalLabelPadding: '0 0 6px' },
  },
};

/** Pastki «© 2026 Nafis» (sahifa ochilgan yil) */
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
  return (
    <ConfigProvider theme={AUTH_THEME}>
      <div className="adm-auth">
        <header className="adm-auth__brand">
          <Logo tone="light" size="lg" />
          <div className="adm-auth__pitch">
            <p className="adm-auth__tagline">{tagline}</p>
            <p className="adm-auth__lead">{lead}</p>
          </div>
          <span className="adm-auth__copy">© {YEAR} Nafis</span>
        </header>
        <main className="adm-auth__main">{children}</main>
      </div>
    </ConfigProvider>
  );
}
