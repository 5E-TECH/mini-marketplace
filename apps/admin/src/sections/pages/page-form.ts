import type { Page, PageInput, PageStatus } from '@/api/pages';
import type { Admin } from '@/api/types';
import { docHasContent, isEditorDoc, type EditorContent } from '@/components/editor';

/**
 * Sahifa formasi: qiymatlar, o'zgarishni aniqlash, API tanasi, uch tomonlama birlashtirish (boshqa admin orada
 * saqlasa) va avtosaqlangan qoralama (`PUT /admin/pages/:id/draft` + shu qurilmadagi nusxa).
 */

export interface PageFormValues {
  titleUz: string;
  titleRu: string;
  /** Bo'sh — yangi sahifada o'zbekcha sarlavhadan (API) */
  slug: string;
  contentUz: EditorContent | null;
  contentRu: EditorContent | null;
  status: PageStatus;
  showInFooter: boolean;
  seoTitleUz: string;
  seoTitleRu: string;
  seoDescriptionUz: string;
  seoDescriptionRu: string;
}

export type PageField = keyof PageFormValues;

export const PAGE_FIELDS: readonly PageField[] = [
  'titleUz',
  'titleRu',
  'slug',
  'contentUz',
  'contentRu',
  'status',
  'showInFooter',
  'seoTitleUz',
  'seoTitleRu',
  'seoDescriptionUz',
  'seoDescriptionRu',
];

/** Maydon nomlari (xato va birlashtirish xabarlarida) */
export const FIELD_LABEL: Record<PageField, string> = {
  titleUz: 'Sarlavha (oʻzbekcha)',
  titleRu: 'Sarlavha (ruscha)',
  slug: 'Manzil',
  contentUz: 'Matn (oʻzbekcha)',
  contentRu: 'Matn (ruscha)',
  status: 'Holat',
  showInFooter: 'Footerda koʻrsatish',
  seoTitleUz: 'SEO sarlavha (oʻzbekcha)',
  seoTitleRu: 'SEO sarlavha (ruscha)',
  seoDescriptionUz: 'SEO tavsif (oʻzbekcha)',
  seoDescriptionRu: 'SEO tavsif (ruscha)',
};

/** Yangi sahifa: qoralama, footerda yo'q (API standarti) */
export const NEW_PAGE_VALUES: PageFormValues = {
  titleUz: '',
  titleRu: '',
  slug: '',
  contentUz: null,
  contentRu: null,
  status: 'DRAFT',
  showInFooter: false,
  seoTitleUz: '',
  seoTitleRu: '',
  seoDescriptionUz: '',
  seoDescriptionRu: '',
};

export function pageValues(page: Page): PageFormValues {
  return {
    titleUz: page.titleUz,
    titleRu: page.titleRu ?? '',
    slug: page.slug,
    contentUz: page.contentUz ?? null,
    contentRu: page.contentRu ?? null,
    status: page.status,
    showInFooter: page.showInFooter,
    seoTitleUz: page.seoTitleUz ?? '',
    seoTitleRu: page.seoTitleRu ?? '',
    seoDescriptionUz: page.seoDescriptionUz ?? '',
    seoDescriptionRu: page.seoDescriptionRu ?? '',
  };
}

/** Kalitlar tartibisiz JSON (Postgres JSONB kalitlar tartibini o'zgartiradi) */
function stableKey(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableKey).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableKey(item)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/** Matn kaliti: bo'sh hujjat va null — bir xil (API ham bo'sh matnni null qilib saqlaydi) */
function contentKey(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim() ? `html:${value.trim()}` : '';
  if (isEditorDoc(value) && !docHasContent(value)) return '';
  return stableKey(value);
}

/**
 * Saqlanadigan manzil: yozilgani, bo'sh bo'lsa — o'zbekcha sarlavhadan (maydon ostidagi izoh shuni va'da qiladi;
 * yangi sahifada API ham shunday yasaydi)
 */
export const effectiveSlug = (values: Pick<PageFormValues, 'slug' | 'titleUz'>): string =>
  String(values.slug ?? '')
    .trim()
    .toLowerCase() || slugFromTitle(values.titleUz ?? '');

