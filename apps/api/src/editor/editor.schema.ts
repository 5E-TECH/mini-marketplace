/**
 * Muharrir (TipTap) hujjati sxemasi — server, admin panel (ADM-06) va sayt (FE-12) uchun umumiy shartnoma.
 * To'liq tavsif: docs/editor.md. Bu ro'yxatda yo'q tugun, belgi yoki atribut saqlanmaydi.
 */

export interface EditorMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface EditorNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: EditorNode[];
  text?: string;
  marks?: EditorMark[];
}

export interface EditorDoc extends EditorNode {
  type: 'doc';
  content: EditorNode[];
}

export const EDITOR_LIMITS = {
  /** Ichma-ich joylashuv (ro'yxat ichida jadval ichida eslatma…) — bundan chuqur hujjat rad etiladi */
  maxDepth: 40,
  /** Bitta maydondagi elementlar soni (100 000 belgilik matn ~ 5 000 element) */
  maxNodes: 50_000,
  /** HTML ko'rinishida yuborilgan matn uzunligi */
  maxHtmlLength: 1_000_000,
  /** Galereyada 2–4 rasm (TZ 6.1); ko'pi bo'lsa — bir nechta galereyaga bo'linadi */
  galleryMax: 4,
  maxColspan: 50,
  maxRowspan: 200,
  maxTextAttr: 500,
  maxButtonText: 80,
} as const;

/** Matn ichidagi (inline) tugunlar; qolganlari — blok */
export const INLINE_NODES = new Set(['text', 'hardBreak']);

/** Ichidagi matn bilan birga butunlay o'chiriladigan turlar (xavfli yoki ma'nosiz) */
export const DANGEROUS_NODES = new Set([
  'script',
  'style',
  'iframe',
  'frame',
  'object',
  'embed',
  'html',
  'rawHtml',
  'raw',
  'noscript',
  'template',
  'svg',
  'math',
  'form',
  'input',
  'textarea',
  'select',
  'link',
  'meta',
  'base',
]);

export const TEXT_ALIGNS = ['left', 'center', 'right', 'justify'] as const;
export const IMAGE_ALIGNS = ['left', 'center', 'right'] as const;
export const CALLOUT_VARIANTS = ['info', 'success', 'warning', 'danger'] as const;
export const BUTTON_KINDS = ['telegram', 'phone', 'whatsapp', 'link'] as const;
export type ButtonKind = (typeof BUTTON_KINDS)[number];
export const ORDERED_LIST_TYPES = ['1', 'a', 'A', 'i', 'I'] as const;
export const LINK_RELS = new Set(['noopener', 'noreferrer', 'nofollow', 'ugc', 'sponsored']);

export const BUTTON_DEFAULT_TEXT: Record<ButtonKind, string> = {
  telegram: 'Telegramda yozish',
  phone: 'Qoʻngʻiroq qilish',
  whatsapp: 'WhatsApp',
  link: 'Batafsil',
};

/** Tozalashda nima olib tashlangani — admin panelda ogohlantirish uchun */
export const REMOVED_MESSAGES = {
  SCRIPT: 'Xavfli kod (skript, hodisa atributlari) olib tashlandi',
  UNKNOWN_NODE: 'Muharrirda yoʻq blok olib tashlandi (matni saqlandi)',
  EMBED: 'Ruxsat etilmagan video yoki iframe olib tashlandi — faqat YouTube, Instagram Reels va yuklangan video',
  EXTERNAL_IMAGE: 'Tashqi saytdagi rasm olib tashlandi — rasmni muharrirga yuklang',
  EXTERNAL_VIDEO: 'Video fayl yuklanmagan (tashqi manzil) — olib tashlandi',
  UNSAFE_LINK: 'Xavfli yoki notoʻgʻri havola olib tashlandi (matni saqlandi)',
  BUTTON: 'Tugma havolasi notoʻgʻri — tugma olib tashlandi',
  FORMAT: 'Ortiqcha formatlash (shrift, oʻlcham, Word/Google Docs uslublari) olib tashlandi',
  STRUCTURE: 'Buzilgan tuzilma tuzatildi (jadval, roʻyxat, galereya)',
} as const;
export type RemovedCode = keyof typeof REMOVED_MESSAGES;

export interface RemovedItem {
  code: RemovedCode;
  message: string;
  count: number;
}

/** Hujjatni umuman qabul qilib bo'lmaydi (juda chuqur, juda katta, hujjat emas) — 400 */
export class EditorContentError extends Error {}

/** Topilgan muammolar hisobi */
export class RemovedLog {
  private readonly counts = new Map<RemovedCode, number>();

  add(code: RemovedCode, count = 1) {
    this.counts.set(code, (this.counts.get(code) ?? 0) + count);
  }

  merge(other: RemovedLog) {
    for (const [code, count] of other.counts) this.add(code, count);
  }

  list(): RemovedItem[] {
    return [...this.counts.entries()].map(([code, count]) => ({ code, message: REMOVED_MESSAGES[code], count }));
  }
}
