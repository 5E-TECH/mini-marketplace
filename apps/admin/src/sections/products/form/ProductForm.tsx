import { Alert, App, Button, ConfigProvider, Form, type FormInstance } from 'antd';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError, errorMessage, isUnavailable, NetworkError } from '@/api/client';
import { fetchMedia } from '@/api/media';
import {
  createProduct,
  fetchProductFull,
  fetchProducts,
  ProductErrorCode,
  saveProductDraft,
  updateProduct,
  type ProductFull,
} from '@/api/products';
import type { Admin, FieldError } from '@/api/types';
import { refreshTemplates, type EditorPendingInfo } from '@/components/editor';
import { useAdmin } from '@/auth/session';
import { config } from '@/config';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { TOUCH_QUERY, useIsMobile, useMediaQuery } from '@/hooks/useMediaQuery';
import { apiFieldName, useScrollToField } from '@/hooks/useScrollToField';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { STATUS_LABEL } from '../format';
import { productPath, productsListPath } from '../list-query';
import { AdLinkBlock } from './AdLinkBlock';
import { AttributesField } from './AttributesField';
import {
  applyDraft,
  chooseDraft,
  conflictingFields,
  localDraftKey,
  mergeChanges,
  nextEditor,
  otherEditor,
  parseDraft,
  readLocalDraft,
  removeLocalDraft,
  savedAtLabel,
  type DraftData,
  type DraftMeta,
  type DraftSource,
} from './drafts';
import {
  BasicSection,
  Card,
  CategorySection,
  DeliverySection,
  DescriptionSection,
  ImagesSection,
  PriceSection,
  SeoSection,
  StatusSection,
} from './FormSections';
import { AlertIcon, CheckIcon, CloudOffIcon, EyeIcon } from './icons';
import type { UploadsSummary } from './ImagesField';
import { useAutosave, type AutosaveStatus } from './useAutosave';
import { useCategoryChoices } from './useCategoryChoices';
import {
  comparable,
  copyUzToRu,
  emptyValues,
  fieldLabel,
  fieldLang,
  fromProduct,
  hasRussianText,
  isEmptyAttribute,
  patchHasChanges,
  toInput,
  toPatch,
  withDefaults,
  type FormImage,
  type Lang,
  type ProductFormValues,
} from './values';
import './product-form.css';

/** Boshqa joyda (boshqa admin, boshqa tab) saqlanganini tekshirish oralig'i */
const POLL_MS = 60_000;
/** `GET /admin/products` dagi `q` chegarasi (API `adminFilterShape`) */
const SEARCH_MAX = 100;
const FIELD_KEYS = new Set(Object.keys(emptyValues()));
/** Maket: forma maydonlari 44 px; xususiyatlar jadvali va reklama havolasi — ixchamroq (40 px, sensorli ekranda 44) */
const FORM_THEME = { token: { controlHeight: 44 } };
const COMPACT_THEME = { token: { controlHeight: 40 } };

type FieldName = (string | number)[];

/** Javobsiz qolgan qo'shishdan keyingi «Saqlash»: topilganga saqlash, yangisini qo'shish yoki hech narsa qilmaslik */
type UnsureCreateChoice = { kind: 'use'; product: ProductFull } | { kind: 'new' } | { kind: 'cancel' };

interface FormErrorItem {
  name: FieldName;
  message: string;
}

type DraftNotice =
  | { kind: 'restored'; draft: DraftData; source: DraftSource }
  | { kind: 'offer'; draft: DraftData; source: DraftSource; reason: 'other-admin' | 'outdated' };

type Problem =
  /**
   * Server bilan aloqa yo'q (`unknown` — javob kelmadi: saqlangan-saqlanmagani noma'lum). `local` — yozilgani shu
   * qurilmada saqlandi; `create` — yangi mahsulot (qayta saqlashda avval qo'shilgan-qo'shilmagani tekshiriladi)
   */
  | { kind: 'offline'; unknown: boolean; local: boolean; create: boolean }
  | { kind: 'conflict'; at: string; fields: (keyof ProductFormValues)[] }
  | { kind: 'deleted' }
  | { kind: 'error'; message: string };

interface Start {
  base: ProductFormValues;
  values: ProductFormValues;
  notice: DraftNotice | null;
  editor: DraftMeta | null;
}

/**
 * Forma ochilganda: saqlangan mahsulot (yoki bo'sh forma) va qoralama. O'zining shu versiya ustidagi qoralamasi
 * o'zi tiklanadi (TC9), eskirgan yoki boshqa adminniki — taklif qilinadi. Boshqa admin hozir tahrirlayotgan
 * bo'lsa (yaqinda avtosaqlagan), uning qoralamasi taklif qilinmaydi — u o'zi saqlaydi.
 */
function initialState(product: ProductFull | null, admin: Admin): Start {
  const base = product ? fromProduct(product) : emptyValues();
  const editor = product ? otherEditor(product.draft, admin.id) : null;
  const localKey = localDraftKey(product?.id ?? null, admin.id);
  const local = readLocalDraft(localKey);
  const server = product && !editor ? parseDraft(product.draft) : null;
  const choice = chooseDraft(
    [
      { draft: local, source: 'local' },
      { draft: server, source: 'server' },
    ],
    { adminId: admin.id, version: product?.version ?? null },
  );
  if (!choice) return { base, values: base, notice: null, editor };
  const restored = applyDraft(choice.draft, base);
  if (comparable(restored) === comparable(base)) {
    // Qoralama saqlangan holat bilan bir xil — kerak emas
    if (choice.source === 'local') removeLocalDraft(localKey);
    return { base, values: base, notice: null, editor };
  }
  if (choice.automatic) {
    return { base, values: restored, notice: { kind: 'restored', draft: choice.draft, source: choice.source }, editor };
  }
  return {
    base,
    values: base,
    notice: { kind: 'offer', draft: choice.draft, source: choice.source, reason: choice.reason ?? 'outdated' },
    editor,
  };
}

