import { useLayoutEffect, useRef, type RefObject } from 'react';
import { Outlet, useLocation } from 'react-router';
import { useIsMobile } from '@/hooks/useMediaQuery';
import { BottomNav } from './BottomNav';
import { ConnectionBanner } from './ConnectionBanner';
import { MobileHeader } from './MobileHeader';
import { NewOrdersProvider } from './new-orders';
import { SessionLost } from './SessionLost';
import { Sidebar } from './Sidebar';
import { SystemAlerts } from './SystemAlerts';

/**
 * Boshqa sahifaga o'tilganda fokus asosiy qismga ko'chadi: ekran o'quvchi yangi sahifadan boshlaydi,
 * «Yana» dagi bosilgan havola yo'qolganda fokus `<body>` ga tushib qolmaydi.
 * Sahifa o'zi fokus qo'ygan bo'lsa (masalan forma maydoniga), unga tegilmaydi.
 * Layout effekt: fokus yangi sahifa chizilgan commit ichida ko'chadi (bir lahza `<body>` da qolmaydi).
 */
function useFocusMainOnNavigate(main: RefObject<HTMLElement | null>) {
  const { pathname } = useLocation();
  const previous = useRef(pathname);
  useLayoutEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    const element = main.current;
    if (element && !element.contains(document.activeElement)) element.focus({ preventScroll: true });
  }, [pathname, main]);
}

/**
 * Admin panel qobig'i: desktopda yon menyu, telefonda (≤ 899 px) tepada qora qator va pastki menyu.
 * Bo'lim sahifalari `<Outlet />` ga tushadi; 404, «Ruxsat yoʻq» va xatolar ham shu yerda — menyu bilan.
 * Tepada: aloqa uzilgani, sessiya tugagani va tizim ogohlantirishlari (Telegram, Meta) — har bo'limda, ikkala rolga.
 */
export function AdminLayout() {
  const mobile = useIsMobile();
  const mainRef = useRef<HTMLElement>(null);
  useFocusMainOnNavigate(mainRef);
  return (
    <NewOrdersProvider>
      <a
        className="adm-skip"
        href="#main"
        onClick={(event) => {
          // `#main` tarixga yozilmasin: «Orqaga» o'shanda ham saqlanmagan forma himoyasidan o'tadi
          event.preventDefault();
          mainRef.current?.focus();
        }}
      >
        Asosiy qismga oʻtish
      </a>
      <div className={mobile ? 'adm-shell adm-shell--mobile' : 'adm-shell'}>
        {mobile ? null : <Sidebar />}
        <div className="adm-body">
          {mobile ? <MobileHeader /> : null}
          <main id="main" ref={mainRef} className="adm-main" tabIndex={-1}>
            <ConnectionBanner />
            <SessionLost />
            <SystemAlerts />
            <Outlet />
          </main>
          {mobile ? <BottomNav /> : null}
        </div>
      </div>
    </NewOrdersProvider>
  );
}
