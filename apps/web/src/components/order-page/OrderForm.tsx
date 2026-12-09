'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { MinusIcon, PlusIcon, TelegramIcon } from '@/components/icons';
import { ContactLink } from '@/components/layout/ContactLink';
import { Button, buttonClass } from '@/components/ui/Button';
import { FormAlert } from '@/components/ui/Notice';
import { PhoneField } from '@/components/ui/PhoneField';
import { TextField } from '@/components/ui/TextField';
import { useLocale, useT } from '@/i18n/provider';
import { readAttribution } from '@/lib/analytics/attribution';
import { createOrder, orderFailure } from '@/lib/api/orders';
import { formatPrice } from '@/lib/format';
import { purchaseVisitor, trackInitiateCheckout } from '@/lib/meta/checkout';
import { newEventId } from '@/lib/meta/track';
import { clearDraft, loadAttempt, loadDraft, saveAttempt, saveDraft, type OrderAttempt } from '@/lib/order-page/draft';
import {
  ADDRESS_MAX,
  buildOrderBody,
  firstInvalidField,
  mapServerFieldErrors,
  NAME_MAX,
  orderFieldId,
  orderSignature,
  validateOrderForm,
  type OrderField,
  type OrderFieldErrors,
  type OrderFormValues,
} from '@/lib/order-page/form';
import { orderSuccessBasePath, orderSuccessPath } from '@/lib/order-page/paths';
import { phoneDigits } from '@/lib/phone';
import { clampQuantity } from '@/lib/product';
import { useKeepSubmitVisible } from './useKeepSubmitVisible';

interface OrderFormProps {
  productId: number;
  slug: string;
  /**
   * Buyurtma narxi — API buyurtmada oladigani (`salePrice ?? price`). Aksiya muddati o'tgach sahifadagi narx darhol
   * asosiyga qaytadi, API esa chegirmani aksiya tekshiruvi (≤30 s) o'chirgandan keyin — forma shu oraliqda ham server
   * bilan bir xil narxni yuboradi va jamida ko'rsatadi (ikki marta, qarama-qarshi «Narx o'zgardi» chiqmaydi).
   */
  unitPrice: number;
  /** Ko'pi bilan nechta (qoldiq, «buyurtma asosida» — 99) */
  maxQuantity: number;
  /** Xato bo'lsa — muqobil yo'l (Telegramda yozish), mahsulot nomi va havolasi bilan */
  telegramHref: string | null;
  /** Rozilik matnidagi havolalar (nashr etilmagan sahifa — oddiy matn) */
  offerHref: string | null;
  privacyHref: string | null;
}

type Status =
  | { kind: 'idle' }
  | { kind: 'submitting' }
  /** Buyurtma qabul qilindi, rahmat sahifasiga o'tilmoqda */
  | { kind: 'done' }
  | { kind: 'error'; message: string; retry: boolean; contact?: boolean }
  | { kind: 'duplicate' }
  | { kind: 'priceChanged'; was: number; now: number; total: number };

const EMPTY: OrderFormValues = { name: '', phone: '', address: '', quantity: 1 };

/*
 * Qoralama `useSyncExternalStore` orqali: serverda va gidratsiyada — yo'q, keyin `sessionStorage` dagisi. Snapshot
 * bir xil obyekt bo'lishi kerak (har chaqiruvda yangi obyekt — cheksiz qayta chizish), shuning uchun keshlanadi.
 */
const draftCache = new Map<number, Partial<OrderFormValues> | null>();
const subscribeNever = () => () => {};
const noDraft = () => null;
const onClient = () => true;
const onServer = () => false;
function draftSnapshot(productId: number) {
  if (!draftCache.has(productId)) draftCache.set(productId, loadDraft(productId));
  return draftCache.get(productId) ?? null;
}
function forgetDraftSnapshot(productId: number) {
  draftCache.delete(productId);
}
/** Gidratsiyagacha yozilgan qiymatlar — qoralama ustidan (keyingi chizish snapshot'ni o'qiydi) va sessiyaga */
function adoptTyped(productId: number, typed: Partial<OrderFormValues>) {
  const merged = { ...EMPTY, ...draftSnapshot(productId), ...typed };
  draftCache.set(productId, merged);
  saveDraft(productId, merged);
}