/** Har maydon solishtiriladigan ko'rinishda: bo'shliqlar, manzil harfi, bo'sh matn — o'zgarish emas */
function comparable(values: PageFormValues, field: PageField): string {
  const value = values[field];
  if (field === 'contentUz' || field === 'contentRu') return contentKey(value);
  if (field === 'slug') return effectiveSlug(values);
  if (typeof value === 'string') return value.trim();
  return JSON.stringify(value ?? null);
}

export const sameField = (a: PageFormValues, b: PageFormValues, field: PageField) =>
  comparable(a, field) === comparable(b, field);

/** `values` da `base` ga nisbatan o'zgargan maydonlar */
export const changedFields = (values: PageFormValues, base: PageFormValues): PageField[] =>
  PAGE_FIELDS.filter((field) => !sameField(values, base, field));

const nullable = (value: string) => value.trim() || null;

function fieldInput(values: PageFormValues, field: PageField): PageInput {
  switch (field) {
    case 'titleUz':
      return { titleUz: values.titleUz.trim() };
    case 'slug': {
      const slug = values.slug.trim().toLowerCase();
      return slug ? { slug } : {};
    }
    case 'contentUz':
    case 'contentRu':
      return { [field]: contentKey(values[field]) ? values[field] : null };
    case 'status':
      return { status: values.status };
    case 'showInFooter':
      return { showInFooter: values.showInFooter };
    default:
      return { [field]: nullable(values[field]) };
  }
}

/**
 * API tanasi. Yangi sahifa (`base` yo'q) — hamma maydon (bo'sh manzil yuborilmaydi: API sarlavhadan oladi);
 * mavjud sahifa — faqat o'zgarganlari, bo'shatilgan manzil o'rniga sarlavhadan olingani (API `PATCH` da bo'sh
 * manzilni e'tiborsiz qoldiradi). Doimiy sahifaning manzili yuborilmaydi (API rad etadi).
 */
export function pageInput(values: PageFormValues, base: PageFormValues | null, isSystem = false): PageInput {
  const fields = base ? changedFields(values, base) : PAGE_FIELDS;
  const input: PageInput = {};
  for (const field of fields) {
    if (field === 'slug' && isSystem) continue;
    if (field === 'slug' && base) {
      const slug = effectiveSlug(values);
      if (slug) input.slug = slug;
      continue;
    }
    Object.assign(input, fieldInput(values, field));
  }
  return input;
}

/**
 * Uch tomonlama birlashtirish (maydon darajasida): `ours` da `from` ga nisbatan o'zgargan maydonlar — `ours` dan,
 * qolganlari — `onto` dan. Boshqa admin orada saqlagan bo'lsa, uning o'zgarishlari bosib ketilmaydi, bu formada
 * yozilganlar esa yo'qolmaydi.
 */
export function mergeChanges(from: PageFormValues, ours: PageFormValues, onto: PageFormValues): PageFormValues {
  return applyFields(onto, ours, changedFields(ours, from));
}

function applyFields(onto: PageFormValues, source: PageFormValues, fields: readonly PageField[]): PageFormValues {
  const next = { ...onto } as Record<PageField, unknown>;
  for (const field of fields) next[field] = source[field];
  return next as unknown as PageFormValues;
}

/** Ikkala tomon ham (biz va boshqa admin) bir xil maydonni har xil o'zgartirgan — bizniki qoldi */
export const conflictingFields = (from: PageFormValues, ours: PageFormValues, theirs: PageFormValues): PageField[] =>
  changedFields(ours, from).filter((field) => !sameField(theirs, from, field) && !sameField(theirs, ours, field));

// --- avtosaqlangan qoralama ---------------------------------------------------------------------------------------

export interface PageDraftMeta {
  adminId: number;
  adminName: string;
  /** Qaysi versiya ustida tahrirlangan */
  version: number;
  savedAt: string;
}

export interface PageDraft {
  values: PageFormValues;
  /** Tahrirlash boshlangan holatga nisbatan o'zgargan maydonlar — eskirgan qoralama shular bilan birlashtiriladi */
  changed: PageField[];
  meta: PageDraftMeta;
}

/**
 * Saqlanadigan shakl: forma qiymatlari yuqori darajada (API avtosaqlashda `contentUz`/`contentRu` ni shu darajada
 * tozalaydi), xizmat ma'lumoti — `_draft` ichida. `savedAt` yuborish paytida qo'shiladi.
 */
