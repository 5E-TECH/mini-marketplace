'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { BagIcon, CloseIcon, MinusIcon, PlusIcon } from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { Toast } from '@/components/ui/Notice';
import { localePath } from '@/i18n/config';
import { useLocale, useT } from '@/i18n/provider';
import type { Availability } from '@/lib/api/types';
import { addToCart, CART_MAX_ITEMS, getCart, useCart, type CartSnapshot } from '@/lib/cart/store';
import { cn } from '@/lib/cn';
import { trackMetaEvent } from '@/lib/meta/track';
import { addableQuantity, clampQuantity } from '@/lib/product';

/** Bildirishnoma shuncha vaqtdan keyin o'zi yopiladi (SiteStates: 4 soniya) */
export const TOAST_MS = 4000;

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
 * «+» faol emas. Bosilganda: savatga qo'shiladi (sarlavhadagi son darhol o'zgaradi), pastda «Savatga qo'shildi»
 * bildirishnomasi chiqadi (4 soniya) va Meta `AddToCart` (Pixel + server, bitta eventId) yuboriladi.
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
  /** `key` — har bosishda yangi bildirishnoma (0 — yopiq); `kind` — qo'shildi, savat to'la yoki yozib bo'lmadi */
  const [toast, setToast] = useState<{ key: number; kind: 'added' | 'full' | 'failed' }>({ key: 0, kind: 'added' });
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const closeToast = () => setToast((prev) => ({ ...prev, key: 0 }));

  const add = () => {
    if (quantity > limit) return;
    // `addToCart` savat to'la bo'lsa yoki yozib bo'lmasa jim qaytadi — natija savatning o'zidan o'qiladi
    const countInCart = () => getCart().find((item) => item.productId === productId)?.quantity ?? 0;
    const before = countInCart();
    const full = before === 0 && getCart().length >= CART_MAX_ITEMS;
    addToCart(productId, quantity, unitPrice, { ...snapshot, name });
    const added = countInCart() - before;
    window.clearTimeout(timer.current);
    if (added > 0) {
      trackMetaEvent('AddToCart', { contentIds: [productId], value: unitPrice * added, numItems: added });
      setChosen(1);
      setToast((prev) => ({ key: prev.key + 1, kind: 'added' }));
      // Muvaffaqiyat xabari 4 soniyada o'zi yopiladi, xato xabari — tugma bosilguncha
      timer.current = window.setTimeout(closeToast, TOAST_MS);
    } else {
      setToast((prev) => ({ key: prev.key + 1, kind: full ? 'full' : 'failed' }));
    }
  };

  const cartLink = (
    <Link
      href={localePath(locale, '/cart')}
      className="hit-area flex h-9 items-center rounded-[10px] bg-white px-3 text-[13px] font-semibold whitespace-nowrap text-ink no-underline hover:text-ink"
    >
      {t('toast.goToCart')}
    </Link>
  );

  return (
    <>
      <div className="flex flex-col gap-2.5 md:flex-row md:flex-wrap md:gap-3">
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

      <div
        className={cn(
          'fixed inset-x-4 bottom-[calc(16px+env(safe-area-inset-bottom))] z-40 md:right-8 md:bottom-8 md:left-auto md:w-[400px]',
          !toast.key && 'pointer-events-none',
        )}
      >
        {toast.key > 0 &&
          (toast.kind === 'added' ? (
            <Toast key={toast.key} title={t('toast.addedToCart')} description={name} action={cartLink} />
          ) : (
            <Toast
              key={toast.key}
              kind="error"
              icon="alert"
              title={toast.kind === 'full' ? t('product.cartFull') : t('product.notAdded')}
              action={
                <>
                  {toast.kind === 'full' && cartLink}
                  <button
                    type="button"
                    aria-label={t('common.close')}
                    onClick={closeToast}
                    className="hit-area -mr-1 flex size-9 shrink-0 items-center justify-center rounded-[10px] text-sale-ink hover:bg-sale-line"
                  >
                    <CloseIcon size={18} />
                  </button>
                </>
              }
            />
          ))}
      </div>
    </>
  );
}
