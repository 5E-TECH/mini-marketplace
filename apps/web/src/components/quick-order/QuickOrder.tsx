'use client';

import { useRouter } from 'next/navigation';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useReadChosenQuantity } from '@/components/product/ChosenQuantity';
import { buttonClass } from '@/components/ui/Button';
import { useT } from '@/i18n/provider';
import { trackInitiateCheckout } from '@/lib/meta/checkout';
import { clampQuantity } from '@/lib/product';
import { loadQuickAttempt, quickOrderLimit, type QuickOrderValues } from '@/lib/quick-order/form';
import { QuickOrderForm, type QuickOrderProduct } from './QuickOrderForm';
import { SheetDialog } from './SheetDialog';

interface QuickOrderProps {
  product: QuickOrderProduct;
  /**
   * Buyurtma narxi — API buyurtmada oladigani (`salePrice ?? price`, FE-08 bilan bir xil): aksiya muddati o'tib API
   * chegirmani hali o'chirmagan oraliqda ham server bilan bir xil narx yuboriladi (ikki marta «Narx o'zgardi» yo'q).
   */
  unitPrice: number;
  /** Qoldiq (`availability.maxQuantity`; «buyurtma asosida» — 99) */
  maxQuantity: number;
  /** Do'kon Telegram havolasi (`https://t.me/…`) yoki `null` */
  telegram: string | null;
}

/**
 * «Bir klikda buyurtma» (FE-09, TZ 4): mahsulot sahifasidagi tugma va oyna — savatga o'tmasdan ism, telefon va miqdor
 * bilan buyurtma. Oyna birinchi bosilganda chiziladi (server HTML ida yashirin forma yo'q), keyin yopilsa ham holati
 * saqlanadi: yozilgan ism va telefon, yuborilayotgan buyurtma (oyna yopilsa ham tugaydi, qayta ochilganda tasdiq).
 *
 * - Oyna sahifadagi «Miqdor» bilan ochiladi (mobilda u ikkala tugma ustida turadi): «+» ni ikki marta bosib 3 tanlagan
 *   mijoz oynada ham 3 ni va jamini ko'radi. Oynada miqdorni o'zgartirib yopib-ochsa — oynadagisi qoladi (sahifadagi
 *   miqdor o'shandan beri o'zgarmagan bo'lsa).
 * - Meta `InitiateCheckout` — oyna ochilganda, urinish uchun bir marta (yopib-ochilsa ham); Purchase — tasdiqda.
 * - Buyurtma qabul qilingach oyna yopilsa — keyingi ochilishda yangi forma (ism va telefon qoladi).
 * - Oyna ochiq paytda mahsulot holati o'zgargan bo'lsa (tugadi, qoldiq kamaydi) — oyna yopilgach sahifa serverdan
 *   yangilanadi. Ochiq paytda yangilanmaydi: «Tugagan» holatda bu tugma (va oyna) sahifadan yo'qoladi — xabar ko'rinmay
 *   qolardi.
 */
