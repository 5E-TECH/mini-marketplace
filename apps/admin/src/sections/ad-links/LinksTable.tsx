import { App, Button, Table, Tooltip, type TableColumnsType } from 'antd';
import { useId, useState, type ReactNode } from 'react';
import { deleteAdLink, type AdLinkItem, type AdLinkPeriod, type AdLinkStats } from '@/api/ad-links';
import { errorMessage } from '@/api/client';
import { COPY_FAILED, copyText } from '@/components/clipboard';
import { QrDialog } from '@/components/QrDialog';
import { ResponsiveTable } from '@/components/ResponsiveTable';
import { PERIODS } from '@/sections/dashboard/data';
import { dayMonth, formatMoney, formatNumber, formatPercent, tashkentDay } from '@/sections/dashboard/format';
import { AD_SOURCES } from '@/sections/products/form/ad-link';
import type { useAdLinks } from './data';
import { CopyIcon, DeleteIcon, QrIcon } from './icons';

type ListView = ReturnType<typeof useAdLinks>;

interface LinksTableProps {
  list: ListView;
  period: AdLinkPeriod;
  onPeriodChange(period: AdLinkPeriod): void;
  /** Yangi saqlangan (yoki takror) havola — qator belgilanadi; `seq` har saqlashda o'zgaradi (belgi qayta yonadi) */
  highlight: { id: number; seq: number } | null;
  mobile: boolean;
}

const sourceLabel = (source: string) => AD_SOURCES.find((item) => item.value === source)?.label ?? source;

/** Tushum 0 — «—» (maketdagidek) */
const revenueText = (value: number) => (value ? formatMoney(value) : '—');

