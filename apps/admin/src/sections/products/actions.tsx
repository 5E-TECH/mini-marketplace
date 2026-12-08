import { App, Button, Dropdown, Modal, Select, type MenuProps } from 'antd';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ApiError, errorMessage } from '@/api/client';
import {
  BULK_LIMIT,
  bulkProducts,
  duplicateProduct,
  exportProducts,
  type BulkAction,
  type BulkResult,
  type ProductFilter,
  type ProductListItem,
} from '@/api/products';
import { config } from '@/config';
import { newPromotionPath } from '@/sections/promotions/new-promotion-link';
import type { CategoryOption } from './controls';
import { formatNumber } from './format';
import { CloseIcon, DotsIcon, DownloadIcon, PercentIcon } from './icons';

/** Amal uchun kerakli qism (xatoda qaysi mahsulot ekani ko'rsatiladi) */
export type ActionTarget = Pick<ProductListItem, 'id' | 'nameUz' | 'sku' | 'status' | 'slug'>;

type StatusAction = Exclude<BulkAction, 'setCategory'>;

interface ActionText {
  /** «5 ta mahsulotni» / ««Paxta futbolka»ni» → «… yashirasizmi?» */
  question: string;
  content: string;
  ok: string;
  /** Bajarilganlar: «yashirildi» */
  done: string;
  danger?: boolean;
}

const TEXT: Record<StatusAction | 'setCategory', ActionText> = {
  hide: {
    question: 'yashirasizmi?',
    content:
      'Saytdan olinadi: katalog, qidiruv va buyurtma sahifasida koʻrinmaydi. Keyin «Nashr qilish» bilan qaytarish mumkin.',
    ok: 'Yashirish',
    done: 'yashirildi',
  },
  publish: {
    question: 'nashr qilasizmi?',
    content:
      'Saytda koʻrinadi. Kategoriyasi yoki narxi yoʻq mahsulot nashr qilinmaydi — qaysi biri ekanini koʻrsatamiz.',
    ok: 'Nashr qilish',
    done: 'nashr qilindi',
  },
  draft: {
    question: 'qoralamaga oʻtkazasizmi?',
    content: 'Saytdan olinadi va qoralama boʻlib qoladi.',
    ok: 'Qoralamaga oʻtkazish',
    done: 'qoralamaga oʻtkazildi',
  },
  delete: {
    question: 'oʻchirasizmi?',
    content: 'Bu amalni qaytarib boʻlmaydi. Buyurtmalar tarixida nomi, artikuli va narxi saqlanib qoladi.',
    ok: 'Oʻchirish',
    done: 'oʻchirildi',
    danger: true,
  },
  setCategory: {
    question: 'boshqa kategoriyaga koʻchirasizmi?',
    content: 'Kategoriya aksiyalari yangi kategoriya boʻyicha qayta qoʻllanadi.',
    ok: 'Koʻchirish',
    done: 'koʻchirildi',
  },
};

/** «5 ta mahsulotni» yoki bitta bo'lsa ««Paxta futbolka»ni» */
const subject = (targets: readonly ActionTarget[]) =>
  targets.length === 1 && targets[0] ? `«${targets[0].nameUz}»ni` : `${formatNumber(targets.length)} ta mahsulotni`;

function BulkFailures({ result, targets }: { result: BulkResult; targets: readonly ActionTarget[] }) {
  const byId = new Map(targets.map((target) => [target.id, target]));
  return (
    <div className="adm-pl-failures">
      <ul>
        {result.failed.map((failure) => {
          const target = byId.get(failure.id);
          return (
            <li key={failure.id}>
              <strong>{target ? `${target.nameUz} (${target.sku})` : `#${failure.id}`}</strong>
              <span>
                {failure.message}
                {failure.fields?.length ? `: ${failure.fields.map((field) => field.message).join('; ')}` : ''}
              </span>
            </li>
          );
        })}
      </ul>
      {result.failed.length > 0 && targets.length > 1 ? (
        <p className="adm-muted">Xato boʻlganlar roʻyxatda tanlangan holda qoldi.</p>
      ) : null}
    </div>
  );
}

export interface BulkOptions {
  /** «Kategoriyaga koʻchirish» uchun */
  categoryId?: number;
  /**
   * Oyna yopilgach fokus qaytadigan tugma. Menyudan («⋯») boshlangan amalda — menyuni ochgan tugma (menyu bandi
   * yopilgan menyu ichida qoladi, unga fokus o'tmaydi). Berilmasa — amal boshlangan paytdagi fokus.
   */
  trigger?: HTMLElement | null;
}

