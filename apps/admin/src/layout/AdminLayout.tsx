import { Outlet } from 'react-router';
import { useIsMobile } from '@/hooks/useMediaQuery';
import { BottomNav } from './BottomNav';
import { ConnectionBanner } from './ConnectionBanner';
import { MobileHeader } from './MobileHeader';
import { NewOrdersProvider } from './new-orders';
import { SessionLost } from './SessionLost';
import { Sidebar } from './Sidebar';

/**
 * Admin panel qobig'i: desktopda yon menyu, telefonda (≤ 899 px) tepada qora qator va pastki menyu.
 * Bo'lim sahifalari `<Outlet />` ga tushadi; 404, «Ruxsat yoʻq» va xatolar ham shu yerda — menyu bilan.
 */
export function AdminLayout() {
  const mobile = useIsMobile();
  return (
    <NewOrdersProvider>
      <a className="adm-skip" href="#main">
        Asosiy qismga oʻtish
      </a>
      <div className={mobile ? 'adm-shell adm-shell--mobile' : 'adm-shell'}>
        {mobile ? null : <Sidebar />}
        <div className="adm-body">
          {mobile ? <MobileHeader /> : null}
          <main id="main" className="adm-main" tabIndex={-1}>
            <ConnectionBanner />
            <SessionLost />
            <Outlet />
          </main>
          {mobile ? <BottomNav /> : null}
        </div>
      </div>
    </NewOrdersProvider>
  );
}