export function QuickOrder({ product, unitPrice, maxQuantity, telegram }: QuickOrderProps) {
  const t = useT();
  const router = useRouter();
  const titleId = useId();
  const readPageQuantity = useReadChosenQuantity();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<QuickOrderValues>({ name: '', phone: '' });
  /** Oynadagi miqdor */
  const [chosen, setChosen] = useState(1);
  /** Oyna oxirgi ochilgandagi sahifa miqdori: o'zgargan bo'lsa — oyna shu bilan ochiladi */
  const pageQuantity = useRef<number | null>(null);
  /**
   * Server aytgan narx (409 PRICE_CHANGED): sahifa oyna yopilgachgina yangilanadi — shu paytgacha oyna shu narx bilan
   * ishlaydi (aks holda tasdiqlangan yangi narx eski sahifa narxi bilan solishtirilib, savol teskari chiqardi).
   * Sahifa yangilanib `unitPrice` o'zgarsa — e'tiborga olinmaydi.
   */
  const [serverPrice, setServerPrice] = useState<{ base: number; price: number } | null>(null);
  const price = serverPrice?.base === unitPrice ? serverPrice.price : unitPrice;
  /** Mijoz ko'rgan (tasdiqlagan) narx: oyna ochilgandagi narx, «Yangi narx bilan» bosilsa — yangisi */
  const [agreedPrice, setAgreedPrice] = useState(price);
  /** Buyurtmadan keyin yopilsa — forma qaytadan (yangi miqdor, holat) */
  const [formKey, setFormKey] = useState(0);
  const finished = useRef(false);
  const refreshOnClose = useRef(false);

  const show = () => {
    const page = readPageQuantity();
    const quantity = page === pageQuantity.current ? chosen : page;
    pageQuantity.current = page;
    setChosen(quantity);
    setAgreedPrice(price);
    setMounted(true);
    setOpen(true);
    // Oyna yopiq paytda qabul qilingan buyurtmaning tasdig'ini ko'rish uchun ochildi — yangi urinish emas
    if (finished.current) return;
    const items = clampQuantity(quantity, quickOrderLimit(maxQuantity));
    trackInitiateCheckout(`quick-order:${product.id}:${loadQuickAttempt(product.id).id}`, {
      contentIds: [product.id],
      value: price * items,
      numItems: items,
    });
  };

  /*
   * Mahsulot tugadi: oyna yopilgach sahifa yangilanadi va bu tugma (oyna bilan birga) sahifadan yo'qoladi — fokus
   * `<body>` ga tushib qolmasin, shu blokdagi birinchi ishlaydigan tugma yoki havolaga («Telegramda so'rash») o'tadi.
   * `useLayoutEffect` tozalashi tugma DOM dan olinishidan oldin ishlaydi.
   */
  useLayoutEffect(() => {
    const trigger = triggerRef.current;
    return () => {
      const block = trigger?.parentElement;
      const active = document.activeElement;
      // Fokus tugmada yoki uning oynasida (oyna — tugmadan keyingi element)
      const ours = active === trigger || (active !== null && !!trigger?.nextElementSibling?.contains(active));
      if (!trigger || !block || !ours) return;
      window.requestAnimationFrame(() => {
        if (!block.isConnected || (document.activeElement !== document.body && document.activeElement !== null)) return;
        block.querySelector<HTMLElement>('a[href], button:not([disabled])')?.focus();
      });
    };
  }, []);

  const onClose = () => {
    setOpen(false);
    if (finished.current) {
      finished.current = false;
      setFormKey((key) => key + 1);
      // Keyingi buyurtma — yana sahifadagi miqdor bilan
      pageQuantity.current = null;
    }
    if (refreshOnClose.current) {
      refreshOnClose.current = false;
      router.refresh();
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        onClick={show}
        className={buttonClass({ variant: 'outline', block: true }, 'md:h-[54px]')}
      >
        {t('quickOrder.open')}
      </button>
      <SheetDialog
        open={open}
        onClose={onClose}
        labelledBy={titleId}
        returnFocus={triggerRef}
        historyKey="nafisQuickOrder"
      >
        {mounted && (
          <QuickOrderForm
            key={formKey}
            titleId={titleId}
            product={product}
            unitPrice={price}
            agreedPrice={agreedPrice}
            onAgreePrice={setAgreedPrice}
            onServerPrice={(next) => setServerPrice({ base: unitPrice, price: next })}
            limit={quickOrderLimit(maxQuantity)}
            chosen={chosen}
            onChosen={setChosen}
            telegram={telegram}
            values={values}
            onValues={setValues}
            onDone={() => {
              finished.current = true;
            }}
            onStale={() => {
              refreshOnClose.current = true;
            }}
          />
        )}
      </SheetDialog>
    </>
  );
}
