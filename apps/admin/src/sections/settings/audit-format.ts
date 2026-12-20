import type { AuditActorType, AuditChange, AuditItem } from '@/api/audit-log';
import { formatCount, fullTime } from './format';

/**
 * Jurnal tafsiloti: maydon nomlari va qiymatlar o'zbekcha. API'dagi ro'yxat bilan harfma-harf bir xil (apps/api/src/
 * audit/audit.labels.ts → AUDIT_FIELDS, AUDIT_VALUES — Excel eksport va buyurtma tarixi shundan; ikkalasini
 * `settings-helpers.spec.ts` solishtiradi); topilmasa — maydon nomining o'zi.
 */
export const FIELD_LABELS: Record<string, string> = {
  price: 'Narx',
  salePrice: 'Chegirmali narx',
  costPrice: 'Tannarx',
  stock: 'Qoldiq',
  status: 'Holat',
  nameUz: 'Nomi (uz)',
  nameRu: 'Nomi (ru)',
  slug: 'Havola',
  sku: 'Artikul',
  login: 'Login',
  fullName: 'Ism',
  role: 'Rol',
  isActive: 'Faol',
  telegramChatId: 'Telegram chat ID',
  password: 'Parol',
  reason: 'Sabab',
  remember: 'Eslab qolish',
  closedSessions: 'Yopilgan sessiyalar',
  lockedForSeconds: 'Blok, soniya',
  categoryId: 'Kategoriya',
  isMadeToOrder: 'Buyurtma asosida',
  isNew: '«Yangi»',
  isHit: '«Xit»',
  brand: 'Brend',
  videoUrl: 'Video',
  shortDescriptionUz: 'Qisqa tavsif (uz)',
  shortDescriptionRu: 'Qisqa tavsif (ru)',
  descriptionUz: 'Tavsif (uz)',
  descriptionRu: 'Tavsif (ru)',
  deliveryTermsUz: 'Toʻlov va yetkazish (uz)',
  deliveryTermsRu: 'Toʻlov va yetkazish (ru)',
  seoTitleUz: 'SEO sarlavha (uz)',
  seoTitleRu: 'SEO sarlavha (ru)',
  seoDescriptionUz: 'SEO tavsif (uz)',
  seoDescriptionRu: 'SEO tavsif (ru)',
  searchKeywords: 'Qidiruv soʻzlari',
  attributes: 'Xususiyatlar',
  images: 'Rasmlar',
  source: 'Manba',
  parentId: 'Ota kategoriya',
  iconId: 'Ikonka',
  isVisible: 'Saytda',
  showOnHome: 'Bosh sahifada',
  order: 'Tartib',
  movedProducts: 'Koʻchirilgan mahsulotlar',
  type: 'Chegirma turi',
  value: 'Qiymat',
  rounding: 'Yaxlitlash',
  scope: 'Qamrov',
  startsAt: 'Boshlanishi',
  endsAt: 'Tugashi',
  showTimer: 'Taymer',
  productIds: 'Mahsulotlar',
  categoryIds: 'Kategoriyalar',
  total: 'Jami',
  items: 'Mahsulotlar soni',
  cancelReason: 'Bekor qilish sababi',
  adminNote: 'Ichki izoh',
  deliveryFee: 'Yetkazish narxi',
  deliveryMethod: 'Qabul qilish usuli',
  address: 'Manzil',
  botToken: 'Bot tokeni',
  chatId: 'Guruh (chat ID)',
  notifyNewOrder: 'Yangi buyurtma xabari',
  notifyLowStock: '«Qoldiq kam» xabari',
  // Sozlamalar (ADM-13)
  name: 'Nomi',
  phone: 'Telefon',
  telegram: 'Telegram',
  instagram: 'Instagram',
  facebook: 'Facebook',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  workingHours: 'Ish vaqti',
  tashkentCity: 'Toshkent shahri',
  tashkentRegion: 'Toshkent viloyati',
  otherRegions: 'Boshqa viloyatlar',
  freeFrom: 'Bepul yetkazish, dan',
  pickupAddress: 'Olib ketish manzili',
  pixelId: 'Pixel ID',
  capiTokenEnc: 'Conversions API tokeni',
  capiToken: 'Conversions API tokeni',
  domainVerification: 'Domen tasdiqlash kodi',
  testEventCode: 'Test Events kodi',
  ruEnabled: 'Ruscha',
  lowStockThreshold: 'Qoldiq chegarasi',
  enabled: 'Yoqilgan',
  textUz: 'Matn (uz)',
  textRu: 'Matn (ru)',
  path: 'Havola',
  benefits: 'Afzalliklar',
  faq: 'Savol-javob',
  uz: 'UZ',
  ru: 'RU',
  // Sahifalar (ADM-11)
  titleUz: 'Sarlavha (uz)',
  titleRu: 'Sarlavha (ru)',
  contentUz: 'Matn (uz)',
  contentRu: 'Matn (ru)',
  showInFooter: 'Footerda',
  position: 'Tartib raqami',
  // Bannerlar va bosh sahifa bloklari (ADM-10)
  buttonTextUz: 'Tugma matni (uz)',
  buttonTextRu: 'Tugma matni (ru)',
  targetType: 'Qayerga olib boradi',
  promotionId: 'Aksiya',
  productId: 'Mahsulot',
  url: 'Havola',
  desktopImageId: 'Rasm (kompyuter)',
  mobileImageId: 'Rasm (telefon)',
  backgroundColor: 'Fon rangi',
  BANNERS: 'Slayder (bannerlar)',
  PROMOTIONS: 'Aksiyalar',
  CATEGORIES: 'Kategoriyalar',
  NEW_PRODUCTS: 'Yangi mahsulotlar',
  HIT_PRODUCTS: 'Xit mahsulotlar',
  // Muharrir shablonlari (ADM-06)
  isShared: 'Umumiy blok',
  usageCount: 'Ishlatilgan mahsulotlar',
  updatedProducts: 'Yangilangan mahsulotlar',
  content: 'Mahsulotlardagi matn',
  // Tizim: sinov ma'lumotlari
  categories: 'Kategoriyalar',
  products: 'Mahsulotlar',
  promotions: 'Aksiyalar',
  orders: 'Buyurtmalar',
  admins: 'Adminlar',
  pages: 'Sahifalar',
  settings: 'Sozlamalar',
  adLinks: 'Reklama havolalari',
  createdAdminId: 'Yaratilgan admin',
};

