'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from 'react';
import { CheckIcon, ChevronLeftIcon, InfoIcon, TelegramIcon } from '@/components/icons';
import { ContactLink } from '@/components/layout/ContactLink';
import { FloatingContactGuard } from '@/components/product/FloatingContactGuard';
import { Button } from '@/components/ui/Button';
import { FormAlert } from '@/components/ui/Notice';
import { PhoneField } from '@/components/ui/PhoneField';
import { fieldClass, TextField } from '@/components/ui/TextField';
import { localePath, type Locale } from '@/i18n/config';
import { useLocale, useT } from '@/i18n/provider';
import type { MessageKey, Translate } from '@/i18n/translator';
import { readAttribution } from '@/lib/analytics/attribution';
import {
  createOrder,
  orderFailure,
  type CartQuote,
  type CreateOrderBody,
  type DeliveryMethod,
  type DeliveryZone,
} from '@/lib/api/orders';
import type { DeliveryPrices, ShopInfo } from '@/lib/api/types';
import {
  clearCheckout,
  COMMENT_MAX,
  loadCheckout,
  NAME_MAX,
  idempotencyKeyFor,
  orderFingerprint,
  saveCheckoutDraft,
  type CheckoutDraft,
} from '@/lib/cart/checkout';
import { cartTotals, type CartTotals } from '@/lib/cart/pricing';
import {
  CART_MAX_QUANTITY,
  cartCount,
  removeCartItems,
  removeFromCart,
  setCartQuantity,
  useCart,
  type CartItem,
} from '@/lib/cart/store';
import { cn } from '@/lib/cn';
import { telegramUrl } from '@/lib/contacts';
import { formatPrice, pluralForm } from '@/lib/format';
import { purchaseVisitor, trackInitiateCheckout } from '@/lib/meta/checkout';
import { siteBack } from '@/lib/navigation/site-history';
import { useRetryOnReconnect } from '@/lib/network/retry';
import { isUzPhone, toE164, UZ_PHONE_DIGITS } from '@/lib/phone';
import { CartItemRow, type CartRow } from './CartItemRow';
import { CartSkeleton, EmptyCart } from './CartStates';
import { CartSummary } from './CartSummary';
import { DeliveryFields } from './DeliveryFields';
import { useCartQuote, type PriceNotice, type ReducedNotice } from './useCartQuote';

export interface CartViewProps {
  delivery: DeliveryPrices;
  shop: Pick<ShopInfo, 'address' | 'workingHours' | 'telegram'>;
  /** Ommaviy oferta sahifasi: `/page/<slug>` (tilsiz) */
  offerPath: string;
}

const noop = () => () => {};
/** Gidratsiyadan keyin `true` (savat faqat brauzerda — server va birinchi chizish skelet bilan) */
function useHydrated(): boolean {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}

/**
 * Savat sahifasi (FE-10, Cart / DesktopCart / CartRu / SiteStates): ro'yxatdan o'tmasdan savat, narx serverdan,
 * buyurtma formasi va yuborish. Savat brauzerda (`lib/cart/store`) — server uni ko'rmaydi: gidratsiyagacha skelet,
 * keyin mahsulotlar yoki bo'sh holat.
 */
export function CartView(props: CartViewProps) {
  const hydrated = useHydrated();
  const items = useCart();
  /** Buyurtma qabul qilindi: rahmat sahifasi ochilguncha bo'sh savat ko'rinib ketmasin */
  const [placed, setPlaced] = useState<string | null>(null);
  /**
   * «… savatdan olib tashlandi» — e'lon hududi har holatda bir joyda turadi: oxirgi mahsulot o'chganda savat bo'sh
   * holatga o'tadi, hudud forma bilan birga yo'qolsa e'lon eshitilmasdi
   */
  const [announcement, setAnnouncement] = useState('');

  let content: ReactNode;
  if (!hydrated) {
    content = (
      <>
        <CartHeading count={null} />
        <CartSkeleton />
      </>
    );
  } else if (placed) {
    content = <PlacedState href={placed} />;
  } else if (!items.length) {
    content = (
      <>
        <CartHeading count={0} />
        <EmptyCart />
      </>
    );
  } else {
    content = (
      <>
        <CartHeading count={cartCount(items)} />
        <CartCheckout {...props} items={items} onPlaced={setPlaced} onAnnounce={setAnnouncement} />
      </>
    );
  }
  return (
    <>
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {content}
    </>
  );
}

