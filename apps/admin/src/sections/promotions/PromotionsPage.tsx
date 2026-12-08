import { App, Button, Empty, Result, Spin, Switch, type TableColumnsType } from 'antd';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ApiError, errorMessage } from '@/api/client';
import {
  deletePromotion,
  PROMOTION_STATUSES,
  setPromotionEnabled,
  type PromotionListItem,
  type PromotionStatus,
  type SavedPromotion,
} from '@/api/promotions';
import { ErrorCode } from '@/api/types';
import { PageHeader } from '@/components/PageHeader';
import { ResponsiveTable } from '@/components/ResponsiveTable';
import { useIsMobile } from '@/hooks/useMediaQuery';
import {
  discountBadge,
  formatDateTime,
  formatDuration,
  formatNumber,
  formatPeriod,
  STATUS_LABEL,
  tashkentToMs,
  TYPE_LABEL,
} from './format';
import { CopyIcon, DeleteIcon, EditIcon, InfoIcon, PlusIcon, WarningIcon } from './icons';
import { LinkButton } from './LinkButton';
import { DiscountPill, scopeText, StatusTag, useCategoryCatalog, useNow, type CategoryCatalog } from './parts';
import {
  copyPromotionPath,
  PAGE_PARAM,
  parsePage,
  parseStatus,
  promotionPath,
  rememberListPlace,
  STATUS_PARAM,
} from './paths';
import { usePromotions, useProductCounts } from './usePromotions';
import './promotions.css';

type TabKey = PromotionStatus | 'all';
const TABS: readonly TabKey[] = ['all', ...PROMOTION_STATUSES];
const PAGE_SIZE = 20;
const NEW_PATH = '/promotions/new';

/** «Tugashiga 2 kun 14 soat» (faol), «Boshlanishiga 5 kun» (rejalashtirilgan) */
function timeNote(row: PromotionListItem, now: number): { text: string; tone: 'urgent' | 'muted' } | null {
  if (row.status === 'ACTIVE') {
    return { text: `Tugashiga ${formatDuration(tashkentToMs(row.endsAtLocal) - now)}`, tone: 'urgent' };
  }
  if (row.status === 'SCHEDULED') {
    return { text: `Boshlanishiga ${formatDuration(tashkentToMs(row.startsAtLocal) - now)}`, tone: 'muted' };
  }
  return null;
}

/** «Saytda» natijasi — holat vaqt bo'yicha: faol, rejalashtirilgan, tugagan yoki o'chirilgan */
function toggleMessage(saved: SavedPromotion, was: PromotionStatus): string {
  const name = `«${saved.nameUz}»`;
  switch (saved.status) {
    case 'ACTIVE':
      return `${name} saytda yoqildi — narxlar darhol yangilandi`;
    case 'SCHEDULED':
      return `${name} ${formatDateTime(saved.startsAtLocal)} da oʻzi yoqiladi`;
    case 'ENDED':
      return `${name} muddati tugagan — saytda koʻrinmaydi. Davom ettirish uchun tugash sanasini oʻzgartiring`;
    default:
      return was === 'ACTIVE' ? `${name} oʻchirildi — mahsulotlar eski narxga qaytdi` : `${name} oʻchirildi`;
  }
}

/**
 * «Saytda». So'rov paytida `loading` ishlatilmaydi: antd uni `disabled` qiladi va fokus yo'qoladi. O'rniga
 * `aria-busy`, qayta bosish `onToggle` da e'tiborsiz qoldiriladi.
 */
function SiteSwitch({
  id,
  row,
  pending,
  onToggle,
}: {
  id?: string;
  row: PromotionListItem;
  pending: boolean;
  onToggle(row: PromotionListItem, enabled: boolean): void;
}) {
  return (
    <Switch
      id={id}
      className="adm-promo-switch"
      checked={row.enabled}
      aria-busy={pending}
      aria-label={`Saytda: ${row.nameUz}`}
      onChange={(enabled) => onToggle(row, enabled)}
    />
  );
}

