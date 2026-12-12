import { Alert, App, Button, Input, Result, Select, Spin } from 'antd';
import { useEffect, useEffectEvent, useRef, useState, type ReactNode, type Ref, type RefObject } from 'react';
import { Link, useLocation } from 'react-router';
import { ApiError, errorMessage, NetworkError } from '@/api/client';
import {
  ADMIN_NOTE_MAX,
  fetchOrder,
  OrderErrorCode,
  updateOrder,
  type OrderDetails,
  type OrderStatus,
  type OrderUpdate,
} from '@/api/orders';
import { ErrorCode, type FieldError } from '@/api/types';
import { useNestedDocumentTitle } from '@/hooks/useDocumentTitle';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { useNewOrders } from '@/layout/new-orders';
import { CancelDialog, ConfirmSheet, deductedUnits, useTapGuard } from './dialogs';
import {
  deliveryFeeLabel,
  deliveryLabel,
  DIRECT_LABEL,
  formatMoney,
  formatNumber,
  formatPhone,
  fullTime,
  historySummary,
  NEXT_ACTION_LABEL,
  singleLine,
  SOURCE_LABEL,
  STATUS_LABEL,
  telegramHref,
  telHref,
} from './format';
import { BackIcon, BoxIcon, CloseIcon, PhoneIcon, TelegramIcon } from './icons';
import { orderPath } from './list-query';
import { StatusPill } from './parts';
import { useOrderDetails } from './useOrderDetails';

/** Tafsilot qoralamasi — panel 900 px chegarasida (planshet burilganda) qayta chizilsa ham yo'qolmasin */
export interface PanelDraft {
  id: number;
  noteDraft: string;
  noteBase: string;
  statusChoice: OrderStatus;
}

interface OrderPanelProps {
  id: number;
  mobile: boolean;
  /** Ro'yxatdagi (avtomatik yangilangan) versiya — kattaroq bo'lsa, buyurtmani orada boshqa menejer o'zgartirgan */
  listVersion: number | undefined;
  /** Ro'yxat filtri — boshqa buyurtmaga havolalarda saqlanadi */
  search: string;
  today: string;
  onClose(): void;
  /** Holat yoki izoh saqlandi (ro'yxat qatori va sonlar yangilansin) */
  onChanged(order: OrderDetails): void;
  /** Sahifa darajasidagi qoralama (telefon ↔ kompyuter ko'rinishi almashganda tiklanadi) */
  drafts?: { take(id: number): PanelDraft | null; keep(draft: PanelDraft): void };
}

/** Buyurtma tafsiloti: kompyuterda o'ngdagi panel (maket: AdminOrders), telefonda alohida ekran (maket: AdminMobile). */
export function OrderPanel(props: OrderPanelProps) {
  const { id, mobile, onClose } = props;
  // `/orders/abc` (0) — so'rov yuborilmaydi: API musbat bo'lmagan id ga 404 emas, 400 qaytaradi
  const invalid = id <= 0;
  const details = useOrderDetails(invalid ? null : id);
  const { order } = details;
  /** Panel ichidagi havola («Shu raqamdan») bosildi — yangi buyurtma chizilganda fokus uning sarlavhasiga */
  const focusNextRef = useRef(false);

  if (!order) {
    const notFound = invalid || (details.error instanceof ApiError && details.error.status === 404);
    return (
      <PanelFrame mobile={mobile} label={invalid ? 'Buyurtma topilmadi' : `Buyurtma #${id}`}>
        <PanelHeader mobile={mobile} number={invalid ? null : id} onClose={onClose} />
        {details.error || invalid ? (
          <Result
            status={notFound ? '404' : 'warning'}
            title={
              <h2 className="adm-result-title">{notFound ? 'Buyurtma topilmadi' : 'Buyurtmani yuklab boʻlmadi'}</h2>
            }
            subTitle={
              invalid
                ? 'Manzildagi buyurtma raqami notoʻgʻri.'
                : notFound
                  ? `#${id} raqamli buyurtma yoʻq.`
                  : errorMessage(details.error)
            }
            extra={
              notFound ? (
                <Button onClick={onClose}>Roʻyxatga qaytish</Button>
              ) : (
                <Button type="primary" onClick={details.reload}>
                  Qayta urinish
                </Button>
              )
            }
          />
        ) : (
          <div className="adm-od-panel__loading" aria-busy="true">
            <Spin />
            <span className="sr-only">Buyurtma yuklanmoqda</span>
          </div>
        )}
      </PanelFrame>
    );
  }
  return <OrderView key={order.id} {...props} order={order} details={details} focusNextRef={focusNextRef} />;
}

