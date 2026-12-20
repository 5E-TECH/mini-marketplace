import { categoryWords, escapeLike, searchKey, searchTokens } from './search.js';

describe('qidiruv kaliti', () => {
  it('TC4: oʻ, o‘, o’, o` va o\' yozilishlari — bir xil', () => {
    const variants = ['Qoʻl kremi', 'Qo‘l kremi', 'Qo’l kremi', 'Qo`l kremi', "Qo'l kremi", 'QOʼL KREMI'];
    expect(new Set(variants.map(searchKey))).toEqual(new Set(['qol kremi']));
  });

  it('TC2: kirill → lotin («футболка» = «futbolka»), o‘zbek kirill harflari ham', () => {
    expect(searchKey('Футболка')).toBe('futbolka');
    expect(searchKey('Хлопковая ФУТБОЛКА оверсайз')).toBe('xlopkovaya futbolka oversayz');
    expect(searchKey('Ўзбекча қўйлак, ғишт, ҳа')).toBe('ozbekcha qoylak gisht ha');
    expect(searchKey('Ёлка щука жук цех юла яблоко объём')).toBe('yolka shuka juk tsex yula yabloko obyom');
  });

  it('belgilar — bo‘sh joy; artikul bo‘laklarga ajraladi', () => {
    expect(searchKey('  NF-1042 ')).toBe('nf 1042');
    expect(searchKey('Paxta futbolka, oversize!')).toBe('paxta futbolka oversize');
    expect(searchKey('<script>alert(1)</script>')).toBe('script alert 1 script');
    expect(searchKey('% _ \' "')).toBe('');
  });

  it('so‘zlar: takrorlanmaydi, tartib saqlanadi, ko‘pi bilan 8 ta; juda uzun so‘rov qisqartiriladi', () => {
    expect(searchTokens('oq krossovka oq')).toEqual(['oq', 'krossovka']);
    expect(searchTokens('a b c d e f g h i j')).toHaveLength(8);
    expect(searchTokens('x'.repeat(500))[0]).toHaveLength(200);
    expect(searchTokens('   ')).toEqual([]);
  });

  it('kategoriya so‘zlari: nomlar (uz, ru) va qidiruv so‘zlari bitta kalitda; bo‘sh maydonlar tashlanadi', () => {
    expect(categoryWords({ nameUz: 'Atirlar', nameRu: 'Парфюмерия', searchKeywords: 'духи, aromat, hid' })).toEqual(['atirlar', 'parfyumeriya', 'duxi', 'aromat', 'hid']);
    expect(categoryWords({ nameUz: 'Intim mahsulotlar 18+', nameRu: null, searchKeywords: null })).toEqual(['intim', 'mahsulotlar', '18']);
    expect(categoryWords({ nameUz: 'Kiyim', nameRu: null, searchKeywords: 'kattalar uchun' })).toEqual(['kiyim', 'kattalar', 'uchun']);
  });

  it('LIKE maxsus belgilari qochiriladi', () => {
    expect(escapeLike('50%_chegirma\\')).toBe('50\\%\\_chegirma\\\\');
    expect(escapeLike('oddiy matn')).toBe('oddiy matn');
  });
});
