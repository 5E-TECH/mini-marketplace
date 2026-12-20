/** Kirill → lotin: avval ko'p harfli, keyin bittalik (bazadagi `search_key()` bilan bir xil tartib) */
const CYRILLIC_MULTI: Record<string, string> = { ё: 'yo', ж: 'j', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ю: 'yu', я: 'ya' };
const CYRILLIC_SINGLE: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o',
  п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ы: 'i', э: 'e', ў: 'o', қ: 'q', ғ: 'g', ҳ: 'h',
};

/**
 * Qidiruv kaliti — bazadagi `search_key()` funksiyasi va `products.search_text` bilan aynan bir xil:
 * kichik harf, kirill → lotin, apostroflar (ʻ ʼ ‘ ’ ` ´ ') tashlanadi, qolgan belgilar — bo'sh joy.
 *
 * @example searchKey('Футболка') // 'futbolka'
 * @example searchKey('Oʻzbek NF-1042') // 'ozbek nf 1042'
 */
export function searchKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/[ёжцчшщюя]/g, (char) => CYRILLIC_MULTI[char])
    .replace(/[абвгдезийклмнопрстуфхыэўқғҳ]/g, (char) => CYRILLIC_SINGLE[char])
    .replace(/[ъьʻʼ‘’`´']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Qidiruv so'rovi → so'zlar (har biri topilishi kerak, tartibi muhim emas). Juda uzun so'rov qisqartiriladi */
export function searchTokens(query: string, limit = 8): string[] {
  return [...new Set(searchKey(query.slice(0, 200)).split(' ').filter(Boolean))].slice(0, limit);
}

/**
 * Kategoriya qidiruvda tanilaydigan so'zlar: nomi (uz, ru) va qidiruv so'zlari (sinonimlar).
 * So'rovdagi so'z shulardan birining boshi bo'lsa — kategoriya mos (`kiy` → «Kiyim», `dux` → «духи»).
 */
export function categoryWords(category: { nameUz: string; nameRu: string | null; searchKeywords: string | null }): string[] {
  return searchKey(`${category.nameUz} ${category.nameRu ?? ''} ${category.searchKeywords ?? ''}`).split(' ');
}

/**
 * LIKE uchun: `%`, `_` va `\` oddiy belgi sifatida qidiriladi.
 * Prisma `contains` ularni o'zi qochirmaydi — aks holda «%» hamma qatorni topadi.
 */
export const escapeLike = (value: string) => value.replace(/[\\%_]/g, (char) => `\\${char}`);