function RowActions({ row, onDelete }: { row: PromotionListItem; onDelete(row: PromotionListItem): void }) {
  return (
    <div className="adm-promo-actions">
      <Link to={promotionPath(row.id)} className="adm-promo-icon-btn" aria-label={`Tahrirlash: ${row.nameUz}`}>
        <EditIcon />
      </Link>
      <Link to={copyPromotionPath(row.id)} className="adm-promo-icon-btn" aria-label={`Nusxa olish: ${row.nameUz}`}>
        <CopyIcon />
      </Link>
      <button
        type="button"
        className="adm-promo-icon-btn adm-promo-icon-btn--danger"
        aria-label={`Oʻchirish: ${row.nameUz}`}
        onClick={() => onDelete(row)}
      >
        <DeleteIcon />
      </button>
    </div>
  );
}

function ProductCount({ value }: { value: number | null | undefined }) {
  if (value === undefined) {
    return (
      <span className="adm-promo-count-loading">
        <span className="sr-only">Hisoblanmoqda</span>
      </span>
    );
  }
  return <>{value === null ? '—' : formatNumber(value)}</>;
}

/** Tannarxdan past narx — faol va rejalashtirilgan aksiyalar (maket: ro'yxat tepasidagi sariq xabar) */
function BelowCostNotes({ items }: { items: PromotionListItem[] }) {
  // Avval faollari: ularda narx hozir tannarxdan past
  const risky = items
    .filter((item) => (item.status === 'ACTIVE' || item.status === 'SCHEDULED') && item.belowCostCount > 0)
    .sort((a, b) => Number(b.status === 'ACTIVE') - Number(a.status === 'ACTIVE'));
  if (!risky.length) return null;
  const shown = risky.slice(0, 2);
  const rest = risky.length - shown.length;
  return (
    <>
      {shown.map((item) => (
        <div key={item.id} className="adm-promo-note adm-promo-note--warn" role="status">
          <WarningIcon className="adm-promo-note__icon" />
          <div className="adm-promo-note__text">
            <strong>
              {item.status === 'SCHEDULED'
                ? `«${item.nameUz}» boshlansa, ${formatNumber(item.belowCostCount)} ta mahsulot narxi tannarxdan past boʻladi:`
                : `«${item.nameUz}»da ${formatNumber(item.belowCostCount)} ta mahsulot narxi tannarxdan past:`}
            </strong>{' '}
            {item.belowCost.map((product) => product.nameUz).join(' · ')}
            {item.belowCostCount > item.belowCost.length
              ? ` va yana ${formatNumber(item.belowCostCount - item.belowCost.length)} ta`
              : ''}
            {rest > 0 && item === shown[shown.length - 1] ? (
              <span className="adm-promo-note__more">. Yana {rest} ta aksiyada ham shunday.</span>
            ) : null}
          </div>
          <Link to={promotionPath(item.id)} className="adm-promo-note__link" aria-label={`Koʻrish: ${item.nameUz}`}>
            Koʻrish
          </Link>
        </div>
      ))}
    </>
  );
}

interface TabsProps {
  value: TabKey;
  counts: Record<TabKey, number> | undefined;
  onChange(tab: TabKey): void;
  controls: string;
}

/** Holat tablari: «Hammasi 5 · Faol 1 · Rejalashtirilgan 2 · Tugagan 1 · Oʻchirilgan 1» (strelkalar bilan) */
function StatusTabs({ value, counts, onChange, controls }: TabsProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const active = TABS.indexOf(value);
  // Telefonda tablar yonga suriladi — tanlangani (masalan manzildan «Oʻchirilgan») ko'rinib tursin
  useEffect(() => {
    refs.current[active]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [active]);
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = TABS.length - 1;
    const next: Record<string, number> = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    };
    const target = next[event.key];
    if (target === undefined) return;
    event.preventDefault();
    refs.current[target]?.focus();
    onChange(TABS[target] ?? 'all');
  };
  return (
    <div role="tablist" aria-label="Holat boʻyicha" className="adm-promo-tabs">
      {TABS.map((key, index) => (
        <button
          key={key}
          ref={(element) => {
            refs.current[index] = element;
          }}
          type="button"
          role="tab"
          aria-selected={index === active}
          aria-controls={controls}
          tabIndex={index === active ? 0 : -1}
          className="adm-promo-tab"
          onClick={() => onChange(key)}
          onKeyDown={(event) => onKeyDown(event, index)}
        >
          {key === 'all' ? 'Hammasi' : STATUS_LABEL[key]}
          {/* Bo'sh joy — ekran o'quvchi «Hammasi 5» deb o'qisin («Hammasi5» emas) */}
          {counts ? (
            <>
              {' '}
              <span className="adm-promo-tab__count">{formatNumber(counts[key])}</span>
            </>
          ) : null}
        </button>
      ))}
    </div>
  );
}

