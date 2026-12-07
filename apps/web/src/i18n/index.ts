import type { Locale } from './config';
import { ru } from './messages/ru';
import { uz } from './messages/uz';
import { createTranslator, mergeMessages, type Messages, type Translate } from './translator';

export * from './config';
export type { MessageKey, Messages, Translate } from './translator';

const cache = new Map<Locale, Messages>();

/** Til lug'ati: ruschada yetishmagan kalitlar o'zbekcha bilan to'ldirilgan. */
export function getMessages(locale: Locale): Messages {
  let messages = cache.get(locale);
  if (!messages) {
    messages = locale === 'uz' ? mergeMessages(uz, undefined) : mergeMessages(uz, ru);
    cache.set(locale, messages);
  }
  return messages;
}

/** Server komponentlari uchun tarjima funksiyasi. */
export function getT(locale: Locale): Translate {
  return createTranslator(getMessages(locale));
}
