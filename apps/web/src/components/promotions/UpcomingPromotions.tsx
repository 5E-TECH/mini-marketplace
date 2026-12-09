import { CalendarIcon, TelegramIcon } from '@/components/icons';
import { ContactLink } from '@/components/layout/ContactLink';
import type { Translate } from '@/i18n/translator';
import type { PromotionsList } from '@/lib/api/types';
import { promotionStarts } from '@/lib/promotions/format';

interface UpcomingPromotionsProps {
  promotions: PromotionsList['upcoming'];
  /** Do'kon Telegram kanali (`t.me/...`); yo'q bo'lsa — obuna qatori chiqmaydi */
  telegram: string | null;
  t: Translate;
  now: number;
}

/**
 * «Tez orada» (TC4): rejalashtirilgan aksiyalar — chegirmasi, nomi va boshlanish sanasi («20-dekabrdan
 * boshlanadi», Toshkent vaqti). Aksiya boshlanganda sahifa yangilanadi (`RefreshOnExpiry`) va u faollar
 * qatoriga o'tadi. Pastida — Telegram kanaliga obuna (DesktopPromo): do'kon Telegram'i — bosilganda Meta `Contact`.
 */
export function UpcomingPromotions({ promotions, telegram, t, now }: UpcomingPromotionsProps) {
  if (!promotions.length) return null;
  return (
    <section
      aria-labelledby="promo-upcoming"
      className="mx-4 mt-8 rounded-2xl border-[1.5px] border-dashed border-field p-4 md:mx-0 md:mt-12 md:rounded-[20px] md:px-7 md:py-6"
    >
      <h2 id="promo-upcoming" className="text-xs leading-4 font-bold tracking-[0.08em] text-muted uppercase">
        {t('promotions.upcoming')}
      </h2>
      {/* Desktop: belgilar bir ustunda (eng kengiga teng), nomlar bir chiziqda */}
      <ul className="mt-3 flex flex-col divide-y divide-dashed divide-field md:grid md:grid-cols-[auto_minmax(0,1fr)] md:gap-x-7">
        {promotions.map((promotion) => (
          <li
            key={promotion.id}
            className="flex items-center gap-3.5 py-3 first:pt-0 last:pb-0 md:col-span-2 md:grid md:grid-cols-subgrid md:gap-x-7 md:py-4"
          >
            <span
              aria-hidden="true"
              className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-surface text-muted md:hidden"
            >
              <CalendarIcon size={22} />
            </span>
            <span className="hidden min-w-[88px] font-display text-[40px] leading-11 font-extrabold tracking-[-0.02em] whitespace-nowrap text-promo-upcoming md:block">
              {promotion.badge}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5 md:gap-1">
              <h3 className="text-[15px] leading-[21px] font-semibold [overflow-wrap:anywhere] md:font-display md:text-xl md:leading-7 md:font-bold">
                {promotion.name}
                <span className="ml-1.5 whitespace-nowrap text-sale md:hidden">{promotion.badge}</span>
              </h3>
              {promotion.description && (
                <p className="text-sm leading-5 text-ink-2 md:leading-[21px]">{promotion.description}</p>
              )}
              <p className="text-[13px] leading-[18px] text-muted md:text-sm md:leading-5">
                {promotionStarts(promotion.startsAt, t, now)}
              </p>
            </div>
          </li>
        ))}
      </ul>
      {telegram && (
        <div className="mt-4 flex flex-col gap-3 border-t border-dashed border-field pt-4 md:flex-row md:items-center md:justify-between md:gap-7">
          <p className="text-sm leading-[21px] text-muted">{t('promotions.telegramText')}</p>
          <ContactLink
            href={telegram}
            className="flex h-[46px] shrink-0 items-center justify-center gap-2 rounded-btn-sm border-[1.5px] border-brand bg-white px-[18px] text-[15px] font-semibold text-brand no-underline hover:bg-surface hover:text-brand"
          >
            <TelegramIcon size={18} />
            {t('promotions.telegram')}
          </ContactLink>
        </div>
      )}
    </section>
  );
}