function PanelFrame({ mobile, label, children }: { mobile: boolean; label: string; children: ReactNode }) {
  return mobile ? (
    <section className="adm-od-detail" aria-label={label}>
      {children}
    </section>
  ) : (
    <aside className="adm-od-panel" aria-label={label}>
      {children}
    </aside>
  );
}

interface PanelHeaderProps {
  mobile: boolean;
  /** `null` — manzildagi raqam noto'g'ri */
  number: number | null;
  onClose(): void;
  status?: OrderStatus;
  time?: string;
  headingRef?: Ref<HTMLHeadingElement>;
}

function PanelHeader({ mobile, number, onClose, status, time, headingRef }: PanelHeaderProps) {
  const Heading = mobile ? 'h1' : 'h2';
  return (
    <div className="adm-od-head">
      {mobile ? (
        <button type="button" className="adm-od-back" aria-label="Orqaga, buyurtmalar roʻyxatiga" onClick={onClose}>
          <BackIcon size={22} />
        </button>
      ) : null}
      <div className="adm-od-head__text">
        <div className="adm-od-head__title">
          <Heading ref={headingRef} tabIndex={-1} className="adm-od-head__number">
            {number === null ? 'Buyurtma' : `#${number}`}
          </Heading>
          {status ? <StatusPill status={status} /> : null}
        </div>
        {time ? <div className="adm-od-head__time">{time}</div> : null}
      </div>
      {mobile ? null : (
        <button type="button" className="adm-od-close" aria-label="Tafsilotni yopish" onClick={onClose}>
          <CloseIcon size={18} />
        </button>
      )}
    </div>
  );
}

type Notice = { kind: 'conflict'; status?: OrderStatus } | { kind: 'error' | 'info'; title: string; text?: string };

/** «instagram / paid_social / kuzgi_aksiya» — UTMsiz bo'lsa «Toʻgʻridan-toʻgʻri» */
function utmLine(order: OrderDetails): string {
  if (!order.utmSource) return DIRECT_LABEL;
  return [order.utmSource, order.utmMedium, order.utmCampaign].filter(Boolean).join(' / ');
}

const noteOf = (order: OrderDetails) => order.adminNote ?? '';
const UNKNOWN_RESULT = 'Saqlangan-saqlanmagani nomaʼlum — buyurtma qayta yuklandi, holatini tekshiring.';

interface OrderViewProps extends OrderPanelProps {
  order: OrderDetails;
  details: ReturnType<typeof useOrderDetails>;
  focusNextRef: RefObject<boolean>;
}

