import { formatTashkent } from '../common/time.js';
import { REDACTED } from './diff.js';

/**
 * Jurnal bo'limlari va harakatlar nomlari (admin panel va Excel uchun).
 * Yangi bo'lim yoki harakat qo'shgan karta shu ro'yxatni to'ldiradi.
 */
export const AUDIT_SECTIONS = {
  order: 'Buyurtmalar',
  product: 'Mahsulotlar',
  category: 'Kategoriyalar',
  promotion: 'Aksiyalar',
  banner: 'Bannerlar',
  page: 'Sahifalar',
  template: 'Shablonlar',
  adLink: 'Reklama havolalari',
  setting: 'Sozlamalar',
  admin: 'Adminlar',
  auth: 'Kirish',
  system: 'Tizim',
} as const;

export type AuditSection = keyof typeof AUDIT_SECTIONS;

export const AUDIT_ACTIONS: Record<string, string> = {
  'auth.login': 'Tizimga kirdi',
  'auth.login_failed': 'Kirish urinishi muvaffaqiyatsiz',
  'auth.logout': 'Tizimdan chiqdi',
  'auth.logout_all': 'Barcha qurilmalardan chiqdi',
  'auth.password_changed': 'Parolini oʻzgartirdi',
  'auth.password_reset_requested': 'Parol tiklash kodi soʻraldi',
  'auth.password_reset': 'Parolni Telegram kodi bilan tikladi',
  'admin.create': 'Admin qoʻshildi',
  'admin.update': 'Admin maʼlumotlari oʻzgardi',
  'admin.password_set': 'Adminga yangi parol berildi',
  'admin.delete': 'Admin oʻchirildi',
  'product.create': 'Mahsulot qoʻshildi',
  'product.update': 'Mahsulot oʻzgardi',
  'product.duplicate': 'Mahsulotdan nusxa olindi',
  'product.delete': 'Mahsulot oʻchirildi',
  'category.create': 'Kategoriya qoʻshildi',
  'category.update': 'Kategoriya oʻzgardi',
  'category.reorder': 'Kategoriyalar tartibi oʻzgardi',
  'category.delete': 'Kategoriya oʻchirildi',
  'promotion.create': 'Aksiya yaratildi',
  'promotion.update': 'Aksiya oʻzgardi',
  'promotion.disable': 'Aksiya oʻchirildi («Saytda» oʻchiq)',
  'promotion.enable': 'Aksiya qayta yoqildi',
  'promotion.delete': 'Aksiya oʻchirib tashlandi',
  'promotion.activate': 'Aksiya oʻz vaqtida boshlandi',
  'promotion.end': 'Aksiya muddati tugadi',
  'order.create': 'Buyurtma qabul qilindi',
  'order.status': 'Buyurtma holati oʻzgardi',
  'order.update': 'Buyurtma maʼlumotlari oʻzgardi',
  'setting.telegram': 'Telegram sozlamalari oʻzgardi',
  'setting.update': 'Sozlamalar oʻzgardi',
  'banner.create': 'Banner qoʻshildi',
  'banner.update': 'Banner oʻzgardi',
  'banner.delete': 'Banner oʻchirildi',
  'banner.reorder': 'Bannerlar tartibi oʻzgardi',
  'home.update': 'Bosh sahifa bloklari oʻzgardi',
  'page.create': 'Sahifa qoʻshildi',
  'page.update': 'Sahifa oʻzgardi',
  'page.delete': 'Sahifa oʻchirildi',
  'template.create': 'Muharrir shabloni qoʻshildi',
  'template.update': 'Muharrir shabloni oʻzgardi',
  'template.delete': 'Muharrir shabloni oʻchirildi',
  'adLink.create': 'Reklama havolasi yaratildi',
  'adLink.delete': 'Reklama havolasi oʻchirildi',
  'system.seed': 'Sinov maʼlumotlari yozildi',
};

/**
 * Tafsilotda maydon nomlari o'zbekcha (topilmasa — maydon nomining o'zi). Admin paneldagi jurnal ham xuddi shu
 * ro'yxat bilan (apps/admin/src/sections/settings/audit-format.ts) — Excel va ekran harfma-harf bir xil yozadi
 * («ʻ» bilan; adminning `settings-helpers.spec.ts` ikkala ro'yxatni solishtiradi).
 */