const stepButton =
  'flex size-11 items-center justify-center text-ink disabled:cursor-not-allowed disabled:text-placeholder-ink';

/**
 * Buyurtma formasi (FE-08, maket MobileOrderPage / DesktopOrderPage, xatolar — SiteStates):
 * miqdor, ism va telefon (majburiy), manzil (ixtiyoriy), jami va «Buyurtma berish».
 *
 * - Bo'sh yoki chala yuborish — har maydon ostida xato, fokus birinchi xatoga (API ga so'rov ketmaydi).
 * - Takroriy bosish: yuborilayotganda tugma o'chadi va bir xil ma'lumot bir xil `Idempotency-Key` bilan ketadi —
 *   3 marta bosish ham, internet uzilib qayta yuborish ham, javob yo'qolib sahifa qayta yuklangandan keyin yuborish
 *   ham bitta buyurtma (kalit qoralama bilan `sessionStorage` da).
 * - JS yuklanmaguncha tugma yubormaydi: brauzerning oddiy GET yuborishi sahifani utm/fbclid siz qayta ochardi.
 * - Internet uzilsa — xabar va «Qayta urinish», kiritilgan ma'lumot qoladi (sessiya qoralamasida ham).
 * - Sahifa ochiq turganda narx o'zgarsa (aksiya tugadi) — yuborishda yangi narx ko'rsatilib tasdiq so'raladi.
 * - Shu raqamdan hozirgina buyurtma bo'lsa — «Yana bitta buyurtma berasizmi?».
 * - Meta: forma to'ldirila boshlaganda (tahrirsiz yuborilsa — yuborishda) `InitiateCheckout` — urinish uchun bir marta
 *   (qayta yuklansa, oferta sahifasidan qaytilsa ham); Purchase — rahmat sahifasida.
 * - JS yuklanguncha yozilgan yoki avtomatik to'ldirilgan qiymatlar gidratsiyada yo'qolmaydi.
 * - Muvaffaqiyat — rahmat sahifasi alohida manzilda (`/success`), `replace` bilan: «Orqaga» to'ldirilgan formaga
 *   qaytarmaydi.
 */
/** Yuborish boshlangan joy: fokusdagi element, maydon qiymati va fokus asosiy tugmaga ataylab qo'yilganmi */
type SentFrom = { element: Element | null; value: string | null; keptFocus: boolean };

