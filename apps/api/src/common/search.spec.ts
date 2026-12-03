import { escapeLike, normalizeSearch } from './search.js';

describe('qidiruv', () => {
  it('apostroflar bir xil, kichik harf', () => {
    expect(normalizeSearch('  Qo‘l KREMI ')).toBe("qo'l kremi");
    expect(normalizeSearch('Oʻzbekcha gʻ')).toBe("o'zbekcha g'");
  });

  it('LIKE maxsus belgilari qochiriladi', () => {
    expect(escapeLike('50%_chegirma\\')).toBe('50\\%\\_chegirma\\\\');
    expect(escapeLike('oddiy matn')).toBe('oddiy matn');
  });
});