export const VALUE_LABELS: Record<string, Record<string, string>> = {
  role: { ADMIN: 'Administrator', MANAGER: 'Menejer' },
  status: {
    DRAFT: 'Qoralama',
    PUBLISHED: 'Nashr etilgan',
    HIDDEN: 'Yashirilgan',
    NEW: 'Yangi',
    CONFIRMED: 'Tasdiqlandi',
    SHIPPED: 'Yuborildi',
    DELIVERED: 'Yetkazildi',
    CANCELLED: 'Bekor qilindi',
    SCHEDULED: 'Rejalashtirilgan',
    ACTIVE: 'Faol',
    ENDED: 'Tugagan',
    DISABLED: 'Oʻchirilgan',
  },
  // Buyurtma panelidagidek (orders/format.ts `deliveryLabel`)
  deliveryMethod: { PICKUP: 'Oʻzi olib ketadi', COURIER: 'Kuryer orqali' },
  type: { PERCENT: 'Foiz', AMOUNT: 'Qatʼiy summa', FIXED_PRICE: 'Yangi narx' },
  scope: { PRODUCTS: 'Tanlangan mahsulotlar', CATEGORIES: 'Kategoriyalar', ALL: 'Butun doʻkon' },
  source: { CART: 'Savat', ONE_CLICK: 'Bir klikda', ORDER_PAGE: 'Buyurtma sahifasi' },
  targetType: { PROMOTION: 'Aksiya', CATEGORY: 'Kategoriya', PRODUCT: 'Mahsulot', URL: 'Boshqa havola' },
};

