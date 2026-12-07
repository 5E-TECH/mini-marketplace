import type { ComponentType } from 'react';
import { ShieldCheckIcon, TelegramIcon, TruckIcon } from '@/components/icons';
import type { MessageKey, Translate } from '@/i18n/translator';

const ITEMS: {
  icon: ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
  title: MessageKey;
  text: MessageKey;
}[] = [
  { icon: TruckIcon, title: 'home.advantages.deliveryTitle', text: 'home.advantages.deliveryText' },
  { icon: ShieldCheckIcon, title: 'home.advantages.paymentTitle', text: 'home.advantages.paymentText' },
  { icon: TelegramIcon, title: 'home.advantages.telegramTitle', text: 'home.advantages.telegramText' },
];

/**
 * Afzalliklar qatori — har doim bloklardan keyin (admin bloki emas, matni lug'atda).
 * Mobil — bitta panel, qatorlar chiziq bilan ajratilgan; desktop — yonma-yon kartochkalar.
 */
export function Advantages({ t }: { t: Translate }) {
  return (
    <section aria-labelledby="home-advantages" className="mx-4 md:mx-0">
      <h2 id="home-advantages" className="sr-only">
        {t('home.advantages.title')}
      </h2>
      <ul className="rounded-2xl bg-surface px-4 py-1 md:grid md:grid-cols-[repeat(auto-fit,minmax(min(100%,280px),1fr))] md:gap-4 md:rounded-none md:bg-transparent md:p-0">
        {ITEMS.map(({ icon: Icon, title, text }) => (
          <li
            key={title}
            className="flex items-center gap-3 border-b border-line py-3 last:border-b-0 md:gap-3.5 md:rounded-[18px] md:border-0 md:bg-surface md:p-[22px]"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-field bg-white text-brand md:size-12 md:rounded-card">
              <Icon size={22} strokeWidth={1.7} className="md:size-6" />
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="text-sm leading-5 font-semibold md:text-base md:leading-[22px]">{t(title)}</span>
              <span className="text-caption text-muted md:text-sm md:leading-5">{t(text)}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
