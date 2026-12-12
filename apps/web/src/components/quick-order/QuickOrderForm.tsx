'use client';

import Link from 'next/link';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type Dispatch,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from 'react';
import { CheckIcon, CloseIcon, InfoIcon, MinusIcon, PlusIcon, TelegramIcon } from '@/components/icons';
import { ContactLink } from '@/components/layout/ContactLink';
import { PurchaseTracker } from '@/components/meta/PurchaseTracker';
import { Button, buttonClass } from '@/components/ui/Button';
import { FormAlert } from '@/components/ui/Notice';
import { PhoneField } from '@/components/ui/PhoneField';
import { TextField } from '@/components/ui/TextField';
import { localePath } from '@/i18n/config';
import { useLocale, useT } from '@/i18n/provider';
import { readAttribution } from '@/lib/analytics/attribution';
import { createOrder, orderFailure, type OrderReceipt, type ThankYou } from '@/lib/api/orders';
import { formatNumber, formatPrice } from '@/lib/format';
import { purchaseVisitor } from '@/lib/meta/checkout';
import { mapServerFieldErrors, NAME_MAX, validateOrderForm, type OrderFieldErrors } from '@/lib/order-page/form';
import { clampQuantity, productUrl, telegramMessageHref } from '@/lib/product';
import {
  buildQuickOrderBody,
  clearQuickAttempt,
  OFFER_PATH,
  quickOrderFieldId,
  quickOrderIdempotencyKey,
  type QuickOrderField,
  type QuickOrderValues,
} from '@/lib/quick-order/form';
import type { QuickOrderProductData } from '@/lib/quick-order/product';
import { SheetHeader, useSheetClose } from './SheetDialog';

export type QuickOrderProduct = QuickOrderProductData;

interface QuickOrderFormProps {
  titleId: string;
  product: QuickOrderProduct;
  /** Hozirgi buyurtma narxi (sahifa yangilansa yoki server yangi narx aytsa — yangisi) */
  unitPrice: number;
  /** Mijoz ko'rgan (tasdiqlagan) narx — `unitPrice` dan farq qilsa, yuborishdan oldin so'raladi */
  agreedPrice: number;
  onAgreePrice: (price: number) => void;
  /** Server boshqa narx aytdi (409 PRICE_CHANGED) — oyna endi shu narx bilan ishlaydi */
  onServerPrice: (price: number) => void;
  /** Ko'pi bilan nechta (qoldiq, API — 99) */
  limit: number;
  /**
   * Tanlangan miqdor — oyna ochilganda sahifadagi «Miqdor» dan keladi (`QuickOrder`), keyin oynadagi «−/+» bilan
   * o'zgaradi. Ko'rsatilishi qoldiq bilan cheklanadi.
   */
  chosen: number;
  onChosen: Dispatch<SetStateAction<number>>;
  telegram: string | null;
  values: QuickOrderValues;
  onValues: (values: QuickOrderValues) => void;
  /** Buyurtma qabul qilindi */
  onDone: () => void;
  /** Mahsulot holati o'zgardi (tugadi, qoldiq kamaydi, narx o'zgardi) — oyna yopilgach sahifa yangilansin */
  onStale: () => void;
}

type Status =
  | { kind: 'idle' }
  | { kind: 'submitting' }
  | { kind: 'error'; message: string; retry: boolean; contact: boolean }
  | { kind: 'duplicate' }
  | { kind: 'priceChanged'; was: number; now: number; total: number }
  /** Oyna ochiq paytda mahsulot tugadi yoki sotuvdan olindi (C) */
  | { kind: 'soldOut'; unavailable: boolean }
  | { kind: 'done'; receipt: OrderReceipt; quantity: number; purchase: ThankYou['purchase'] };

const FIELDS: readonly QuickOrderField[] = ['name', 'phone'];

const stepButton =
  'hit-area flex h-[38px] w-9 items-center justify-center text-ink disabled:cursor-not-allowed disabled:text-placeholder-ink md:h-[42px] md:w-10';