export interface ProductActions {
  /**
   * Tasdiq so'rab, ommaviy amalni bajaradi. Natija: bajarilgan va xato bo'lganlar (bekor qilinsa yoki so'rov
   * o'tmasa — `null`). Bittasi xato bo'lsa qolganlari bajariladi va qaysi biri ekani ko'rsatiladi (C3).
   */
  runBulk(action: BulkAction, targets: readonly ActionTarget[], options?: BulkOptions): Promise<BulkResult | null>;
  duplicate(target: ActionTarget, trigger?: HTMLElement | null): Promise<void>;
}

/** Element fokus ola olmaydi: DOM'dan chiqib ketgan, yopilgan oyna yoki yopilgan menyu ichida */
function unreachable(element: Element): boolean {
  if (!element.isConnected) return true;
  if (element.closest('.ant-dropdown')) return true;
  const wrap = element.closest('.ant-modal-wrap');
  return wrap !== null && getComputedStyle(wrap).display === 'none';
}

/** Xato matnlari (`errorMessage`) nuqtasiz — orqasidan gap qo'shilganda nuqta qo'yiladi */
const sentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);

/**
 * Ommaviy amallar, nusxa olish — tasdiq va natija xabarlari bilan. `onChanged` — ro'yxatni yangilash; `uncertain` —
 * so'rov tarmoq/vaqt/5xx bilan tugadi, server shu mahsulotlarning bir qismini o'zgartirgan bo'lishi mumkin (qaysilari —
 * noma'lum).
 * `onFocusLost` — oyna yopilganda fokus qaytadigan tugma yo'qolgan bo'lsa (amaldan keyin tanlov paneli yoki qator
 * ro'yxatdan chiqib ketdi) — fokus `body` ga tushib, klaviatura foydalanuvchisi sahifa boshiga qaytmasin.
 */
export function useProductActions(
  onChanged: (uncertain?: readonly ActionTarget[]) => void,
  onFocusLost?: () => void,
): ProductActions {
  const { modal, message } = App.useApp();

  /**
   * Oyna yopilgach fokus — `trigger` ga (hali bor bo'lsa) yoki ro'yxatga. antd'ning o'z qaytarishi o'chirilgan
   * (`focusTriggerAfterClose: false`): u yo'qolgan tugmaga qaytarib, fokusni `body` ga tushirardi.
   */
  const restoreFocus = (trigger: Element | null) => () =>
    setTimeout(() => {
      if (trigger instanceof HTMLElement && !unreachable(trigger)) trigger.focus();
      else onFocusLost?.();
    }, 0);

  const report = (
    action: BulkAction,
    result: BulkResult,
    targets: readonly ActionTarget[],
    trigger: Element | null,
  ): boolean => {
    const text = TEXT[action];
    if (!result.failed.length) {
      void message.success(
        targets.length === 1 && targets[0]
          ? `«${targets[0].nameUz}» ${text.done}`
          : `${formatNumber(result.succeeded.length)} ta mahsulot ${text.done}`,
      );
      return false;
    }
    const title = result.succeeded.length
      ? `${formatNumber(result.succeeded.length)} ta mahsulot ${text.done}, ${formatNumber(result.failed.length)} tasida xato`
      : result.failed.length === 1
        ? 'Amal bajarilmadi'
        : `${formatNumber(result.failed.length)} ta mahsulotda xato — hech biri oʻzgarmadi`;
    modal.warning({
      title,
      content: <BulkFailures result={result} targets={targets} />,
      okText: 'Tushunarli',
      width: 520,
      focusTriggerAfterClose: false,
      afterClose: restoreFocus(trigger),
    });
    return true;
  };

  const runBulk: ProductActions['runBulk'] = (action, targets, options = {}) => {
    const { categoryId } = options;
    if (targets.length > BULK_LIMIT) {
      void message.error(`Bir martada koʻpi bilan ${BULK_LIMIT} ta mahsulot tanlang`);
      return Promise.resolve(null);
    }
    const text = TEXT[action];
    const trigger = options.trigger ?? document.activeElement;
    /** Xatolar oynasi ochildi — fokusni u yopilganda qaytaradi */
    let reported = false;
    return new Promise((resolve) => {
      modal.confirm({
        title: `${subject(targets)} ${text.question}`,
        content: text.content,
        okText: text.ok,
        cancelText: 'Bekor qilish',
        okButtonProps: { danger: text.danger },
        // Qaytarib bo'lmaydigan amalda Enter darhol o'chirib yubormasin
        autoFocusButton: text.danger ? 'cancel' : 'ok',
        // So'rov tugaguncha oyna ochiq, «Yashirish» tugmasi yuklanish holatida
        onOk: async () => {
          try {
            const result = await bulkProducts(
              targets.map((target) => target.id),
              action,
              categoryId,
            );
            reported = report(action, result, targets, trigger);
            if (result.succeeded.length) onChanged();
            resolve(result);
          } catch (error) {
            // 4xx — hech narsa o'zgarmagan. Tarmoq/vaqt/5xx — server bir qismini bajargan bo'lishi mumkin
            // (har mahsulot alohida tranzaksiyada): ro'yxat yangilanadi.
            const unknownOutcome = !(error instanceof ApiError && error.status < 500);
            void message.error(
              unknownOutcome
                ? `${sentence(errorMessage(error))} Ayrim mahsulotlar oʻzgargan boʻlishi mumkin — roʻyxat yangilandi.`
                : errorMessage(error),
              unknownOutcome ? 6 : undefined,
            );
            if (unknownOutcome) onChanged(targets);
            resolve(null);
          }
        },
        onCancel: () => resolve(null),
        focusTriggerAfterClose: false,
        afterClose: () => {
          if (!reported) restoreFocus(trigger)();
        },
      });
    });
  };

  const duplicate: ProductActions['duplicate'] = async (target, trigger = null) => {
    const hide = message.loading('Nusxa olinmoqda…', 0);
    try {
      const copy = await duplicateProduct(target.id);
      hide();
      void message.success(`Nusxa qoralama sifatida yaratildi: «${copy.nameUz}», artikul ${copy.sku}`, 5);
      onChanged();
    } catch (error) {
      hide();
      void message.error(errorMessage(error));
    }
    // Menyu bandi yopilgan menyuda qoldi — fokus «⋯» ga (foydalanuvchi orada boshqa joyga o'tmagan bo'lsa)
    const active = document.activeElement;
    if (trigger && (!active || active === document.body || unreachable(active))) restoreFocus(trigger)();
  };

  return { runBulk, duplicate };
}