function AutosaveText({ status, dirty, savedAt }: { status: AutosaveStatus; dirty: boolean; savedAt: string | null }) {
  let content: ReactNode = null;
  let warn = false;
  switch (status.kind) {
    case 'saving':
      content = 'Avtosaqlanmoqda…';
      break;
    case 'saved':
      content = (
        <>
          <CheckIcon size={16} />
          {status.where === 'server'
            ? 'Avtosaqlandi'
            : status.taken
              ? 'Shu qurilmada saqlandi'
              : 'Qoralama saqlandi'} · {savedAtLabel(status.at)}
        </>
      );
      break;
    case 'offline':
      warn = true;
      content = (
        <>
          <CloudOffIcon size={16} />
          Internet yoʻq — shu qurilmada saqlandi · {savedAtLabel(status.at)}
        </>
      );
      break;
    case 'failed':
      warn = true;
      content = (
        <>
          <AlertIcon size={16} />
          {status.message}
        </>
      );
      break;
    default:
      if (dirty) content = 'Saqlanmagan oʻzgarishlar bor';
      else if (savedAt) {
        content = (
          <>
            <CheckIcon size={16} />
            Saqlangan · {savedAtLabel(savedAt)}
          </>
        );
      }
  }
  return (
    <span
      className={`adm-pf-autosave${warn ? ' adm-pf-autosave--warn' : ''}`}
      role="status"
      title={
        status.kind === 'saved' && status.where === 'local'
          ? status.taken
            ? 'Serverdagi qoralama boshqa adminniki — uning ustidan yozilmaydi. «Saqlash» bosilgach serverga yoziladi'
            : 'Shu qurilmada — «Saqlash» bosilgach serverga yoziladi'
          : undefined
      }
    >
      {content}
    </span>
  );
}

interface SiteButtonProps {
  product: ProductFull | null;
  lang: Lang;
  dirty: boolean;
}

/** «Saytda koʻrish»: saytda faqat nashr etilgan mahsulot ochiladi (qoralama va yashirilgani — 404) */
function SiteButton({ product, lang, dirty }: SiteButtonProps) {
  const { message } = App.useApp();
  const icon = <EyeIcon size={16} />;
  if (!product) {
    return (
      <Button icon={icon} disabled title="Mahsulot saqlangach ochiladi">
        Saytda koʻrish
      </Button>
    );
  }
  if (product.status !== 'PUBLISHED') {
    return (
      <Button
        icon={icon}
        onClick={() =>
          void message.info(
            `Mahsulot saytda koʻrinmaydi: holati «${STATUS_LABEL[product.status]}». «Nashr etilgan» qilib saqlang.`,
          )
        }
      >
        Saytda koʻrish
      </Button>
    );
  }
  return (
    <Button
      icon={icon}
      href={`${config.siteUrl}${product.links.productPage[lang]}`}
      target="_blank"
      rel="noopener"
      onClick={() => {
        if (dirty)
          void message.info('Saytda oxirgi saqlangan holat ochildi — yangi oʻzgarishlar «Saqlash» dan keyin chiqadi');
      }}
    >
      Saytda koʻrish
    </Button>
  );
}

export interface ProductFormProps {
  /** Tahrirlanadigan mahsulot; yangi mahsulot — null */
  product: ProductFull | null;
  /**
   * Yangi mahsulot qo'shildi — tahrirlash manziliga o'tishdan oldin. Sahifa shu formani almashtirmay qoldiradi:
   * saqlash paytida yozilgan matn va yuklanayotgan rasmlar yo'qolmaydi.
   */
  onCreated?: (product: ProductFull) => void;
}

/**
 * Mahsulot qo'shish va tahrirlash formasi (ADM-05, maket: docs/design/AdminProduct.dc.html). Chapda — matnlar,
 * rasmlar, xususiyatlar; o'ngda — holat, narx, kategoriya, yetkazish, reklama havolasi, ulashishdagi ko'rinish.
 * Telefonda bir ustun, «Saqlash» pastda doim ko'rinadi.
 */
