import type { ReactNode } from 'react';
import { ClockIcon, InstagramIcon, PhoneIcon, TelegramIcon } from '@/components/icons';
import { ContactLink } from '@/components/layout/ContactLink';
import type { Translate } from '@/i18n/translator';
import type { ShopInfo } from '@/lib/api/types';
import { cn } from '@/lib/cn';
import { formatPhone, instagramUrl, telegramUrl, telHref } from '@/lib/contacts';

interface CardProps {
  icon: ReactNode;
  label: string;
  value: string;
  /** Pastdagi «Qo'ng'iroq qilish» kabi matn (karta havola bo'lsa) */
  action?: string;
  note?: string;
}

/** Karta ichi: mobilda bir qator (ikonka chapda), desktopda ustun (DesktopContact) */
function CardBody({ icon, label, value, action, note }: CardProps) {
  return (
    <>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-btn-sm bg-white text-brand md:mb-1">
        {icon}
      </span>
      <span className="flex min-w-0 flex-col gap-0.5 md:gap-1.5">
        <span className="text-caption text-muted">{label}</span>
        <span className="text-base leading-[22px] font-semibold break-words text-ink">{value}</span>
        {action && (
          <span className="text-sm leading-5 font-semibold text-brand underline underline-offset-[3px]">{action}</span>
        )}
        {note && <span className="text-caption text-muted">{note}</span>}
      </span>
    </>
  );
}

const card =
  'flex h-full items-center gap-3.5 rounded-[16px] bg-surface p-4 text-ink no-underline md:flex-col md:items-start md:gap-0 md:p-[18px]';
const linkCard = cn(card, 'hover:bg-line-soft hover:text-ink');

/**
 * «Aloqa» sahifasidagi kontakt kartalari: telefon, Telegram, Instagram, ish vaqti — admin sozlamalaridan.
 * Butun karta bosiladi (bosish maydoni ≥ 44 px). Telefon va Telegram — `ContactLink` (Meta Contact hodisasi).
 * Kiritilmagan yoki noto'g'ri qiymat kartasi chiqmaydi.
 */
export function ContactCards({ t, shop }: { t: Translate; shop: ShopInfo }) {
  const phone = telHref(shop.phone);
  const telegram = telegramUrl(shop.telegram);
  const instagram = instagramUrl(shop.instagram);
  const items: { key: string; node: ReactNode }[] = [];

  if (phone) {
    items.push({
      key: 'phone',
      node: (
        <ContactLink href={phone} className={linkCard}>
          <CardBody
            icon={<PhoneIcon size={20} strokeWidth={1.8} />}
            label={t('staticPage.phone')}
            value={formatPhone(shop.phone)}
            action={t('staticPage.callAction')}
          />
        </ContactLink>
      ),
    });
  }
  if (telegram) {
    items.push({
      key: 'telegram',
      node: (
        <ContactLink href={telegram} className={linkCard}>
          <CardBody
            icon={<TelegramIcon size={20} strokeWidth={1.8} />}
            label={t('staticPage.telegram')}
            value={`@${telegram.replace('https://t.me/', '')}`}
            action={t('staticPage.telegramAction')}
          />
          <span className="sr-only">({t('staticPage.newTab')})</span>
        </ContactLink>
      ),
    });
  }
  if (instagram) {
    const name = instagram.replace('https://www.instagram.com/', '').replace(/\/$/, '');
    items.push({
      key: 'instagram',
      node: (
        <a href={instagram} target="_blank" rel="noopener noreferrer" className={linkCard}>
          <CardBody
            icon={<InstagramIcon size={20} strokeWidth={1.8} />}
            label={t('staticPage.instagram')}
            value={`@${name}`}
            action={t('staticPage.instagramAction')}
          />
          <span className="sr-only">({t('staticPage.newTab')})</span>
        </a>
      ),
    });
  }
  if (shop.workingHours) {
    items.push({
      key: 'hours',
      node: (
        <div className={card}>
          <CardBody
            icon={<ClockIcon size={20} strokeWidth={1.8} />}
            label={t('staticPage.hours')}
            value={shop.workingHours}
          />
        </div>
      ),
    });
  }
  if (!items.length) return null;

  return (
    <ul
      aria-label={t('staticPage.contacts')}
      className="grid flex-[1_1_360px] grid-cols-1 gap-3 sm:auto-rows-fr sm:grid-cols-2 md:grid-cols-[repeat(auto-fit,minmax(170px,1fr))]"
    >
      {items.map((item) => (
        <li key={item.key} className="min-w-0">
          {item.node}
        </li>
      ))}
    </ul>
  );
}