/**
 * «Bir klikda buyurtma» oynasining ichi (maketlar MobileQuickOrder / DesktopQuickOrder, xatolar — SiteStates):
 * mahsulot (rasm, nom, narx, miqdor), ism, telefon (+998 niqobi), «Saytda to'lov olinmaydi», «Buyurtma berish · jami».
 *
 * - TC1: to'g'ri ism va telefon → tasdiq: «Buyurtmangiz qabul qilindi», buyurtma raqami, mahsulot × miqdor — jami;
 *   Meta Purchase (Pixel, buyurtmaning `eventId` si bilan — server nusxasi bilan bitta hodisa) bir marta.
 * - TC2: bo'sh yoki chala telefon → maydon ostida xabar, fokus o'sha maydonga, oyna yopilmaydi, so'rov ketmaydi.
 * - TC3: miqdor o'zgarsa tugmadagi jami darhol o'zgaradi.
 * - C: ikki marta tez bosish — bitta buyurtma: yuborilayotganda tugma bosilmaydi va bir xil mazmun bir xil
 *   `Idempotency-Key` bilan ketadi (javob yo'qolib qayta yuborilsa ham server o'sha buyurtmani qaytaradi).
 * - C: oyna ochiq paytda mahsulot tugasa — «Afsuski, mahsulot hozirgina tugadi», Telegramda so'rash; qoldiq
 *   kamaygan bo'lsa — miqdor kamaytiriladi va aytiladi.
 * - Shu raqamdan hozirgina buyurtma bo'lsa — «Yana bitta buyurtma berasizmi?»; narx o'zgargan bo'lsa — yangi narx
 *   bilan tasdiq so'raladi; internet uzilsa yoki ko'p urinishda — xabar va «Qayta urinish», kiritilgan ma'lumot qoladi.
 *   Savol ochiq turganda Enter yoki asosiy tugma qayta yubormaydi (javob yana 409) — fokus savolga qaytadi. «Ha, yana
 *   buyurtma» tasdig'i keyingi so'rovlarda ham (yangi narx, qayta urinish) eslab qolinadi — ism yoki raqam o'zgarguncha.
 */