export function OrderForm({
  productId,
  slug,
  unitPrice,
  maxQuantity,
  telegramHref,
  offerHref,
  privacyHref,
}: OrderFormProps) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const ids = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const pinnedRef = useRef<HTMLDivElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);

  // Shu tabda avval kiritilgan ma'lumot (qoralama): server HTML va gidratsiya — bo'sh forma (HTML farqi yo'q), keyin
  // o'sha maydonlarga qo'yiladi. Forma qayta yaratilmaydi: yangi DOM tugunlari LCP ni JS tugaguncha surardi.
  const draft = useSyncExternalStore(subscribeNever, () => draftSnapshot(productId), noDraft);
  /** Gidratsiyadan keyin `true` — shungacha «Buyurtma berish» oddiy tugma (forma brauzer tomonidan yuborilmaydi) */
  const hydrated = useSyncExternalStore(subscribeNever, onClient, onServer);
  /** Mijoz o'zgartirgan qiymatlar; o'zgartirmaguncha — qoralama yoki bo'sh forma */
  const [edited, setEdited] = useState<OrderFormValues | null>(null);
  const values = edited ?? (draft ? { ...EMPTY, ...draft } : EMPTY);
  const [errors, setErrors] = useState<OrderFieldErrors>({});
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  /** Mijoz ko'rgan (tasdiqlagan) narx — server narxi boshqacha bo'lsa, yuborishda tasdiq so'raladi */
  const [agreedPrice, setAgreedPrice] = useState(unitPrice);

  const inFlight = useRef(false);
  /**
   * Yuborish qayerdan boshlangan: fokusdagi element va (maydon bo'lsa) uning qiymati. Javob kelganda fokus xabar yoki
   * savolga faqat mijoz o'sha joyda, hech narsani o'zgartirmay turgan bo'lsa ko'chiriladi. `keptFocus` — bosilgan
   * tugma («Qayta urinish», savol tugmalari) o'zi bilan yo'qoladi, fokus ataylab asosiy tugmaga qo'yilgan.
   */
  const sentFrom = useRef<SentFrom | null>(null);
  /**
   * Javob (xato yoki savol) keldi, lekin hali chizilmadi: `sentFrom` shu yerga olinadi va fokus effekti uni ishlatguncha
   * yangi yuborish yo'q. Aks holda 409 kelgan payt Enter bosib turilsa — eski holatdagi forma yana oddiy POST
   * yuborardi, yangi `sentFrom` ni esa eski javobning effekti ishlatib yuborardi (fokus savolga, savol yo'qoladi —
   * fokus `<body>` ga tushardi).
   */
  const settling = useRef<SentFrom | null>(null);
  /**
   * Enter bosib turilibdi (klaviaturaning avtomatik takrori): xato yoki maydon xatosidan keyin fokus «Qayta urinish»
   * ga yoki maydonga o'tadi va takrorlangan Enter formani qayta-qayta yuborardi (400, 503, 429 — har biri yangi
   * POST). Yuborish faqat Enter qo'yib yuborilib, qayta bosilganda.
   */
  const heldEnter = useRef(false);
  /** Buyurtma urinishi (InitiateCheckout belgisi va Idempotency-Key) — qoralama bilan `sessionStorage` da */
  const attempt = useRef<OrderAttempt | null>(null);
  const started = useRef(false);

  const quantity = clampQuantity(values.quantity, maxQuantity);
  const total = unitPrice * quantity;
  const busy = status.kind === 'submitting' || status.kind === 'done';
  /** Savol ochiq: takroriy buyurtma yoki yangi narx */
  const question = status.kind === 'duplicate' || status.kind === 'priceChanged';

  useKeepSubmitVisible(formRef, submitRef, pinnedRef);

  useEffect(() => {
    if (edited) saveDraft(productId, { ...edited, quantity: clampQuantity(edited.quantity, maxQuantity) });
  }, [edited, productId, maxQuantity]);

  // Sahifadan chiqilganda keshdagi qoralama unutiladi — qaytilganda (oferta sahifasidan) yangisi o'qiladi
  useEffect(() => () => forgetDraftSnapshot(productId), [productId]);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      heldEnter.current = event.key === 'Enter' && event.repeat;
    };
    const onKeyUp = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Enter') heldEnter.current = false;
    };
    const onPointer = () => {
      heldEnter.current = false;
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('pointerdown', onPointer, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('pointerdown', onPointer, true);
    };
  }, []);

  // Brauzer keshidan qaytilganda (bfcache) forma «yuborilmoqda» holatida qotib qolmasin
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      inFlight.current = false;
      settling.current = null;
      setStatus({ kind: 'idle' });
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  /*
   * Javob kelganda fokus faqat mijoz yuborilgan joyda, hech narsani o'zgartirmay turgan bo'lsa ko'chiriladi
   * (`sentFrom`). So'rov ketayotganda boshqa maydonga o'tib (yoki o'sha maydonda davom etib) yozayotgan bo'lsa — fokus
   * joyida qoladi: aks holda belgilar tugmaga ketadi, bo'shliq yoki Enter yarim ma'lumot bilan qayta yuboradi yoki
   * savolni (takroriy buyurtma, yangi narx) mijoz ko'rmasdan tasdiqlaydi. Xabarni `role="alert"` baribir o'qitadi.
   * - Savol — fokus savolning o'ziga (`alertdialog`, savatdagidek). APG/ARIA fokusni dialog ichidagi elementga berishni
   *   tavsiya qiladi; konteynerga ataylab beriladi: tasdiqlash tugmasida turgan fokusni tasodifiy Enter yoki bo'shliq
   *   takroriy buyurtma / yangi narx bilan yuborardi. Ekran o'quvchi nom va tavsifni (sarlavha va matn) o'qiydi.
   * - Xato maydondan yuborilganda (telefonda klaviatura ochiq: ixcham «Buyurtma berish» yoki Enter) — xabar
   *   klaviatura va ixcham tugma ostida qolmasin: fokus xabardagi birinchi tugma yoki havolaga («Qayta urinish»;
   *   tugaganda — «Telegramda yozish»), ular bo'lmasa xabarning o'ziga; klaviatura yopiladi. Asl tugma bosilganda fokus tugmada qoladi — xabar uning ustida.
   * - «Qayta urinish» yoki savol tugmasidan yuborilgan bo'lsa (fokus shu paytda asosiy tugmada) — yangi xabarga.
   * `useLayoutEffect`: fokus javob chizilgan commit'ning o'zida ko'chadi — bosib turilgan Enter oraliqda formani yana
   * yubora olmaydi.
   */
  useLayoutEffect(() => {
    const from = settling.current;
    if (!from) return;
    settling.current = null;
    if (!question && status.kind !== 'error') return;
    const active = document.activeElement;
    const form = formRef.current;
    if (!form || !active || active !== from.element) return;
    if (active !== document.body && !form.contains(active)) return;
    const field = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement;
    if (field && active.value !== from.value) return;
    if (question) {
      dialogRef.current?.focus();
      return;
    }
    if (!field && !from.keptFocus) return;
    const box = alertRef.current;
    (box?.querySelector<HTMLElement>('button, a[href]') ?? box)?.focus();
  }, [status, question]);

  /** Shu mahsulot bo'yicha joriy urinish: avvalgisi (qayta yuklashdan oldin) yoki yangisi */
  const currentAttempt = () => {
    attempt.current ??= loadAttempt(productId) ?? { id: newEventId() };
    return attempt.current;
  };

  const begin = (nextQuantity: number) => {
    if (started.current) return;
    started.current = true;
    const current = currentAttempt();
    saveAttempt(productId, current);
    trackInitiateCheckout(`order-page:${productId}:${current.id}`, {
      contentIds: [productId],
      value: unitPrice * nextQuantity,
      numItems: nextQuantity,
    });
  };

  /*
   * JS yuklanguncha yozilgan yoki brauzer avtomatik to'ldirgan qiymatlar. Server HTML idagi forma sekin internetda
   * bir necha soniya JS siz turadi. React bu qiymatlarni bilmaydi: gidratsiyadan keyingi birinchi chizishda (qoralama,
   * `hydrated`) maydonlarga bo'sh holat yozardi — React 19 gidratsiyagacha kiritilgan matnni qayta o'ynatmaydi.
   * Gidratsiya commit'ida, o'sha chizishdan oldin, DOM dagi qiymatlar qoralamaga qo'shiladi — keyingi chizish ularni
   * qoralama sifatida o'sha maydonlarga qo'yadi. Oddiy (client) mount da `hydrated` — true, hech narsa qilinmaydi.
   */
  useLayoutEffect(() => {
    const form = formRef.current;
    if (hydrated || !form) return;
    const domValue = (field: OrderField) =>
      form.querySelector<HTMLInputElement>(`#${orderFieldId(field)}`)?.value ?? '';
    const typed: Partial<OrderFormValues> = {};
    const name = domValue('name');
    const phone = phoneDigits(domValue('phone'));
    const address = domValue('address');
    if (name) typed.name = name;
    if (phone) typed.phone = phone;
    if (address) typed.address = address;
    if (Object.keys(typed).length > 0) adoptTyped(productId, typed);
  }, [hydrated, productId]);

  const update = (patch: Partial<OrderFormValues>, field?: OrderField) => {
    setEdited((prev) => ({ ...(prev ?? values), ...patch }));
    if (field && errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
    // Ma'lumot o'zgardi — avvalgi savol (takror buyurtma, yangi narx) endi o'rinli emas
    if (status.kind === 'duplicate' || status.kind === 'priceChanged') setStatus({ kind: 'idle' });
    begin(patch.quantity ?? quantity);
  };

  const focusField = (field: OrderField | null) => {
    if (!field) return;
    const input = document.getElementById(orderFieldId(field));
    input?.focus();
  };

  /** Javob holati chizilguncha yuborish bloklanadi; fokus effekti yuborilgan joyni shu yerdan oladi */
  const settle = () => {
    settling.current = sentFrom.current ?? { element: null, value: null, keptFocus: false };
    sentFrom.current = null;
  };

  const fail = (error: unknown, sentPrice: number) => {
    settle();
    const failure = orderFailure(error);
    switch (failure.kind) {
      case 'fields': {
        const mapped = mapServerFieldErrors(failure.fields);
        setErrors(mapped.errors);
        const first = firstInvalidField(mapped.errors);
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
        const change = failure.priceChanges.find((item) => item.productId === productId);
        const now = change?.now ?? unitPrice;
        setStatus({ kind: 'priceChanged', was: change?.was ?? sentPrice, now, total: failure.total ?? now * quantity });
        // Sahifadagi narx va taymer ham yangilansin
        router.refresh();
        return;
      }
      case 'cartProblems': {
        const problem = failure.problems.find((item) => item.productId === productId);
        const available = problem?.code === 'INSUFFICIENT_STOCK' ? (problem.available ?? 0) : 0;
        if (available > 0) {
          setEdited((prev) => {
            const current = prev ?? values;
            return { ...current, quantity: Math.min(current.quantity, available) };
          });
          setStatus({ kind: 'error', message: t('orderPage.errors.notEnough', { count: available }), retry: false });
        } else {
          setStatus({ kind: 'error', message: t('orderPage.errors.soldOut'), retry: false, contact: true });
        }
        // Qoldiq yoki holat o'zgargan — sahifa serverdan qayta chiziladi (tugagan bo'lsa — «Tugadi» holati)
        router.refresh();
        return;
      }
      case 'rateLimited': {
        const seconds = failure.retryAfterSeconds ? Math.ceil(failure.retryAfterSeconds) : null;
        setStatus({
          kind: 'error',
          message: seconds ? t('orderPage.errors.rateLimited', { seconds }) : t('orderPage.errors.rateLimitedShort'),
          retry: true,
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

  const send = async (options: { confirmDuplicate?: boolean; price?: number; keptFocus?: boolean } = {}) => {
    if (inFlight.current || settling.current || heldEnter.current || status.kind === 'done') return;
    // Savol ochiq (takroriy buyurtma, yangi narx): maydonda Enter yoki asosiy tugma qayta yubormaydi (javob yana 409) —
    // savolga qaytaradi, ixcham tugmadagi «Savolni koʻrish» kabi. Tasdiq va «Bekor qilish» — savol tugmalarida.
    if (question && !options.keptFocus) {
      dialogRef.current?.focus();
      return;
    }
    const invalid = validateOrderForm(values);
    const first = firstInvalidField(invalid);
    if (first) {
      setErrors(invalid);
      setStatus({ kind: 'idle' });
      focusField(first);
      return;
    }
    const active = document.activeElement;
    sentFrom.current = {
      element: active,
      value: active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement ? active.value : null,
      keptFocus: options.keptFocus ?? false,
    };
    // Forma tahrir qilinmay yuborilsa ham (gidratsiyagacha yozilgan, avtoto'ldirish) — urinish uchun bir marta
    begin(quantity);
    const price = options.price ?? agreedPrice;
    // Sahifa ochiq turganda narx yangilangan (aksiya tugadi) — avval mijozdan so'raladi
    if (options.price === undefined && price !== unitPrice) {
      settle();
      setStatus({ kind: 'priceChanged', was: price, now: unitPrice, total });
      return;
    }

    const body = buildOrderBody({
      values: { ...values, quantity },
      productId,
      price,
      locale,
      // Reklama manbasi (utm, fbclid) — `AttributionCapture` saqlagani, yuborish paytida (META-05)
      attribution: readAttribution(),
      // Server Purchase (META-03) manzili — rahmat sahifasi (tokensiz), Pixel Purchase bilan bir yo'l: «URL ichida
      // /success» custom conversion (META-06 TC7) bloklovchi Pixel'ni to'xtatgan buyurtmani ham sanaydi. `fbc` —
      // cookie yoki buyurtmadagi `fbclid` dan, bu manzildan emas
      meta: { ...purchaseVisitor(), pageUrl: `${window.location.origin}${orderSuccessBasePath(locale, slug)}` },
      confirmDuplicate: options.confirmDuplicate,
    });
    const signature = orderSignature(body);
    const current = currentAttempt();
    if (current.idempotency?.signature !== signature) current.idempotency = { signature, key: newEventId() };
    const key = current.idempotency.key;
    saveAttempt(productId, current);

    inFlight.current = true;
    setErrors({});
    setStatus({ kind: 'submitting' });
    try {
      const receipt = await createOrder(body, key);
      clearDraft(productId);
      attempt.current = null;
      setStatus({ kind: 'done' });
      router.replace(orderSuccessPath(locale, slug, receipt.publicToken));
    } catch (error) {
      inFlight.current = false;
      fail(error, price);
    }
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void send();
  };

  // Ism maydonidagi «Keyingi» (Enter) — telefonga o'tadi, formani yubormaydi (Android `enterkeyhint` bilan Enter yuboradi)
  const nameKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    focusField('phone');
  };

  /**
   * Bosilgan tugma o'zi bilan yo'qoladi («Qayta urinish», savol tugmalari) — fokus `<body>` ga tushmasin (ekran
   * o'quvchi joyini yo'qotmaydi): asosiy tugmaga («Yuborilmoqda…»), savatdagi `keepFocus` kabi
   */
  const keepFocus = () => submitRef.current?.focus({ preventScroll: true });

  const confirmPrice = (now: number) => {
    keepFocus();
    setAgreedPrice(now);
    void send({ price: now, keptFocus: true });
  };

  const cancelQuestion = () => {
    keepFocus();
    setStatus({ kind: 'idle' });
  };

  return (
    <form ref={formRef} noValidate onSubmit={onSubmit} aria-busy={busy} className="flex flex-col gap-3.5">
      <div>
        <h2 className="font-display text-h2 font-extrabold">{t('orderPage.form.title')}</h2>
        <p className="mt-1 text-sm leading-[21px] text-muted">{t('orderPage.form.subtitle')}</p>
      </div>

      <div className="flex items-center justify-between gap-3">
        <span id={`${ids}-qty`} className="text-sm font-semibold">
          {t('orderPage.form.quantity')}
        </span>
        <div
          role="group"
          aria-labelledby={`${ids}-qty`}
          className="flex items-center rounded-field border border-field bg-white"
        >
          <button
            type="button"
            aria-label={t('product.decrease')}
            disabled={quantity <= 1 || busy}
            onClick={() => update({ quantity: quantity - 1 })}
            className={stepButton}
          >
            <MinusIcon size={18} />
          </button>
          <span aria-live="polite" className="min-w-8 text-center text-[15px] font-semibold tabular-nums">
            {quantity}
          </span>
          <button
            type="button"
            aria-label={t('product.increase')}
            disabled={quantity >= maxQuantity || busy}
            onClick={() => update({ quantity: quantity + 1 })}
            className={stepButton}
          >
            <PlusIcon size={18} />
          </button>
        </div>
      </div>

      <TextField
        id={orderFieldId('name')}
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
        className="[&_input]:h-[50px] [&_input]:text-base"
      />
      <PhoneField
        id={orderFieldId('phone')}
        label={t('orderPage.form.phone')}
        required
        value={values.phone}
        onChange={(digits) => update({ phone: digits }, 'phone')}
        error={errors.phone ? t(`orderPage.errors.${errors.phone}`) : null}
        className="[&_input]:text-base [&>span:first-of-type]:h-[50px]"
      />
      <TextField
        id={orderFieldId('address')}
        label={
          <>
            {t('orderPage.form.address')} <span className="font-normal text-muted">{t('orderPage.form.optional')}</span>
          </>
        }
        placeholder={t('orderPage.form.addressPlaceholder')}
        autoComplete="street-address"
        enterKeyHint="send"
        maxLength={ADDRESS_MAX}
        value={values.address}
        onChange={(event) => update({ address: event.target.value }, 'address')}
        error={errors.address ? t(`orderPage.errors.${errors.address}`) : null}
        className="[&_input]:h-[50px] [&_input]:text-base"
      />

      <p className="flex items-baseline justify-between gap-3 pt-1">
        <span className="text-sm text-muted">{t('orderPage.form.total')}</span>
        <span className="font-display text-xl font-extrabold whitespace-nowrap tabular-nums">
          {formatPrice(total, locale)}
        </span>
      </p>

      {status.kind === 'duplicate' && (
        <Confirm
          title={t('orderPage.duplicate.title')}
          text={t('orderPage.duplicate.text')}
          confirmLabel={t('orderPage.duplicate.confirm')}
          cancelLabel={t('orderPage.duplicate.cancel')}
          dialogRef={dialogRef}
          onConfirm={() => {
            keepFocus();
            void send({ confirmDuplicate: true, keptFocus: true });
          }}
          onCancel={cancelQuestion}
        />
      )}
      {status.kind === 'priceChanged' && (
        <Confirm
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
          dialogRef={dialogRef}
          onConfirm={() => confirmPrice(status.now)}
          onCancel={cancelQuestion}
        />
      )}
      {status.kind === 'error' && (
        <div ref={alertRef} tabIndex={-1} className="outline-none">
          <FormAlert>
            <p>{status.message}</p>
            {(status.retry || (status.contact && telegramHref)) && (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {status.retry && (
                  <button
                    type="button"
                    onClick={() => {
                      // Bosib turilgan Enter (fokus xatodan keyin shu tugmaga keldi) — bosish emas
                      if (heldEnter.current) return;
                      // Yuborilayotganda fokus asosiy tugmada («Yuborilmoqda…»), yana xato — yangi shu tugmada
                      keepFocus();
                      void send({ keptFocus: true });
                    }}
                    className="flex min-h-11 items-center rounded-[10px] border border-sale bg-white px-3 text-[13px] font-semibold text-sale hover:bg-sale-soft"
                  >
                    {t('orderPage.errors.retry')}
                  </button>
                )}
                {status.contact && telegramHref && (
                  <ContactLink
                    href={telegramHref}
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

      {/*
        Yuborilayotganda `disabled` emas, `aria-disabled`: fokus tugmada qoladi, bosish e'tiborsiz qoldiriladi.
        Gidratsiyagacha `type="button"`: bosilsa (yoki maydonda Enter) brauzer formani GET bilan yubormaydi.
      */}
      <button
        ref={submitRef}
        type={hydrated ? 'submit' : 'button'}
        data-toast-avoid
        aria-disabled={busy || undefined}
        className={buttonClass(
          { block: true },
          'h-14 aria-disabled:cursor-progress aria-disabled:bg-brand aria-disabled:text-white aria-disabled:opacity-80',
        )}
      >
        {busy ? t('orderPage.form.submitting') : t('orderPage.form.submit')}
      </button>
      <p className="text-center text-xs leading-[18px] text-muted">
        <Consent template={t('orderPage.form.consent')} offerHref={offerHref} privacyHref={privacyHref} />
      </p>

      {/*
        Kichik telefonda klaviatura «Buyurtma berish» ni yopsa — ko'rinadigan qism pastida ixcham nusxasi
        (`useKeepSubmitVisible` ko'rsatadi va joylaydi). Asl tugmani bosadi; bosilganda fokus maydonda qoladi
        (klaviatura yopilib-ochilmaydi). Ekran o'quvchi va Tab uchun asl tugma bor — nusxa ulardan yashirin.
        Javob kelganda fokus yuborilgan maydonda bo'lmasa yoki qiymati o'zgargan bo'lsa, fokus olinmaydi — xabar yoki
        savol klaviatura va shu panel ostida qolishi mumkin, shuning uchun panelning o'zi ko'rsatadi:
        - yuborish xatosidan keyin — «Qayta urinish» (bosilsa qayta yuboradi);
        - savol (takroriy buyurtma, yangi narx) ochiq — «Savolni koʻrish»: qayta yubormaydi (tasdiqsiz ortiqcha so'rov),
          fokus savolga o'tadi — klaviatura yopiladi, savol ko'rinadi.
      */}
      <div
        ref={pinnedRef}
        aria-hidden
        data-toast-avoid
        className="fixed inset-x-0 top-0 z-40 hidden border-t border-line bg-white px-4 py-2 data-pinned:block"
      >
        <button
          type="button"
          tabIndex={-1}
          aria-disabled={busy || undefined}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => (question ? dialogRef.current?.focus() : submitRef.current?.click())}
          className={buttonClass(
            { block: true },
            'h-12 aria-disabled:cursor-progress aria-disabled:bg-brand aria-disabled:text-white aria-disabled:opacity-80',
          )}
        >
          {busy
            ? t('orderPage.form.submitting')
            : question
              ? t('orderPage.form.showQuestion')
              : status.kind === 'error' && status.retry
                ? t('orderPage.errors.retry')
                : t('orderPage.form.submit')}
        </button>
      </div>
    </form>
  );
}

/** «Tugmani bosib, {offer} va {privacy}ga rozilik bildirasiz» — o'rinlarga havolalar */
function Consent({
  template,
  offerHref,
  privacyHref,
}: {
  template: string;
  offerHref: string | null;
  privacyHref: string | null;
}) {
  const t = useT();
  const parts = template.split(/\{(offer|privacy)\}/);
  return (
    <>
      {parts.map((part, index) => {
        if (index % 2 === 0) return part;
        const href = part === 'offer' ? offerHref : privacyHref;
        const label = part === 'offer' ? t('orderPage.form.consentOffer') : t('orderPage.form.consentPrivacy');
        return href ? (
          <Link key={part} href={href} className="text-brand underline underline-offset-2 hover:text-ink">
            {label}
          </Link>
        ) : (
          label
        );
      })}
    </>
  );
}

interface ConfirmProps {
  title: string;
  text: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  /** Savolning o'zi (fokus shunga: «Ha» tugmasiga emas — tasodifiy Enter tasdiqlamasin) */
  dialogRef: RefObject<HTMLDivElement | null>;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Formadagi savol: takroriy buyurtma yoki yangi narx (SiteStates xato bloki ko'rinishida, ikki tugma bilan) */
function Confirm({ title, text, confirmLabel, cancelLabel, dialogRef, onConfirm, onCancel }: ConfirmProps) {
  const titleId = useId();
  const textId = useId();
  return (
    <div
      ref={dialogRef}
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={textId}
      tabIndex={-1}
      className="flex flex-col gap-3 rounded-field border border-sale-line bg-sale-soft px-3.5 py-3 text-sm leading-5 text-sale-ink outline-none"
    >
      <div>
        <p id={titleId} className="font-semibold">
          {title}
        </p>
        <p id={textId} className="mt-0.5">
          {text}
        </p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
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