/** Mobil: «←» va «Savat (2)» (Cart); desktop: non ushoqlari, «Savat» va «2 dona mahsulot» (DesktopCart) */
function CartHeading({ count }: { count: number | null }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const home = localePath(locale);

  return (
    <div className="flex flex-col md:gap-1.5">
      <nav aria-label={t('cart.breadcrumbs')} className="text-caption text-muted max-md:hidden">
        <Link href={home} className="text-muted no-underline hover:text-ink hover:underline">
          {t('common.home')}
        </Link>{' '}
        <span aria-hidden="true">›</span> {t('cart.title')}
      </nav>
      <div className="flex h-14 items-center gap-1 border-b border-line-soft px-2 md:h-auto md:flex-wrap md:items-baseline md:gap-3.5 md:border-0 md:px-0">
        <Link
          href={home}
          aria-label={t('cart.back')}
          onClick={(event) => {
            // Saytning boshqa sahifasidan (mahsulotdan) kelgan bo'lsa — o'sha sahifaga (skroll joyi bilan), aks holda
            // (reklamadan to'g'ridan-to'g'ri, yangi tab) — bosh sahifaga. Ichki o'tishda `document.referrer` o'zgarmaydi —
            // tarix yozuvidagi belgiga qaraladi (`lib/navigation/site-history`). Savatda til almashtirilgan bo'lsa,
            // orqada savatning o'zi (eski tilda) turibdi — kelingan sahifa joriy tilda ochiladi
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            const back = siteBack(locale);
            if (!back) return;
            event.preventDefault();
            if (back.kind === 'history') router.back();
            else router.push(back.href);
          }}
          className="flex size-11 shrink-0 items-center justify-center rounded-btn-sm text-ink hover:bg-surface md:hidden"
        >
          <ChevronLeftIcon size={24} strokeWidth={1.8} />
        </Link>
        <h1
          tabIndex={-1}
          id="cart-title"
          className="font-display text-xl leading-[26px] font-extrabold outline-none md:text-[34px] md:leading-[42px]"
        >
          {t('cart.title')}
          {count ? <span className="md:hidden"> ({count})</span> : null}
        </h1>
        {count ? (
          <span className="text-[15px] text-muted max-md:hidden">
            {t(`cart.pieces.${pluralForm(locale, count)}`, { count })}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** Rahmat sahifasi ochilguncha (odatda bir lahza) */
function PlacedState({ href }: { href: string }) {
  const t = useT();
  return (
    <div role="status" className="flex flex-col items-center gap-3 px-6 pt-24 text-center">
      <span className="flex size-[88px] items-center justify-center rounded-full bg-ok-soft text-ok">
        <CheckIcon size={44} strokeWidth={2.2} />
      </span>
      <p className="font-display text-2xl leading-[30px] font-extrabold">{t('thankYou.title')}</p>
      <Link href={href} replace prefetch={false} className="text-sm">
        {t('cart.viewOrder')}
      </Link>
    </div>
  );
}

type FieldName = 'name' | 'phone' | 'address' | 'comment';
/**
 * Maydon xatosi: `message` — maydon ostidagi matn; `kind` — forma tepasidagi umumiy xabar uchun: `missing` — bo'sh
 * yoki chala («toʻldiring»), `invalid` — to'ldirilgan, lekin noto'g'ri («tekshiring»: «89 012 34 56», uzun izoh)
 */
interface FieldError {
  message: string;
  kind: 'missing' | 'invalid';
}
type FieldErrors = Partial<Record<FieldName, FieldError>>;
const FIELD_ORDER: readonly FieldName[] = ['name', 'phone', 'address', 'comment'];
const FIELD_ID: Record<FieldName, string> = {
  name: 'cart-name',
  phone: 'cart-phone',
  address: 'cart-address',
  comment: 'cart-comment',
};

type SubmitError =
  | { kind: 'unavailable' | 'cartProblems' | 'priceChanged' | 'empty' | 'unknown' }
  | { kind: 'rateLimited'; seconds: number | null }
  | { kind: 'items'; message: string };

const missingError = (message: string): FieldError => ({ message, kind: 'missing' });
const invalidError = (message: string): FieldError => ({ message, kind: 'invalid' });

/**
 * Forma tekshiruvi (TC5): ism (≥ 2 belgi), telefon (9 raqam; bunday raqam bo'lmasa — «09 012 34 56» — «noto'g'ri»),
 * kuryerda — manzil, izoh 1000 belgigacha
 */
export function validateCheckout(draft: CheckoutDraft, t: Translate): FieldErrors {
  const errors: FieldErrors = {};
  if (draft.name.trim().length < 2) errors.name = missingError(t('form.nameRequired'));
  if (draft.phone.length !== UZ_PHONE_DIGITS) errors.phone = missingError(t('form.phoneIncomplete'));
  else if (!isUzPhone(draft.phone)) errors.phone = invalidError(t('cart.errors.phoneInvalid'));
  if (draft.method === 'COURIER' && !draft.address.trim()) errors.address = missingError(t('cart.errors.address'));
  if (draft.comment.length > COMMENT_MAX) errors.comment = invalidError(t('cart.errors.comment'));
  return errors;
}

/**
 * API izoh matnidan boshqaruv belgilarini (qator ko'chishi ham) o'chiradi — so'zlar yopishib qolmasin, ko'chish
 * bo'shliq bilan almashtiriladi. Emoji va boshqa belgilar o'zgarmaydi.
 */
export function normalizeComment(comment: string): string {
  return comment
    .replace(/\s*[\r\n]+\s*/g, ' ')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '') // eslint-disable-line no-control-regex
    .trim();
}

function totalsFromQuote(quote: CartQuote): CartTotals {
  return {
    count: quote.items.reduce((sum, line) => sum + line.quantity, 0),
    itemsTotal: quote.itemsTotal,
    discount: quote.discount,
    subtotal: quote.subtotal,
    deliveryFee: quote.deliveryFee,
    total: quote.total,
  };
}

interface CartCheckoutProps extends CartViewProps {
  items: readonly CartItem[];
  onPlaced: (href: string) => void;
  /** Ekran o'quvchiga e'lon (hudud `CartView` da — savat bo'shasa ham turadi) */
  onAnnounce: (text: string) => void;
}

function CartCheckout({ items, delivery, shop, offerPath, onPlaced, onAnnounce }: CartCheckoutProps) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [draft, setDraft] = useState<CheckoutDraft>(() => loadCheckout().draft);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<SubmitError | null>(null);
  const [duplicate, setDuplicate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  /** Bir vaqtda faqat bitta yuborish (state yangilanguncha bo'lgan 2-3 bosish ham) */
  const busy = useRef(false);
  const duplicateRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  /**
   * Bosilgan tugma o'zi bilan yo'qoladigan bo'lsa («Yoʻq», «Qayta urinish») fokus `<body>` ga tushmasin —
   * yuborish tugmasiga o'tadi (ekran o'quvchi joyini yo'qotmaydi)
   */
  const keepFocus = () => submitRef.current?.focus({ preventScroll: true });

  useEffect(() => saveCheckoutDraft(draft), [draft]);
  // «Yana buyurtma berasizmi?» chiqqanda fokus unga (klaviatura va ekran o'quvchi uchun). Chizilish bilan birga
  // (layout): kechikkan effekt «Yoʻq» bosilgandan keyin fokusni yo'qolayotgan oynaga qaytarib yubormasin
  useLayoutEffect(() => {
    if (duplicate) duplicateRef.current?.focus();
  }, [duplicate]);

  const quote = useCartQuote({ locale, items, method: draft.method, zone: draft.zone });
  // Narx olinmadi (internet uzildi) — aloqa qaytganda o'zi qayta so'raladi
  useRetryOnReconnect(quote.status === 'error', quote.retry);

  const rows = useMemo<CartRow[]>(() => {
    const lines = new Map(quote.quote?.items.map((line) => [line.productId, line]));
    const problems = new Map(quote.quote?.problems.map((problem) => [problem.productId, problem]));
    return items.map((item) => {
      const line = lines.get(item.productId);
      const problem = problems.get(item.productId);
      const unavailable =
        problem?.code === 'UNAVAILABLE'
          ? 'UNAVAILABLE'
          : problem?.code === 'INSUFFICIENT_STOCK' && !problem.available
            ? 'SOLD_OUT'
            : null;
      const unitPrice = line?.unitPrice ?? item.price ?? null;
      return {
        productId: item.productId,
        name: line?.name ?? item.name ?? t('cart.itemFallback', { id: item.productId }),
        slug: line?.slug ?? item.slug ?? null,
        image: item.image ?? null,
        sku: line?.sku ?? null,
        quantity: item.quantity,
        unitPrice,
        basePrice: line?.basePrice ?? item.basePrice ?? unitPrice,
        maxQuantity: Math.min(line?.maxQuantity ?? CART_MAX_QUANTITY, CART_MAX_QUANTITY),
        unavailable,
      };
    });
  }, [items, quote.quote, t]);

  const orderable = rows.filter((row) => !row.unavailable);
  const unavailableCount = rows.length - orderable.length;
  const totals =
    quote.fresh && quote.quote
      ? totalsFromQuote(quote.quote)
      : cartTotals(
          orderable.flatMap((row) =>
            row.unitPrice === null
              ? []
              : [{ quantity: row.quantity, unitPrice: row.unitPrice, basePrice: row.basePrice ?? row.unitPrice }],
          ),
          draft.method,
          draft.zone,
          delivery,
        );

  // InitiateCheckout — buyurtma formasi ochilganda (TZ: ekranga chiqqanda yoki birinchi fokusda), urinishga bir marta
  const checkoutData = useRef({ totals, ids: orderable.map((row) => row.productId) });
  useEffect(() => {
    checkoutData.current = { totals, ids: orderable.map((row) => row.productId) };
  });
  const initiateCheckout = useCallback(() => {
    const { totals: current, ids } = checkoutData.current;
    if (!ids.length) return;
    // Kalit shu paytdagisi: tab nusxasida urinish boshqa tabda yakunlangan bo'lsa — yangisi (yangi hodisa)
    trackInitiateCheckout(loadCheckout().attemptKey, {
      contentIds: ids,
      value: current.subtotal,
      numItems: current.count,
    });
  }, []);
  useEffect(() => {
    const element = formRef.current;
    if (!element) return;
    element.addEventListener('focusin', initiateCheckout);
    const observer =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver((entries) => {
            if (entries.some((entry) => entry.isIntersecting)) {
              initiateCheckout();
              observer?.disconnect();
            }
          });
    observer?.observe(element);
    return () => {
      element.removeEventListener('focusin', initiateCheckout);
      observer?.disconnect();
    };
  }, [initiateCheckout]);

  const update = <K extends keyof CheckoutDraft>(key: K, value: CheckoutDraft[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    // Maydon tuzatilganda uning xatosi yo'qoladi (umumiy xabar ham qisqaradi)
    if (key in FIELD_ID) setErrors((prev) => (prev[key as FieldName] ? { ...prev, [key]: undefined } : prev));
    if (key === 'method' && value === 'PICKUP') setErrors((prev) => ({ ...prev, address: undefined }));
  };

  const focusField = (field: FieldName) => {
    const element = document.getElementById(FIELD_ID[field]);
    if (!element) return;
    // Maydon allaqachon fokusda bo'lsa brauzer uni ko'rsatmaydi (masalan, «Enter» bilan yuborilganda)
    if (document.activeElement === element) element.scrollIntoView?.({ block: 'center' });
    else element.focus();
  };

  const submit = async (confirmDuplicate = false) => {
    if (busy.current) return;
    const found = validateCheckout(draft, t);
    setErrors(found);
    const firstInvalid = FIELD_ORDER.find((field) => found[field]);
    if (firstInvalid) {
      setSubmitError(null);
      setDuplicate(false);
      focusField(firstInvalid);
      return;
    }
    const orderItems = orderable.map((row) => ({
      productId: row.productId,
      quantity: row.quantity,
      ...(row.unitPrice !== null ? { price: row.unitPrice } : {}),
    }));
    if (!orderItems.length) {
      setSubmitError({ kind: 'empty' });
      return;
    }

    busy.current = true;
    setSubmitting(true);
    setSubmitError(null);
    setDuplicate(false);
    initiateCheckout();

    const attribution = readAttribution();
    const comment = normalizeComment(draft.comment);
    const body: CreateOrderBody = {
      source: 'CART',
      lang: locale,
      customerName: draft.name.trim(),
      phone: toE164(draft.phone) ?? draft.phone,
      deliveryMethod: draft.method,
      ...(draft.method === 'COURIER' ? { deliveryZone: draft.zone, address: draft.address.trim() } : {}),
      ...(comment ? { comment } : {}),
      items: orderItems,
      ...attribution,
      meta: purchaseVisitor(),
      onPriceChange: 'ask',
      ...(confirmDuplicate ? { confirmDuplicate: true } : {}),
    };

    try {
      // Mazmun o'zgarmagan qayta yuborish — o'sha kalit (bitta buyurtma), o'zgargani — yangi kalit
      const receipt = await createOrder(body, idempotencyKeyFor(orderFingerprint(body)));
      const href = `${localePath(locale, `/cart/thank-you/${receipt.publicToken}`)}?delivery=${
        draft.method === 'PICKUP' ? 'pickup' : 'courier'
      }`;
      onPlaced(href);
      clearCheckout();
      // Buyurtmaga kirganlari olib tashlanadi; sotuvda yo'qlari savatda qoladi
      removeCartItems(receipt.items.flatMap((item) => (item.productId === null ? [] : [item.productId])));
      router.replace(href);
    } catch (error) {
      const failure = orderFailure(error);
      switch (failure.kind) {
        case 'fields': {
          const fieldErrors: FieldErrors = {};
          // API ism va manzilni faqat bo'sh/qisqa bo'lsa rad etadi; telefon va izoh — to'ldirilgan, lekin noto'g'ri
          if (failure.fields.customerName) fieldErrors.name = missingError(t('form.nameRequired'));
          if (failure.fields.phone) fieldErrors.phone = invalidError(t('cart.errors.phoneInvalid'));
          if (failure.fields.address) fieldErrors.address = missingError(t('cart.errors.address'));
          if (failure.fields.comment) fieldErrors.comment = invalidError(t('cart.errors.comment'));
          const first = FIELD_ORDER.find((field) => fieldErrors[field]);
          setErrors(fieldErrors);
          if (first) focusField(first);
          else if (failure.fields.items) setSubmitError({ kind: 'items', message: failure.fields.items });
          else setSubmitError({ kind: 'unknown' });
          break;
        }
        case 'cartProblems':
          quote.applyProblems(failure.problems);
          setSubmitError({ kind: 'cartProblems' });
          break;
        case 'priceChanged':
          quote.applyPriceChanges(failure.priceChanges);
          setSubmitError({ kind: 'priceChanged' });
          break;
        case 'duplicate':
          setDuplicate(true);
          break;
        case 'rateLimited':
          setSubmitError({ kind: 'rateLimited', seconds: failure.retryAfterSeconds });
          break;
        case 'unavailable':
          setSubmitError({ kind: 'unavailable' });
          break;
        default:
          setSubmitError({ kind: 'unknown' });
      }
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit();
  };

  const remove = (row: CartRow) => {
    const index = rows.findIndex((item) => item.productId === row.productId);
    const neighbour = rows[index + 1] ?? rows[index - 1];
    removeFromCart(row.productId);
    const removed = t('cart.removed', { name: row.name });
    // Oxirgisi — savat bo'sh holatga o'tadi: shuni ham aytamiz
    onAnnounce(neighbour ? removed : `${removed}. ${t('empty.cartTitle')}`);
    // Fokus yo'qolmasin: qo'shni qatorga (sahifa sakramaydi), u bo'lmasa — sarlavhaga
    window.setTimeout(() => focusRow(neighbour?.productId), 0);
  };

  // Umumiy xabar maydon xatosi bilan bir xil gapiradi: bo'shlari — «toʻldiring», noto'g'rilari — «tekshiring»
  const missingFields = FIELD_ORDER.filter((field) => errors[field]?.kind === 'missing');
  const invalidFields = FIELD_ORDER.filter((field) => errors[field]?.kind === 'invalid');
  const fieldList = (fields: FieldName[]) =>
    joinList(
      fields.map((field) => t(`cart.errors.fields.${field}`)),
      t('cart.errors.and'),
    );
  const telegram = telegramUrl(shop.telegram);
  const offerHref = localePath(locale, offerPath);
  // «… {link} …»: havola gap ichida (tilga qarab boshida, o'rtasida yoki oxirida)
  const [offerBefore = '', offerAfter = ''] = t('cart.offer').split('{link}');

  return (
    /*
      Savat ekranda turganda suzuvchi Telegram tugmasi yashiriladi (FE-02 S, maket Cart — savatda u yo'q): 390 px da u
      maydonlarning o'ng chetini (ism, telefon, hudud, izoh), miqdor «+» va «Buyurtma berish» ni yopardi — bosilsa
      maydon o'rniga Telegram ochilardi. Savatdan pastga (footerga) tushilganda tugma qaytadi.
    */
    <FloatingContactGuard>
      <form
        noValidate
        onSubmit={onSubmit}
        className="md:mt-6 md:grid md:grid-cols-[minmax(0,1fr)_340px] md:items-start md:gap-x-8 lg:grid-cols-[minmax(0,1fr)_380px]"
      >
        <div className="flex min-w-0 flex-col md:gap-6">
          <section
            aria-labelledby="cart-items-title"
            className="px-4 pt-1 md:rounded-panel md:border md:border-line md:px-6 md:py-1"
          >
            <h2 id="cart-items-title" className="sr-only">
              {t('cart.items')}
            </h2>
            <CartNotices
              price={quote.priceNotices}
              reduced={quote.reducedNotices}
              quoteError={quote.status === 'error'}
              onRetry={() => {
                // «Qayta urinish» xabar bilan birga yo'qoladi — fokus sarlavhaga
                document.getElementById('cart-title')?.focus({ preventScroll: true });
                quote.retry();
              }}
              unavailableCount={unavailableCount}
              locale={locale}
            />
            <ul>
              {rows.map((row) => (
                <CartItemRow
                  key={row.productId}
                  row={row}
                  onQuantity={(quantity) => setCartQuantity(row.productId, quantity)}
                  onRemove={() => remove(row)}
                />
              ))}
            </ul>
          </section>

          <CartSummary totals={totals} variant="mobile" className="mx-4 mt-4 rounded-2xl bg-surface p-4 md:hidden" />

          <section
            ref={formRef}
            aria-labelledby="checkout-title"
            className="flex flex-col gap-3.5 px-4 pt-7 md:gap-[18px] md:rounded-panel md:border md:border-line md:p-6"
          >
            <h2 id="checkout-title" className="font-display text-h2 font-extrabold md:text-[22px] md:leading-7">
              {t('cart.checkout')}
            </h2>
            {(missingFields.length > 0 || invalidFields.length > 0) && (
              <FormAlert>
                {missingFields.length > 0 && (
                  <>
                    <b>
                      {t(`cart.errors.summary.${pluralForm(locale, missingFields.length)}`, {
                        count: missingFields.length,
                      })}
                    </b>{' '}
                    {fieldList(missingFields)}.
                  </>
                )}
                {missingFields.length > 0 && invalidFields.length > 0 && ' '}
                {invalidFields.length > 0 && (
                  <>
                    <b>
                      {t(`cart.errors.invalidSummary.${pluralForm(locale, invalidFields.length)}`, {
                        count: invalidFields.length,
                      })}
                    </b>{' '}
                    {fieldList(invalidFields)}.
                  </>
                )}
              </FormAlert>
            )}
            <div className="flex flex-col gap-3.5 md:grid md:grid-cols-[repeat(auto-fit,minmax(240px,1fr))] md:gap-4">
              <TextField
                id={FIELD_ID.name}
                name="name"
                label={t('form.name')}
                placeholder={t('cart.namePlaceholder')}
                autoComplete="name"
                enterKeyHint="next"
                // Klaviaturadagi «keyingi» tugmasi Enter yuboradi — forma yuborilmaydi, telefonga o'tiladi
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  document.getElementById(FIELD_ID.phone)?.focus();
                }}
                maxLength={NAME_MAX}
                aria-required="true"
                value={draft.name}
                error={errors.name?.message}
                onChange={(event) => update('name', event.target.value)}
              />
              <PhoneField
                id={FIELD_ID.phone}
                name="phone"
                label={t('form.phone')}
                required
                value={draft.phone}
                error={errors.phone?.message}
                onChange={(digits) => update('phone', digits)}
              />
            </div>
            <DeliveryFields
              method={draft.method}
              zone={draft.zone}
              address={draft.address}
              subtotal={totals.subtotal}
              delivery={delivery}
              shop={shop}
              addressError={errors.address?.message}
              addressId={FIELD_ID.address}
              onMethod={(method: DeliveryMethod) => update('method', method)}
              onZone={(zone: DeliveryZone) => update('zone', zone)}
              onAddress={(address) => update('address', address)}
            />
            <CommentField
              value={draft.comment}
              error={errors.comment?.message}
              onChange={(value) => update('comment', value)}
            />
          </section>

          <PaymentNote className="mx-4 mt-[18px] md:hidden" />
        </div>

        <aside
          aria-label={t('cart.summary')}
          className="flex flex-col gap-4 px-4 pt-5 md:sticky md:top-24 md:px-0 md:pt-0"
        >
          <section className="flex flex-col gap-2.5 md:gap-3 md:rounded-panel md:bg-surface md:p-6">
            <h2 className="mb-1 font-display text-xl leading-[26px] font-extrabold max-md:hidden">
              {t('cart.summary')}
            </h2>
            <CartSummary totals={totals} variant="desktop" className="max-md:hidden" />
            {duplicate && (
              <div
                ref={duplicateRef}
                tabIndex={-1}
                role="alert"
                className="flex flex-col gap-3 rounded-field border border-warn bg-warn-soft p-3.5 text-sm leading-5 text-warn-ink outline-none"
              >
                <p>
                  <b>{t('cart.duplicate.title')}.</b> {t('cart.duplicate.text')}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="md"
                    onClick={() => {
                      keepFocus();
                      void submit(true);
                    }}
                    disabled={submitting}
                  >
                    {t('cart.duplicate.confirm')}
                  </Button>
                  <Button
                    size="md"
                    variant="outline"
                    onClick={() => {
                      keepFocus();
                      setDuplicate(false);
                    }}
                  >
                    {t('cart.duplicate.cancel')}
                  </Button>
                </div>
              </div>
            )}
            {submitError && (
              <SubmitErrorAlert
                error={submitError}
                onRetry={() => {
                  keepFocus();
                  void submit();
                }}
                disabled={submitting}
              />
            )}
            <button
              ref={submitRef}
              type="submit"
              data-toast-avoid
              // `disabled` emas: tugma fokusni yo'qotmasin (takror yuborishni `busy` to'xtatadi)
              aria-disabled={submitting || undefined}
              className="mt-1.5 flex min-h-14 w-full items-center justify-center gap-2 rounded-btn bg-brand px-3 text-base font-semibold text-white transition-colors hover:bg-ink aria-disabled:cursor-wait aria-disabled:opacity-80 max-md:mt-0"
            >
              {submitting ? (
                <>
                  <span
                    aria-hidden="true"
                    className="size-4 animate-spin rounded-full border-2 border-white border-t-transparent motion-reduce:animate-none"
                  />
                  {t('cart.submitting')}
                </>
              ) : (
                <span>
                  {t('cart.submit')}
                  <span className="md:hidden"> · {formatPrice(totals.total, locale)}</span>
                </span>
              )}
            </button>
            <p className="text-center text-xs leading-[18px] text-muted">
              {offerBefore}
              <a href={offerHref} target="_blank" rel="noopener" className="text-brand">
                {t('cart.offerLink')}
                <span className="sr-only"> {t('cart.newTab')}</span>
              </a>
              {offerAfter}
            </p>
          </section>
          <PaymentNote className="max-md:hidden" />
          {telegram && (
            <ContactLink
              href={telegram}
              className="flex h-12 items-center justify-center gap-2 rounded-btn-sm border border-field bg-white text-[15px] font-semibold text-ink no-underline hover:bg-surface hover:text-ink max-md:hidden"
            >
              <TelegramIcon size={18} />
              {t('cart.askTelegram')}
            </ContactLink>
          )}
        </aside>
      </form>
    </FloatingContactGuard>
  );
}

/** Qatorning birinchi ko'rinib turgan tugma yoki havolasiga fokus; qator yo'q bo'lsa — sarlavhaga */
function focusRow(productId: number | undefined) {
  const row = productId === undefined ? null : document.querySelector(`[data-cart-row="${productId}"]`);
  const target = row
    ? Array.from(row.querySelectorAll<HTMLElement>('a[href]:not([tabindex="-1"]), button:not(:disabled)')).find(
        (element) => element.getClientRects().length > 0,
      )
    : undefined;
  (target ?? document.getElementById('cart-title'))?.focus({ preventScroll: !target });
}

/** «ism, telefon raqam va manzil» */
function joinList(parts: string[], and: string): string {
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')}${and}${parts[parts.length - 1]}`;
}

function CommentField({
  value,
  error,
  onChange,
}: {
  value: string;
  error?: string | null;
  onChange: (value: string) => void;
}) {
  const t = useT();
  const id = FIELD_ID.comment;
  const near = value.length >= COMMENT_MAX - 100;
  const describedBy = [error ? `${id}-message` : null, near ? `${id}-count` : null].filter(Boolean).join(' ');
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {t('cart.comment')} <span className="text-caption font-normal text-muted">{t('cart.optional')}</span>
      </label>
      <textarea
        id={id}
        name="comment"
        rows={3}
        maxLength={COMMENT_MAX}
        placeholder={t('cart.commentPlaceholder')}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        onChange={(event) => onChange(event.target.value)}
        className={fieldClass(Boolean(error), 'resize-none px-3.5 py-3 leading-[22px]')}
      />
      {error && (
        <span id={`${id}-message`} className="text-caption font-medium text-sale">
          {error}
        </span>
      )}
      {near && (
        <span id={`${id}-count`} className="self-end text-caption text-muted tabular-nums">
          {t('cart.commentCount', { count: value.length, max: COMMENT_MAX })}
        </span>
      )}
    </div>
  );
}

/** «Saytda to'lov olinmaydi…» (Cart, DesktopCart) */
function PaymentNote({ className }: { className?: string }) {
  const t = useT();
  return (
    <p
      className={cn(
        'flex gap-2.5 rounded-xl bg-ok-soft p-3.5 text-sm leading-[21px] md:rounded-card md:px-4',
        className,
      )}
    >
      <InfoIcon size={20} className="mt-px shrink-0 text-ok" />
      <span>{t('cart.paymentNote')}</span>
    </p>
  );
}

function CartNotices({
  price,
  reduced,
  quoteError,
  onRetry,
  unavailableCount,
  locale,
}: {
  price: PriceNotice[];
  reduced: ReducedNotice[];
  quoteError: boolean;
  onRetry: () => void;
  unavailableCount: number;
  locale: Locale;
}) {
  const t = useT();
  const box = 'mt-3 flex flex-col gap-1 rounded-field bg-warn-soft px-3.5 py-3 text-sm leading-5 text-warn-ink md:mt-5';
  return (
    // Bo'sh bo'lsa ham sahifada turadi (yashirilmaydi): ekran o'quvchi faqat oldindan bor hududdagi o'zgarishni o'qiydi
    <div role="status">
      {price.length > 0 && (
        <div className={box}>
          <b>{t('cart.priceChanged')}</b>
          <ul>
            {price.map((notice) => (
              <li key={notice.productId}>
                {t('cart.priceChangedItem', {
                  name: notice.name,
                  was: formatPrice(notice.was, locale),
                  now: formatPrice(notice.now, locale),
                })}
              </li>
            ))}
          </ul>
          <span>{t('cart.priceChangedHint')}</span>
        </div>
      )}
      {reduced.length > 0 && (
        <ul className={box}>
          {reduced.map((notice) => (
            <li key={notice.productId}>{t('cart.reduced', { name: notice.name, count: notice.count })}</li>
          ))}
        </ul>
      )}
      {unavailableCount > 0 && <p className={box}>{t('cart.excluded', { count: unavailableCount })}</p>}
      {quoteError && (
        <div className={cn(box, 'flex-row flex-wrap items-center justify-between gap-2')}>
          <span>{t('cart.quoteError')}</span>
          <Button size="md" variant="outline" onClick={onRetry} className="bg-white">
            {t('common.retry')}
          </Button>
        </div>
      )}
    </div>
  );
}

const SUBMIT_ERROR_KEY: Record<Exclude<SubmitError['kind'], 'rateLimited' | 'items'>, MessageKey> = {
  unavailable: 'cart.submitError.unavailable',
  cartProblems: 'cart.submitError.cartProblems',
  priceChanged: 'cart.submitError.priceChanged',
  empty: 'cart.submitError.empty',
  unknown: 'cart.submitError.unknown',
};

function SubmitErrorAlert({
  error,
  onRetry,
  disabled,
}: {
  error: SubmitError;
  onRetry: () => void;
  disabled: boolean;
}) {
  const t = useT();
  let message: ReactNode;
  if (error.kind === 'rateLimited') {
    message = error.seconds
      ? t('cart.submitError.rateLimited', { seconds: error.seconds })
      : t('cart.submitError.rateLimitedSoon');
  } else if (error.kind === 'items') {
    message = t('cart.submitError.items', { message: error.message });
  } else {
    message = t(SUBMIT_ERROR_KEY[error.kind]);
  }
  return (
    <FormAlert>
      <span className="flex flex-col items-start gap-2">
        {message}
        {error.kind === 'unavailable' && (
          <button
            type="button"
            onClick={onRetry}
            disabled={disabled}
            className="hit-area h-9 rounded-[10px] border border-sale bg-white px-3 text-[13px] font-semibold text-sale"
          >
            {t('common.retry')}
          </button>
        )}
      </span>
    </FormAlert>
  );
}