export function QuickOrderForm({
  titleId,
  product,
  unitPrice,
  agreedPrice,
  onAgreePrice,
  onServerPrice,
  limit: productLimit,
  chosen,
  onChosen: setChosen,
  telegram,
  values,
  onValues,
  onDone,
  onStale,
}: QuickOrderFormProps) {
  const t = useT();
  const locale = useLocale();
  const submitRef = useRef<HTMLButtonElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const questionRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef<HTMLHeadingElement>(null);
  const inFlight = useRef(false);
  /**
   * Mijoz «Ha, yana buyurtma berish» ni bosdi: shu urinishning keyingi so'rovlari ham `confirmDuplicate` bilan
   * (aks holda yangi narxni tasdiqlash yoki «Qayta urinish» savolni qaytadan chiqaradi va limitdagi so'rovni yeydi)
   */
  const confirmedDuplicate = useRef(false);
  /** API aytgan qoldiq (409 INSUFFICIENT_STOCK) — sahifadagidan kam bo'lishi mumkin */
  const [stockLimit, setStockLimit] = useState<number | null>(null);
  const [errors, setErrors] = useState<OrderFieldErrors>({});
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  const limit = Math.min(productLimit, stockLimit ?? productLimit);
  const quantity = clampQuantity(chosen, limit);
  const total = unitPrice * quantity;
  const busy = status.kind === 'submitting';
  const soldOut = status.kind === 'soldOut' || limit < 1;
  const question = status.kind === 'duplicate' || status.kind === 'priceChanged';
  const url = productUrl(locale, product.slug);

  // Javobdan keyin fokus: savolga (tasodifiy Enter tasdiqlamasin), tasdiqda — sarlavhaga (forma yo'qoladi)
  useEffect(() => {
    if (status.kind === 'done') doneRef.current?.focus({ preventScroll: true });
    else if (question) questionRef.current?.focus({ preventScroll: true });
    else if (status.kind === 'error' || status.kind === 'soldOut')
      alertRef.current?.scrollIntoView({ block: 'nearest' });
  }, [status, question]);

  const focusField = (field: QuickOrderField) => document.getElementById(quickOrderFieldId(field))?.focus();

  const update = (patch: Partial<QuickOrderValues>, field: QuickOrderField) => {
    // Boshqa ism yoki raqam — boshqa buyurtmachi: takror buyurtma tasdig'i endi o'rinli emas
    if (patch[field] !== undefined && patch[field] !== values[field]) confirmedDuplicate.current = false;
    onValues({ ...values, ...patch });
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
    // Ma'lumot o'zgardi — avvalgi savol (takror buyurtma, yangi narx) endi o'rinli emas
    if (question) setStatus({ kind: 'idle' });
  };

  const changeQuantity = (next: number) => {
    setChosen(next);
    if (question || status.kind === 'error') setStatus({ kind: 'idle' });
  };

  const fail = (error: unknown, sentPrice: number) => {
    const failure = orderFailure(error);
    switch (failure.kind) {
      case 'fields': {
        const mapped = mapServerFieldErrors(failure.fields);
        const first = FIELDS.find((field) => mapped.errors[field]);
        setErrors(mapped.errors);
        if (mapped.other || !first) {
          setStatus({ kind: 'error', message: t('orderPage.errors.server'), retry: true, contact: true });
        } else {
          setStatus({ kind: 'idle' });
          focusField(first);
        }
        return;
      }
      case 'duplicate':
        setStatus({ kind: 'duplicate' });
        return;
      case 'priceChanged': {
        const change = failure.priceChanges.find((item) => item.productId === product.id);
        const now = change?.now ?? unitPrice;
        setStatus({ kind: 'priceChanged', was: change?.was ?? sentPrice, now, total: failure.total ?? now * quantity });
        if (now !== unitPrice) onServerPrice(now);
        onStale();
        return;
      }
      case 'cartProblems': {
        const problem = failure.problems.find((item) => item.productId === product.id);
        const available = problem?.code === 'INSUFFICIENT_STOCK' ? (problem.available ?? 0) : 0;
        onStale();
        if (available > 0) {
          setStockLimit(available);
          setChosen((current) => Math.min(current, available));
          setStatus({
            kind: 'error',
            message: t('orderPage.errors.notEnough', { count: available }),
            retry: false,
            contact: false,
          });
        } else {
          setStatus({ kind: 'soldOut', unavailable: problem?.code === 'UNAVAILABLE' });
        }
        return;
      }
      case 'rateLimited': {
        const seconds = failure.retryAfterSeconds ? Math.ceil(failure.retryAfterSeconds) : null;
        setStatus({
          kind: 'error',
          message: seconds ? t('orderPage.errors.rateLimited', { seconds }) : t('orderPage.errors.rateLimitedShort'),
          retry: true,
          contact: false,
        });
        return;
      }
      case 'unavailable': {
        // Internet yo'q, vaqt tugadi yoki server ishlamayapti — ma'lumot va kalit saqlanadi, qayta yuborish xavfsiz
        const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
        setStatus({
          kind: 'error',
          message: offline ? t('orderPage.errors.offline') : t('orderPage.errors.network'),
          retry: true,
          contact: !offline,
        });
        return;
      }
      default:
        setStatus({ kind: 'error', message: t('orderPage.errors.server'), retry: true, contact: true });
    }
  };

  /** `answered` — savol tugmasidan (tasdiq): savol ochiq bo'lsa faqat shular yuboradi */
  const send = async (options: { price?: number; answered?: boolean } = {}) => {
    if (inFlight.current || status.kind === 'done' || soldOut) return;
    // Savol ochiq (takroriy buyurtma, yangi narx): maydonda Enter yoki asosiy tugma qayta yubormaydi — javob yana 409
    // bo'lardi va limitdagi so'rov yeyilardi. Fokus savolga: javob uning tugmalarida (FE-13 savat formasi bilan bir xil)
    if (question && !options.answered) {
      questionRef.current?.focus({ preventScroll: true });
      questionRef.current?.scrollIntoView({ block: 'nearest' });
      return;
    }
    const invalid = validateOrderForm(values);
    const first = FIELDS.find((field) => invalid[field]);
    if (first) {
      setErrors(invalid);
      setStatus({ kind: 'idle' });
      focusField(first);
      return;
    }
    const price = options.price ?? agreedPrice;
    // Oyna ochiq turganda narx yangilangan (aksiya tugadi, sahifa yangilandi) — avval mijozdan so'raladi
    if (options.price === undefined && price !== unitPrice) {
      setStatus({ kind: 'priceChanged', was: price, now: unitPrice, total });
      return;
    }

    const body = buildQuickOrderBody({
      values,
      productId: product.id,
      quantity,
      price,
      locale,
      attribution: readAttribution(),
      meta: purchaseVisitor(),
      confirmDuplicate: confirmedDuplicate.current,
    });
    const key = quickOrderIdempotencyKey(product.id, body);

    inFlight.current = true;
    setErrors({});
    setStatus({ kind: 'submitting' });
    try {
      const receipt = await createOrder(body, key);
      clearQuickAttempt(product.id);
      confirmedDuplicate.current = false;
      setStatus({ kind: 'done', receipt, quantity, purchase: { ...receipt.tracking, alreadySent: false } });
      onDone();
    } catch (error) {
      inFlight.current = false;
      fail(error, price);
    }
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void send();
  };

  // Ism maydonidagi «Keyingi» (Enter) — telefonga o'tadi, formani yubormaydi
  const nameKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    focusField('phone');
  };

  /** Savol tugmasi o'zi bilan yo'qoladi — fokus `<body>` ga tushmasin: asosiy tugmaga */
  const keepFocus = () => submitRef.current?.focus({ preventScroll: true });

  if (status.kind === 'done') {
    return (
      <Done
        titleId={titleId}
        headingRef={doneRef}
        receipt={status.receipt}
        quantity={status.quantity}
        purchase={status.purchase}
        name={product.name}
        telegram={telegram}
      />
    );
  }

  const [offerBefore = '', offerAfter = ''] = t('cart.offer').split('{link}');
  const onSale = product.basePrice > unitPrice;

  return (
    <form noValidate onSubmit={onSubmit} aria-busy={busy} className="flex flex-col gap-3.5 md:gap-4">
      <SheetHeader titleId={titleId} title={t('quickOrder.title')} />
      <p className="-mt-2 text-sm leading-[21px] text-muted md:-mt-4">{t('quickOrder.subtitle')}</p>

      <div className="flex items-center gap-3 rounded-card bg-surface p-3 md:gap-3.5">
        {product.image ? (
          // eslint-disable-next-line nextjs/no-img-element
          <img
            src={product.image}
            alt=""
            width={56}
            height={68}
            decoding="async"
            className="h-16 w-[52px] shrink-0 rounded-[10px] bg-placeholder object-cover md:h-[68px] md:w-14"
          />
        ) : (
          <span
            aria-hidden="true"
            className="h-16 w-[52px] shrink-0 rounded-[10px] bg-placeholder md:h-[68px] md:w-14"
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          {/*
            Rang yoki variant nom oxirida — tor telefonda ham ko'rinsin (2 qator 360 px da uni kesib qo'yardi). 6 qator:
            haqiqiy nomlar (~55 belgigacha) 320 px da ham to'liq; 200 belgilik g'ayrioddiy nom kartochkani cho'zmaydi
          */}
          <span className="line-clamp-6 text-sm leading-5 font-medium break-words md:text-[15px]">{product.name}</span>
          <span className="hidden text-caption text-muted md:block">{t('product.sku', { sku: product.sku })}</span>
          <span className="flex flex-wrap items-baseline gap-x-1.5">
            <span
              className={
                onSale
                  ? 'font-display text-[15px] font-extrabold whitespace-nowrap text-sale md:text-base'
                  : 'font-display text-[15px] font-extrabold whitespace-nowrap md:text-base'
              }
            >
              {onSale && <span className="sr-only">{t('price.current')} </span>}
              {formatPrice(unitPrice, locale)}
            </span>
            {onSale && (
              <s className="text-xs whitespace-nowrap text-muted">
                <span className="sr-only">{t('price.old')} </span>
                {formatNumber(product.basePrice)}
              </s>
            )}
          </span>
        </div>
        <div
          role="group"
          aria-label={t('product.quantity')}
          className="flex h-10 shrink-0 items-center rounded-[10px] border border-field bg-white md:h-11"
        >
          <button
            type="button"
            aria-label={t('product.decrease')}
            disabled={quantity <= 1 || busy || soldOut}
            onClick={() => changeQuantity(quantity - 1)}
            className={stepButton}
          >
            <MinusIcon size={16} strokeWidth={2} />
          </button>
          <span
            aria-live="polite"
            className="min-w-[22px] text-center text-sm font-semibold tabular-nums md:min-w-6 md:text-[15px]"
          >
            {quantity}
          </span>
          <button
            type="button"
            aria-label={t('product.increase')}
            disabled={quantity >= limit || busy || soldOut}
            onClick={() => changeQuantity(quantity + 1)}
            className={stepButton}
          >
            <PlusIcon size={16} strokeWidth={2} />
          </button>
        </div>
      </div>

      <div className="grid gap-3.5 md:grid-cols-[repeat(auto-fit,minmax(200px,1fr))] md:gap-3">
        <div data-sheet-field="">
          <TextField
            id={quickOrderFieldId('name')}
            label={t('orderPage.form.name')}
            placeholder={t('orderPage.form.namePlaceholder')}
            autoComplete="name"
            autoCapitalize="words"
            enterKeyHint="next"
            onKeyDown={nameKeyDown}
            maxLength={NAME_MAX}
            required
            value={values.name}
            onChange={(event) => update({ name: event.target.value }, 'name')}
            error={errors.name ? t(`orderPage.errors.${errors.name}`) : null}
            // iOS 16 px dan kichik maydonda fokusda sahifani kattalashtiradi
            className="[&_input]:text-base md:[&_input]:text-body"
          />
        </div>
        <div data-sheet-field="">
          <PhoneField
            id={quickOrderFieldId('phone')}
            label={t('orderPage.form.phone')}
            required
            value={values.phone}
            onChange={(digits) => update({ phone: digits }, 'phone')}
            error={errors.phone ? t(`orderPage.errors.${errors.phone}`) : null}
            className="[&_input]:text-base md:[&_input]:text-body"
          />
        </div>
      </div>

      <div className="flex gap-2.5 rounded-field bg-ok-soft px-3.5 py-3">
        <InfoIcon size={20} className="mt-px shrink-0 text-ok" />
        <p className="text-caption leading-5 md:text-sm md:leading-[21px]">{t('quickOrder.noPayment')}</p>
      </div>

      {status.kind === 'duplicate' && (
        <Question
          questionRef={questionRef}
          title={t('orderPage.duplicate.title')}
          text={t('orderPage.duplicate.text')}
          confirmLabel={t('orderPage.duplicate.confirm')}
          cancelLabel={t('orderPage.duplicate.cancel')}
          onConfirm={() => {
            keepFocus();
            confirmedDuplicate.current = true;
            void send({ answered: true });
          }}
          onCancel={() => {
            keepFocus();
            setStatus({ kind: 'idle' });
          }}
        />
      )}
      {status.kind === 'priceChanged' && (
        <Question
          questionRef={questionRef}
          title={t('orderPage.priceChanged.title')}
          text={
            <>
              {t('orderPage.priceChanged.text', {
                price: formatPrice(status.now, locale),
                old: formatPrice(status.was, locale),
              })}{' '}
              <b className="whitespace-nowrap">
                {t('orderPage.priceChanged.total', { total: formatPrice(status.total, locale) })}
              </b>
            </>
          }
          confirmLabel={t('orderPage.priceChanged.confirm')}
          cancelLabel={t('orderPage.priceChanged.cancel')}
          onConfirm={() => {
            keepFocus();
            onAgreePrice(status.now);
            void send({ price: status.now, answered: true });
          }}
          onCancel={() => {
            keepFocus();
            setStatus({ kind: 'idle' });
          }}
        />
      )}
      {status.kind === 'error' && (
        <div ref={alertRef} data-toast-avoid>
          <FormAlert>
            <p>{status.message}</p>
            {(status.retry || (status.contact && telegram)) && (
              <div data-toast-avoid className="mt-2.5 flex flex-wrap gap-2">
                {status.retry && (
                  <button
                    type="button"
                    onClick={() => {
                      keepFocus();
                      void send();
                    }}
                    className="flex min-h-11 items-center rounded-[10px] border border-sale bg-white px-3 text-[13px] font-semibold text-sale hover:bg-sale-soft"
                  >
                    {t('orderPage.errors.retry')}
                  </button>
                )}
                {status.contact && telegram && (
                  <ContactLink
                    href={telegramMessageHref(telegram, t('product.telegramMessage', { name: product.name, url }))}
                    className="flex min-h-11 items-center gap-1.5 rounded-[10px] px-2 text-[13px] font-semibold text-sale-ink"
                  >
                    <TelegramIcon size={16} className="shrink-0" />
                    {t('contact.writeTelegram')}
                  </ContactLink>
                )}
              </div>
            )}
          </FormAlert>
        </div>
      )}
      {soldOut && (
        <div ref={alertRef} data-toast-avoid>
          <FormAlert>
            <p className="font-semibold">
              {status.kind === 'soldOut' && status.unavailable
                ? t('quickOrder.unavailable')
                : t('orderPage.errors.soldOut')}
            </p>
            {telegram && (
              <>
                <p className="mt-0.5">{t('quickOrder.soldOutHint')}</p>
                <ContactLink
                  data-toast-avoid
                  href={telegramMessageHref(telegram, t('product.telegramAskMessage', { name: product.name, url }))}
                  className="mt-2 flex min-h-11 w-fit items-center gap-1.5 rounded-[10px] border border-sale bg-white px-3 text-[13px] font-semibold text-sale no-underline hover:bg-sale-soft hover:text-sale"
                >
                  <TelegramIcon size={16} className="shrink-0" />
                  {t('product.askTelegram')}
                </ContactLink>
              </>
            )}
          </FormAlert>
        </div>
      )}

      {/*
        `data-toast-avoid`: bildirishnoma (oflayn xabari ham) «Buyurtma berish» va oferta qatorini yopmaydi — ustiga
        ko'tariladi. Savol va xato bloklari ham (matni bilan); ularning tugmalar qatori alohida — blok ekranning yuqori
        qismiga yetib, to'siq hisoblanmay qolsa ham tugmalar yopilmaydi.
      */}
      <div data-toast-avoid className="flex flex-col gap-2">
        {/*
          Yuborilayotganda `disabled` emas, `aria-disabled`: fokus tugmada qoladi, ikkinchi bosish e'tiborsiz (C).
          Mahsulot tugagan bo'lsa — faol emas «Hozircha sotuvda yo'q».
        */}
        <button
          ref={submitRef}
          type="submit"
          aria-disabled={busy || soldOut || undefined}
          className={buttonClass(
            { block: true },
            soldOut
              ? 'h-14 whitespace-normal aria-disabled:cursor-not-allowed'
              : 'h-14 whitespace-normal aria-disabled:cursor-progress aria-disabled:bg-brand aria-disabled:text-white aria-disabled:opacity-80',
          )}
        >
          {soldOut
            ? t('product.notOnSale')
            : busy
              ? t('orderPage.form.submitting')
              : t('quickOrder.submit', { total: formatPrice(total, locale) })}
        </button>
        <p className="text-center text-xs leading-[18px] text-muted">
          {offerBefore}
          <a href={localePath(locale, OFFER_PATH)} target="_blank" rel="noopener" className="text-brand">
            {t('cart.offerLink')}
            <span className="sr-only"> {t('cart.newTab')}</span>
          </a>
          {offerAfter}
        </p>
      </div>
    </form>
  );
}

interface QuestionProps {
  questionRef: RefObject<HTMLDivElement | null>;
  title: string;
  text: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Oynadagi savol: takroriy buyurtma yoki yangi narx (SiteStates xato bloki ko'rinishida, ikki tugma bilan) */
function Question({ questionRef, title, text, confirmLabel, cancelLabel, onConfirm, onCancel }: QuestionProps) {
  const titleId = useId();
  const textId = useId();
  return (
    <div
      ref={questionRef}
      data-toast-avoid
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={textId}
      tabIndex={-1}
      className="flex flex-col gap-3 rounded-field border border-sale-line bg-sale-soft px-3.5 py-3 text-sm leading-5 text-sale-ink outline-none focus-visible:outline-2 focus-visible:outline-brand"
    >
      <div>
        <p id={titleId} className="font-semibold">
          {title}
        </p>
        <p id={textId} className="mt-0.5">
          {text}
        </p>
      </div>
      <div data-toast-avoid className="flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={onConfirm}
          className={buttonClass({ size: 'md' }, 'h-auto min-h-11 py-2 whitespace-normal')}
        >
          {confirmLabel}
        </button>
        <Button size="md" variant="outline" onClick={onCancel}>
          {cancelLabel}
        </Button>
      </div>
    </div>
  );
}

interface DoneProps {
  titleId: string;
  headingRef: RefObject<HTMLHeadingElement | null>;
  receipt: OrderReceipt;
  quantity: number;
  purchase: ThankYou['purchase'];
  name: string;
  telegram: string | null;
}

/** Tasdiq: «Buyurtmangiz qabul qilindi», raqam, mahsulot × miqdor — jami, «Xaridni davom ettirish», Telegram */
function Done({ titleId, headingRef, receipt, quantity, purchase, name, telegram }: DoneProps) {
  const t = useT();
  const close = useSheetClose();
  const locale = useLocale();
  const telegramHref = telegram
    ? telegramMessageHref(telegram, t('quickOrder.telegramMessage', { number: receipt.number, name }))
    : null;
  return (
    <div className="relative flex flex-col items-center gap-3 px-2 pt-7 text-center md:pt-5">
      {/* Oyna yuborilayotganda yopilgan bo'lsa ham — buyurtma qabul qilingan, Purchase ketadi */}
      <PurchaseTracker purchase={purchase} orderNumber={receipt.number} />
      <button
        type="button"
        onClick={close}
        aria-label={t('common.close')}
        className="absolute -top-1 -right-4 flex size-11 items-center justify-center rounded-btn-sm text-ink hover:bg-surface md:-top-3"
      >
        <CloseIcon size={22} strokeWidth={1.8} />
      </button>
      <span className="flex size-20 items-center justify-center rounded-full bg-ok-soft text-ok">
        <CheckIcon size={40} strokeWidth={2.2} />
      </span>
      <h2
        ref={headingRef}
        id={titleId}
        tabIndex={-1}
        className="mt-2 font-display text-2xl leading-[30px] font-extrabold outline-none"
      >
        {t('thankYou.title')}
      </h2>
      <p role="status" className="text-[15px] font-semibold">
        {t('thankYou.number', { number: receipt.number })}
      </p>
      <p className="text-[15px] leading-[23px] text-ink-2">
        {t('quickOrder.doneText', { name, count: quantity, total: formatPrice(receipt.total, locale) })}
      </p>
      <div data-toast-avoid className="mt-3 grid w-full gap-2.5 md:grid-cols-[repeat(auto-fit,minmax(180px,1fr))]">
        {/* Oyna yozuvi bosh sahifa bilan almashtiriladi: «Orqaga» — mahsulot sahifasiga (oynasiz) */}
        <Link href={localePath(locale)} replace className={buttonClass({ block: true })}>
          {t('thankYou.continue')}
        </Link>
        {telegramHref && (
          <ContactLink href={telegramHref} className={buttonClass({ variant: 'outline', block: true })}>
            <TelegramIcon size={18} className="shrink-0" />
            {t('contact.writeTelegram')}
          </ContactLink>
        )}
      </div>
    </div>
  );
}