/**
 * Bannerning bog'langan yozuvlari (rasm, aksiya…) — eski API ularni ham butunligicha yozardi («desktopImage › id»,
 * «mobileImage › storageKey»). Ular `…Id` maydonida bor — tafsilotda ko'rsatilmaydi.
 */
const RELATION_NOISE = /^(?:desktopImage|mobileImage|promotion|category|product)\./;

/** API maxfiy maydon o'rniga shuni yozadi */
export const REDACTED = '[yashirilgan]';

/** «address.uz» → «Manzil › UZ» */
export function fieldLabel(path: string): string {
  return path
    .split('.')
    .map((part) => FIELD_LABELS[part] ?? part)
    .join(' › ');
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
/**
 * Katta matnlar (to'lov matni, sahifa va shablon matni) jurnalga o'zi emas, qisqa belgisi bilan yoziladi:
 * `#` + sha1 ning 8 belgisi (API `marker`; sahifa va shablonda — «matn #…»); ro'yxatlar — «3 ta #…». Belgi
 * foydalanuvchiga ma'nosiz, eski va yangi qiymatlar esa turli kalit tartibida hisoblanadi (bir xil matn ham boshqa
 * belgi oladi) — shuning uchun ko'rsatilmaydi.
 */
const TEXT_MARK = /^(?:matn )?#[0-9a-f]{8}$/;
/** API telefonni `+998XXXXXXXXX` ko'rinishida saqlaydi — sozlamalardagidek bo'lib ko'rsatiladi */
const UZ_PHONE = /^\+998(\d{2})(\d{3})(\d{2})(\d{2})$/;
const COUNT_MARK = /^(\d+) ta #[0-9a-f]{8}$/;
const TEXT_OLD = 'avvalgi matn';
const TEXT_NEW = 'yangi matn';

/** Jurnal qiymati ko'rinishi */
export function formatValue(path: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (value === REDACTED) return 'yashirilgan';
  if (typeof value === 'boolean') return value ? 'ha' : 'yoʻq';
  if (typeof value === 'number') return formatCount(value);
  if (typeof value === 'string') {
    const key = path.split('.')[0] ?? path;
    const label = VALUE_LABELS[key]?.[value];
    if (label) return label;
    const phone = UZ_PHONE.exec(value);
    if (phone) return `+998 ${phone[1]} ${phone[2]} ${phone[3]} ${phone[4]}`;
    if (TEXT_MARK.test(value)) return 'matn';
    const count = COUNT_MARK.exec(value);
    if (count) return `${formatCount(Number(count[1]))} ta`;
    if (ISO_DATE.test(value) && !Number.isNaN(Date.parse(value))) return fullTime(value);
    return value;
  }
  // Tartib (id lar), mahsulotlar ro'yxati: «3, 1, 2»
  if (Array.isArray(value) && value.every((item) => typeof item !== 'object' || item === null)) {
    return value.map((item) => formatValue(path, item)).join(', ') || '—';
  }
  const text = JSON.stringify(value);
  return text.length > 400 ? `${text.slice(0, 400)}…` : text;
}

const isTextMark = (value: unknown) => typeof value === 'string' && TEXT_MARK.test(value);

const isChange = (value: AuditChange): value is { old: unknown; new: unknown } =>
  value !== null && typeof value === 'object' && !Array.isArray(value) && 'old' in value && 'new' in value;

export interface ChangeRow {
  field: string;
  label: string;
  old: string;
  new: string;
}

export interface InfoRow {
  field: string;
  label: string;
  value: string;
}

/** Yozuvdagi o'zgarishlar: eski → yangi qatorlar va qo'shimcha ma'lumot (sabab, soni…) */
export function splitChanges(changes: AuditItem['changes']): { changes: ChangeRow[]; info: InfoRow[] } {
  const result: { changes: ChangeRow[]; info: InfoRow[] } = { changes: [], info: [] };
  if (!changes || typeof changes !== 'object') return result;
  for (const [field, value] of Object.entries(changes)) {
    if (RELATION_NOISE.test(field)) continue;
    if (isChange(value)) {
      result.changes.push({
        field,
        label: fieldLabel(field),
        old: isTextMark(value.old) ? TEXT_OLD : formatValue(field, value.old),
        new: isTextMark(value.new) ? TEXT_NEW : formatValue(field, value.new),
      });
    } else {
      result.info.push({ field, label: fieldLabel(field), value: formatValue(field, value) });
    }
  }
  return result;
}

const SECRET = 'yashirilgan';
const short = (text: string) => (text.length > 60 ? `${text.slice(0, 59)}…` : text);

/**
 * Qator «Tafsilot» matni — kengaytirilgan qism bilan bir xil o'zbekcha nomlar («Telefon: … → …», «Rol: Menejer →
 * Administrator»). O'zgarish bo'lmasa (yaratildi, kirish urinishi, tizim harakati) — qo'shimcha ma'lumot ham shu
 * nomlar bilan («Holat: Qoralama»); hech narsa bo'lmasa — API'ning `summary` si.
 */
export function rowSummary(item: AuditItem): string {
  const { changes, info } = splitChanges(item.changes);
  if (!changes.length) return info.map((row) => `${row.label}: ${short(row.value)}`).join('; ') || item.summary || '—';
  const parts = changes.slice(0, 3).map((row) => {
    const text = row.old === TEXT_OLD || row.new === TEXT_NEW;
    if (text || row.old === SECRET || row.new === SECRET) {
      const replaced = text ? 'oʻzgartirildi' : 'almashtirildi';
      return `${row.label}: ${row.new === '—' ? 'oʻchirildi' : row.old === '—' ? 'kiritildi' : replaced}`;
    }
    return `${row.label}: ${short(row.old)} → ${short(row.new)}`;
  });
  if (changes.length > 3) parts.push(`yana ${changes.length - 3} ta`);
  return parts.join('; ');
}

/** Brauzer satridan qisqa nom: «Chrome, macOS», «Safari, iPhone» */
export function deviceLabel(userAgent: string | null | undefined): string | null {
  if (!userAgent) return null;
  const ua = userAgent;
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\//.test(ua)
      ? 'Opera'
      : /YaBrowser\//.test(ua)
        ? 'Yandex Browser'
        : /Firefox\//.test(ua)
          ? 'Firefox'
          : /Chrome\/|CriOS\//.test(ua)
            ? 'Chrome'
            : /Safari\//.test(ua)
              ? 'Safari'
              : null;
  const os = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua)
      ? 'iPad'
      : /Android/.test(ua)
        ? 'Android'
        : /Mac OS X|Macintosh/.test(ua)
          ? 'macOS'
          : /Windows/.test(ua)
            ? 'Windows'
            : /Linux/.test(ua)
              ? 'Linux'
              : null;
  const parts = [browser, os].filter(Boolean);
  return parts.length ? parts.join(', ') : ua.slice(0, 80);
}

/** Kim ustunidagi belgi: admin — ismining bosh harfi, tizim — «T», kirmagan — «?» */
export function actorAvatar(actor: { type: AuditActorType; name: string }): string {
  if (actor.type === 'SYSTEM') return 'T';
  if (actor.type === 'GUEST') return '?';
  return (actor.name.trim()[0] ?? '?').toUpperCase();
}

/** Obyekt: «Paxta futbolka · #12». Raqam bo'lmagan id (sozlama bo'limi `meta`) ko'rsatilmaydi */
export function entityText(item: AuditItem): string {
  const label = item.entity.label?.trim();
  const id = item.entity.id && /^\d+$/.test(item.entity.id) ? `#${item.entity.id}` : '';
  if (label && id && !label.includes(id)) return `${label} · ${id}`;
  return label || id || '—';
}
