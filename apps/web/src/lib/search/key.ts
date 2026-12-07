/**
 * Qidiruv kaliti — API dagi `searchKey()` (apps/api/src/common/search.ts) va bazadagi `search_key()` bilan bir xil
 * qoida (docs/search.md): kichik harf, kirill → lotin, apostroflar tashlanadi, qolgan belgilar — bo'sh joy.
 * Saytda faqat mos qismni ajratib ko'rsatish (highlight) uchun kerak: qidiruvning o'zi API'da.
 */

/** Kirill → lotin: ko'p harfli (API dagi tartib bilan bir xil) */
const CYRILLIC_MULTI: Record<string, string> = {
  ё: 'yo',
  ж: 'j',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sh',
  ю: 'yu',
  я: 'ya',
};
const CYRILLIC_SINGLE: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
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
  ы: 'i',
  э: 'e',
  ў: 'o',
  қ: 'q',
  ғ: 'g',
  ҳ: 'h',
};
/** Tashlanadigan belgilar (bo'sh joy ham qo'yilmaydi): apostroflar, ъ, ь */
const DROPPED = /[ъьʻʼ‘’`´']/;
const LATIN = /[a-z0-9]/;

/** API so'rovi va javobidagi `query` — shu ko'rinishda (takliflarda eski javobni ajratish uchun) */
export const SUGGEST_QUERY_MAX = 200;

/**
 * Matnni 200 belgigacha qisqartiradi, emoji kabi juft belgini (surrogat juftlik) o'rtasidan bo'lmaydi: yarim belgi
 * serverda «�» bo'lib chiqadi va gidratatsiyani buzadi, API ga esa boshqa matn bo'lib boradi.
 */
export function clipQuery(value: string): string {
  return value.slice(0, SUGGEST_QUERY_MAX).replace(/[\uD800-\uDBFF]$/, '');
}

/**
 * Takliflar so'rovidagi matn: API `q.trim().slice(0, 200)` qiladi — javobdagi `query` shu bilan solishtiriladi.
 * Natija API o'zgartirmaydigan ko'rinishda (oxirida bo'sh joy yoki yarim belgi qolmaydi) — javob tashlanib ketmaydi.
 */
export function suggestQuery(value: string): string {
  return clipQuery(value.trim()).trim();
}

/** API qoidasi: kalitda 2 harfdan kam (1 harf) — mahsulotlar qidirilmaydi, takliflarda faqat so'rov va kategoriya */
export function isShortQuery(query: string): boolean {
  return searchTokens(query).join('').length < 2;
}

/**
 * Matnning kaliti va kalitdagi har bir belgining asl matndagi o'rni (`source[i]` — `key[i]` qaysi belgidan chiqqan).
 * Kalit API `searchKey()` bilan aynan bir xil.
 */
export function keyWithSource(text: string): { key: string; source: number[] } {
  let key = '';
  const source: number[] = [];
  let space = false;
  for (let index = 0; index < text.length; index++) {
    for (const char of text[index]!.toLowerCase()) {
      if (DROPPED.test(char)) continue;
      const out = CYRILLIC_MULTI[char] ?? CYRILLIC_SINGLE[char] ?? (LATIN.test(char) ? char : null);
      if (out === null) {
        space = true;
        continue;
      }
      if (space && key) {
        key += ' ';
        source.push(index);
      }
      space = false;
      for (const part of out) {
        key += part;
        source.push(index);
      }
    }
  }
  return { key, source };
}

/** `searchKey('Футболка')` → `'futbolka'`, `searchKey('NF-1042')` → `'nf 1042'` */
export function searchKey(text: string): string {
  return keyWithSource(text).key;
}

/** So'rov → so'zlar (API `searchTokens`: 200 belgigacha, takrorsiz, 8 tagacha) */
export function searchTokens(query: string, limit = 8): string[] {
  return [...new Set(searchKey(query.slice(0, SUGGEST_QUERY_MAX)).split(' ').filter(Boolean))].slice(0, limit);
}

export type Range = readonly [start: number, end: number];

/** So'z kalitda qayerda: avval so'z boshida, bo'lmasa istalgan joyda (API ham so'z ichidan topadi) */
function findToken(key: string, token: string): number {
  let from = 0;
  for (;;) {
    const index = key.indexOf(token, from);
    if (index === -1) break;
    if (index === 0 || key[index - 1] === ' ') return index;
    from = index + 1;
  }
  return key.indexOf(token);
}

/**
 * Matndagi so'rovga mos qismlar (asl matn bo'yicha `[boshi, oxiri)`): har bir so'z uchun bitta — so'z boshidagisi
 * afzal. Lotin/kirill va apostrof farq qilmaydi («футб» → «Futbolka» dagi «Futb»), artikul tiresiz ham
 * («nf1042» → «NF-1042»). Ustma-ust tushganlar birlashtiriladi.
 */
export function highlightRanges(text: string, query: string): Range[] {
  const tokens = searchTokens(query);
  if (!tokens.length || !text) return [];
  const { key, source } = keyWithSource(text);
  // Bo'sh joysiz nusxa: «nf1042» kalitdagi «nf 1042» ga mos kelishi uchun
  const compactSource = source.filter((_, index) => key[index] !== ' ');
  const compact = key.replaceAll(' ', '');

  const ranges: [number, number][] = [];
  for (const token of tokens) {
    let index = findToken(key, token);
    let map = source;
    if (index === -1) {
      index = compact.indexOf(token);
      map = compactSource;
    }
    if (index === -1) continue;
    ranges.push([map[index]!, map[index + token.length - 1]! + 1]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const range of ranges) {
    const last = merged.at(-1);
    // Orasida faqat tire/bo'sh joy bo'lsa ham bitta («NF-1042» so'rovi → «NF-1042», «NF» va «1042» emas)
    if (last && (range[0] <= last[1] || !searchKey(text.slice(last[1], range[0])))) {
      last[1] = Math.max(last[1], range[1]);
    } else merged.push([...range]);
  }
  return merged;
}
