import { CATEGORY_SLUG_MAX, SLUG_PATTERN } from '@/api/categories';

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
 * Nomdan havola — API'dagi `slugify` (apps/api/src/common/slug.ts) bilan bir xil: «Koʻylaklar» → `koylaklar`,
 * «Платья» → `platya`. Oʻ/gʻ apostroflari tashlanadi, uzun nom so'z chegarasida kesiladi.
 */
export function slugify(text: string, maxLength = CATEGORY_SLUG_MAX): string {
  const latin = text
    .toLowerCase()
    .replace(/[ʻʼ‘’'`´]/g, '')
    .replace(/[а-яёўқғҳ]/g, (char) => CYRILLIC[char] ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (latin.length <= maxLength) return latin;
  const cut = latin.slice(0, maxLength + 1);
  const lastDash = cut.lastIndexOf('-');
  return (lastDash > 0 ? cut.slice(0, lastDash) : latin.slice(0, maxLength)).replace(/-+$/g, '');
}

/**
 * Havola maydonida yozilayotgan matn: kichik harf, bo'shliq → tire. To'liq tekshiruv — `slugProblem`
 * (yozib bo'lguncha «a-» kabi oraliq holat ham bo'ladi).
 */
export function normalizeSlugInput(value: string): string {
  return value.toLowerCase().replace(/\s+/g, '-');
}

/** Havola qoidasi buzilgan bo'lsa — xabar (API bilan bir xil qoida) */
export function slugProblem(slug: string): string | null {
  if (!slug) return 'Havolani kiriting';
  if (slug.length > CATEGORY_SLUG_MAX) return `Koʻpi bilan ${CATEGORY_SLUG_MAX} belgi`;
  if (!SLUG_PATTERN.test(slug)) return 'Faqat kichik lotin harflari, raqamlar va tire (boshi va oxirida emas)';
  return null;
}
