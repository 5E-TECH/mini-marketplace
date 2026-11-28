/** Bazadagi CHECK bilan bir xil qoida: kichik lotin harflari, raqamlar, bitta tire. */
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const SLUG_MAX_LENGTH = 200;

const CYRILLIC: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z', и: 'i', й: 'y',
  к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f',
  х: 'x', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  ў: 'o', қ: 'q', ғ: 'g', ҳ: 'h',
};

/**
 * Nomdan havola uchun slug: «Paxta futbolka, oʻlcham 42» → `paxta-futbolka-olcham-42`.
 * Oʻ/gʻ apostroflari tashlanadi, kirill harflari lotinga o'giriladi.
 * Hech narsa qolmasa bo'sh satr qaytadi — chaqiruvchi o'zi qaror qiladi.
 */
export function slugify(text: string, maxLength = SLUG_MAX_LENGTH): string {
  const latin = text
    .toLowerCase()
    .replace(/[ʻʼ‘’'`´]/g, '')
    .replace(/[а-яёўқғҳ]/g, (char) => CYRILLIC[char] ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (latin.length <= maxLength) return latin;
  // Uzun nom so'z chegarasida kesiladi
  const cut = latin.slice(0, maxLength + 1);
  const lastDash = cut.lastIndexOf('-');
  return (lastDash > 0 ? cut.slice(0, lastDash) : latin.slice(0, maxLength)).replace(/-+$/g, '');
}
