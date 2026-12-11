import { Link, NavLink } from 'react-router';
import { SIDEBAR, sectionsFor } from '@/app/sections';
import { useAdmin } from '@/auth/session';
import { CountBadge } from '@/components/CountBadge';
import { Logo } from '@/components/Logo';
import { APP_TITLE } from '@/hooks/useDocumentTitle';
import { newOrdersLabel, useNewOrders } from './new-orders';
import { UserCard } from './UserCard';

/** Desktop yon menyusi (maket: AdminSidebar) — rolga qarab bo'limlar, «Buyurtmalar» yonida yangi buyurtmalar soni. */
export function Sidebar() {
  const admin = useAdmin();
  const { count } = useNewOrders();
  return (
    <aside className="adm-sidebar">
      <Link to="/" className="adm-sidebar__logo" aria-label={`${APP_TITLE} — Dashboard`}>
        <Logo onDark />
      </Link>
      <nav aria-label="Admin menyusi" className="adm-nav">
        <ul>
          {sectionsFor(admin.role, SIDEBAR).map(({ key, path, title, icon: Icon }) => (
            <li key={key}>
              <NavLink to={path} end={path === '/'} className="adm-nav__link">
                <Icon />
                <span className="adm-nav__label">{title}</span>
                {key === 'orders' ? <CountBadge count={count} label={newOrdersLabel} /> : null}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <UserCard />
    </aside>
  );
}
