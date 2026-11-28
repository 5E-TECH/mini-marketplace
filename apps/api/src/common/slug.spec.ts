import { SLUG_PATTERN, slugify } from './slug.js';

describe('slugify', () => {
  it.each([
    ['Paxta futbolka, oversize', 'paxta-futbolka-oversize'],
    ['Klassik koʻylak, oq', 'klassik-koylak-oq'],
    ["Zig'ir ko‘ylak", 'zigir-koylak'],
    ['Jinsi shim — toʻgʻri bichim', 'jinsi-shim-togri-bichim'],
    ['Хлопковая футболка', 'xlopkovaya-futbolka'],
    ['  Atir, 50 ml!!  ', 'atir-50-ml'],
    ['Café crème', 'cafe-creme'],
  ])('%s → %s', (input, expected) => {
    expect(slugify(input)).toBe(expected);
    expect(slugify(input)).toMatch(SLUG_PATTERN);
  });

  it('hech narsa qolmasa — bo‘sh satr', () => {
    expect(slugify('!!! ---')).toBe('');
  });

  it('uzun nom so‘z chegarasida kesiladi, tire bilan tugamaydi', () => {
    const slug = slugify('juda uzun nom '.repeat(30), 50);
    expect(slug.length).toBeLessThanOrEqual(50);
    expect(slug).toMatch(SLUG_PATTERN);
  });
});
