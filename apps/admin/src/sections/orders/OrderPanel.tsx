import { Alert, App, Button, Input, Result, Select, Spin } from 'antd';
import { useEffect, useEffectEvent, useRef, useState, type ReactNode, type Ref } from 'react';
import { Link } from 'react-router';
import { ApiError, errorMessage, NetworkError } from '@/api/client';
import {
  ADMIN_NOTE_MAX,
  OrderErrorCode,
  updateOrder,
  type OrderDetails,
  type OrderStatus,
  type OrderUpdate,
} from '@/api/orders';
import { ErrorCode, type FieldError } from '@/api/types';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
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
  NEXT_ACTION_LABEL,
  SOURCE_LABEL,
  STATUS_LABEL,
  telegramHref,
  telHref,
} from './format';
import { BackIcon, BoxIcon, CloseIcon, PhoneIcon, TelegramIcon } from './icons';
import { orderPath } from './list-query';
import { StatusPill } from './parts';
import { useOrderDetails } from './useOrderDetails';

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
}

/** Buyurtma tafsiloti: kompyuterda o'ngdagi panel (maket: AdminOrders), telefonda alohida ekran (maket: AdminMobile). */
export function OrderPanel(props: OrderPanelProps) {
  const { id, mobile, onClose } = props;
  const details = useOrderDetails(id);
  const { order } = details;

  if (!order) {
    const notFound = details.error instanceof ApiError && details.error.status === 404;
    return (
      <PanelFrame mobile={mobile} label={`Buyurtma #${id}`}>
        <PanelHeader mobile={mobile} number={id} onClose={onClose} />
        {details.error ? (
          <Result
            status={notFound ? '404' : 'warning'}
            title={
              <h2 className="adm-result-title">{notFound ? 'Buyurtma topilmadi' : 'Buyurtmani yuklab boʻlmadi'}</h2>
            }
            subTitle={notFound ? `#${id} raqamli buyurtma yoʻq.` : errorMessage(details.error)}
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
  return <OrderView key={order.id} {...props} order={order} details={details} />;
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
  number: number;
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
            #{number}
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

type Notice = { kind: 'conflict'; status?: OrderStatus } | { kind: 'error'; title: string; text?: string };

/** «instagram / paid_social / kuzgi_aksiya» — UTMsiz bo'lsa «Toʻgʻridan-toʻgʻri» */
function utmLine(order: OrderDetails): string {
  if (!order.utmSource) return DIRECT_LABEL;
  return [order.utmSource, order.utmMedium, order.utmCampaign].filter(Boolean).join(' / ');
}

const noteOf = (order: OrderDetails) => order.adminNote ?? '';

interface OrderViewProps extends OrderPanelProps {
  order: OrderDetails;
  details: ReturnType<typeof useOrderDetails>;
}

function OrderView({ order, details, mobile, listVersion, search, today, onClose, onChanged }: OrderViewProps) {
  const { message } = App.useApp();
  const newOrders = useNewOrders();
  const [statusChoice, setStatusDraft] = useState<OrderStatus>(order.status);
  const [noteDraft, setNoteDraft] = useState(noteOf(order));
  const [noteError, setNoteError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [confirm, setConfirm] = useState<{ open: boolean; next: OrderStatus | null }>({ open: false, next: null });
  /** Bu panel ko'rgan (yoki o'zi saqlagan) oxirgi versiya — tafsilot undan yangi bo'lsa, boshqa menejer o'zgartirgan */
  const [knownVersion, setKnownVersion] = useState(order.version);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const allowed = order.allowedTransitions.map((transition) => transition.status);
  const next = allowed.find((status) => status !== 'CANCELLED') ?? null;
  const canCancel = allowed.includes('CANCELLED');
  // Tanlangan holatga endi o'tib bo'lmasa (orada boshqa menejer o'zgartirdi) — joriy holat
  const statusDraft = statusChoice === order.status || allowed.includes(statusChoice) ? statusChoice : order.status;
  const noteDirty = noteDraft.trim() !== noteOf(order);
  const statusDirty = statusDraft !== order.status;
  const dirty = noteDirty || statusDirty;
  useUnsavedChangesGuard(dirty);
  useDocumentTitle(mobile ? `Buyurtma #${order.number}` : undefined);

  // Telefonda tafsilot alohida ekran — ekran o'quvchi sarlavhadan boshlaydi
  useEffect(() => {
    if (mobile) headingRef.current?.focus({ preventScroll: true });
  }, [mobile]);

  // Ro'yxat avtomatik yangilanganda versiya kattaroq — orada boshqa menejer o'zgartirgan (C1). Saqlanmagan o'zgarish
  // bo'lmasa — yangi ma'lumot darhol olinadi; bo'lsa — ogohlantirish (yo'qolib ketmasin, avval ko'rib chiqsin)
  const stale = listVersion !== undefined && listVersion > order.version;
  const changedByOther = order.version > knownVersion;
  const reloadStale = useEffectEvent(() => {
    if (!dirty && !savingRef.current) details.reload();
  });
  useEffect(() => {
    if (stale) reloadStale();
  }, [stale, listVersion]);

  /** Xatoni ko'rsatadi; maydon xatolarini qaytaradi (sabab/izoh ostida chiqadi) */
  const fail = (error: unknown): FieldError[] | null => {
    if (error instanceof ApiError) {
      if (error.code === OrderErrorCode.VersionConflict) {
        const status = error.details.status as OrderStatus | undefined;
        setNotice({ kind: 'conflict', status });
        details.reload();
        return null;
      }
      if (error.code === OrderErrorCode.InvalidTransition) {
        setNotice({ kind: 'error', title: error.message, text: 'Buyurtmaning hozirgi holati koʻrsatildi.' });
        details.reload();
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
      setNotice({ kind: 'error', title: error.message });
      if (error.status === 404) details.reload();
      return null;
    }
    // Tarmoq: so'rov serverga yetgan-yetmagani noma'lum — joriy holat qayta o'qiladi
    setNotice({
      kind: 'error',
      title: errorMessage(error),
      text:
        error instanceof NetworkError
          ? 'Saqlangan-saqlanmagani nomaʼlum — buyurtma qayta yuklandi, holatini tekshiring.'
          : undefined,
    });
    details.reload();
    return null;
  };

  const save = async (patch: Omit<OrderUpdate, 'version'>, done: (updated: OrderDetails) => string) => {
    if (savingRef.current) return null;
    savingRef.current = true;
    setSaving(true);
    setNotice(null);
    setNoteError(null);
    const body: OrderUpdate = { version: order.version, ...patch };
    if (noteDirty && patch.adminNote === undefined) body.adminNote = noteDraft.trim() || null;
    try {
      const updated = await updateOrder(order.id, body);
      details.set(updated);
      setKnownVersion(updated.version);
      setStatusDraft(updated.status);
      setNoteDraft(noteOf(updated));
      onChanged(updated);
      if (patch.status) void newOrders.refresh();
      void message.success(done(updated));
      return null;
    } catch (error) {
      return fail(error);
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
    if (statusDraft === 'CANCELLED') {
      setCancelOpen(true);
      return;
    }
    if (statusDirty) void changeStatus(statusDraft);
    else if (noteDirty) void save({ adminNote: noteDraft.trim() || null }, () => 'Ichki izoh saqlandi');
  };

  const saveNote = () => void save({ adminNote: noteDraft.trim() || null }, () => 'Ichki izoh saqlandi');

  const tapGuard = useTapGuard(true);

  const dismissConflict = () => {
    setNotice(null);
    setKnownVersion(order.version);
  };
  const conflict = notice?.kind === 'conflict' || changedByOther || (stale && dirty);
  const conflictStatus = changedByOther ? order.status : notice?.kind === 'conflict' ? notice.status : undefined;

  const noticeView = conflict ? (
    <Alert
      type="warning"
      showIcon
      className="adm-od-notice"
      title="Bu buyurtmani boshqa menejer oʻzgartirdi"
      description={
        stale && dirty
          ? 'Sizning oʻzgarishingiz hali saqlanmagan. Yangi maʼlumotni koʻrib, keyin qayta saqlang.'
          : `Yangi maʼlumot koʻrsatildi${conflictStatus ? ` — holati «${STATUS_LABEL[conflictStatus]}»` : ''}. Tekshirib, kerak boʻlsa qayta saqlang.`
      }
      action={
        stale && dirty ? (
          <Button
            size="small"
            onClick={() => {
              setStatusDraft(order.status);
              details.reload();
            }}
          >
            Yangilash
          </Button>
        ) : (
          <Button size="small" type="text" aria-label="Xabarni yopish" onClick={dismissConflict}>
            <CloseIcon size={14} />
          </Button>
        )
      }
    />
  ) : notice?.kind === 'error' ? (
    <Alert
      type="error"
      showIcon
      className="adm-od-notice"
      title={notice.title}
      description={notice.text}
      closable={{ 'aria-label': 'Xabarni yopish' }}
      onClose={() => setNotice(null)}
    />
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
          {order.utmContent ? <span className="adm-od-utm-extra">content: {order.utmContent}</span> : null}
          {order.utmTerm ? <span className="adm-od-utm-extra">term: {order.utmTerm}</span> : null}
          {order.landingPath ? <span className="adm-od-utm-extra">sahifa: {order.landingPath}</span> : null}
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
                {item.basePrice > item.unitPrice ? <s> {formatMoney(item.basePrice)}</s> : null}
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
      <Alert
        type="info"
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
          setNoteDraft(event.target.value);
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
          <Button onClick={() => setNoteDraft(noteOf(order))} disabled={saving}>
            Bekor qilish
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
          <Button type="primary" disabled={!noteDirty} loading={saving} onClick={saveDesktop}>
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
            <Link to={orderPath(other.number, search)} replace={!mobile} preventScrollReset={!mobile}>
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
              {entry.summary ? ` · ${entry.summary}` : ''}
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
            void changeStatus(status).then(() => setConfirm((value) => ({ ...value, open: false })));
          }}
          onClose={() => setConfirm((value) => ({ ...value, open: false }))}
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
