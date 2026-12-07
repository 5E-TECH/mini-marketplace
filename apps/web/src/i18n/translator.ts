import type { uz } from './messages/uz';

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
type DeepPartial<T> = { [K in keyof T]?: T[K] extends string ? string : DeepPartial<T[K]> };
type Leaves<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];

/** To'liq lug'at (o'zbekcha tuzilishi bo'yicha). */
export type Messages = Widen<typeof uz>;
/** Ikkinchi til lug'ati: istalgan kalit tushib qolishi mumkin. */
export type PartialMessages = DeepPartial<Messages>;
/** `'common.cart'` kabi nuqtali kalitlar — noto'g'ri kalit TypeScript xatosi beradi. */
export type MessageKey = Leaves<Messages>;
export type TranslateParams = Record<string, string | number>;
export type Translate = (key: MessageKey, params?: TranslateParams) => string;

type Tree = { [key: string]: string | Tree };

/**
 * `base` ustiga `override` ni qo'yadi. `override` da yo'q yoki bo'sh satr bo'lgan kalitlarda
 * `base` (o'zbekcha) qiymati qoladi.
 */
export function mergeMessages(base: Messages, override: PartialMessages | undefined): Messages {
  const merge = (a: Tree, b: Tree | undefined): Tree => {
    const out: Tree = {};
    for (const [key, value] of Object.entries(a)) {
      const next = b?.[key];
      if (typeof value === 'string') out[key] = typeof next === 'string' && next.trim() !== '' ? next : value;
      else out[key] = merge(value, typeof next === 'object' ? next : undefined);
    }
    return out;
  };
  return merge(base as unknown as Tree, override as unknown as Tree | undefined) as unknown as Messages;
}

function lookup(messages: Messages, key: string): string | undefined {
  let node: unknown = messages;
  for (const part of key.split('.')) {
    if (node === null || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string' ? node : undefined;
}

export function interpolate(template: string, params?: TranslateParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
}

/**
 * Tarjima funksiyasi. Kalit topilmasa foydalanuvchiga kalit nomi emas, bo'sh satr ko'rsatiladi
 * (lug'atlar birlashtirilgani uchun bu faqat o'zbekchada ham yo'q kalitda bo'ladi).
 */
export function createTranslator(messages: Messages): Translate {
  return (key, params) => {
    const template = lookup(messages, key);
    if (template === undefined) {
      if (process.env.NODE_ENV !== 'production') console.warn(`[i18n] Tarjima topilmadi: ${key}`);
      return '';
    }
    return interpolate(template, params);
  };
}
