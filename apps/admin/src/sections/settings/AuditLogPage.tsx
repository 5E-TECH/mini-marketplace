import './audit-log.css';
import { Alert, App, Button, DatePicker, Input, Pagination, Select, Skeleton } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  EXPORT_TOO_LARGE,
  exportAuditLogs,
  fetchAuditLog,
  fetchAuditLogs,
  fetchAuditMeta,
  type AuditDetail,
  type AuditItem,
  type AuditList,
  type AuditMeta,
} from '@/api/audit-log';
import { ApiError, errorMessage, isAbortError } from '@/api/client';
import { SECTIONS } from '@/app/sections';
import { PageHeader } from '@/components/PageHeader';
import { TOUCH_QUERY, useIsMobile, useMediaQuery } from '@/hooks/useMediaQuery';
import { actorAvatar, deviceLabel, entityText, rowSummary, splitChanges } from './audit-format';
import { apiFilter, apiQuery, logSearchParams, PAGE_SIZE, parseLogFilter, type LogFilter } from './audit-query';
import { formatCount, fullTime, logTime, shiftDay, tashkentDay } from './format';
import { ChevronIcon, DownloadIcon, LockIcon } from './parts';

const TITLE = SECTIONS.auditLog.title;
const DAY_FORMAT = 'DD.MM.YYYY';

/** Toshkent kuni bo'yicha fayl nomi: jurnal-2026-12-08.xlsx (API ham shu nomni beradi) */
const exportFileName = () => `jurnal-${tashkentDay(new Date())}.xlsx`;

function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Brauzer faylni olishga ulgursin
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

type DetailState = AuditDetail | 'loading' | 'error';

