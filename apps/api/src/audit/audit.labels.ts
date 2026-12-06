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
  'auth.password_changed': "Parolini o'zgartirdi",
  'auth.password_reset_requested': "Parol tiklash kodi so'raldi",
  'auth.password_reset': 'Parolni Telegram kodi bilan tikladi',
  'admin.create': "Admin qo'shildi",
  'admin.update': "Admin ma'lumotlari o'zgardi",
  'admin.password_set': 'Adminga yangi parol berildi',
  'admin.delete': "Admin o'chirildi",
  'product.create': "Mahsulot qo'shildi",
  'product.update': "Mahsulot o'zgardi",
  'product.duplicate': 'Mahsulotdan nusxa olindi',
  'product.delete': "Mahsulot o'chirildi",
  'category.create': "Kategoriya qo'shildi",
  'category.update': "Kategoriya o'zgardi",
  'category.reorder': "Kategoriyalar tartibi o'zgardi",
  'category.delete': "Kategoriya o'chirildi",
  'promotion.create': 'Aksiya yaratildi',
  'promotion.update': "Aksiya o'zgardi",
  'promotion.disable': "Aksiya o'chirildi («Saytda» o'chiq)",
  'promotion.enable': 'Aksiya qayta yoqildi',
  'promotion.delete': "Aksiya o'chirib tashlandi",
  'promotion.activate': "Aksiya o'z vaqtida boshlandi",
  'promotion.end': 'Aksiya muddati tugadi',
  'order.create': 'Buyurtma qabul qilindi',
  'order.status': "Buyurtma holati o'zgardi",
  'order.update': "Buyurtma ma'lumotlari o'zgardi",
  'setting.telegram': "Telegram sozlamalari o'zgardi",
  'setting.update': "Sozlamalar o'zgardi",
  'banner.create': "Banner qo'shildi",
  'banner.update': "Banner o'zgardi",
  'banner.delete': "Banner o'chirildi",
  'banner.reorder': "Bannerlar tartibi o'zgardi",
  'home.update': "Bosh sahifa bloklari o'zgardi",
  'page.create': "Sahifa qo'shildi",
  'page.update': "Sahifa o'zgardi",
  'page.delete': "Sahifa o'chirildi",
  'template.create': "Muharrir shabloni qo'shildi",
  'template.update': "Muharrir shabloni o'zgardi",
  'template.delete': "Muharrir shabloni o'chirildi",
  'adLink.create': 'Reklama havolasi yaratildi',
  'adLink.delete': "Reklama havolasi o'chirildi",
  'system.seed': "Sinov ma'lumotlari yozildi",
};

/** Tafsilotda maydon nomlari o'zbekcha (topilmasa — maydon nomining o'zi) */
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
  deliveryTermsUz: "To'lov va yetkazish (uz)",
  deliveryTermsRu: "To'lov va yetkazish (ru)",
  seoTitleUz: 'SEO sarlavha (uz)',
  seoTitleRu: 'SEO sarlavha (ru)',
  seoDescriptionUz: 'SEO tavsif (uz)',
  seoDescriptionRu: 'SEO tavsif (ru)',
  attributes: 'Xususiyatlar',
  images: 'Rasmlar',
  source: 'Manba',
  parentId: 'Ota kategoriya',
  iconId: 'Ikonka',
  isVisible: 'Saytda',
  showOnHome: 'Bosh sahifada',
  order: 'Tartib',
  movedProducts: "Ko'chirilgan mahsulotlar",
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
};

export const actionLabel = (action: string) => AUDIT_ACTIONS[action] ?? action;
export const sectionLabel = (section: string | null) =>
  section ? (AUDIT_SECTIONS[section as AuditSection] ?? section) : '—';

const fieldLabel = (path: string) => path.split('.').map((part) => AUDIT_FIELDS[part] ?? part).join(' › ');

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'ha' : "yo'q";
  if (typeof value === 'number') return value.toLocaleString('ru-RU').replace(/ /g, ' ');
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

/**
 * Jadvaldagi «Tafsilot» ustuni: «Narx: 239 000 → 189 000; Rol: MANAGER → ADMIN».
 * `{ old, new }` bo'lmagan qiymatlar (masalan, sabab) shunchaki «Sabab: Noto'g'ri parol».
 */
export function summarizeChanges(changes: unknown): string {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) return '';
  return Object.entries(changes as Record<string, unknown>)
    .map(([key, value]) => {
      if (value && typeof value === 'object' && 'old' in value && 'new' in value) {
        const change = value as { old: unknown; new: unknown };
        return `${fieldLabel(key)}: ${formatValue(change.old)} → ${formatValue(change.new)}`;
      }
      return `${fieldLabel(key)}: ${formatValue(value)}`;
    })
    .join('; ');
}