export const AUDIT_FIELDS: Record<string, string> = {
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
  telegram: 'Telegram',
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

/**
 * Qiymat nomlari (maydonning yuqori darajasi bo'yicha): «Holat: Qoralama → Nashr etilgan». Buyurtma tarixi
 * (`orders.service` → `history[].summary`) ham shu matn bilan — admin paneli uni o'zgartirmasdan ko'rsatadi.
 */
export const AUDIT_VALUES: Record<string, Record<string, string>> = {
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
  // Buyurtma panelidagidek (admin orders/format.ts `deliveryLabel`): buyurtma tarixi ham shu matn bilan
  deliveryMethod: { PICKUP: 'Oʻzi olib ketadi', COURIER: 'Kuryer orqali' },
  type: { PERCENT: 'Foiz', AMOUNT: 'Qatʼiy summa', FIXED_PRICE: 'Yangi narx' },
  scope: { PRODUCTS: 'Tanlangan mahsulotlar', CATEGORIES: 'Kategoriyalar', ALL: 'Butun doʻkon' },
  source: { CART: 'Savat', ONE_CLICK: 'Bir klikda', ORDER_PAGE: 'Buyurtma sahifasi' },
  targetType: { PROMOTION: 'Aksiya', CATEGORY: 'Kategoriya', PRODUCT: 'Mahsulot', URL: 'Boshqa havola' },
};

export const actionLabel = (action: string) => AUDIT_ACTIONS[action] ?? action;
export const sectionLabel = (section: string | null) =>
  section ? (AUDIT_SECTIONS[section as AuditSection] ?? section) : '—';

const fieldLabel = (path: string) => path.split('.').map((part) => AUDIT_FIELDS[part] ?? part).join(' › ');

/**
 * Bannerning bog'langan yozuvlari (rasm, aksiya…) — eski yozuvlarda butunligicha bor («desktopImage › storageKey»).
 * Ular `…Id` maydonida ham bor — tafsilotga chiqmaydi.
 */
const RELATION_NOISE = /^(?:desktopImage|mobileImage|promotion|category|product)\./;
/** Katta matn o'rniga belgi (sha1 ning 8 belgisi; sahifa, shablon, mahsulot tavsifida — «matn #…») — o'zi ma'nosiz */
const TEXT_MARK = /^(?:matn )?#[0-9a-f]{8}$/;
/** Ro'yxat belgisi: «3 ta #…» → «3 ta» */
const COUNT_MARK = /^(\d+) ta #[0-9a-f]{8}$/;
const UZ_PHONE = /^\+998(\d{2})(\d{3})(\d{2})(\d{2})$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

const formatNumber = (value: number) => value.toLocaleString('ru-RU').replace(/\s/g, ' ');

function formatValue(path: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (value === REDACTED) return 'yashirilgan';
  if (typeof value === 'boolean') return value ? 'ha' : 'yoʻq';
  if (typeof value === 'number') return formatNumber(value);
  if (typeof value === 'string') {
    const label = AUDIT_VALUES[path.split('.')[0] ?? path]?.[value];
    if (label) return label;
    const phone = UZ_PHONE.exec(value);
    if (phone) return `+998 ${phone[1]} ${phone[2]} ${phone[3]} ${phone[4]}`;
    if (TEXT_MARK.test(value)) return 'matn';
    const count = COUNT_MARK.exec(value);
    if (count) return `${formatNumber(Number(count[1]))} ta`;
    if (ISO_DATE.test(value) && !Number.isNaN(Date.parse(value))) return formatTashkent(new Date(value));
    return value;
  }
  // Tartib (id lar), mahsulotlar ro'yxati: «3, 1, 2»
  if (Array.isArray(value) && value.every((item) => item === null || typeof item !== 'object')) {
    return value.map((item) => formatValue(path, item)).join(', ') || '—';
  }
  return JSON.stringify(value);
}

const isHidden = (value: unknown) => value === REDACTED || (typeof value === 'string' && TEXT_MARK.test(value));

/** Matn yoki maxfiy qiymat o'zgarishi — qiymatsiz: «kiritildi», «o'chirildi», «o'zgartirildi» / «almashtirildi» */
function hiddenChange(change: { old: unknown; new: unknown }): string {
  if (change.new === null || change.new === undefined || change.new === '') return 'oʻchirildi';
  if (change.old === null || change.old === undefined || change.old === '') return 'kiritildi';
  return change.old === REDACTED || change.new === REDACTED ? 'almashtirildi' : 'oʻzgartirildi';
}

/**
 * Jadvaldagi «Tafsilot» ustuni (jurnal ro'yxati, Excel, buyurtma tarixi): «Narx: 239 000 → 189 000; Rol: Menejer →
 * Administrator». `{ old, new }` bo'lmagan qiymatlar (masalan, sabab) shunchaki «Sabab: Noto'g'ri parol».
 * Maydon va qiymat nomlari o'zbekcha, katta matn va maxfiy qiymat — qiymatsiz («Matn (uz): o'zgartirildi»).
 */
export function summarizeChanges(changes: unknown): string {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) return '';
  return Object.entries(changes as Record<string, unknown>)
    .filter(([key]) => !RELATION_NOISE.test(key))
    .map(([key, value]) => {
      if (value && typeof value === 'object' && 'old' in value && 'new' in value) {
        const change = value as { old: unknown; new: unknown };
        if (isHidden(change.old) || isHidden(change.new)) return `${fieldLabel(key)}: ${hiddenChange(change)}`;
        return `${fieldLabel(key)}: ${formatValue(key, change.old)} → ${formatValue(key, change.new)}`;
      }
      return `${fieldLabel(key)}: ${formatValue(key, value)}`;
    })
    .join('; ');
}