/** Harakatlar jurnali (ADM-13, TC7): kim + bo'lim + sana filtri, qatorni ochish — eski va yangi qiymat, eksport */
export default function AuditLogPage() {
  const mobile = useIsMobile();
  // Sensorli ekranda (planshet ham) kichik tugmalar ham 44 px
  const touch = useMediaQuery(TOUCH_QUERY) || mobile;
  const buttonSize = touch ? 'middle' : 'small';
  const fromId = useId();
  const toId = useId();
  const { message } = App.useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const filter = useMemo(() => parseLogFilter(searchParams), [searchParams]);
  const queryKey = logSearchParams(filter).toString();

  const [meta, setMeta] = useState<AuditMeta | null>(null);
  const [attempt, setAttempt] = useState(0);
  const requestKey = `${queryKey}#${attempt}`;
  // Natija qaysi so'rovga tegishli: filtr o'zgarsa eski ro'yxat xiralashadi, eski xato ko'rinmaydi
  const [result, setResult] = useState<{ key: string; list: AuditList | null; error: unknown }>({
    key: '',
    list: null,
    error: null,
  });
  // Ochiq qator — filtr yoki sahifa o'zgarsa yopiladi
  const [open, setOpen] = useState<{ key: string; id: number } | null>(null);
  const openId = open?.key === queryKey ? open.id : null;
  const [details, setDetails] = useState<Record<number, DetailState>>({});
  const [exporting, setExporting] = useState(false);
  // Sana tanlashda kelajak kunlari yopiladi (sahifa ochilgan kun bo'yicha)
  const [today] = useState(() => tashkentDay(new Date()));
  const listRef = useRef<HTMLElement>(null);

  // Filtr ro'yxatlari (adminlar, bo'limlar): yuklanmasa — xabar va qayta urinish
  const [metaAttempt, setMetaAttempt] = useState(0);
  const [metaFailedAt, setMetaFailedAt] = useState<number | null>(null);
  const metaFailed = meta === null && metaFailedAt === metaAttempt;

  useEffect(() => {
    const controller = new AbortController();
    fetchAuditMeta(controller.signal).then(setMeta, (caught: unknown) => {
      if (!isAbortError(caught)) setMetaFailedAt(metaAttempt);
    });
    return () => controller.abort();
  }, [metaAttempt]);

  useEffect(() => {
    const controller = new AbortController();
    const key = requestKey;
    fetchAuditLogs(
      apiQuery(parseLogFilter(new URLSearchParams(key.slice(0, key.lastIndexOf('#'))))),
      controller.signal,
    ).then(
      (list) => setResult({ key, list, error: null }),
      (caught: unknown) => {
        if (!isAbortError(caught)) setResult({ key, list: null, error: caught });
      },
    );
    return () => controller.abort();
  }, [requestKey]);

  const loading = result.key !== requestKey;
  const list = result.list;
  const error = loading ? null : result.error;

  const update = (change: Partial<LogFilter>, options: { push?: boolean } = {}) => {
    const next = { ...filter, page: 1, ...change };
    setSearchParams(logSearchParams(next), { replace: !options.push });
  };

  const toggle = useCallback(
    (item: AuditItem) => {
      setOpen((current) =>
        current?.key === queryKey && current.id === item.id ? null : { key: queryKey, id: item.id },
      );
      if (details[item.id] && details[item.id] !== 'error') return;
      setDetails((state) => ({ ...state, [item.id]: 'loading' }));
      fetchAuditLog(item.id).then(
        (detail) => setDetails((state) => ({ ...state, [item.id]: detail })),
        () => setDetails((state) => ({ ...state, [item.id]: 'error' })),
      );
    },
    [details, queryKey],
  );

  const runExport = async () => {
    setExporting(true);
    try {
      const file = await exportAuditLogs(apiFilter(filter));
      saveFile(file, exportFileName());
      void message.success(
        list && !loading ? `Excel fayl tayyor: ${formatCount(list.total)} ta yozuv` : 'Excel fayl tayyor',
      );
    } catch (caught) {
      void message.error(
        caught instanceof ApiError && caught.code === EXPORT_TOO_LARGE ? caught.message : errorMessage(caught),
      );
    } finally {
      setExporting(false);
    }
  };

  const whoOptions = useMemo(() => {
    const admins = (meta?.actors ?? []).filter((actor) => actor.type === 'ADMIN' && actor.id !== null);
    const options = [
      { value: 'all', label: 'Hammasi' },
      ...admins
        .filter((actor) => !actor.deleted)
        .map((actor) => ({ value: `admin:${actor.id}`, label: `${actor.name} (${actor.login})` })),
      { value: 'system', label: 'Tizim (avtomatik)' },
      { value: 'guest', label: 'Nomaʼlum (kirmagan)' },
      ...admins
        .filter((actor) => actor.deleted)
        .map((actor) => ({ value: `admin:${actor.id}`, label: `${actor.name} (${actor.login}) — oʻchirilgan` })),
    ];
    // Manzildagi admin ro'yxatda bo'lmasa ham tanlangan ko'rinsin
    if (!options.some((option) => option.value === filter.who)) {
      options.push({ value: filter.who, label: filter.who.replace('admin:', 'Admin #') });
    }
    return options;
  }, [meta, filter.who]);

  const sectionOptions = useMemo(() => {
    const options = [{ value: '', label: 'Hamma boʻlimlar' }, ...(meta?.sections ?? [])];
    if (filter.section && !options.some((option) => option.value === filter.section)) {
      options.push({ value: filter.section, label: filter.section });
    }
    return options;
  }, [meta, filter.section]);

  const filtered = filter.who !== 'all' || Boolean(filter.section || filter.from || filter.to);

  const items = list?.items ?? [];
  const countText = list ? `${formatCount(list.total)} ta yozuv` : '';

  return (
    <>
      <nav aria-label="Joylashuv" className="adm-lg-crumbs">
        <Link to={SECTIONS.settings.path}>{SECTIONS.settings.title}</Link>
        <span aria-hidden="true"> › </span>
        <span aria-current="page">{TITLE}</span>
      </nav>
      <PageHeader
        title={TITLE}
        description="Kim, qachon va nimani oʻzgartirgani · faqat Administrator koʻradi"
        actions={
          <Button
            icon={<DownloadIcon />}
            loading={exporting}
            disabled={list?.total === 0 && !loading}
            onClick={() => void runExport()}
          >
            Excel'ga eksport
          </Button>
        }
      />

      <section className="adm-lg-filters" aria-label="Filtr">
        <div className="adm-lg-field adm-lg-field--who">
          <span className="adm-lg-label" id="adm-lg-who-label">
            Kim
          </span>
          <Select
            value={filter.who}
            options={whoOptions}
            onChange={(who: string) => update({ who })}
            showSearch={{ optionFilterProp: 'label' }}
            popupMatchSelectWidth={false}
            aria-labelledby="adm-lg-who-label"
          />
        </div>
        <div className="adm-lg-field adm-lg-field--section">
          <span className="adm-lg-label" id="adm-lg-section-label">
            Boʻlim
          </span>
          <Select
            value={filter.section}
            options={sectionOptions}
            onChange={(section: string) => update({ section })}
            aria-labelledby="adm-lg-section-label"
          />
        </div>
        {mobile ? (
          <fieldset className="adm-lg-field adm-lg-field--dates">
            <legend className="adm-lg-label">Sana</legend>
            <div className="adm-lg-dates">
              {/* iOS bo'sh sana maydonini bo'sh quti qilib ko'rsatadi — qaysi biri boshi, qaysi oxiri yozib qo'yiladi */}
              <div className="adm-lg-date">
                <label className="adm-lg-date__label" htmlFor={fromId}>
                  Dan
                </label>
                <Input
                  id={fromId}
                  type="date"
                  aria-label="Sanadan"
                  value={filter.from}
                  max={filter.to || today}
                  onChange={(event) => update({ from: event.target.value })}
                />
              </div>
              <div className="adm-lg-date">
                <label className="adm-lg-date__label" htmlFor={toId}>
                  Gacha
                </label>
                <Input
                  id={toId}
                  type="date"
                  aria-label="Sanagacha"
                  value={filter.to}
                  min={filter.from || undefined}
                  max={today}
                  onChange={(event) => update({ to: event.target.value })}
                />
              </div>
            </div>
          </fieldset>
        ) : (
          <div className="adm-lg-field adm-lg-field--dates">
            <span className="adm-lg-label" id="adm-lg-dates-label">
              Sana
            </span>
            <DatePicker.RangePicker
              format={DAY_FORMAT}
              allowEmpty={[true, true]}
              value={[filter.from ? dayjs(filter.from) : null, filter.to ? dayjs(filter.to) : null]}
              placeholder={['Dan', 'Gacha']}
              disabledDate={(day) => day.format('YYYY-MM-DD') > today}
              presets={[
                { label: 'Bugun', value: [dayjs(today), dayjs(today)] },
                { label: 'Oxirgi 7 kun', value: [dayjs(shiftDay(today, -6)), dayjs(today)] },
                { label: 'Oxirgi 30 kun', value: [dayjs(shiftDay(today, -29)), dayjs(today)] },
              ]}
              onChange={(range: [Dayjs | null, Dayjs | null] | null) =>
                update({
                  from: range?.[0]?.format('YYYY-MM-DD') ?? '',
                  to: range?.[1]?.format('YYYY-MM-DD') ?? '',
                })
              }
              aria-labelledby="adm-lg-dates-label"
            />
          </div>
        )}
        <div className="adm-lg-count" aria-live="polite">
          <span>{countText}</span>
          {filtered ? (
            <Button
              type="link"
              size={buttonSize}
              onClick={() => setSearchParams(new URLSearchParams(), { replace: true })}
            >
              Filtrni tozalash
            </Button>
          ) : null}
        </div>
        {metaFailed ? (
          <p className="adm-lg-meta-error" role="status">
            <span>Adminlar va boʻlimlar roʻyxati yuklanmadi — filtrda hozircha faqat umumiy bandlar.</span>
            <Button type="link" size={buttonSize} onClick={() => setMetaAttempt((value) => value + 1)}>
              Qayta urinish
            </Button>
          </p>
        ) : null}
      </section>

      <section ref={listRef} className="adm-lg-list" aria-label="Jurnal yozuvlari" aria-busy={loading}>
        {error ? (
          <Alert
            type="error"
            showIcon
            className="adm-lg-error"
            title="Jurnal yuklanmadi"
            description={errorMessage(error)}
            action={
              <Button
                size={buttonSize}
                onClick={() => {
                  setAttempt((value) => value + 1);
                  // Filtr ro'yxatlari ham yuklanmagan bo'lsa — birga
                  if (!meta) setMetaAttempt((value) => value + 1);
                }}
              >
                Qayta yuklash
              </Button>
            }
          />
        ) : null}
        {!list && !error ? (
          <div className="adm-lg-skeleton">
            <Skeleton active title={false} paragraph={{ rows: 8 }} />
          </div>
        ) : null}
        {list ? (
          <div className={`adm-lg-scroll${loading ? ' adm-lg-scroll--stale' : ''}`}>
            <div className="adm-lg-table">
              {mobile ? null : (
                <div className="adm-lg-head" aria-hidden="true">
                  <span>Vaqt</span>
                  <span>Kim</span>
                  <span>Harakat</span>
                  <span>Obyekt</span>
                  <span>Tafsilot</span>
                  <span />
                </div>
              )}
              {items.length === 0 && !loading ? (
                <p className="adm-lg-empty">{filtered ? 'Bu filtr boʻyicha yozuv yoʻq' : 'Jurnal hali boʻsh'}</p>
              ) : null}
              {items.map((item) => (
                <LogRow
                  key={item.id}
                  item={item}
                  open={openId === item.id}
                  detail={details[item.id]}
                  onToggle={toggle}
                />
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {list && list.total > PAGE_SIZE ? (
        <Pagination
          className="adm-lg-pagination"
          current={filter.page}
          pageSize={PAGE_SIZE}
          total={list.total}
          showSizeChanger={false}
          // Telefonda sahifa raqami matn maydoni emas: 16 px dan kichik maydon iOS'da ekranni kattalashtiradi
          simple={mobile ? { readOnly: true } : false}
          onChange={(page) => {
            update({ page }, { push: true });
            // Yangi sahifa ro'yxat boshidan ko'rinsin (jsdom'da scrollIntoView yo'q)
            listRef.current?.scrollIntoView?.({ block: 'start' });
          }}
        />
      ) : null}

      <p className="adm-lg-note">
        <LockIcon />
        <span>
          Jurnal yozuvlarini oʻzgartirib yoki oʻchirib boʻlmaydi. Tizim harakatlari (aksiyaning oʻzi yoqilishi va
          oʻchishi) ham yoziladi.
        </span>
      </p>
    </>
  );
}

interface LogRowProps {
  item: AuditItem;
  open: boolean;
  detail: DetailState | undefined;
  onToggle(item: AuditItem): void;
}

function LogRow({ item, open, detail, onToggle }: LogRowProps) {
  const panelId = `adm-lg-panel-${item.id}`;
  const { changes, info } = splitChanges(item.changes);
  const device = detail && typeof detail === 'object' ? deviceLabel(detail.userAgent) : null;
  const actorType = item.actor.type.toLowerCase();

  return (
    <div className={`adm-lg-row${open ? ' adm-lg-row--open' : ''}`}>
      <button
        type="button"
        className="adm-lg-row__button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => onToggle(item)}
      >
        <span className="adm-lg-time">
          <time dateTime={item.createdAt}>{logTime(item.createdAt)}</time>
        </span>
        <span className="adm-lg-who">
          <span className={`adm-lg-avatar adm-lg-avatar--${actorType}`} aria-hidden="true">
            {actorAvatar(item.actor)}
          </span>
          <span className="adm-lg-who__name">{item.actor.name}</span>
        </span>
        <span className="adm-lg-action">{item.actionLabel}</span>
        <span className="adm-lg-object">
          <span className="adm-lg-section">{item.sectionLabel}</span>
          <span className="adm-lg-entity">{entityText(item)}</span>
        </span>
        <span className="adm-lg-detail">{rowSummary(item)}</span>
        <span className="adm-lg-chevron">
          <ChevronIcon />
        </span>
      </button>
      {open ? (
        <div id={panelId} className="adm-lg-panel" role="region" aria-label={`Tafsilot: ${item.actionLabel}`}>
          {changes.length ? (
            <dl className="adm-lg-changes">
              {changes.map((row) => (
                <div key={row.field} className="adm-lg-change">
                  <dt>{row.label}</dt>
                  <dd>
                    <span className="adm-lg-old">
                      <span className="adm-lg-tag">Oldin</span>
                      <span>{row.old}</span>
                    </span>
                    <span className="adm-lg-new">
                      <span className="adm-lg-tag">Keyin</span>
                      <span>{row.new}</span>
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
          <dl className="adm-lg-facts">
            {info.map((row) => (
              <div key={row.field}>
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
            {!changes.length && !info.length ? (
              <div>
                <dt>Oʻzgarishlar</dt>
                <dd>Qiymatlar yozilmagan</dd>
              </div>
            ) : null}
            <div>
              <dt>Vaqt</dt>
              <dd>{fullTime(item.createdAt)}</dd>
            </div>
            <div>
              <dt>Obyekt</dt>
              <dd>
                {item.sectionLabel} · {entityText(item)}
              </dd>
            </div>
            {item.ip ? (
              <div>
                <dt>IP manzil</dt>
                <dd>{item.ip}</dd>
              </div>
            ) : null}
            <div>
              <dt>Qurilma</dt>
              <dd>
                {detail === 'loading' || detail === undefined
                  ? 'Yuklanmoqda…'
                  : detail === 'error'
                    ? 'Maʼlumot yuklanmadi'
                    : (device ?? '—')}
              </dd>
            </div>
          </dl>
        </div>
      ) : null}
    </div>
  );
}
