import './pages.css';
import { App, Button, Result, Skeleton } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ApiError, errorMessage, isAbortError } from '@/api/client';
import { fetchPage, fetchPages, PAGE_ERROR, savePageDraft, updatePage, type PageListItem } from '@/api/pages';
import { PageHeader } from '@/components/PageHeader';
import { ResponsiveTable } from '@/components/ResponsiveTable';
import { ruMissingMessage, sitePageUrl, updatedLabel } from './format';
import { AlertIcon, EditIcon, EyeIcon, LangBadges, LinkButton, PlusIcon, StatusPill } from './parts';
import { useRuEnabled } from './ru-setting';

const TITLE = 'Sahifalar';
const DESCRIPTION = 'Matnlar mahsulot tavsifidagi kengaytirilgan muharrirda yoziladi';
/** Saytdagi yo'l (til prefiksisiz): `/uz/page/…` va `/ru/page/…` */
const pathLabel = (slug: string) => `/page/${slug}`;
const editPath = (id: number) => `/pages/${id}`;

/** «Saytda koʻrish»: nashr etilgani — saytda yangi oynada; qoralama saytda 404 — tushuntiriladi */
function SiteLink({ page, button = false }: { page: PageListItem; button?: boolean }) {
  const { message } = App.useApp();
  const label = `Saytda koʻrish: ${page.titleUz}`;
  const icon = <EyeIcon size={18} />;
  if (page.status !== 'PUBLISHED') {
    return (
      <Button
        className={button ? 'adm-pg-card__btn' : 'adm-pg-icon-btn'}
        type={button ? 'default' : 'text'}
        icon={icon}
        aria-label={button ? undefined : label}
        onClick={() =>
          void message.info(`«${page.titleUz}» qoralamada — saytda koʻrinmaydi. Nashr qilsangiz, havola ochiladi.`)
        }
      >
        {button ? 'Saytda koʻrish' : null}
      </Button>
    );
  }
  return (
    <Button
      className={button ? 'adm-pg-card__btn' : 'adm-pg-icon-btn'}
      type={button ? 'default' : 'text'}
      icon={icon}
      aria-label={button ? undefined : label}
      href={sitePageUrl(page.slug)}
      target="_blank"
      rel="noopener"
    >
      {button ? 'Saytda koʻrish' : null}
    </Button>
  );
}

function PageCard({ page, ruEnabled }: { page: PageListItem; ruEnabled: boolean | null }) {
  return (
    <article className="adm-pg-card" aria-label={page.titleUz}>
      <div className="adm-pg-card__head">
        <Link to={editPath(page.id)} className="adm-pg-card__title">
          {page.titleUz}
        </Link>
        <StatusPill status={page.status} />
      </div>
      <div className="adm-pg-path">{pathLabel(page.slug)}</div>
      <div className="adm-pg-card__meta">
        <LangBadges ruMissing={page.ruMissing} ruEnabled={ruEnabled} />
        <span className="adm-pg-card__updated">{updatedLabel(page.updatedAt)}</span>
      </div>
      <div className="adm-pg-card__actions">
        <SiteLink page={page} button />
        <LinkButton to={editPath(page.id)} className="adm-pg-card__btn" icon={<EditIcon size={18} />}>
          Tahrirlash
        </LinkButton>
      </div>
    </article>
  );
}