function OrderView(props: OrderViewProps) {
  const { order, details, mobile, listVersion, search, today, onClose, onChanged, focusNextRef, drafts } = props;
  const { message } = App.useApp();
  const newOrders = useNewOrders();
  const location = useLocation();
  // Ko'rinish almashib panel qayta chizildi — shu buyurtmaning saqlanmagan qoralamasi qaytadi
  const [carried] = useState(() => drafts?.take(order.id) ?? null);
  // Telefonda holat tanlash maydoni yo'q (holat pastdagi tugmalar bilan o'zgaradi): kompyuterda tanlangan, lekin
  // saqlanmagan holat telefonga o'tganda ko'rinmas va bekor qilib bo'lmas «o'zgarish» bo'lib qolmasin. Izoh qoladi.
  const [statusChoice, setStatusDraft] = useState<OrderStatus>(
    (mobile ? undefined : carried?.statusChoice) ?? order.status,
  );
  const serverNote = noteOf(order);
  const [noteDraft, setNoteDraft] = useState(carried?.noteDraft ?? serverNote);
  /**
   * Qoralama qaysi server izohidan boshlangan. Boshqa menejer izohni o'zgartirsa (qayta yuklash, to'qnashuv) —
   * tahrirlanmagan qoralama yangisiga ergashadi; tahrirlangani qoladi va to'qnashuv ko'rsatiladi (C1). Aks holda
   * keyingi saqlash eski matnni yuborib, boshqa menejer izohini jimgina o'chirardi.
   */
  const [noteBase, setNoteBase] = useState(carried?.noteBase ?? serverNote);
  if (serverNote !== noteBase && (noteDraft.trim() === noteBase || noteDraft.trim() === serverNote)) {
    setNoteBase(serverNote);
    setNoteDraft(serverNote);
  }
  const [noteError, setNoteError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [confirm, setConfirm] = useState<{ open: boolean; next: OrderStatus | null }>({ open: false, next: null });
  /** Bu panel ko'rgan (yoki o'zi saqlagan) oxirgi versiya — tafsilot undan yangi bo'lsa, boshqa menejer o'zgartirgan */
  const [knownVersion, setKnownVersion] = useState(order.version);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);

  const allowed = order.allowedTransitions.map((transition) => transition.status);
  const next = allowed.find((status) => status !== 'CANCELLED') ?? null;
  const canCancel = allowed.includes('CANCELLED');
  // Tanlangan holatga endi o'tib bo'lmasa (orada boshqa menejer o'zgartirdi) — joriy holat
  const statusDraft = statusChoice === order.status || allowed.includes(statusChoice) ? statusChoice : order.status;
  const noteDirty = noteDraft.trim() !== noteBase;
  /** Menejer izohni tahrirlab turganda boshqa menejer ham uni o'zgartirdi */
  const noteConflict = serverNote !== noteBase;
  const takeServerNote = () => {
    setNoteBase(serverNote);
    setNoteDraft(serverNote);
  };
  const statusDirty = statusDraft !== order.status;
  const dirty = noteDirty || statusDirty;
  useUnsavedChangesGuard(dirty);
  useEffect(() => {
    drafts?.keep({ id: order.id, noteDraft, noteBase, statusChoice });
  }, [drafts, order.id, noteDraft, noteBase, statusChoice]);
  // Kompyuterda ham (panel ro'yxat yonida): yopilganda «Buyurtmalar» qaytadi
  useNestedDocumentTitle(`Buyurtma #${order.number}`);

  // Telefonda tafsilot alohida ekran — ekran o'quvchi sarlavhadan boshlaydi. Kompyuterda — faqat panel ichidagi
  // havoladan kelinganda (aks holda fokus ro'yxatdagi qatorda qoladi)
  useEffect(() => {
    if (!mobile && !focusNextRef.current) return;
    focusNextRef.current = false;
    headingRef.current?.focus({ preventScroll: true });
  }, [mobile, focusNextRef]);

  /** Fokus yo'qolgan bo'lsa (ochgan tugma yo'qoldi yoki o'chdi) — panel sarlavhasiga; joyida bo'lsa tegilmaydi */
  const refocusIfLost = () => {
    window.setTimeout(() => {
      const active = document.activeElement;
      const lost =
        !active ||
        active === document.body ||
        !active.isConnected ||
        (active as HTMLButtonElement).disabled ||
        active.closest('.adm-od-sheet, .adm-od-modal') !== null;
      if (lost) headingRef.current?.focus({ preventScroll: true });
    });
  };

  // Xato yoki to'qnashuv xabari uzun sahifaning tepasida — ko'rinadigan joyga (telefonda fokus ham)
  useEffect(() => {
    const element = noticeRef.current;
    if (!notice || !element) return;
    element.scrollIntoView?.({ block: 'nearest' });
    if (mobile) element.focus({ preventScroll: true });
  }, [notice, mobile]);

  // Ro'yxat avtomatik yangilanganda versiya kattaroq — orada boshqa menejer o'zgartirgan (C1). Saqlanmagan o'zgarish
  // bo'lmasa — yangi ma'lumot darhol olinadi; bo'lsa — ogohlantirish (yo'qolib ketmasin, avval ko'rib chiqsin)
  const stale = listVersion !== undefined && listVersion > order.version;
  const changedByOther = order.version > knownVersion;
  // Tasdiqlash/bekor qilish oynasi ochiq — yangilanmaydi: aks holda «Ha» yangi versiya bilan boshqa menejer allaqachon
  // qilgan o'tishni yuborib, «muvaffaqiyat» deb ko'rsatardi. Eski versiya bilan PATCH 409 oladi (C1)
  const sheetOpen = confirm.open || cancelOpen;
  const reloadStale = useEffectEvent(() => {
    if (!dirty && !sheetOpen && !savingRef.current) details.reload();
  });
  useEffect(() => {
    if (stale) reloadStale();
  }, [stale, listVersion, sheetOpen]);

  /** Saqlangan buyurtma: panel, ro'yxat qatori, menyu soni; saqlash paytida yozilgan izoh matni yo'qolmaydi */
  const applySaved = (updated: OrderDetails, statusSent: boolean, draftAtSend: string) => {
    details.set(updated);
    setKnownVersion(updated.version);
    setStatusDraft(updated.status);
    setNoteBase(noteOf(updated));
    setNoteDraft((current) => (current === draftAtSend ? noteOf(updated) : current));
    onChanged(updated);
    if (statusSent) void newOrders.refresh();
    refocusIfLost();
  };

  /**
   * Javob kelmadi (tarmoq): so'rov serverga yetgan-yetmagani noma'lum. Buyurtma qayta o'qiladi; o'zgarish aynan shu
   * so'rovdan bo'lsa — saqlangan deb ko'rsatiladi (boshqa menejer o'zgartirdi deyilmaydi).
   */
  const recheck = async (sent: OrderUpdate, draftAtSend: string) => {
    let fresh: OrderDetails;
    try {
      fresh = await fetchOrder(order.id);
    } catch {
      details.reload();
      return;
    }
    details.set(fresh);
    const applied =
      fresh.version === sent.version + 1 &&
      (sent.status === undefined || fresh.status === sent.status) &&
      (sent.adminNote === undefined || fresh.adminNote === sent.adminNote);
    if (!applied) return;
    applySaved(fresh, sent.status !== undefined, draftAtSend);
    setNotice({
      kind: 'info',
      title: 'Oʻzgarish saqlangan',
      text: 'Aloqa uzilgan edi, lekin buyurtma qayta yuklanganda oʻzgarishingiz saqlangani koʻrindi.',
    });
  };

  /**
   * Buyurtmani boshqa menejer o'zgartirgan (409 yoki o'tish endi mumkin emas): panel bilan birga ro'yxat qatori, tab
   * sonlari va menyu nishoni ham yangilanadi — keyingi avtomatik yangilanishni (30 s) kutmasdan (C1)
   */
  const syncFromServer = async () => {
    let fresh: OrderDetails;
    try {
      fresh = await fetchOrder(order.id);
    } catch {
      details.reload();
      return;
    }
    details.set(fresh);
    onChanged(fresh);
    void newOrders.refresh();
  };

  /** Xatoni ko'rsatadi; maydon xatolarini qaytaradi (sabab/izoh ostida chiqadi) */
  const fail = (error: unknown, sent: OrderUpdate, draftAtSend: string): FieldError[] | null => {
    if (error instanceof ApiError) {
      if (error.code === OrderErrorCode.VersionConflict) {
        const status = error.details.status as OrderStatus | undefined;
        setNotice({ kind: 'conflict', status });
        void syncFromServer();
        return null;
      }
      if (error.code === OrderErrorCode.InvalidTransition) {
        setNotice({ kind: 'error', title: error.message, text: 'Buyurtmaning hozirgi holati koʻrsatildi.' });
        void syncFromServer();
        return null;
      }
      if (error.code === OrderErrorCode.InsufficientStock) {
        setNotice({ kind: 'error', title: 'Qoldiq yetarli emas', text: error.message });
        return null;
      }
      if (error.code === ErrorCode.Validation && error.fields.length) {
        const note = error.fields.find((field) => field.field === 'adminNote');
        if (note) setNoteError(note.message);
        const other = error.fields.filter((field) => field.field !== 'adminNote' && field.field !== 'cancelReason');
        if (other.length) setNotice({ kind: 'error', title: other.map((field) => field.message).join('. ') });
        return error.fields;
      }
      // 5xx (502/504 — proksi kutib charchadi): so'rov serverga yetib, bajarilgan bo'lishi mumkin — tekshiriladi.
      // Aks holda qayta urinish o'zimizning saqlangan o'zgarishimizga «boshqa menejer» to'qnashuvini olardi
      if (error.status >= 500) {
        setNotice({ kind: 'error', title: error.message, text: UNKNOWN_RESULT });
        void recheck(sent, draftAtSend);
        return null;
      }
      setNotice({ kind: 'error', title: error.message });
      if (error.status === 404) details.reload();
      return null;
    }
    setNotice({
      kind: 'error',
      title: errorMessage(error),
      text: error instanceof NetworkError ? UNKNOWN_RESULT : undefined,
    });
    void recheck(sent, draftAtSend);
    return null;
  };

  const save = async (patch: Omit<OrderUpdate, 'version'>, done: (updated: OrderDetails) => string) => {
    if (savingRef.current) return null;
    savingRef.current = true;
    setSaving(true);
    setNotice(null);
    setNoteError(null);
    // Menejer ko'rib turgan versiya bilan saqlayapti — undan oldingi «boshqa menejer o'zgartirdi» xabari eskirdi
    setKnownVersion(order.version);
    const draftAtSend = noteDraft;
    const body: OrderUpdate = { version: order.version, ...patch };
    if (noteDirty && patch.adminNote === undefined) body.adminNote = noteDraft.trim() || null;
    try {
      const updated = await updateOrder(order.id, body);
      applySaved(updated, body.status !== undefined, draftAtSend);
      void message.success(done(updated));
      return null;
    } catch (error) {
      return fail(error, body, draftAtSend);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const changeStatus = (status: OrderStatus) =>
    save({ status }, (updated) => {
      const units = deductedUnits(updated);
      if (status === 'CONFIRMED' && units > 0) {
        return `#${updated.number} tasdiqlandi. Qoldiqdan ${formatNumber(units)} dona ayrildi`;
      }
      return `#${updated.number}: holat «${STATUS_LABEL[updated.status]}»`;
    });

  const cancel = async (reason: string) => {
    // Orada boshqa menejer yopib qo'ygan (oyna ochiq paytda yangilanmaydi, lekin oldin kelgan javob bo'lishi mumkin)
    if (!canCancel) {
      setCancelOpen(false);
      setNotice({ kind: 'conflict', status: order.status });
      return null;
    }
    const units = deductedUnits(order);
    const fields = await save({ status: 'CANCELLED', cancelReason: reason }, (updated) =>
      units > 0
        ? `#${updated.number} bekor qilindi. Omborga ${formatNumber(units)} dona qaytarildi`
        : `#${updated.number} bekor qilindi`,
    );
    // Saqlandi yoki xato panelda ko'rsatildi — oyna yopiladi; faqat sabab xatosida qoladi
    if (!fields?.some((field) => field.field === 'cancelReason')) setCancelOpen(false);
    return fields;
  };

  const saveDesktop = () => {
    if (statusDirty && statusDraft === 'CANCELLED') {
      setCancelOpen(true);
      return;
    }
    if (statusDirty) void changeStatus(statusDraft);
    else if (noteDirty) void save({ adminNote: noteDraft.trim() || null }, () => 'Ichki izoh saqlandi');
  };

  const saveNote = () => void save({ adminNote: noteDraft.trim() || null }, () => 'Ichki izoh saqlandi');

  const tapGuard = useTapGuard(true);

  /** Xabar yopildi — menejer yangi ma'lumotni ko'rdi; tahrirlagan izohi endi yangi izoh ustiga yoziladi */
  const dismissConflict = () => {
    setNotice(null);
    setKnownVersion(order.version);
    setNoteBase(serverNote);
  };
  const conflict = notice?.kind === 'conflict' || changedByOther || (stale && dirty) || noteConflict;
  const conflictStatus = changedByOther ? order.status : notice?.kind === 'conflict' ? notice.status : undefined;

  const conflictView = conflict ? (
    <Alert
      type="warning"
      showIcon
      className="adm-od-notice"
      title="Bu buyurtmani boshqa menejer oʻzgartirdi"
      description={
        stale && dirty ? (
          'Sizning oʻzgarishingiz hali saqlanmagan. Yangi maʼlumotni koʻrib, keyin qayta saqlang.'
        ) : (
          <>
            {details.error ? 'Yangi maʼlumotni yuklab boʻlmadi' : 'Yangi maʼlumot koʻrsatildi'}
            {conflictStatus ? ` — holati «${STATUS_LABEL[conflictStatus]}»` : ''}.{' '}
            {noteConflict ? (
              <>
                Ichki izohni ham oʻzgartirgan: «{serverNote || 'boʻsh'}». Sizning matningiz hali saqlanmagan —
                saqlasangiz, uning oʻrniga yoziladi.
                <span className="adm-od-notice__actions">
                  <Button onClick={takeServerNote}>Yangi izohni olish</Button>
                </span>
              </>
            ) : (
              'Tekshirib, kerak boʻlsa qayta saqlang.'
            )}
          </>
        )
      }
      action={
        stale && dirty ? (
          <Button
            onClick={() => {
              setStatusDraft(order.status);
              details.reload();
            }}
          >
            Yangilash
          </Button>
        ) : (
          <Button type="text" aria-label="Xabarni yopish" className="adm-od-notice__close" onClick={dismissConflict}>
            <CloseIcon size={14} />
          </Button>
        )
      }
    />
  ) : null;
  // Saqlash xatosi to'qnashuv xabari ostida yo'qolib qolmasin — ikkalasi ham ko'rinadi
  const messageView =
    notice?.kind === 'error' || notice?.kind === 'info' ? (
      <Alert
        type={notice.kind === 'error' ? 'error' : 'success'}
        showIcon
        className="adm-od-notice"
        title={notice.title}
        description={notice.text}
        closable={{ 'aria-label': 'Xabarni yopish' }}
        onClose={() => setNotice(null)}
      />
    ) : null;
  // Buyurtma ko'rinib turibdi, lekin qayta yuklash (to'qnashuvdan keyin, «Yangilash») o'tmadi — ekrandagisi eski
  const reloadErrorView = details.error ? (
    <Alert
      type="error"
      showIcon
      className="adm-od-notice"
      title="Buyurtmani yangilab boʻlmadi — ekrandagi maʼlumot eskirgan boʻlishi mumkin"
      description={errorMessage(details.error)}
      action={<Button onClick={details.reload}>Qayta urinish</Button>}
    />
  ) : null;
  const noticeView =
    conflictView || messageView || reloadErrorView ? (
      <div ref={noticeRef} tabIndex={-1} className="adm-od-notices">
        {reloadErrorView}
        {messageView}
        {conflictView}
      </div>
    ) : null;

  const customer = (
    <section className={mobile ? 'adm-od-box adm-od-customer' : 'adm-od-customer'} aria-label="Mijoz">
      <div>
        <div className="adm-od-customer__name">{order.customerName}</div>
        <div className="adm-od-customer__phone">{formatPhone(order.customerPhone)}</div>
      </div>
      <div className="adm-od-contacts">
        <a className="adm-od-contact adm-od-contact--primary" href={telHref(order.customerPhone)}>
          <PhoneIcon size={mobile ? 18 : 16} />
          {mobile ? 'Qoʻngʻiroq qilish' : 'Qoʻngʻiroq'}
        </a>
        <a
          className="adm-od-contact"
          href={telegramHref(order.customerPhone)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Telegram (yangi oynada)"
        >
          <TelegramIcon size={mobile ? 18 : 16} />
          Telegram
        </a>
      </div>
    </section>
  );

  const facts = (
    <dl className={mobile ? 'adm-od-box adm-od-facts adm-od-facts--stacked' : 'adm-od-facts'}>
      <div>
        <dt>Qabul qilish</dt>
        <dd>
          {deliveryLabel(order.deliveryMethod)}
          {order.deliveryFee !== 0 || order.deliveryMethod === 'COURIER' ? (
            <span className="adm-od-facts__extra"> · yetkazish {deliveryFeeLabel(order.deliveryFee)}</span>
          ) : null}
        </dd>
      </div>
      <div>
        <dt>Manzil</dt>
        <dd className="adm-od-text">{order.address || '—'}</dd>
      </div>
      <div>
        <dt>Izoh</dt>
        <dd className="adm-od-text">{order.comment || '—'}</dd>
      </div>
      <div>
        <dt>Manba</dt>
        <dd>
          <span className={order.source === 'ORDER_PAGE' ? 'adm-od-badge adm-od-badge--page' : 'adm-od-badge'}>
            {SOURCE_LABEL[order.source]}
          </span>
        </dd>
      </div>
      <div>
        <dt>{mobile ? 'Reklama manbasi (UTM)' : 'Reklama'}</dt>
        <dd className="adm-od-utm-full">
          <span>{utmLine(order)}</span>
          {/* utm_content — Meta qo'ygan eʼlon nomi (ADM-12 havolasida `{{ad.name}}`) */}
          {order.utmContent ? <span className="adm-od-utm-extra">eʼlon: {order.utmContent}</span> : null}
          {order.utmTerm ? <span className="adm-od-utm-extra">term: {order.utmTerm}</span> : null}
          {order.landingPath ? <span className="adm-od-utm-extra">sahifa: {order.landingPath}</span> : null}
          {/* Meta klik ID si (TZ 4.1: buyurtma UTM va fbclid bilan) — Excel'da ham alohida ustun */}
          {order.fbclid ? <span className="adm-od-utm-extra">fbclid: {order.fbclid}</span> : null}
        </dd>
      </div>
    </dl>
  );

  const items = (
    <section className={mobile ? 'adm-od-box adm-od-items' : 'adm-od-items'} aria-label="Mahsulotlar">
      <ul className="adm-od-lines">
        {order.items.map((item) => (
          <li key={item.id} className="adm-od-line">
            <span className="adm-od-line__thumb" aria-hidden="true">
              <BoxIcon size={18} />
            </span>
            <span className="adm-od-line__body">
              <span className="adm-od-line__name">
                {item.productId === null ? (
                  item.productName
                ) : (
                  <Link to={`/products/${item.productId}`}>{item.productName}</Link>
                )}{' '}
                <span className="adm-od-line__qty">× {item.quantity}</span>
              </span>
              <span className="adm-od-line__meta">
                {item.sku} · {formatMoney(item.unitPrice)}
                {item.basePrice > item.unitPrice ? (
                  <>
                    {' '}
                    <span className="sr-only">chegirmasiz narx: </span>
                    <s>{formatMoney(item.basePrice)}</s>
                  </>
                ) : null}
                {item.productId === null ? <span className="adm-od-line__deleted"> · mahsulot oʻchirilgan</span> : null}
              </span>
            </span>
            <span className="adm-od-line__sum">{formatMoney(item.lineTotal)}</span>
          </li>
        ))}
      </ul>
      <dl className="adm-od-totals">
        {order.discount > 0 || order.deliveryFee ? (
          <>
            <div>
              <dt>Mahsulotlar</dt>
              <dd>{formatMoney(order.itemsTotal)}</dd>
            </div>
            {order.discount > 0 ? (
              <div>
                <dt>Chegirma</dt>
                <dd>−{formatMoney(order.discount)}</dd>
              </div>
            ) : null}
            {order.deliveryFee ? (
              <div>
                <dt>Yetkazish</dt>
                <dd>{formatMoney(order.deliveryFee)}</dd>
              </div>
            ) : null}
          </>
        ) : null}
        <div className="adm-od-totals__grand">
          <dt>Jami</dt>
          <dd>{formatMoney(order.total)}</dd>
        </div>
      </dl>
    </section>
  );

  const cancelled =
    order.status === 'CANCELLED' && order.cancelReason ? (
      // Doimiy ma'lumot, xabar emas: `role="alert"` har ochilganda ekran o'quvchini bo'lmasin
      <Alert
        type="info"
        role="note"
        className="adm-od-notice"
        title="Bekor qilish sababi"
        description={<span className="adm-od-text">{order.cancelReason}</span>}
      />
    ) : null;

  const note = (
    <div className={mobile ? 'adm-od-box adm-od-note' : 'adm-od-note'}>
      <label className="adm-od-note__label" htmlFor={`adm-od-note-${order.id}`}>
        Ichki izoh <span className="adm-od-note__hint">(mijozga koʻrinmaydi)</span>
      </label>
      <Input.TextArea
        id={`adm-od-note-${order.id}`}
        value={noteDraft}
        onChange={(event) => {
          // API qator ko'chishini bo'shliqsiz o'chiradi — so'zlar yopishmasin
          setNoteDraft(singleLine(event.target.value));
          setNoteError(null);
        }}
        autoSize={{ minRows: 2, maxRows: 8 }}
        maxLength={ADMIN_NOTE_MAX}
        status={noteError ? 'error' : undefined}
        aria-invalid={noteError ? true : undefined}
        placeholder="Masalan: ertaga 10:00 da yetkaziladi"
      />
      {noteError ? (
        <div className="adm-od-field-error" role="alert">
          {noteError}
        </div>
      ) : null}
      {mobile && noteDirty ? (
        <div className="adm-od-note__actions">
          <Button onClick={takeServerNote} disabled={saving}>
            Izohni qaytarish
          </Button>
          <Button type="primary" loading={saving} onClick={saveNote}>
            Izohni saqlash
          </Button>
        </div>
      ) : null}
    </div>
  );

  const statusForm = mobile ? null : (
    <div className="adm-od-statusform">
      {allowed.length ? (
        <>
          <div className="adm-od-statusform__field">
            <label htmlFor={`adm-od-status-${order.id}`}>Holatni oʻzgartirish</label>
            <Select<OrderStatus>
              id={`adm-od-status-${order.id}`}
              value={statusDraft}
              onChange={setStatusDraft}
              disabled={saving}
              options={[
                { value: order.status, label: `${STATUS_LABEL[order.status]} (hozirgi)` },
                ...order.allowedTransitions.map((transition) => ({
                  value: transition.status,
                  label: STATUS_LABEL[transition.status],
                })),
              ]}
            />
          </div>
          <Button type="primary" disabled={!dirty} loading={saving} onClick={saveDesktop}>
            Saqlash
          </Button>
        </>
      ) : (
        <>
          <p className="adm-od-final">Buyurtma yopilgan — holati boshqa oʻzgarmaydi.</p>
          <Button type="primary" disabled={!noteDirty} loading={saving} onClick={saveNote}>
            Saqlash
          </Button>
        </>
      )}
    </div>
  );

  const samePhone = order.samePhoneOrders.length ? (
    <section className={mobile ? 'adm-od-box adm-od-related' : 'adm-od-related'} aria-label="Shu raqamdan">
      <h3 className="adm-od-subtitle">Shu raqamdan yana {order.samePhoneOrders.length} ta buyurtma</h3>
      <ul>
        {order.samePhoneOrders.map((other) => (
          <li key={other.number}>
            {/* Tarixda o'rnini egallaydi: telefonda «Orqaga» ro'yxatning o'sha joyiga qaytadi */}
            <Link
              to={orderPath(other.number, search)}
              replace
              state={location.state}
              preventScrollReset={!mobile}
              onClick={() => {
                if (!mobile) focusNextRef.current = true;
              }}
            >
              #{other.number}
            </Link>
            <span className="adm-od-related__meta">
              {fullTime(other.createdAt, today)} · {formatMoney(other.total)}
            </span>
            <StatusPill status={other.status} />
            {other.possibleDuplicate ? <span className="adm-od-badge adm-od-badge--warn">Ehtimol takroriy</span> : null}
          </li>
        ))}
      </ul>
    </section>
  ) : null;

  const history = order.history.length ? (
    <section className={mobile ? 'adm-od-box adm-od-history' : 'adm-od-history'} aria-label="Tarix">
      <h3 className="adm-od-subtitle">Tarix</h3>
      <ol>
        {order.history.map((entry, index) => (
          <li key={`${entry.at}-${index}`}>
            <div className="adm-od-history__head">
              <span className="adm-od-history__action">{entry.action}</span>
              <time dateTime={entry.at}>{fullTime(entry.at, today)}</time>
            </div>
            <div className="adm-od-history__meta">
              {entry.actor}
              {entry.summary ? ` · ${historySummary(entry.summary)}` : ''}
            </div>
          </li>
        ))}
      </ol>
    </section>
  ) : null;

  const header = (
    <PanelHeader
      mobile={mobile}
      number={order.number}
      onClose={onClose}
      status={order.status}
      time={fullTime(order.createdAt, today)}
      headingRef={headingRef}
    />
  );

  const dialogs = (
    <>
      <CancelDialog
        order={order}
        open={cancelOpen}
        mobile={mobile}
        saving={saving}
        onSubmit={cancel}
        onClose={() => {
          setCancelOpen(false);
          if (statusDraft === 'CANCELLED') setStatusDraft(order.status);
        }}
        onAfterClose={refocusIfLost}
      />
      {mobile ? (
        <ConfirmSheet
          order={order}
          open={confirm.open}
          next={confirm.next}
          mobile={mobile}
          saving={saving}
          onConfirm={() => {
            const status = confirm.next;
            if (!status) return;
            // Orada boshqa menejer shu qadamni qilib qo'ygan — yuborilmaydi, xabar ko'rsatiladi
            if (!allowed.includes(status)) {
              setConfirm((value) => ({ ...value, open: false }));
              setNotice({ kind: 'conflict', status: order.status });
              return;
            }
            void changeStatus(status).then(() => setConfirm((value) => ({ ...value, open: false })));
          }}
          onClose={() => setConfirm((value) => ({ ...value, open: false }))}
          onAfterClose={refocusIfLost}
        />
      ) : null}
    </>
  );

  if (mobile) {
    return (
      <PanelFrame mobile label={`Buyurtma #${order.number}`}>
        <div className="adm-od-detail__body" aria-busy={details.loading || saving}>
          {header}
          {noticeView}
          {cancelled}
          {customer}
          {items}
          {facts}
          {note}
          {samePhone}
          {history}
        </div>
        <div className="adm-od-actionbar">
          {canCancel ? (
            <Button
              className="adm-od-actionbar__cancel"
              disabled={saving}
              onClick={() => {
                if (tapGuard()) setCancelOpen(true);
              }}
            >
              Bekor qilish
            </Button>
          ) : null}
          {next ? (
            <Button
              type="primary"
              className="adm-od-actionbar__next"
              disabled={saving}
              onClick={() => {
                if (tapGuard()) setConfirm({ open: true, next });
              }}
            >
              {NEXT_ACTION_LABEL[next]}
            </Button>
          ) : null}
          {!next && !canCancel ? (
            <p className="adm-od-actionbar__final">Buyurtma yopilgan — holati boshqa oʻzgarmaydi</p>
          ) : null}
        </div>
        {dialogs}
      </PanelFrame>
    );
  }

  return (
    <PanelFrame mobile={false} label={`Buyurtma #${order.number}`}>
      <div className="adm-od-panel__body" aria-busy={details.loading || saving}>
        {header}
        {noticeView}
        {cancelled}
        {customer}
        {facts}
        {items}
        {statusForm}
        {note}
        {samePhone}
        {history}
      </div>
      {dialogs}
    </PanelFrame>
  );
}