interface CardProps {
  row: PromotionListItem;
  now: number;
  count: number | null | undefined;
  categories: CategoryCatalog;
  pending: boolean;
  onToggle(row: PromotionListItem, enabled: boolean): void;
  onDelete(row: PromotionListItem): void;
}

/** Telefondagi karta: nomi va chegirma, muddat, qamrov va soni, holat, «Saytda», amallar */
function PromotionCard({ row, now, count, categories, pending, onToggle, onDelete }: CardProps) {
  const note = timeNote(row, now);
  const switchId = useId();
  return (
    <article className="adm-promo-card" aria-label={row.nameUz}>
      <div className="adm-promo-card__head">
        <Link to={promotionPath(row.id)} className="adm-promo-card__name">
          {row.nameUz}
        </Link>
        <DiscountPill>{discountBadge(row.type, row.value)}</DiscountPill>
      </div>
      <div className="adm-promo-card__meta">
        {formatPeriod(row.startsAtLocal, row.endsAtLocal, now)} · {TYPE_LABEL[row.type]}
      </div>
      {note ? <div className={`adm-promo-note-line adm-promo-note-line--${note.tone}`}>{note.text}</div> : null}
      <div className="adm-promo-card__meta">
        {scopeText(row, categories)} ·{' '}
        <span className="adm-promo-card__count">
          <ProductCount value={count} /> ta mahsulot
        </span>
      </div>
      <div className="adm-promo-card__row">
        <StatusTag status={row.status} />
        <span className="adm-promo-card__site">
          <label htmlFor={switchId}>Saytda</label>
          <SiteSwitch id={switchId} row={row} pending={pending} onToggle={onToggle} />
        </span>
      </div>
      <RowActions row={row} onDelete={onDelete} />
    </article>
  );
}

/**
 * Aksiyalar ro'yxati (ADM-08; maket: AdminPromoList). Holat tablari sonlari va ro'yxat bitta javobdan (TC7),
 * «Saytda» — o'chirilsa muddatidan qat'i nazar to'xtaydi (TC6), nusxa (TC8), o'chirish tasdiq bilan.
 */
