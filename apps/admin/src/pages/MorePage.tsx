import { Button } from 'antd';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { fetchActivePromotionsCount } from '@/api/promotions';
import { MORE_MENU, sectionsFor } from '@/app/sections';
import { ROLE_HINT, ROLE_LABEL } from '@/auth/roles';
import { useAdmin } from '@/auth/session';
import { ChevronRightIcon, InfoIcon, LogoutIcon } from '@/components/icons';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { initialOf } from '@/layout/UserCard';
import { useLogout } from '@/layout/useLogout';

/** Faol aksiyalar soni («2 faol»); yuklanmasa ko'rsatilmaydi */
function useActivePromotions(enabled: boolean): number | null {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    fetchActivePromotionsCount(controller.signal).then(setCount, () => setCount(null));
    return () => controller.abort();
  }, [enabled]);
  return count;
}

/** Telefonda «Yana» (maket: AdminMobileMore): kirgan admin, qolgan bo'limlar (rolga qarab), «Chiqish». */
export function MorePage() {
  useDocumentTitle('Yana');
  const admin = useAdmin();
  const { logout, pending } = useLogout();
  const items = sectionsFor(admin.role, MORE_MENU);
  const activePromotions = useActivePromotions(items.some((item) => item.key === 'promotions'));
  const name = admin.fullName || admin.login;

  return (
    <div className="adm-more">
      <h1 className="adm-page-title">Yana</h1>

      <div className="adm-more__profile">
        <span className="adm-avatar adm-avatar--lg" aria-hidden="true">
          {initialOf(name)}
        </span>
        <span className="adm-more__who">
          <span className="adm-more__name">{name}</span>
          <span className="adm-more__hint">{ROLE_HINT[admin.role]}</span>
        </span>
        <span className="adm-pill">{ROLE_LABEL[admin.role]}</span>
      </div>

      <nav aria-label="Boshqa boʻlimlar">
        <ul className="adm-more__list">
          {items.map(({ key, path, title, icon: Icon }) => (
            <li key={key}>
              <Link to={path} className="adm-more__link">
                <Icon size={20} className="adm-more__icon" />
                <span className="adm-more__label">{title}</span>
                {key === 'promotions' && activePromotions ? (
                  <span className="adm-pill adm-pill--success">{activePromotions} faol</span>
                ) : null}
                <ChevronRightIcon className="adm-more__chevron" />
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <p className="adm-more__note">
        <InfoIcon size={16} />
        <span>
          Bu boʻlimlar ham telefon ekraniga moslashgan. Kunlik ishlar (buyurtma, qoldiq, narx) uchun pastdagi tablar
          qulayroq.
        </span>
      </p>

      <Button
        className="adm-more__logout"
        size="large"
        block
        icon={<LogoutIcon />}
        loading={pending}
        onClick={() => void logout()}
      >
        Chiqish
      </Button>
    </div>
  );
}
