import { Link } from 'react-router';
import { CountBadge } from '@/components/CountBadge';
import { BellIcon } from '@/components/icons';
import { Logo } from '@/components/Logo';
import { newOrdersLabel, useNewOrders } from './new-orders';

/** Telefonda tepadagi qora qator (maket: AdminMobile*) — qo'ng'iroqcha yangi buyurtmalarga olib boradi. */
export function MobileHeader() {
  const { count } = useNewOrders();
  const label = count ? `Yangi buyurtmalar: ${count} ta` : 'Yangi buyurtmalar';
  return (
    <header className="adm-mheader">
      <Link to="/" className="adm-mheader__logo" aria-label="Nafis admin — Dashboard">
        <Logo />
      </Link>
      <Link to="/orders?status=NEW" className="adm-bell" aria-label={label}>
        <BellIcon size={22} />
        <CountBadge count={count} label={newOrdersLabel} />
      </Link>
    </header>
  );
}