export function ProductForm({ product, onCreated }: ProductFormProps) {
  const admin = useAdmin();
  const withCost = admin.role === 'ADMIN';
  const { message, modal } = App.useApp();
  const navigate = useNavigate();
  const mobile = useIsMobile();
  const touch = useMediaQuery(TOUCH_QUERY);
  const [form] = Form.useForm<ProductFormValues>();
  const scrollToField = useScrollToField(form);
  const categoryChoices = useCategoryChoices();
  const categoryOptions = categoryChoices.options;

  const [start] = useState(() => initialState(product, admin));
  const [saved, setSaved] = useState<ProductFull | null>(product);
  const [base, setBase] = useState(start.base);
  const [values, setValues] = useState(start.values);
  const [notice, setNotice] = useState<DraftNotice | null>(start.notice);
  const [editor, setEditor] = useState<DraftMeta | null>(start.editor);
  const [remote, setRemote] = useState<ProductFull | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [errors, setErrors] = useState<FormErrorItem[] | null>(null);
  const [lang, setLang] = useState<Lang>('uz');
  const [uploads, setUploads] = useState<UploadsSummary>({ pending: 0, failed: 0 });
  // Saqlash tugmasi rasmlar yuklanishini kutmoqda; yuklash holati ref'da ham (saqlashda eng oxirgisi kerak)
  const uploadsRef = useRef(uploads);
  const waitingRef = useRef(false);
  // Yuklash soniga muharrirlardagi (tavsif, to'lov matni) rasm/video yuklash va nusxani tozalash ham qo'shiladi:
  // saqlash ularni ham kutadi, sahifadan chiqishda so'raladi
  const uploadParts = useRef<{ images: UploadsSummary; editors: Record<string, number> }>({
    images: { pending: 0, failed: 0 },
    editors: {},
  });
  const [saving, setSaving] = useState(false);
  /** Saqlash nimani kutmoqda: rasmlar maydonidagi yuklashni yoki muharrirdagi so'rovni (tugma va xabar matni) */
  const [waiting, setWaiting] = useState<'images' | 'editors' | null>(null);
  const pendingField = useRef<FieldName | null>(null);
  /** Saqlash boshlangan (tasdiq oynasi ochiq yoki so'rov ketyapti) — ikkinchi chaqiruv kutmaydi, qaytadi */
  const saveBusy = useRef(false);
  /** Forma sahifada (kech kelgan javob foydalanuvchi tanlagan boshqa sahifadan qaytarib olib kelmasin) */
  const mounted = useRef(false);
  /**
   * Qo'shish so'rovi javobsiz qoldi — server uni bajargan bo'lishi mumkin (qayta saqlashda avval tekshiriladi).
   * Birinchi urinish vaqti va yuborilgan nomlar (orada nom o'zgartirilishi mumkin).
   */
  const unsureCreate = useRef<{ startedAt: number; names: string[] } | null>(null);

  const dirty = comparable(values) !== comparable(base);
  // Serverda qoralama joyi bitta: boshqa adminniki bo'lsa (yoki u hozir tahrirlayapti) — uning ustidan yozilmaydi
  const draftOwner = parseDraft(saved?.draft)?.meta.adminId ?? null;
  const serverTaken = editor !== null || (draftOwner !== null && draftOwner !== admin.id);
  const { allowLeave } = useUnsavedChangesGuard(dirty || uploads.pending > 0, {
    // «Chiqish» tanlandi: sahifa yangi sahifa chizilguncha bir lahza ochiq qolsa ham, shu payt tugagan yuklash kutilgan
    // saqlashni boshlamasin — admin kiritilganlar yo'qolishiga rozi bo'ldi
    onLeave: () => {
      waitingRef.current = false;
      setWaiting(null);
    },
  });
  const autosave = useAutosave({
    productId: saved?.id ?? null,
    version: saved?.version ?? null,
    admin,
    values,
    base,
    dirty,
    paused: saving,
    serverTaken,
  });
  useDocumentTitle(saved ? saved.nameUz : 'Yangi mahsulot');

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Shablonlar ro'yxati sahifa (SPA) davomida saqlanadi, umumiy blokning «N ta mahsulotda» soni esa serverda boshqa
  // joydan ham o'zgaradi: ro'yxatdagi «Nusxa olish», o'chirish, boshqa admin saqlashi. Mahsulot ochilganda — qayta
  // o'qiladi (ro'yxat hali yuklanmagan bo'lsa hech narsa qilmaydi: muharrir uni baribir birinchi marta o'qiydi)
  useEffect(() => {
    refreshTemplates();
  }, []);

  // Taymer va so'rov javoblari oxirgi holatni o'qisin
  const latest = useRef({ saved, base, dirty, saving, editor });
  useLayoutEffect(() => {
    latest.current = { saved, base, dirty, saving, editor };
  });

  const currentValues = useCallback(() => withDefaults(form.getFieldsValue(true) as Record<string, unknown>), [form]);

  /** Formadagi hamma qiymatni almashtirish (eski xatolar ham tozalanadi) */
  const replaceValues = useCallback(
    (next: ProductFormValues) => {
      const stale = form
        .getFieldsError()
        .filter((field) => field.errors.length || field.warnings.length)
        .map((field) => ({ name: field.name, errors: [], warnings: [] }));
      // Ichma-ich nomlar (`['attributes', 0, 'nameUz']`) — umumiy FormInstance orqali
      (form as FormInstance).setFields([
        ...stale,
        ...(Object.keys(next) as (keyof ProductFormValues)[]).map((key) => ({ name: key, value: next[key] })),
      ]);
      setValues(next);
    },
    [form],
  );

  // --- xatolar ro'yxati va maydonga o'tish (TC2) ---------------------------------------

  const goToField = useCallback(
    (name: FieldName) => {
      const target = fieldLang(name);
      if (target && target !== lang) {
        // Maydon boshqa til tabida — avval tab ochiladi, keyin (chizilgach) o'tiladi
        pendingField.current = name;
        setLang(target);
        return;
      }
      scrollToField(name);
    },
    [lang, scrollToField],
  );

  useEffect(() => {
    const name = pendingField.current;
    if (!name) return;
    pendingField.current = null;
    scrollToField(name);
  }, [lang, scrollToField]);

  const collectErrors = useCallback(
    (): FormErrorItem[] =>
      form
        .getFieldsError()
        .filter((field) => field.errors.length > 0)
        .map((field) => ({ name: field.name as FieldName, message: field.errors[0] ?? '' })),
    [form],
  );

  const showErrors = (list: FormErrorItem[]) => {
    setErrors(list.length ? list : null);
    const first = list[0];
    if (first) goToField(first.name);
  };

  /** Server maydon xatolari → maydon ostida (rasm xatosi — rasmlar ostida, xususiyat — o'sha qatorda) */
  const applyServerErrors = (fields: FieldError[], sent: ProductFormValues): boolean => {
    // Bo'sh xususiyat qatorlari yuborilmaydi — server indeksi formadagisiga o'giriladi
    const attributeRows = sent.attributes.flatMap((row, index) => (isEmptyAttribute(row) ? [] : [index]));
    const entries: { name: FieldName; errors: string[] }[] = [];
    for (const { field, message: text } of fields) {
      const name = apiFieldName(field);
      const [head, index] = name;
      if (typeof head !== 'string' || !FIELD_KEYS.has(head) || (head === 'costPrice' && !withCost)) continue;
      if (head === 'images') {
        entries.push({ name: ['images'], errors: [typeof index === 'number' ? `${index + 1}-rasm: ${text}` : text] });
      } else if (head === 'attributes' && typeof index === 'number') {
        entries.push({ name: ['attributes', attributeRows[index] ?? index, ...name.slice(2)], errors: [text] });
      } else {
        entries.push({ name, errors: [text] });
      }
    }
    if (!entries.length) return false;
    (form as FormInstance).setFields(entries);
    showErrors(entries.map((entry) => ({ name: entry.name, message: entry.errors[0] ?? '' })));
    return true;
  };

  // --- boshqa joyda saqlangan holat (C: ikki admin bir mahsulotni ochsa) ------------------

  /** Yangi saqlangan holatni olish: shu formada o'zgartirilgan maydonlar qoladi; ikkalasi o'zgartirgani — ro'yxat */
  const applyRemote = useCallback(
    (fresh: ProductFull) => {
      const from = latest.current.base;
      const nextBase = fromProduct(fresh);
      const now = currentValues();
      const fields = conflictingFields(from, now, nextBase);
      const sameVersion = fresh.version === latest.current.saved?.version;
      setSaved(fresh);
      setBase(nextBase);
      setRemote(null);
      setEditor((previous) => nextEditor(previous, fresh.draft, admin.id, sameVersion));
      replaceValues(mergeChanges(from, now, nextBase));
      return fields;
    },
    [admin.id, currentValues, replaceValues],
  );

  const productId = saved?.id ?? null;
  useEffect(() => {
    if (productId === null) return;
    let controller: AbortController | null = null;
    const check = async () => {
      if (document.visibilityState !== 'visible' || latest.current.saving) return;
      controller?.abort();
      const own = new AbortController();
      controller = own;
      try {
        const fresh = await fetchProductFull(productId, own.signal);
        if (own.signal.aborted || latest.current.saving) return;
        const known = latest.current.saved;
        setEditor((previous) => nextEditor(previous, fresh.draft, admin.id, fresh.version === known?.version));
        if (!known || fresh.version < known.version) return;
        if (fresh.version === known.version) {
          // Aksiya narxi va muddati versiyasiz o'zgaradi (aksiya boshlandi yoki tugadi) — ko'rinish yangilanadi
          setSaved(fresh);
          return;
        }
        // Rasm yuklanayotgan bo'lsa ham o'zgarish bor deb hisoblanadi — yangi holat o'zi qo'yilmaydi
        if (latest.current.dirty || uploadsRef.current.pending > 0) setRemote(fresh);
        else {
          applyRemote(fresh);
          void message.info('Mahsulot boshqa joyda saqlandi — oxirgi holati koʻrsatilmoqda');
        }
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) setProblem({ kind: 'deleted' });
      }
    };
    const timer = window.setInterval(() => void check(), POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      controller?.abort();
    };
  }, [productId, admin.id, applyRemote, message]);

  // --- qoralama ----------------------------------------------------------------------

  /** Qoralamadagi rasm serverda o'chgan bo'lsa (24 soatdan eski, ishlatilmagan) — ro'yxatdan olinadi */
  const verifyImages = useCallback(
    (images: FormImage[]) => {
      const known = new Set(latest.current.base.images.map((image) => image.mediaId));
      const unknown = images.filter((image) => !known.has(image.mediaId));
      if (!unknown.length) return;
      const missing = new Set<number>();
      void Promise.all(
        unknown.map((image) =>
          fetchMedia(image.mediaId).catch((error: unknown) => {
            if (error instanceof ApiError && error.status === 404) missing.add(image.mediaId);
          }),
        ),
      ).then(() => {
        if (!missing.size) return;
        const current = (form.getFieldValue('images') as FormImage[] | undefined) ?? [];
        form.setFieldValue(
          'images',
          current.filter((image) => !missing.has(image.mediaId)),
        );
        setValues(currentValues());
        void message.warning(`${missing.size} ta rasm serverda topilmadi (qoralama eski) — qayta yuklang`);
      });
    },
    [form, currentValues, message],
  );

  const verifyRestored = useEffectEvent(() => {
    if (start.notice?.kind === 'restored') verifyImages(start.values.images);
  });
  useEffect(() => {
    verifyRestored();
  }, []);

  /** Serverdagi qoralamani tozalash — faqat uni boshqa admin hozir ishlatmayotgan bo'lsa (oldin tekshiriladi) */
  const clearServerDraft = () => {
    const current = latest.current.saved;
    if (!current || latest.current.editor) return;
    void fetchProductFull(current.id)
      .then((fresh) => (otherEditor(fresh.draft, admin.id) ? undefined : saveProductDraft(current.id, {})))
      .catch(() => undefined);
  };

  const restoreDraft = (draft: DraftData, source: DraftSource) => {
    const next = applyDraft(draft, latest.current.base);
    replaceValues(next);
    setNotice({ kind: 'restored', draft, source });
    verifyImages(next.images);
  };

  const discardDraft = () => {
    replaceValues(latest.current.base);
    autosave.clear();
    clearServerDraft();
    setNotice(null);
  };

  const declineDraft = (offer: Extract<DraftNotice, { kind: 'offer' }>) => {
    setNotice(null);
    if (offer.reason === 'other-admin') return;
    removeLocalDraft(localDraftKey(saved?.id ?? null, admin.id));
    if (offer.source === 'server') clearServerDraft();
  };

  // --- ruscha nusxa (TC5) ---------------------------------------------------------------

  const copyFromUz = async () => {
    const current = currentValues();
    if (hasRussianText(current)) {
      const confirmed = await modal.confirm({
        title: 'Ruscha matn almashtirilsinmi?',
        content: 'Ruscha maydonlarga yozilgan matn oʻzbekchasi bilan almashtiriladi.',
        okText: 'Almashtirish',
        cancelText: 'Bekor qilish',
      });
      if (!confirmed) return;
    }
    form.setFieldsValue(copyUzToRu(current));
    setValues(currentValues());
    void message.success('Oʻzbekcha matn ruscha maydonlarga koʻchirildi — endi tarjima qiling');
  };

  // --- saqlash ----------------------------------------------------------------------

  const notifySaved = (result: ProductFull, before: ProductFull | null) => {
    const published = result.status === 'PUBLISHED';
    let text = before ? 'Saqlandi' : 'Mahsulot qoʻshildi';
    if (published) {
      text =
        before?.status === 'PUBLISHED'
          ? 'Saqlandi — saytda bir daqiqa ichida yangilanadi'
          : 'Nashr etildi — saytda bir daqiqa ichida koʻrinadi';
    }
    void message.success(text);
    for (const warning of result.warnings ?? []) void message.warning(warning.message);
  };

  const applySaved = (result: ProductFull, sent: ProductFormValues, before: ProductFull | null) => {
    const nextBase = fromProduct(result);
    const now = currentValues();
    // Saqlanayotganda yana yozilgan (yoki rasm qo'shilgan) bo'lsa — o'sha o'zgarishlar qoladi va avtosaqlanadi
    const typed = comparable(now) !== comparable(sent);
    setSaved(result);
    setBase(nextBase);
    setNotice(null);
    setRemote(null);
    setProblem(null);
    autosave.clear(sent);
    replaceValues(typed ? mergeChanges(sent, now, nextBase) : nextBase);
    notifySaved(result, before);
    // Umumiy blok qo'yilgan/olib tashlangan bo'lishi mumkin — «Shablonlar» va blokdagi «N ta mahsulotda» soni yangilansin
    refreshTemplates();
  };

  const resolveConflict = async () => {
    const current = latest.current.saved;
    if (!current) return;
    try {
      const fresh = await fetchProductFull(current.id);
      const fields = applyRemote(fresh);
      setProblem({ kind: 'conflict', at: fresh.updatedAt, fields });
    } catch (error) {
      setProblem({ kind: 'error', message: errorMessage(error) });
    }
  };

  const handleSaveError = async (error: unknown, sent: ProductFormValues) => {
    if (error instanceof ApiError) {
      if (error.code === ProductErrorCode.VersionConflict) {
        await resolveConflict();
        return;
      }
      if (error.status === 404 && latest.current.saved) {
        setProblem({ kind: 'deleted' });
        return;
      }
      if (applyServerErrors(error.fields, sent)) return;
    }
    if (isUnavailable(error)) {
      // Yozilganlar yo'qolmaydi: darhol shu qurilmaga (C: internet uzilsa)
      const local = autosave.saveLocalNow();
      // Javob kelmadi (vaqt tugadi yoki 502/503/504) — so'rov serverda bajarilgan bo'lishi mumkin
      const unknown = !(error instanceof NetworkError) || error.timedOut;
      const create = latest.current.saved === null;
      setProblem({ kind: 'offline', unknown, local, create });
      const where = local
        ? 'Yozganlaringiz shu qurilmada saqlandi'
        : 'Shu qurilmada ham saqlab boʻlmadi — sahifani yopmang';
      void message.error(`${unknown ? 'Server javob bermadi' : 'Saqlanmadi: internet yoʻq'}. ${where}`);
      return;
    }
    const text = errorMessage(error);
    setProblem({ kind: 'error', message: text });
    void message.error(text);
  };

  /** Yangi mahsulot qo'shildi: forma shu joyda tahrirlash formasiga aylanadi */
  const finishCreate = (created: ProductFull, sent: ProductFormValues) => {
    unsureCreate.current = null;
    if (!mounted.current) {
      // Foydalanuvchi so'rov paytida boshqa sahifaga o'tib ketdi — o'sha yerda qoladi; qurilmadagi «yangi mahsulot»
      // qoralamasi endi kerak emas (keyin ochilganda takror qo'shishni taklif qilmasin)
      autosave.clear(sent);
      void message.success(`«${created.nameUz}» qoʻshildi`);
      return;
    }
    // Sahifa formani almashtirmaydi (`onCreated`): saqlash paytida yozilgani va yuklanayotgan rasmlar qoladi,
    // keyingi «Saqlash» — PATCH
    applySaved(created, sent, null);
    allowLeave();
    onCreated?.(created);
    navigate(productPath(created.id), { replace: true });
  };

  /**
   * Oldingi qo'shish so'rovi javobsiz qolgan: server uni bajargan bo'lsa — admin tanlaydi: shu mahsulotga saqlash
   * (`use`) yoki yangisini qo'shish (`new`). Esc yoki yopish — `cancel`: hech narsa yuborilmaydi, tekshiruv keyingi
   * «Saqlash» da yana bo'ladi. Tekshirib bo'lmasa (internet emas, boshqa xato) — xabar va tanlov.
   */
  const checkUnsureCreate = async (): Promise<UnsureCreateChoice> => {
    const attempt = unsureCreate.current;
    if (!attempt) return { kind: 'new' };
    // Server soati biroz farq qilishi mumkin
    const since = attempt.startedAt - 5 * 60_000;
    try {
      for (const name of attempt.names) {
        // API `q` ni 100 belgigacha qabul qiladi (nom 200 gacha) — aniq nom quyida solishtiriladi
        const list = await fetchProducts({ q: name.slice(0, SEARCH_MAX), sort: 'updated', page: 1, pageSize: 10 });
        for (const item of list.items) {
          if (item.nameUz.trim() !== name || Date.parse(item.updatedAt) < since) continue;
          const full = await fetchProductFull(item.id);
          if (Date.parse(full.createdAt) < since) continue;
          const choice = await askChoice({
            title: 'Mahsulot oldingi urinishda qoʻshilgan',
            content: `«${full.nameUz}» ${savedAtLabel(full.createdAt)} da qoʻshilgan (server javobi kelmagan edi). Oʻzgarishlar shu mahsulotga saqlansinmi?`,
            okText: 'Shunga saqlash',
            otherText: 'Yangisini qoʻshish',
          });
          if (choice === 'ok') return { kind: 'use', product: full };
          return choice === 'other' ? { kind: 'new' } : { kind: 'cancel' };
        }
      }
    } catch (error) {
      // Internet yoki server yo'q — qo'shish ham o'tmaydi: odatdagi «saqlanmadi» xabari
      if (isUnavailable(error)) throw error;
      const add = await modal.confirm({
        title: 'Oldingi urinishni tekshirib boʻlmadi',
        content: `${errorMessage(error)}. Mahsulot oldingi urinishda qoʻshilgan boʻlishi mumkin — «Mahsulotlar» roʻyxatida tekshiring. Baribir yangisini qoʻshasizmi?`,
        okText: 'Baribir qoʻshish',
        cancelText: 'Bekor qilish',
        closable: true,
      });
      return add ? { kind: 'new' } : { kind: 'cancel' };
    }
    return { kind: 'new' };
  };

  /**
   * Ikki tugmali tanlov: tugmalar aniq bosilsa — `ok` / `other`. Esc va «X» (`onCancel`) — `cancel`, `other` emas
   * (oddiy `modal.confirm` da Esc ikkinchi tugma bilan bir xil `false` qaytaradi).
   */
  const askChoice = (options: { title: string; content: string; okText: string; otherText: string }) =>
    new Promise<'ok' | 'other' | 'cancel'>((resolve) => {
      const instance = modal.confirm({
        title: options.title,
        content: options.content,
        okText: options.okText,
        closable: true,
        onOk: () => resolve('ok'),
        onCancel: () => resolve('cancel'),
        footer: (_, { OkBtn }) => (
          <>
            <Button
              onClick={() => {
                resolve('other');
                instance.destroy();
              }}
            >
              {options.otherText}
            </Button>
            <OkBtn />
          </>
        ),
      });
    });

  const save = async () => {
    if (latest.current.saving || saveBusy.current) return;
    const uploads = uploadsRef.current;
    if (uploads.pending > 0) {
      // C: rasm yuklanayotganda saqlash — tugashini kutadi, keyin o'zi saqlaydi
      const kind = uploadParts.current.images.pending > 0 ? 'images' : 'editors';
      if (!waitingRef.current) {
        void message.info(
          kind === 'images'
            ? 'Rasmlar yuklanmoqda — tugashi bilan saqlanadi'
            : 'Rasm yoki nusxa hali yuklanmoqda — tugashi bilan saqlanadi',
        );
      }
      waitingRef.current = true;
      setWaiting(kind);
      return;
    }
    // Tasdiq oynasi ochiq turganda Ctrl+S yoki kutilgan saqlash ikkinchi marta qo'shmasin
    saveBusy.current = true;
    try {
      await saveNow(uploads);
    } finally {
      saveBusy.current = false;
    }
  };

  const saveNow = async (uploads: UploadsSummary) => {
    if (uploads.failed > 0) {
      const confirmed = await modal.confirm({
        title: 'Baʼzi rasmlar yuklanmadi',
        content: `${uploads.failed} ta rasm yuklanmadi. Ularsiz saqlaysizmi?`,
        okText: 'Ularsiz saqlash',
        cancelText: 'Qaytish',
      });
      if (!confirmed) return;
    }
    const sent = currentValues();
    const before = latest.current.saved;
    setSaving(true);
    try {
      // Javobsiz qolgan qo'shish avval tekshiriladi (ikki marta qo'shilmasin). Bekor qilinsa — hech narsa o'zgarmaydi,
      // «saqlangani nomaʼlum» ogohlantirishi ham joyida qoladi
      const unsure = before ? null : await checkUnsureCreate();
      if (unsure?.kind === 'cancel') return;
      setProblem(null);
      setErrors(null);
      if (!before) {
        if (unsure?.kind === 'use') {
          const found = unsure.product;
          const patch = toPatch(fromProduct(found), sent, found.version, { withCost });
          finishCreate(patchHasChanges(patch) ? await updateProduct(found.id, patch) : found, sent);
          return;
        }
        const startedAt = Date.now();
        try {
          finishCreate(await createProduct(toInput(sent, { withCost })), sent);
        } catch (error) {
          if (isUnavailable(error)) {
            const name = sent.nameUz.trim();
            const prev = unsureCreate.current;
            unsureCreate.current = {
              startedAt: prev?.startedAt ?? startedAt,
              names: [...(prev?.names.filter((item) => item !== name) ?? []), name],
            };
          }
          throw error;
        }
        return;
      }
      const patch = toPatch(latest.current.base, sent, before.version, { withCost });
      if (!patchHasChanges(patch)) {
        autosave.clear();
        replaceValues(latest.current.base);
        void message.info('Oʻzgarish yoʻq — mahsulot saqlangan holatda');
        return;
      }
      applySaved(await updateProduct(before.id, patch), sent, before);
    } catch (error) {
      await handleSaveError(error, sent);
    } finally {
      setSaving(false);
    }
  };

  // Rasmlar (va muharrirdagi so'rovlar) yuklanib bo'lgach — kutilayotgan saqlash
  const onUploadsChange = useCallback(
    (summary: UploadsSummary) => {
      uploadsRef.current = summary;
      setUploads(summary);
      if (waitingRef.current && summary.pending === 0) {
        waitingRef.current = false;
        setWaiting(null);
        form.submit();
      }
    },
    [form],
  );
  const reportUploads = useCallback(() => {
    const { images, editors } = uploadParts.current;
    const inEditors = Object.values(editors).reduce((sum, count) => sum + count, 0);
    onUploadsChange({ pending: images.pending + inEditors, failed: images.failed });
  }, [onUploadsChange]);
  const onImagesChange = useCallback(
    (summary: UploadsSummary) => {
      uploadParts.current.images = summary;
      reportUploads();
    },
    [reportUploads],
  );
  const onEditorPending = useCallback(
    (field: string, count: number, info: EditorPendingInfo) => {
      uploadParts.current.editors[field] = count;
      // Muharrir yopildi (sahifadan chiqildi) — so'rovlari bekor qilindi, natija matnda yo'q: kutilgan saqlash ham
      // bekor. Aks holda «Chiqish» ni tanlagan foydalanuvchining matni (rasmsiz) orqadan saqlanib qolardi
      if (info.cancelled) {
        waitingRef.current = false;
        setWaiting(null);
      }
      reportUploads();
    },
    [reportUploads],
  );

  // Ctrl+S / ⌘S — saqlash (brauzerning «sahifani saqlash» oynasi o'rniga)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // `code` — ruscha (kirill) tartibda ham: u yerda `key` — «ы»
      // Brauzerning avtoto'ldirishi `key` siz keydown yuboradi
      const s = event.code === 'KeyS' || (typeof event.key === 'string' && event.key.toLowerCase() === 's');
      if ((event.ctrlKey || event.metaKey) && !event.altKey && s) {
        event.preventDefault();
        form.submit();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [form]);

  // --- ko'rinish ----------------------------------------------------------------------

  const categories = useMemo(() => {
    const current = saved?.category;
    if (!current || categoryOptions.some((option) => option.value === current.id)) return categoryOptions;
    return [...categoryOptions, { value: current.id, label: current.path ?? current.name }];
  }, [categoryOptions, saved]);

  const busy = saving || waiting !== null;
  const saveButton = (
    <Button type="primary" onClick={() => form.submit()} loading={busy} className="adm-pf-save">
      {waiting === 'images' ? 'Rasmlar yuklanmoqda…' : waiting === 'editors' ? 'Yuklanmoqda…' : 'Saqlash'}
    </Button>
  );
  const autosaveText = <AutosaveText status={autosave.status} dirty={dirty} savedAt={saved?.updatedAt ?? null} />;

  const alerts: ReactNode[] = [];
  if (problem?.kind === 'deleted') {
    alerts.push(
      <Alert
        key="deleted"
        type="error"
        showIcon
        title="Bu mahsulot oʻchirilgan"
        description="Oʻzgarishlarni saqlab boʻlmaydi."
        action={<Link to={productsListPath()}>Roʻyxatga qaytish</Link>}
      />,
    );
  } else if (problem?.kind === 'offline') {
    const stored = problem.local
      ? 'Yozganlaringiz shu qurilmada saqlandi: sahifa yopilsa ham yoʻqolmaydi.'
      : 'Shu qurilmada ham saqlab boʻlmadi (brauzer xotirasi toʻla yoki yopiq) — sahifani yopmang.';
    const next =
      problem.unknown && problem.create
        ? 'Mahsulot qoʻshilgan boʻlishi mumkin: «Saqlash» ni qayta bossangiz, avval tekshiriladi — ikki marta qoʻshilmaydi.'
        : 'Aloqa tiklangach «Saqlash» ni qayta bosing.';
    alerts.push(
      <Alert
        key="offline"
        type={problem.local ? 'warning' : 'error'}
        showIcon
        title={problem.unknown ? 'Server javob bermadi — saqlangani nomaʼlum' : 'Internet yoʻq — saqlanmadi'}
        description={`${stored} ${next}`}
      />,
    );
  } else if (problem?.kind === 'conflict') {
    alerts.push(
      <Alert
        key="conflict"
        type="warning"
        showIcon
        title={`Mahsulot ${savedAtLabel(problem.at)} da boshqa joyda saqlangan`}
        description={
          problem.fields.length
            ? `Ikkala tomon oʻzgartirgan: ${problem.fields.map((key) => fieldLabel([key])).join(', ')}. Ularda sizning qiymatingiz qoldi — tekshirib, yana «Saqlash» ni bosing.`
            : 'Boshqa oʻzgarishlar olindi, siznikilar saqlanib qoldi. Tekshirib, yana «Saqlash» ni bosing.'
        }
      />,
    );
  } else if (problem?.kind === 'error') {
    alerts.push(<Alert key="error" type="error" showIcon title="Saqlanmadi" description={problem.message} />);
  }
  if (errors?.length) {
    alerts.push(
      <Alert
        key="errors"
        type="error"
        showIcon
        title={`Saqlanmadi: ${errors.length} ta maydonni toʻgʻrilang`}
        description={
          <ul className="adm-pf-errors">
            {errors.map((item) => (
              <li key={item.name.join('.')}>
                <button type="button" className="adm-pf-link" onClick={() => goToField(item.name)}>
                  {fieldLabel(item.name)}
                </button>{' '}
                — {item.message}
              </li>
            ))}
          </ul>
        }
      />,
    );
  }
  if (remote) {
    alerts.push(
      <Alert
        key="remote"
        type="warning"
        showIcon
        title={`Mahsulot ${savedAtLabel(remote.updatedAt)} da boshqa joyda saqlandi`}
        description="Sizning oʻzgarishlaringiz hali saqlanmagan. Oxirgi holatni olsangiz, siz oʻzgartirgan maydonlar qoladi."
        action={
          <Button
            size="small"
            onClick={() => {
              const fields = applyRemote(remote);
              if (fields.length) setProblem({ kind: 'conflict', at: remote.updatedAt, fields });
              else void message.success('Oxirgi holat olindi — oʻzgarishlaringiz saqlanib qoldi');
            }}
          >
            Oxirgi holatni olish
          </Button>
        }
      />,
    );
  }
  if (editor) {
    alerts.push(
      <Alert
        key="editor"
        type="warning"
        showIcon
        title={`${editor.adminName || 'Boshqa admin'} ham bu mahsulotni tahrirlayapti`}
        description={`Oxirgi oʻzgarishi ${savedAtLabel(editor.savedAt)} da avtosaqlangan. Ikkalangiz saqlasangiz, keyin saqlagan ogohlantiriladi va oʻzgarishlar birlashtiriladi.`}
      />,
    );
  }
  if (notice?.kind === 'restored') {
    alerts.push(
      <Alert
        key="restored"
        type="info"
        showIcon
        title={`Saqlanmagan qoralama tiklandi (${savedAtLabel(notice.draft.meta.savedAt)})`}
        description={
          saved
            ? 'Saytdagi mahsulot hali oʻzgarmagan — tekshirib, «Saqlash» ni bosing.'
            : 'Mahsulot hali qoʻshilmagan — toʻldirib, «Saqlash» ni bosing.'
        }
        action={
          <Button size="small" onClick={discardDraft}>
            Qoralamani bekor qilish
          </Button>
        }
      />,
    );
  } else if (notice?.kind === 'offer') {
    const other = notice.reason === 'other-admin';
    alerts.push(
      <Alert
        key="offer"
        type={other ? 'info' : 'warning'}
        showIcon
        title={
          other
            ? `${notice.draft.meta.adminName || 'Boshqa admin'}ning saqlanmagan qoralamasi bor (${savedAtLabel(notice.draft.meta.savedAt)})`
            : `${savedAtLabel(notice.draft.meta.savedAt)} dagi saqlanmagan qoralamangiz bor`
        }
        description={
          other
            ? 'Uning oʻzgarishlarini tiklab, davom ettirish mumkin.'
            : 'Orada mahsulot saqlangan. Tiklasangiz, faqat siz oʻzgartirgan maydonlar qoʻyiladi — qolgani oxirgi holatdan.'
        }
        action={
          <div className="adm-pf-alert-actions">
            <Button size="small" type="primary" onClick={() => restoreDraft(notice.draft, notice.source)}>
              Tiklash
            </Button>
            <Button size="small" onClick={() => declineDraft(notice)}>
              Kerak emas
            </Button>
          </div>
        }
      />,
    );
  }

  return (
    <div className={`adm-pf${mobile ? ' adm-pf--mobile' : ''}`}>
      <header className="adm-pf-header">
        <div className="adm-pf-header__text">
          <nav aria-label="Joylashuv" className="adm-pf-crumbs">
            <Link to={productsListPath()}>Mahsulotlar</Link>
            <span aria-hidden="true">›</span>
            <span aria-current="page">{saved ? 'Tahrirlash' : 'Yangi mahsulot'}</span>
          </nav>
          <div className="adm-pf-title-row">
            <h1 className="adm-page-title adm-pf-title">{saved ? saved.nameUz : 'Yangi mahsulot'}</h1>
            {saved ? (
              <span className={`adm-pf-status adm-pf-status--${saved.status.toLowerCase()}`}>
                {STATUS_LABEL[saved.status]}
              </span>
            ) : null}
          </div>
        </div>
        <div className="adm-pf-header__actions">
          {mobile ? null : autosaveText}
          <SiteButton product={saved} lang={lang} dirty={dirty} />
          {mobile ? null : saveButton}
        </div>
      </header>

      {alerts.length ? <div className="adm-pf-alerts">{alerts}</div> : null}

      <ConfigProvider theme={FORM_THEME}>
        <Form<ProductFormValues>
          form={form}
          name="product"
          layout="vertical"
          requiredMark={false}
          initialValues={start.values}
          scrollToFirstError={false}
          disabled={problem?.kind === 'deleted'}
          onValuesChange={() => setValues(currentValues())}
          onFieldsChange={() => {
            if (!errors) return;
            const next = collectErrors();
            setErrors(next.length ? next : null);
          }}
          onFinish={() => void save()}
          onFinishFailed={({ errorFields }) =>
            showErrors(errorFields.map((field) => ({ name: field.name as FieldName, message: field.errors[0] ?? '' })))
          }
          className="adm-pf-form"
        >
          <div className="adm-pf-grid">
            <div className="adm-pf-col">
              <BasicSection lang={lang} onLangChange={setLang} onCopyFromUz={() => void copyFromUz()} />
              <DescriptionSection lang={lang} onPendingChange={onEditorPending} />
              <ImagesSection onUploadsChange={onImagesChange} />
              <Card title="Xususiyatlar">
                <ConfigProvider theme={touch ? undefined : COMPACT_THEME}>
                  <AttributesField lang={lang} />
                </ConfigProvider>
              </Card>
            </div>
            <div className="adm-pf-col adm-pf-col--side">
              <StatusSection />
              <PriceSection withCost={withCost} product={saved} />
              <CategorySection
                categories={categories}
                loading={categoryChoices.loading}
                failed={categoryChoices.failed}
                onRetry={categoryChoices.retry}
              />
              <DeliverySection lang={lang} onPendingChange={onEditorPending} />
              <Card title="Reklama havolasi">
                <ConfigProvider theme={touch ? undefined : COMPACT_THEME}>
                  <AdLinkBlock
                    links={saved?.links ?? null}
                    published={saved?.status === 'PUBLISHED'}
                    slug={saved?.slug ?? null}
                    productId={saved?.id ?? null}
                  />
                </ConfigProvider>
              </Card>
              <SeoSection
                lang={lang}
                savedSlug={saved?.slug ?? null}
                priceSource={{
                  savedPrice: saved?.price ?? null,
                  salePrice: saved?.activePromotion ? saved.salePrice : null,
                }}
              />
            </div>
          </div>
        </Form>
      </ConfigProvider>

      {mobile ? (
        <div className="adm-pf-savebar">
          {autosaveText}
          {saveButton}
        </div>
      ) : null}
    </div>
  );
}
