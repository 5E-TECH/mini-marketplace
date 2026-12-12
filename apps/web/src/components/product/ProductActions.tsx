import type { ReactNode } from 'react';
import { PhoneIcon, TelegramIcon } from '@/components/icons';
import { ContactLink } from '@/components/layout/ContactLink';
import { buttonClass } from '@/components/ui/Button';
import { getT } from '@/i18n';
import type { Locale } from '@/i18n/config';
import type { ProductDetail, ShopInfo } from '@/lib/api/types';
import { cartThumbnail } from '@/lib/cart/thumbnail';
import { cn } from '@/lib/cn';
import { telegramUrl, telHref } from '@/lib/contacts';
import { productUrl, telegramMessageHref } from '@/lib/product';
import { AddToCart } from './AddToCart';
import { ChosenQuantityProvider } from './ChosenQuantity';

interface ProductActionsProps {
  /** `price` va `image` — savat sahifasidagi ko'rinish uchun (FE-10), bo'lmasa savat ularni serverdan oladi */
  product: Pick<ProductDetail, 'id' | 'slug' | 'name' | 'availability'> &
    Partial<Pick<ProductDetail, 'price' | 'image'>>;
  /** Hozirgi narx (chegirma amalda bo'lsa — chegirmali) */
  unitPrice: number;
  shop: Pick<ShopInfo, 'telegram' | 'phone'>;
  locale: Locale;
  /**
   * Kengaytirish joylari (bo'sh bo'lsa hech narsa chizilmaydi — o'lik tugma yo'q):
   * `quickOrder` — FE-09 «Bir klikda buyurtma» tugmasi («Savatga» ostida, sotuvda bo'lsa);
   * `share` — FE-09 «Ulashish» (aloqa tugmalari ostida).
   */
  quickOrder?: ReactNode;
  share?: ReactNode;
}

// Tor ekranda ruscha «Написать в Telegram» kesilmaydi — ikki qatorga o'tadi
const contactClass =
  'flex min-h-12 min-w-0 items-center justify-center gap-2 rounded-btn-sm bg-surface px-2 py-1 text-center text-sm leading-[18px] font-semibold text-ink no-underline transition-colors duration-150 hover:bg-line-soft hover:text-ink';

/**
 * Xarid tugmalari mavjudlik holatiga qarab (SiteStates «Mavjudlik holatlari»):
 * - Bor / Kam qoldi — miqdor, «Savatga qo'shish», «Telegramda yozish» va «Qo'ng'iroq qilish»;
 * - Buyurtma asosida — miqdor, «Buyurtma berish» va izoh (muddatni menejer tasdiqlaydi);
 * - Tugagan — «Hozircha sotuvda yo'q» (faol emas) va «Telegramda so'rash».
 * Telegram xabarida mahsulot nomi va havolasi tayyor turadi. Telefon va Telegram havolalari serverda chiziladi —
 * JS yuklanmasa ham ishlaydi.
 */
export function ProductActions({ product, unitPrice, shop, locale, quickOrder, share }: ProductActionsProps) {
  const t = getT(locale);
  const { availability } = product;
  const url = productUrl(locale, product.slug);
  const telegram = telegramUrl(shop.telegram);
  const phone = telHref(shop.phone);
  const message = (key: 'product.telegramMessage' | 'product.telegramAskMessage') =>
    telegram ? telegramMessageHref(telegram, t(key, { name: product.name, url })) : null;

  if (!availability.canOrder) {
    const ask = message('product.telegramAskMessage');
    return (
      <div className="flex flex-col gap-2.5">
        <button type="button" disabled className={buttonClass({ block: true })}>
          {t('product.notOnSale')}
        </button>
        {ask && (
          <ContactLink href={ask} className={buttonClass({ variant: 'outline', block: true })}>
            <TelegramIcon size={18} />
            {t('product.askTelegram')}
          </ContactLink>
        )}
        {!ask && phone && (
          <ContactLink href={phone} className={buttonClass({ variant: 'outline', block: true })}>
            <PhoneIcon size={18} />
            {t('product.call')}
          </ContactLink>
        )}
        {share}
      </div>
    );
  }

  const write = message('product.telegramMessage');
  const madeToOrder = availability.code === 'MADE_TO_ORDER';
  return (
    // «Miqdor» blokda bitta: «Bir klikda buyurtma» oynasi ham shu miqdor bilan ochiladi
    <ChosenQuantityProvider>
      <div className="flex flex-col gap-2.5 md:gap-3">
        <AddToCart
          productId={product.id}
          name={product.name}
          unitPrice={unitPrice}
          availability={availability}
          label={madeToOrder ? t('product.orderMadeToOrder') : t('product.addToCart')}
          snapshot={{ slug: product.slug, image: cartThumbnail(product.image), basePrice: product.price }}
        />
        {madeToOrder && (
          <p className="text-xs leading-[17px] text-muted md:text-caption">{t('availability.madeToOrderHint')}</p>
        )}
        {quickOrder}
        {(write || phone) && (
          <div className={cn('grid gap-2.5', write && phone && 'grid-cols-2')}>
            {write && (
              <ContactLink href={write} className={contactClass}>
                <TelegramIcon size={18} className="shrink-0" />
                <span>{t('contact.writeTelegram')}</span>
              </ContactLink>
            )}
            {phone && (
              <ContactLink href={phone} className={contactClass}>
                <PhoneIcon size={18} className="shrink-0" />
                <span>{t('product.call')}</span>
              </ContactLink>
            )}
          </div>
        )}
        {share}
      </div>
    </ChosenQuantityProvider>
  );
}