// --- tanlanganlar paneli ---------------------------------------------------------

interface BulkBarProps {
  selected: readonly ActionTarget[];
  actions: ProductActions;
  onMove(): void;
  onClear(): void;
  /** Amaldan keyin: bajarilganlar tanlovdan chiqadi, xato bo'lganlari qoladi */
  onDone(result: BulkResult): void;
}

/** «2 ta tanlandi» + amallar (maket: AdminProducts, yashil panel) */
export function BulkBar({ selected, actions, onMove, onClear, onDone }: BulkBarProps) {
  const navigate = useNavigate();
  const moreRef = useRef<HTMLButtonElement>(null);
  const run = async (action: BulkAction, trigger?: HTMLElement | null) => {
    const result = await actions.runBulk(action, selected, { trigger });
    if (result) onDone(result);
  };
  const more: MenuProps['items'] = [
    { key: 'publish', label: 'Nashr qilish' },
    { key: 'draft', label: 'Qoralamaga oʻtkazish' },
    { type: 'divider' },
    { key: 'delete', label: 'Oʻchirish', danger: true },
  ];
  return (
    <section className="adm-pl-bulk" aria-label="Tanlangan mahsulotlar bilan amallar">
      <strong className="adm-pl-bulk__count" aria-live="polite">
        {formatNumber(selected.length)} ta tanlandi
      </strong>
      <button type="button" className="adm-pl-bulk__clear" onClick={onClear} aria-label="Tanlovni bekor qilish">
        <CloseIcon size={16} />
      </button>
      <span className="adm-pl-bulk__spacer" />
      <button
        type="button"
        className="adm-pl-bulk__btn"
        onClick={() => navigate(newPromotionPath(selected.map((item) => item.id)))}
      >
        <PercentIcon size={14} />
        Chegirma berish
      </button>
      <button type="button" className="adm-pl-bulk__btn" onClick={onMove}>
        Kategoriyaga koʻchirish
      </button>
      <button type="button" className="adm-pl-bulk__btn" onClick={() => void run('hide')}>
        Yashirish
      </button>
      <Dropdown
        trigger={['click']}
        menu={{ items: more, onClick: ({ key }) => void run(key as BulkAction, moreRef.current) }}
        placement="bottomRight"
      >
        <button
          ref={moreRef}
          type="button"
          className="adm-pl-bulk__btn adm-pl-bulk__btn--icon"
          aria-label="Boshqa amallar"
        >
          <DotsIcon size={16} />
        </button>
      </Dropdown>
    </section>
  );
}