export function draftPayload(
  values: PageFormValues,
  base: PageFormValues,
  admin: Pick<Admin, 'id' | 'fullName'>,
  version: number,
): Record<string, unknown> {
  return {
    ...values,
    _draft: {
      v: 1,
      changed: changedFields(values, base),
      meta: { adminId: admin.id, adminName: admin.fullName, version },
    },
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const textOf = (value: unknown) => (typeof value === 'string' ? value : '');
const contentOf = (value: unknown): EditorContent | null =>
  typeof value === 'string' || isEditorDoc(value) ? value : null;

/**
 * Server yoki qurilmadan kelgan qoralama (shakli tekshiriladi — eski yoki buzilgan yozuv e'tiborsiz qoladi).
 * `savedAt` — meta ichida bo'lmasa (qurilmadagi nusxa) tashqaridan.
 */
export function parseDraft(raw: unknown, savedAt?: string | null): PageDraft | null {
  if (!isRecord(raw)) return null;
  const info = raw._draft;
  if (!isRecord(info) || info.v !== 1 || !isRecord(info.meta)) return null;
  const meta = info.meta;
  const at = typeof meta.savedAt === 'string' ? meta.savedAt : savedAt;
  if (typeof meta.adminId !== 'number' || typeof meta.version !== 'number' || !at || Number.isNaN(Date.parse(at))) {
    return null;
  }
  const changed = Array.isArray(info.changed)
    ? (info.changed.filter((field) => PAGE_FIELDS.includes(field as PageField)) as PageField[])
    : [...PAGE_FIELDS];
  return {
    values: {
      titleUz: textOf(raw.titleUz),
      titleRu: textOf(raw.titleRu),
      slug: textOf(raw.slug),
      contentUz: contentOf(raw.contentUz),
      contentRu: contentOf(raw.contentRu),
      status: raw.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT',
      showInFooter: raw.showInFooter === true,
      seoTitleUz: textOf(raw.seoTitleUz),
      seoTitleRu: textOf(raw.seoTitleRu),
      seoDescriptionUz: textOf(raw.seoDescriptionUz),
      seoDescriptionRu: textOf(raw.seoDescriptionRu),
    },
    changed,
    meta: {
      adminId: meta.adminId,
      adminName: typeof meta.adminName === 'string' ? meta.adminName : '',
      version: meta.version,
      savedAt: at,
    },
  };
}

/** Qoralamani joriy holatga qo'llash: faqat unda o'zgartirilgan maydonlar */
export const applyDraft = (draft: PageDraft, current: PageFormValues): PageFormValues =>
  applyFields(current, draft.values, draft.changed);

/** Kalit admin bo'yicha: bir kompyuterda ikki admin navbat bilan ishlasa, birining qoralamasi ikkinchisiga chiqmaydi */
export const localDraftKey = (pageId: number, adminId: number) => `nafis-admin:page-draft:${pageId}:${adminId}`;

const CYRILLIC: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'yo',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'x',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
  ў: 'o',
  қ: 'q',
  ғ: 'g',
  ҳ: 'h',
};

/**
 * Sarlavhadan manzil — API `slugify` (common/slug.ts) bilan bir xil: faqat ko'rsatish uchun (manzil bo'sh
 * qoldirilsa, uni server o'zi yasaydi).
 */
export function slugFromTitle(text: string, max = 200): string {
  const latin = text
    .toLowerCase()
    .replace(/[ʻʼ‘’'`´]/g, '')
    .replace(/[а-яёўқғҳ]/g, (char) => CYRILLIC[char] ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (latin.length <= max) return latin;
  const cut = latin.slice(0, max + 1);
  const lastDash = cut.lastIndexOf('-');
  return (lastDash > 0 ? cut.slice(0, lastDash) : latin.slice(0, max)).replace(/-+$/g, '');
}

/** Manzil tekshiruvi (API qoidasi) — xato matni yoki null */
export function slugError(slug: string, pattern: RegExp, max: number): string | null {
  const value = slug.trim().toLowerCase();
  if (!value) return null;
  if (value.length > max) return `Koʻpi bilan ${max} belgi`;
  if (!pattern.test(value)) return 'Manzil: kichik lotin harflari, raqam va «-» (masalan, qaytarish-shartlari)';
  return null;
}