export default function PromotionsPage() {
  const { message, modal } = App.useApp();
  const [params, setParams] = useSearchParams();
  const status = parseStatus(params);
  const tab: TabKey = status ?? 'all';
  const mobile = useIsMobile();
  const now = useNow();
  const list = usePromotions();
  const categories = useCategoryCatalog();
  const [pending, setPending] = useState<ReadonlySet<number>>(new Set());
  // Sahifa URL'da (tab bilan): tahrirlash yoki nusxadan qaytganda shu sahifa ochiladi
  const page = parsePage(params);
  const panelRef = useRef<HTMLElement>(null);
  const panelId = useId();

  useEffect(() => rememberListPlace(status, page), [status, page]);

  const items = useMemo(() => list.data?.items ?? [], [list.data]);
  const rows = useMemo(() => (status ? items.filter((item) => item.status === status) : items), [items, status]);
  const lastPage = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, lastPage);
  const visible = rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const countOf = useProductCounts(visible, list.data);

  const changeTab = (next: TabKey) => {
    setParams(
      (previous) => {
        const search = new URLSearchParams(previous);
        if (next === 'all') search.delete(STATUS_PARAM);
        else search.set(STATUS_PARAM, next);
        search.delete(PAGE_PARAM);
        return search;
      },
      { replace: true },
    );
  };

  const setPage = (next: number) =>
    setParams((previous) => {
      const search = new URLSearchParams(previous);
      if (next > 1) search.set(PAGE_PARAM, String(next));
      else search.delete(PAGE_PARAM);
      return search;
    });

  const setBusy = (id: number, busy: boolean) =>
    setPending((previous) => {
      const next = new Set(previous);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });

  const onToggle = async (row: PromotionListItem, enabled: boolean) => {
    if (pending.has(row.id)) return;
    setBusy(row.id, true);
    try {
      const saved = await setPromotionEnabled(row.id, enabled);
      // Holat tabida qator boshqa holatga o'tib, ro'yxatdan chiqadi — fokus tugma bilan yo'qolmasin, ro'yxatga
      if (status && saved.status !== status) panelRef.current?.focus({ preventScroll: true });
      list.patch(saved);
      const text = toggleMessage(saved, row.status);
      if (saved.status === 'ENDED') message.warning(text);
      else message.success(text);
    } catch (error) {
      message.error(errorMessage(error));
    } finally {
      setBusy(row.id, false);
      list.reload();
    }
  };

  const onDelete = (row: PromotionListItem) => {
    let removed = false;
    modal.confirm({
      title: `«${row.nameUz}» oʻchirilsinmi?`,
      content:
        row.status === 'ACTIVE'
          ? 'Aksiyadagi mahsulotlar darhol eski narxga qaytadi. Buyurtmalar tarixi saqlanadi. Vaqtincha toʻxtatish uchun «Saytda»ni oʻchirish kifoya. Oʻchirilgan aksiyani qaytarib boʻlmaydi.'
          : 'Oʻchirilgan aksiyani qaytarib boʻlmaydi. Buyurtmalar tarixi saqlanadi.',
      okText: 'Oʻchirish',
      okButtonProps: { danger: true },
      cancelText: 'Bekor qilish',
      focusable: { autoFocusButton: 'cancel' },
      onOk: async () => {
        try {
          await deletePromotion(row.id);
          list.remove(row.id);
          removed = true;
          message.success(`«${row.nameUz}» oʻchirildi`);
        } catch (error) {
          if (error instanceof ApiError && error.code === ErrorCode.NotFound) {
            list.remove(row.id);
            removed = true;
            message.info(`«${row.nameUz}» allaqachon oʻchirilgan`);
          } else {
            message.error(errorMessage(error));
          }
        } finally {
          list.reload();
        }
      },
      // Oyna yopilib, o'z fokusini qaytargandan keyin: o'chirilgan qator tugmasi yo'q — fokus ro'yxatga
      afterClose: () => {
        if (removed) panelRef.current?.focus({ preventScroll: true });
      },
    });
  };

  const columns: TableColumnsType<PromotionListItem> = [
    {
      title: 'Aksiya',
      key: 'name',
      render: (_, row) => {
        const note = timeNote(row, now);
        return (
          <div className="adm-promo-name">
            <Link to={promotionPath(row.id)} className="adm-promo-name__link">
              {row.nameUz}
            </Link>
            <div className="adm-promo-name__period">{formatPeriod(row.startsAtLocal, row.endsAtLocal, now)}</div>
            {note ? <div className={`adm-promo-note-line adm-promo-note-line--${note.tone}`}>{note.text}</div> : null}
          </div>
        );
      },
    },
    {
      title: 'Chegirma',
      key: 'discount',
      className: 'adm-promo-col-discount',
      render: (_, row) => (
        <>
          <DiscountPill>{discountBadge(row.type, row.value)}</DiscountPill>
          <div className="adm-promo-sub">{TYPE_LABEL[row.type]}</div>
        </>
      ),
    },
    { title: 'Qamrov', key: 'scope', render: (_, row) => scopeText(row, categories) },
    {
      title: 'Mahsulotlar',
      key: 'count',
      align: 'right',
      className: 'adm-promo-col-count',
      render: (_, row) => <ProductCount value={countOf(row)} />,
    },
    {
      title: 'Holat',
      key: 'status',
      className: 'adm-promo-col-status',
      render: (_, row) => <StatusTag status={row.status} />,
    },
    {
      title: 'Saytda',
      key: 'enabled',
      render: (_, row) => <SiteSwitch row={row} pending={pending.has(row.id)} onToggle={onToggle} />,
    },
    {
      title: <span className="sr-only">Amallar</span>,
      key: 'actions',
      align: 'right',
      className: 'adm-promo-col-actions',
      render: (_, row) => <RowActions row={row} onDelete={onDelete} />,
    },
  ];

  const counts = list.data
    ? ({
        all: list.data.statusCounts.all,
        ACTIVE: list.data.statusCounts.ACTIVE,
        SCHEDULED: list.data.statusCounts.SCHEDULED,
        ENDED: list.data.statusCounts.ENDED,
        DISABLED: list.data.statusCounts.DISABLED,
      } satisfies Record<TabKey, number>)
    : undefined;

  const empty =
    items.length === 0 ? (
      <Empty
        className="adm-promo-empty"
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description={<strong className="adm-promo-empty__title">Hali aksiya yoʻq</strong>}
      >
        <LinkButton to={NEW_PATH} type="primary" icon={<PlusIcon size={16} />}>
          Yangi aksiya
        </LinkButton>
      </Empty>
    ) : (
      <div className="adm-promo-empty adm-promo-empty--tab">Bu holatda aksiya yoʻq</div>
    );

  return (
    <div className="adm-promo">
      <PageHeader
        title="Aksiyalar"
        description="Aksiya belgilangan vaqtda oʻzi yoqiladi va oʻzi oʻchadi · Toshkent vaqti"
        actions={
          <LinkButton to={NEW_PATH} type="primary" icon={<PlusIcon size={16} />} className="adm-promo-new">
            Yangi aksiya
          </LinkButton>
        }
      />

      <div className="adm-promo-notes">
        <BelowCostNotes items={items} />
        <div className="adm-promo-note adm-promo-note--info">
          <InfoIcon className="adm-promo-note__icon" />
          <div className="adm-promo-note__text">
            Bir mahsulotga bir nechta aksiya toʻgʻri kelsa, eng katta chegirma qoʻllanadi — chegirmalar qoʻshilmaydi.
          </div>
        </div>
      </div>

      <StatusTabs value={tab} counts={counts} onChange={changeTab} controls={panelId} />

      <section
        ref={panelRef}
        id={panelId}
        tabIndex={-1}
        role="tabpanel"
        aria-label={tab === 'all' ? 'Hamma aksiyalar' : `${STATUS_LABEL[tab]} aksiyalar`}
        aria-busy={list.loading}
        className={mobile ? 'adm-promo-cards' : 'adm-promo-panel'}
      >
        {list.error && !list.data ? (
          <Result
            status="warning"
            title="Aksiyalar yuklanmadi"
            subTitle={errorMessage(list.error)}
            extra={
              <Button type="primary" onClick={list.reload}>
                Qayta yuklash
              </Button>
            }
          />
        ) : list.loading && !list.data ? (
          <div className="adm-promo-loading">
            <Spin />
          </div>
        ) : (
          <ResponsiveTable<PromotionListItem>
            className="adm-promo-table"
            rowKey="id"
            columns={columns}
            dataSource={visible}
            tableLayout="auto"
            scroll={{ x: 860 }}
            locale={{ emptyText: empty }}
            pagination={
              rows.length > PAGE_SIZE
                ? {
                    current,
                    pageSize: PAGE_SIZE,
                    total: rows.length,
                    showSizeChanger: false,
                    onChange: setPage,
                  }
                : false
            }
            renderCard={(row) => (
              <PromotionCard
                row={row}
                now={now}
                count={countOf(row)}
                categories={categories}
                pending={pending.has(row.id)}
                onToggle={onToggle}
                onDelete={onDelete}
              />
            )}
          />
        )}
      </section>

      <p className="adm-promo-foot">
        «Saytda» oʻchirilsa, aksiya muddatidan qatʼi nazar toʻxtaydi va mahsulotlar eski narxga qaytadi. Oʻzgarish Meta
        katalogiga avtomatik yuboriladi.
      </p>
    </div>
  );
}