interface MoveToCategoryProps {
  open: boolean;
  targets: readonly ActionTarget[];
  categories: CategoryOption[];
  actions: ProductActions;
  onClose(): void;
  onDone(result: BulkResult): void;
}

/** «Kategoriyaga koʻchirish»: kategoriya tanlanadi, keyin tasdiq */
export function MoveToCategoryModal({ open, targets, categories, actions, onClose, onDone }: MoveToCategoryProps) {
  const [categoryId, setCategoryId] = useState<number>();
  const submit = async () => {
    if (!categoryId) return;
    onClose();
    const result = await actions.runBulk('setCategory', targets, { categoryId });
    if (result) onDone(result);
  };
  return (
    <Modal
      open={open}
      title={`${subject(targets)} qaysi kategoriyaga koʻchiramiz?`}
      okText="Davom etish"
      cancelText="Bekor qilish"
      okButtonProps={{ disabled: !categoryId }}
      onOk={() => void submit()}
      onCancel={onClose}
      afterClose={() => setCategoryId(undefined)}
      destroyOnHidden
    >
      <Select<number>
        className="adm-pl-move-select"
        aria-label="Yangi kategoriya"
        placeholder="Kategoriyani tanlang"
        showSearch={{ optionFilterProp: 'label' }}
        options={categories}
        value={categoryId}
        onChange={setCategoryId}
      />
    </Modal>
  );
}

// --- qator amallari --------------------------------------------------------------

interface RowActionsProps {
  item: ProductListItem;
  actions: ProductActions;
  onDone(result: BulkResult): void;
}

/** «⋯»: nusxa olish, saytda ko'rish, yashirish/nashr qilish, o'chirish */
export function RowActions({ item, actions, onDone }: RowActionsProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const items: MenuProps['items'] = [
    { key: 'duplicate', label: 'Nusxa olish' },
    ...(item.status === 'PUBLISHED'
      ? [
          {
            key: 'site',
            label: (
              <a href={`${config.siteUrl}/uz/product/${item.slug}`} target="_blank" rel="noopener noreferrer">
                Saytda koʻrish
              </a>
            ),
          },
        ]
      : []),
    item.status === 'HIDDEN' ? { key: 'publish', label: 'Nashr qilish' } : { key: 'hide', label: 'Yashirish' },
    ...(item.status === 'PUBLISHED' ? [{ key: 'draft', label: 'Qoralamaga oʻtkazish' }] : []),
    ...(item.status === 'DRAFT' ? [{ key: 'publish', label: 'Nashr qilish' }] : []),
    { type: 'divider' as const },
    { key: 'delete', label: 'Oʻchirish', danger: true },
  ];
  const onClick: MenuProps['onClick'] = ({ key }) => {
    if (key === 'site') return;
    if (key === 'duplicate') {
      void actions.duplicate(item, buttonRef.current);
      return;
    }
    void actions
      .runBulk(key as BulkAction, [item], { trigger: buttonRef.current })
      .then((result) => result && onDone(result));
  };
  return (
    <Dropdown trigger={['click']} menu={{ items, onClick }} placement="bottomRight">
      <button ref={buttonRef} type="button" className="adm-pl-icon-btn" aria-label={`Boshqa amallar: ${item.nameUz}`}>
        <DotsIcon size={18} />
      </button>
    </Dropdown>
  );
}

// --- Excel ----------------------------------------------------------------------------

/** Toshkent sanasi: mahsulotlar-2026-12-08.xlsx (API ham shu nomni beradi) */
const exportFileName = () =>
  `mahsulotlar-${new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date())}.xlsx`;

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

/**
 * «Excel'ga eksport» — ekrandagi filtr bilan (sahifasiz: hamma mos qatorlar, TC6).
 * Tartib API'da qat'iy — avval yangilari (id bo'yicha); ekrandagi saralash faylga o'tmaydi.
 */
export function ExportButton({ filter, total }: { filter: ProductFilter; total: number | undefined }) {
  const { message } = App.useApp();
  const [busy, setBusy] = useState(false);
  const onClick = async () => {
    setBusy(true);
    try {
      const file = await exportProducts(filter);
      saveFile(file, exportFileName());
      void message.success(
        total === undefined ? 'Excel fayl tayyor' : `Excel fayl tayyor: ${formatNumber(total)} ta mahsulot`,
      );
    } catch (error) {
      void message.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button icon={<DownloadIcon />} loading={busy} disabled={total === 0} onClick={() => void onClick()}>
      Excelʼga eksport
    </Button>
  );
}