/** «bugun», «kecha», «6-dekabr» (Toshkent kuni; bugun — server javobidagi davr oxiri) */
function createdLabel(createdAt: string, today: string | null): string {
  const day = tashkentDay(new Date(createdAt));
  if (!today) return dayMonth(day);
  if (day === today) return 'bugun';
  const yesterday = new Date(`${today}T00:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  if (day === yesterday.toISOString().slice(0, 10)) return 'kecha';
  return dayMonth(day);
}

/** QR fayl nomi yo'ldan: `/order/paxta-futbolka` → `qr-paxta-futbolka-instagram` */
function qrName(item: AdLinkItem): string {
  const slug = (item.target.path ?? '').split('?')[0]?.split('/').filter(Boolean).at(-1);
  const name = item.target.type === 'HOME' ? 'bosh-sahifa' : slug && slug !== 'promotions' ? slug : `havola-${item.id}`;
  return `qr-${name}-${item.utm.source}`;
}

const rowTitle = (item: AdLinkItem) => `${item.target.name} · ${item.utm.campaign}`;

/**
 * «Jami» — dashboard bilan bir xil. API natijani sahifa + source/medium/campaign bo'yicha hisoblaydi (eʼlon nomi va til
 * hisobga olinmaydi), shuning uchun eʼlon nomi bilan va usiz saqlangan bir xil havola ikki qatorda bir xil raqam bilan
 * chiqadi; API `totals` ularni ikki marta qo'shadi. Bu yerda har guruh bir marta qo'shiladi.
 */
function totalsOf(items: readonly AdLinkItem[]): AdLinkStats {
  const seen = new Set<string>();
  const sum = { clicks: 0, orders: 0, revenue: 0 };
  for (const item of items) {
    const { target, utm } = item;
    const key = [target.type, target.path ?? `gone:${target.name}`, utm.source, utm.medium, utm.campaign].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    sum.clicks += item.stats.clicks;
    sum.orders += item.stats.orders;
    sum.revenue += item.stats.revenue;
  }
  // API `percent`: bir xona aniqlikda, bosish 0 — null («—»)
  return { ...sum, conversion: sum.clicks ? Math.round((sum.orders / sum.clicks) * 1000) / 10 : null };
}

/**
 * «Havolalar va natijalar» (maket AdminLinks): sahifa va kampaniya, manba, bosishlar, buyurtmalar, tushum, konversiya.
 * Davr dashboard bilan bir xil (`?period=`), raqamlar API'dan (BE-14 qoidasi: bosish — saytga shu havola bilan kirish,
 * buyurtma — UTM va tushgan sahifa mos, tushum — bekor qilinmaganlar, bosish 0 — konversiya «—»).
 */
export function LinksTable({ list, period, onPeriodChange, highlight, mobile }: LinksTableProps) {
  const { message, modal } = App.useApp();
  const id = useId();
  const [qr, setQr] = useState<AdLinkItem | null>(null);
  // Oyna yopilganda o'chirilmaydi — fokus uni ochgan tugmaga qaytadi
  const [qrOpen, setQrOpen] = useState(false);
  const [deleting, setDeleting] = useState<number | null>(null);
  // Davr oxiri — bugun (Toshkent, server soati bo'yicha)
  const today = list.data?.period.to ?? null;
  const items = list.data?.items ?? [];

  const copy = async (item: AdLinkItem) => {
    if (!item.url) return;
    if (await copyText(item.url)) void message.success('Havola nusxalandi');
    else void message.error(COPY_FAILED);
  };

  const remove = (item: AdLinkItem) => {
    void modal.confirm({
      title: 'Havolani oʻchirasizmi?',
      content: `«${rowTitle(item)}» roʻyxatdan oʻchadi. Buyurtmalar va dashboard oʻzgarmaydi, reklamadagi havola ishlashda davom etadi.`,
      okText: 'Oʻchirish',
      okButtonProps: { danger: true },
      cancelText: 'Bekor qilish',
      focusable: { autoFocusButton: 'cancel' },
      onOk: async () => {
        setDeleting(item.id);
        try {
          await deleteAdLink(item.id);
          void message.success('Havola oʻchirildi');
          list.refetch();
        } catch (error) {
          void message.error(`Oʻchirilmadi: ${errorMessage(error)}`);
        } finally {
          setDeleting(null);
        }
      },
    });
  };

  const pageCell = (item: AdLinkItem) => (
    <div className="adm-al-page">
      <span className="adm-al-page__name">{item.target.name}</span>
      <span className="adm-al-page__kind">
        {item.target.typeLabel}
        {item.locale === 'ru' ? ' · RU' : ''}
        {' · '}
        <span className="adm-al-muted">yaratildi {createdLabel(item.createdAt, today)}</span>
      </span>
      <span className="adm-al-page__campaign">{item.utm.campaign}</span>
      {item.target.exists === false ? (
        <span className="adm-al-hint adm-al-hint--error">Sahifa oʻchirilgan — havola ishlamaydi</span>
      ) : null}
    </div>
  );

  const actions = (item: AdLinkItem, withText: boolean) => {
    const name = rowTitle(item);
    const button = (label: string, icon: ReactNode, onClick: () => void, extra: object = {}) =>
      withText ? (
        <Button icon={icon} onClick={onClick} {...extra}>
          {label}
        </Button>
      ) : (
        <Tooltip title={label}>
          <Button type="text" icon={icon} aria-label={`${label}: ${name}`} onClick={onClick} {...extra} />
        </Tooltip>
      );
    return (
      <div className="adm-al-row-actions">
        {button('Nusxalash', <CopyIcon />, () => void copy(item), { disabled: !item.url })}
        {button(
          'QR-kod',
          <QrIcon />,
          () => {
            setQr(item);
            setQrOpen(true);
          },
          { disabled: !item.url },
        )}
        {button('Oʻchirish', <DeleteIcon />, () => remove(item), {
          danger: true,
          loading: deleting === item.id,
        })}
      </div>
    );
  };

  const columns: TableColumnsType<AdLinkItem> = [
    { title: 'Sahifa va kampaniya', key: 'page', render: (_, item) => pageCell(item) },
    { title: 'Manba', key: 'source', render: (_, item) => sourceLabel(item.utm.source) },
    {
      title: 'Bosishlar',
      key: 'clicks',
      align: 'right',
      render: (_, item) => formatNumber(item.stats.clicks),
    },
    {
      title: 'Buyurtmalar',
      key: 'orders',
      align: 'right',
      className: 'adm-al-strong',
      render: (_, item) => formatNumber(item.stats.orders),
    },
    {
      title: 'Tushum',
      key: 'revenue',
      align: 'right',
      className: 'adm-al-nowrap',
      render: (_, item) => revenueText(item.stats.revenue),
    },
    {
      title: 'Konversiya',
      key: 'conversion',
      align: 'right',
      className: 'adm-al-strong',
      render: (_, item) => formatPercent(item.stats.conversion),
    },
    {
      title: <span className="sr-only">Amallar</span>,
      key: 'actions',
      align: 'right',
      width: 132,
      render: (_, item) => actions(item, false),
    },
  ];

  const stats = (value: AdLinkStats) => (
    <dl className="adm-al-stats">
      <div>
        <dt>Bosishlar</dt>
        <dd>{formatNumber(value.clicks)}</dd>
      </div>
      <div>
        <dt>Buyurtmalar</dt>
        <dd>{formatNumber(value.orders)}</dd>
      </div>
      <div>
        <dt>Tushum</dt>
        <dd>{revenueText(value.revenue)}</dd>
      </div>
      <div>
        <dt>Konversiya</dt>
        <dd>{formatPercent(value.conversion)}</dd>
      </div>
    </dl>
  );

  const totals = list.data ? totalsOf(items) : null;
  const highlightId = highlight?.id ?? null;

  return (
    <section className="adm-card adm-al-card adm-al-results" aria-labelledby={`${id}-title`}>
      <div className="adm-al-card__head">
        <h2 className="adm-al-card__title" id={`${id}-title`}>
          Havolalar va natijalar
        </h2>
        <select
          className="adm-al-period"
          aria-label="Davr"
          value={period}
          onChange={(event) => onPeriodChange(event.target.value as AdLinkPeriod)}
        >
          {PERIODS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      {list.error && !list.data ? (
        <div className="adm-al-error" role="alert">
          <span>Natijalar yuklanmadi: {errorMessage(list.error)}</span>
          <Button size="small" onClick={list.refetch}>
            Qayta urinish
          </Button>
        </div>
      ) : (
        <>
          {list.error ? (
            <div className="adm-al-error" role="alert">
              <span>Yangilab boʻlmadi: {errorMessage(list.error)}</span>
              <Button size="small" onClick={list.refetch}>
                Qayta urinish
              </Button>
            </div>
          ) : null}
          {/* Boshqa davrning raqamlari (yangisi yuklanmoqda yoki yuklanmadi) — xira, telefondagi kartalar va «Jami» ham */}
          <div className={list.stale ? 'adm-al-body is-pending' : 'adm-al-body'}>
            <ResponsiveTable<AdLinkItem>
              className="adm-al-table"
              rowKey={(item) => (item.id === highlightId ? `${item.id}-${highlight?.seq ?? 0}` : item.id)}
              columns={columns}
              dataSource={items}
              loading={list.loading}
              pagination={items.length > 20 ? { pageSize: 20, showSizeChanger: false } : false}
              scroll={{ x: 860 }}
              rowClassName={(item) => (item.id === highlightId ? 'is-fresh' : '')}
              locale={{ emptyText: list.loading ? 'Yuklanmoqda…' : 'Hali havola yoʻq — yuqorida yarating' }}
              summary={() =>
                totals && items.length > 1 ? (
                  <Table.Summary.Row className="adm-al-total">
                    <Table.Summary.Cell index={0} colSpan={2}>
                      Jami
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={2} align="right">
                      {formatNumber(totals.clicks)}
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={3} align="right">
                      {formatNumber(totals.orders)}
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={4} align="right">
                      {revenueText(totals.revenue)}
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={5} align="right">
                      {formatPercent(totals.conversion)}
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={6} />
                  </Table.Summary.Row>
                ) : null
              }
              renderCard={(item) => (
                <article className={item.id === highlightId ? 'adm-al-item is-fresh' : 'adm-al-item'}>
                  <div className="adm-al-item__head">
                    {pageCell(item)}
                    <span className="adm-al-item__source">{sourceLabel(item.utm.source)}</span>
                  </div>
                  {stats(item.stats)}
                  {actions(item, true)}
                </article>
              )}
            />
            {mobile && totals && items.length > 1 ? (
              <div className="adm-al-item adm-al-item--total" aria-label="Jami">
                <span className="adm-al-page__name">Jami</span>
                {stats(totals)}
              </div>
            ) : null}
          </div>
        </>
      )}

      <p className="adm-al-footnote">
        Bosishlar — saytga shu havola bilan kirishlar (bitta sessiyada kuniga bir marta, botlarsiz); buyurtmalar — UTM
        belgisi va mijoz tushgan sahifasi mos buyurtmalar, tushum — bekor qilinmaganlari. Reklama xarajati Meta Ads
        Managerʼda koʻrinadi.
      </p>

      {qr?.url ? <QrDialog open={qrOpen} url={qr.url} fileName={qrName(qr)} onClose={() => setQrOpen(false)} /> : null}
    </section>
  );
}
