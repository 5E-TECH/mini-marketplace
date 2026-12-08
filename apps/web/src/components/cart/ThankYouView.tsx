import { CheckIcon, TelegramIcon } from '@/components/icons';
import { ContactLink } from '@/components/layout/ContactLink';
import { FloatingContactGuard } from '@/components/product/FloatingContactGuard';
import { ButtonLink, buttonClass } from '@/components/ui/Button';
import { localePath, type Locale, type Translate } from '@/i18n';
import type { ThankYou } from '@/lib/api/orders';
import { telegramUrl } from '@/lib/contacts';
import { formatPrice } from '@/lib/format';
import { PurchaseTracker } from '@/components/meta/PurchaseTracker';

interface ThankYouViewProps {
  order: ThankYou;
  /** Rahmat sahifasi manzilidagi `?delivery=` (API javobida usul yo'q) */
  delivery: 'courier' | 'pickup' | null;
  telegram: string | null;
  locale: Locale;
  t: Translate;
}

const STEPS = [
  ['thankYou.step1Title', 'thankYou.step1Text'],
  ['thankYou.step2Title', 'thankYou.step2Text'],
  ['thankYou.step3Title', 'thankYou.step3Text'],
] as const;

/**
 * «Buyurtmangiz qabul qilindi» (Cart / DesktopCart, `done`): raqam, qisqa xulosa (soni · jami · usul), keyingi
 * qadamlar, «Xaridni davom ettirish» va Telegram. Ism, telefon va manzil ko'rsatilmaydi (API ham qaytarmaydi).
 */
export function ThankYouView({ order, delivery, telegram, locale, t }: ThankYouViewProps) {
  const count = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const summary = [
    t('thankYou.summary', { count, total: formatPrice(order.total, locale) }),
    delivery ? t(delivery === 'pickup' ? 'thankYou.pickup' : 'thankYou.courier') : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const telegramHref = telegramUrl(telegram);
  // Telegram tugmasi shu yerda bo'lsa, suzuvchi Telegram tugmasi yashiriladi: 390 px da u «Telegramda yozish»
  // ustiga tushadi. Telegram yo'q bo'lsa suzuvchi tugma (qo'ng'iroq) qoladi — sahifadagi yagona aloqa
  const actions = (
    <div className="flex w-full flex-col gap-3 sm:flex-row sm:flex-wrap sm:justify-center">
      <ButtonLink href={localePath(locale)} block className="sm:w-auto sm:px-7">
        {t('thankYou.continue')}
      </ButtonLink>
      {telegramHref && (
        <ContactLink href={telegramHref} className={buttonClass({ variant: 'outline', block: true }, 'sm:w-auto')}>
          <TelegramIcon size={18} />
          {t('contact.writeTelegram')}
        </ContactLink>
      )}
    </div>
  );

  return (
    <section className="mx-auto flex w-full max-w-[640px] flex-col items-center gap-3.5 px-6 pt-16 text-center md:px-0 md:pt-14">
      <PurchaseTracker purchase={order.purchase} orderNumber={order.number} />
      <span className="flex size-[88px] items-center justify-center rounded-full bg-ok-soft text-ok md:size-24">
        <CheckIcon size={44} strokeWidth={2.2} />
      </span>
      <h1 className="mt-2 font-display text-2xl leading-[30px] font-extrabold md:text-[32px] md:leading-10">
        {t('thankYou.title')}
      </h1>
      <p className="text-[15px] font-semibold md:text-[17px]">{t('thankYou.number', { number: order.number })}</p>
      <p className="text-[15px] leading-[23px] text-muted">{summary}</p>
      <p className="text-[15px] leading-[23px] text-ink-2">{t('thankYou.text')}</p>

      <h2 className="sr-only">{t('thankYou.steps')}</h2>
      <ol className="mt-3 flex w-full flex-col gap-[18px] rounded-[20px] bg-surface p-5 text-left md:p-6">
        {STEPS.map(([title, text], index) => (
          <li key={title} className="flex items-start gap-3.5">
            <span
              aria-hidden="true"
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-bold text-white"
            >
              {index + 1}
            </span>
            <span className="flex flex-col gap-0.5">
              <span className="text-base leading-[22px] font-semibold">{t(title)}</span>
              <span className="text-sm leading-[21px] text-muted">{t(text)}</span>
            </span>
          </li>
        ))}
      </ol>

      <div className="mt-3 w-full">
        {telegramHref ? <FloatingContactGuard>{actions}</FloatingContactGuard> : actions}
      </div>
    </section>
  );
}
