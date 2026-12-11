'use client';

import Link from 'next/link';
import { useId, useState } from 'react';
import { showToast } from '@/components/feedback/toast';
import { BagIcon, MinusIcon, PlusIcon } from '@/components/icons';
import { useShareChosenQuantity } from '@/components/product/ChosenQuantity';
import { Button } from '@/components/ui/Button';
import { localePath } from '@/i18n/config';
import { useLocale, useT } from '@/i18n/provider';
import type { Availability } from '@/lib/api/types';
import { addToCart, CART_MAX_ITEMS, getCart, useCart, type CartSnapshot } from '@/lib/cart/store';
import { trackMetaEvent } from '@/lib/meta/track';
import { addableQuantity, clampQuantity } from '@/lib/product';

interface AddToCartProps {
  productId: number;
  name: string;
  /** Hozirgi narx (chegirma amalda bo'lsa — chegirmali): savatdagi «mijoz ko'rgan narx» va AddToCart qiymati */
  unitPrice: number;
  availability: Pick<Availability, 'canOrder' | 'maxQuantity'>;
  /** «Savatga qo'shish» yoki «Buyurtma berish» (buyurtma asosida) */
  label: string;
  /** Savat sahifasi uchun ko'rinish: slug, rasm, chegirmasiz narx (FE-10) */
  snapshot?: Omit<CartSnapshot, 'name'>;
}

const stepButton =
  'flex h-11 w-11 items-center justify-center text-ink disabled:cursor-not-allowed disabled:text-placeholder-ink md:h-[52px] md:w-12';

/**
 * Miqdor va «Savatga qo'shish». Miqdor qoldiqdan (savatda turgani hisobga olinadi) oshmaydi: qoldiq 1 bo'lsa
 * «+» faol emas. Bosilganda: savatga qo'shiladi (sarlavhadagi son darhol o'zgaradi), pastda «Savatga qo'shildi» va
 * «Savatga oʻtish» (umumiy navbat `showToast`, 4 soniya; qayta bosilsa — o'sha bildirishnoma yangilanadi) va Meta
 * `AddToCart` (Pixel + server, bitta eventId) yuboriladi. Tugmalar bloki `data-toast-avoid` — bildirishnoma uni
 * yopmaydi (ekran pastida bo'lsa ustiga chiqadi).
 * Savatga tushmasa — xato bildirishnomasi (SiteStates: tugma bosilguncha turadi), hodisa yuborilmaydi:
 * savatda 50 xil mahsulot bo'lsa — «Savat to'la» va savatga havola; brauzer xotirasiga yozib bo'lmasa (maxfiy
 * rejim, sayt ma'lumotlari bloklangan) — Telegram yoki telefon orqali buyurtma berish taklifi.
 */
export function AddToCart({ productId, name, unitPrice, availability, label, snapshot }: AddToCartProps) {
  const t = useT();
  const locale = useLocale();
  const labelId = useId();
  const cart = useCart();
  const inCart = cart.find((item) => item.productId === productId)?.quantity ?? 0;
  const limit = addableQuantity(availability, inCart);
  const [chosen, setChosen] = useState(1);
  const quantity = clampQuantity(chosen, limit);
  // «Bir klikda buyurtma» oynasi shu miqdor bilan ochiladi (miqdor ikkala tugma ustida turadi)
  useShareChosenQuantity(quantity);
  const add = () => {
    if (quantity > limit) return;
    // `addToCart` savat to'la bo'lsa yoki yozib bo'lmasa jim qaytadi — natija savatning o'zidan o'qiladi
    const countInCart = () => getCart().find((item) => item.productId === productId)?.quantity ?? 0;
    const before = countInCart();
    const full = before === 0 && getCart().length >= CART_MAX_ITEMS;
    addToCart(productId, quantity, unitPrice, { ...snapshot, name });
    const added = countInCart() - before;
    const goToCart = { label: t('toast.goToCart'), href: localePath(locale, '/cart') };
    // Bitta mahsulot — bitta bildirishnoma: qayta bosilsa o'sha joyida yangilanadi (ustma-ust qatorlar yo'q)
    const id = `cart:${productId}`;
    if (added > 0) {
      trackMetaEvent('AddToCart', { contentIds: [productId], value: unitPrice * added, numItems: added });
      setChosen(1);
      // Muvaffaqiyat xabari 4 soniyada o'zi yopiladi, xato xabari — «Yopish» bosilguncha
      showToast({ id, title: t('toast.addedToCart'), description: name, action: goToCart });
    } else {
      showToast({
        id,
        kind: 'error',
        icon: 'alert',
        title: full ? t('product.cartFull') : t('product.notAdded'),
        action: full ? goToCart : undefined,
      });
    }
  };

  return (
    <>
      <div data-toast-avoid className="flex flex-col gap-2.5 md:flex-row md:flex-wrap md:gap-3">
        <div className="mb-1 flex items-center justify-between gap-3 md:mb-0">
          <span id={labelId} className="text-sm font-semibold md:sr-only">
            {t('product.quantity')}
          </span>
          <div
            role="group"
            aria-labelledby={labelId}
            className="flex items-center rounded-field border border-field md:rounded-btn"
          >
            <button
              type="button"
              aria-label={t('product.decrease')}
              disabled={quantity <= 1}
              onClick={() => setChosen(quantity - 1)}
              className={stepButton}
            >
              <MinusIcon size={18} />
            </button>
            <span
              aria-live="polite"
              className="min-w-8 text-center text-[15px] font-semibold tabular-nums md:text-base"
            >
              {quantity}
            </span>
            <button
              type="button"
              aria-label={t('product.increase')}
              disabled={quantity >= limit}
              onClick={() => setChosen(quantity + 1)}
              className={stepButton}
            >
              <PlusIcon size={18} />
            </button>
          </div>
        </div>
        <Button
          block
          disabled={limit === 0}
          onClick={add}
          icon={<BagIcon size={20} strokeWidth={1.8} />}
          className="md:h-[54px] md:w-auto md:flex-[1_1_200px]"
        >
          {label}
        </Button>
      </div>
      {limit === 0 && inCart > 0 && (
        <p className="text-caption text-muted">
          <Link href={localePath(locale, '/cart')} className="font-semibold">
            {t('product.allInCart', { count: inCart })}
          </Link>
        </p>
      )}
    </>
  );
}