const pageColumns = (ruEnabled: boolean | null): ColumnsType<PageListItem> => [
  {
    key: 'page',
    title: 'Sahifa',
    render: (_, page) => (
      <div className="adm-pg-name">
        <Link to={editPath(page.id)} className="adm-pg-name__title">
          {page.titleUz}
        </Link>
        <div className="adm-pg-path">{pathLabel(page.slug)}</div>
      </div>
    ),
  },
  {
    key: 'langs',
    title: 'Tillar',
    render: (_, page) => <LangBadges ruMissing={page.ruMissing} ruEnabled={ruEnabled} />,
  },
  {
    key: 'updated',
    title: 'Oxirgi oʻzgarish',
    className: 'adm-pg-nowrap',
    render: (_, page) => updatedLabel(page.updatedAt),
  },
  { key: 'status', title: 'Holat', render: (_, page) => <StatusPill status={page.status} /> },
  {
    key: 'actions',
    title: <span className="sr-only">Amallar</span>,
    align: 'right',
    className: 'adm-pg-nowrap',
    render: (_, page) => (
      <span className="adm-pg-actions">
        <SiteLink page={page} />
        <LinkButton
          to={editPath(page.id)}
          type="text"
          className="adm-pg-icon-btn"
          icon={<EditIcon size={18} />}
          aria-label={`Tahrirlash: ${page.titleUz}`}
        />
      </span>
    ),
  },
];

/**
 * Footerdagi belgini almashtirish. Ro'yxatda versiya yo'q — sahifa o'qiladi, keyin `PATCH` (orada boshqa admin
 * saqlasa — bir marta qayta). `PATCH` avtosaqlangan qoralamani tozalaydi — u bo'lsa, qayta yoziladi (yozilayotgan
 * matn yo'qolmasin).
 */
async function setShowInFooter(id: number, showInFooter: boolean) {
  for (let attempt = 0; ; attempt += 1) {
    const page = await fetchPage(id);
    try {
      const saved = await updatePage(id, { showInFooter, version: page.version });
      if (page.draft && Object.keys(page.draft).length) await savePageDraft(id, page.draft).catch(() => undefined);
      return saved;
    } catch (error) {
      if (attempt === 0 && error instanceof ApiError && error.code === PAGE_ERROR.versionConflict) continue;
      throw error;
    }
  }
}

