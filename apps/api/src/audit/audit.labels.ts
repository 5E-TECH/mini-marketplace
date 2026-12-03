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
