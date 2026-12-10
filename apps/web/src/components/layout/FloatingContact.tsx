import { PhoneIcon, TelegramIcon } from '@/components/icons';
import type { Translate } from '@/i18n/translator';
import type { ShopInfo } from '@/lib/api/types';
import { telegramUrl, telHref } from '@/lib/contacts';
import { ContactLink } from './ContactLink';

/**
 * Suzuvchi «Telegramda yozish» tugmasi (faqat mobil). Telegram kiritilmagan bo'lsa — qo'ng'iroq,
 * ikkalasi ham bo'lmasa — chiqmaydi.
 *
 * Pastki chiziq (iPhone safe area) ustida turadi. Pastida qotib turadigan tugmalar paneli bor sahifa
 * («Savatga», «Buyurtma berish») `--floating-offset` ni panel balandligiga tenglaydi (FloatingOffset) —
 * tugma panel ustiga ko'tariladi va uni yopib qo'ymaydi.
 * Fokusda: oq halqa + brend rangidagi chiziq — oq sahifada ham, to'q footer ustida ham ko'rinadi.
 */
export function FloatingContact({ shop, t }: { shop: ShopInfo; t: Translate }) {
  const telegram = telegramUrl(shop.telegram);
  const phone = telegram ? null : telHref(shop.phone);
  const href = telegram ?? phone;
  if (!href) return null;

  return (
    <ContactLink
      href={href}
      data-toast-avoid
      aria-label={telegram ? t('contact.writeTelegram') : t('contact.call')}
      className="fixed right-4 bottom-[calc(24px+env(safe-area-inset-bottom)+var(--floating-offset,0px))] z-20 flex size-14 items-center justify-center rounded-full bg-brand text-white no-underline shadow-float transition-[bottom,background-color] duration-150 hover:bg-ink hover:text-white focus-visible:ring-2 focus-visible:ring-white md:hidden print:hidden"
    >
      {telegram ? <TelegramIcon size={24} /> : <PhoneIcon size={24} />}
    </ContactLink>
  );
}