function FooterCard({
  pages,
  busy,
  onToggle,
}: {
  pages: PageListItem[];
  busy: ReadonlySet<number>;
  onToggle(page: PageListItem, checked: boolean): void;
}) {
  return (
    <section className="adm-card adm-pg-footer" aria-labelledby="adm-pg-footer-title">
      <h2 id="adm-pg-footer-title" className="adm-pg-side__title">
        Footerda koʻrsatish
      </h2>
      <p className="adm-pg-side__hint">Saytning pastki qismida va telefon menyusida. Qoralama sahifa koʻrinmaydi.</p>
      {pages.length ? (
        <ul className="adm-pg-footer__list">
          {pages.map((page) => {
            const hint = page.status !== 'PUBLISHED' && page.showInFooter ? 'nashr etilgach koʻrinadi' : null;
            return (
              <li key={page.id}>
                <label className="adm-pg-footer__row">
                  <span className="adm-pg-footer__name">
                    {page.titleUz}
                    {page.status !== 'PUBLISHED' ? <span className="adm-pg-footer__draft">qoralama</span> : null}
                    {hint ? <span className="sr-only"> — {hint}</span> : null}
                  </span>
                  <input
                    type="checkbox"
                    className="adm-pg-check"
                    checked={page.showInFooter}
                    disabled={busy.has(page.id)}
                    aria-busy={busy.has(page.id) || undefined}
                    onChange={(event) => onToggle(page, event.target.checked)}
                  />
                </label>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="adm-pg-side__hint">Hali sahifa yoʻq</p>
      )}
    </section>
  );
}

function RuWarnings({ pages }: { pages: PageListItem[] }) {
  const missing = pages.filter((page) => page.ruMissing);
  if (!missing.length) return null;
  return (
    <section className="adm-pg-warning" aria-label="Ruscha matn yoʻq">
      <AlertIcon size={18} className="adm-pg-warning__icon" />
      {missing.length === 1 ? (
        <p className="adm-pg-warning__text">{ruMissingMessage(missing[0]!.titleUz)}.</p>
      ) : (
        <ul className="adm-pg-warning__text">
          {missing.map((page) => (
            <li key={page.id}>{ruMissingMessage(page.titleUz)}.</li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Statik sahifalar ro'yxati (ADM-11, maket: AdminPages): tillar, oxirgi o'zgarish, holat, footer, saytda ko'rish */
export default function PagesPage() {
  const { message } = App.useApp();
  const [attempt, setAttempt] = useState(0);
  const [pages, setPages] = useState<PageListItem[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<ReadonlySet<number>>(new Set());
  const ruEnabled = useRuEnabled();
  const columns = useMemo(() => pageColumns(ruEnabled), [ruEnabled]);

  useEffect(() => {
    const controller = new AbortController();
    fetchPages(controller.signal).then(
      (items) => {
        setPages(items);
        setError(null);
      },
      (reason: unknown) => {
        if (!isAbortError(reason) && !controller.signal.aborted) setError(reason);
      },
    );
    return () => controller.abort();
  }, [attempt]);

  const toggleFooter = useCallback(
    (page: PageListItem, checked: boolean) => {
      setBusy((current) => new Set(current).add(page.id));
      // Belgi darhol; xato bo'lsa — qaytadi
      setPages(
        (current) => current?.map((item) => (item.id === page.id ? { ...item, showInFooter: checked } : item)) ?? null,
      );
      setShowInFooter(page.id, checked)
        .then(
          (saved) => {
            setPages(
              (current) =>
                current?.map((item) =>
                  item.id === saved.id
                    ? { ...item, showInFooter: saved.showInFooter, status: saved.status, updatedAt: saved.updatedAt }
                    : item,
                ) ?? null,
            );
            // Qoralama footerdan olinsa — «nashr etilgach koʻrinadi» deyilmaydi
            const where =
              saved.status === 'PUBLISHED'
                ? ' Saytda 1 daqiqa ichida yangilanadi'
                : saved.showInFooter
                  ? ' Sahifa nashr etilgach koʻrinadi'
                  : '';
            void message.success(
              `«${saved.titleUz}» ${saved.showInFooter ? 'footerda koʻrsatiladi' : 'footerdan olindi'}.${where}`,
            );
          },
          (reason: unknown) => {
            setPages(
              (current) =>
                current?.map((item) => (item.id === page.id ? { ...item, showInFooter: page.showInFooter } : item)) ??
                null,
            );
            void message.error(`«${page.titleUz}» saqlanmadi: ${errorMessage(reason)}`);
          },
        )
        .finally(() => {
          setBusy((current) => {
            const next = new Set(current);
            next.delete(page.id);
            return next;
          });
        });
    },
    [message],
  );

  const addButton = (
    <LinkButton to="/pages/new" type="primary" icon={<PlusIcon size={16} />}>
      Sahifa qoʻshish
    </LinkButton>
  );

  if (!pages) {
    return (
      <div className="adm-pg">
        <PageHeader title={TITLE} description={DESCRIPTION} actions={addButton} />
        {error ? (
          <Result
            status="warning"
            title="Sahifalar yuklanmadi"
            subTitle={errorMessage(error)}
            extra={
              <Button type="primary" onClick={() => setAttempt((value) => value + 1)}>
                Qayta urinish
              </Button>
            }
          />
        ) : (
          <div className="adm-card" aria-busy="true" aria-label="Sahifalar yuklanmoqda">
            <Skeleton active paragraph={{ rows: 5 }} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="adm-pg">
      <PageHeader title={TITLE} description={DESCRIPTION} actions={addButton} />
      <div className="adm-pg-layout">
        <section className="adm-pg-list" aria-label="Sahifalar roʻyxati">
          <ResponsiveTable<PageListItem>
            rowKey="id"
            columns={columns}
            dataSource={pages}
            pagination={false}
            renderCard={(page) => <PageCard page={page} ruEnabled={ruEnabled} />}
            locale={{ emptyText: 'Hali sahifa yoʻq — «Sahifa qoʻshish» bilan yarating' }}
          />
        </section>
        <aside className="adm-pg-side">
          <FooterCard pages={pages} busy={busy} onToggle={toggleFooter} />
          <RuWarnings pages={pages} />
        </aside>
      </div>
    </div>
  );
}
