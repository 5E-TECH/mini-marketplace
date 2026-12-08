import { Link, matchPath, NavLink, useLocation } from 'react-router';
import { MOBILE_TABS, MORE_MENU, SECTIONS } from '@/app/sections';
import { CountBadge } from '@/components/CountBadge';
import { MoreIcon } from '@/components/icons';
import { newOrdersLabel, useNewOrders } from './new-orders';

export const MORE_PATH = '/more';

/**
 * Telefonda pastki menyu (maket: AdminMobileMore): Dashboard, Buyurtmalar, Mahsulotlar, Yana.
 * «Yana» qolgan bo'limlardan birida turganda ham ajralib turadi.
 */
export function BottomNav() {
  const { count } = useNewOrders();
  const { pathname } = useLocation();
  const inMore =
    pathname === MORE_PATH || MORE_MENU.some((key) => matchPath({ path: SECTIONS[key].path, end: false }, pathname));
  return (
    <nav aria-label="Admin menyusi" className="adm-tabbar">
      {MOBILE_TABS.map((key) => {
        const { path, title, icon: Icon } = SECTIONS[key];
        return (
          // Telefonda «Buyurtmalar» — «Yangi» tabida (maket AdminMobile; menyudagi qo'ng'iroqcha ham shu manzil)
          <NavLink
            key={key}
            to={key === 'orders' ? '/orders?status=NEW' : path}
            end={path === '/'}
            className="adm-tabbar__link"
          >
            <Icon size={22} />
            <span>{title}</span>
            {key === 'orders' ? <CountBadge count={count} label={newOrdersLabel} /> : null}
          </NavLink>
        );
      })}
      <Link
        to={MORE_PATH}
        className={inMore ? 'adm-tabbar__link active' : 'adm-tabbar__link'}
        aria-current={inMore ? 'page' : undefined}
      >
        <MoreIcon size={22} />
        <span>Yana</span>
      </Link>
    </nav>
  );
}
