import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { buildMetaFeed, type FeedItem, feedDescription, feedText, metaAvailability, metaContentId, metaPrice, saleEffectiveDate, xmlEscape } from './meta-feed.js';

const item = (overrides: Partial<FeedItem> = {}): FeedItem => ({
  id: '12',
  title: 'Paxta futbolka, oversize',
  description: '100% paxta',
  availability: 'in stock',
  price: 239_000,
  salePrice: null,
  saleEffectiveDate: null,
  link: 'https://nafis.uz/uz/product/paxta-futbolka',
  imageLink: 'https://cdn.nafis.uz/media/1.jpg',
  additionalImageLinks: [],
  brand: 'Nafis',
  productType: 'Kiyim > Futbolkalar',
  ...overrides,
});

describe('Meta feed — matn va qiymatlar', () => {
  it('XML maxsus belgilari va taqiqlangan boshqaruv belgilari', () => {
    expect(xmlEscape(`A & B <b>"x"</b> 'y'\u0001`)).toBe('A &amp; B &lt;b&gt;&quot;x&quot;&lt;/b&gt; &apos;y&apos;');
  });

  it('tavsif: HTML teglari olib tashlanadi, bo‘sh joylar yig‘iladi, uzunligi chegaralanadi; bo‘sh bo‘lsa — keyingisi', () => {
    expect(feedText('Paxta &  poliester <b>qalin</b>\n<script>alert(1)</script> mato', 100)).toBe('Paxta & poliester qalin alert(1) mato');
    expect(feedText('a'.repeat(50), 10)).toBe(`${'a'.repeat(9)}…`);
    expect(feedDescription('', null, '  ', 'Nom')).toBe('Nom');
  });

  it('mavjudlik saytdagi bilan bir xil (TC5); narx — so‘mda', () => {
    expect(metaAvailability({ stock: 3, isMadeToOrder: false })).toBe('in stock');
    expect(metaAvailability({ stock: 0, isMadeToOrder: false })).toBe('out of stock');
    expect(metaAvailability({ stock: 0, isMadeToOrder: true })).toBe('available for order');
    expect(metaPrice(239_000)).toBe('239000 UZS');
    expect(metaContentId(42)).toBe('42');
  });

  it('TC4: chegirma muddati Toshkent vaqtida (+05:00), kun chegarasi to‘g‘ri', () => {
    expect(saleEffectiveDate(new Date('2026-11-30T19:00:00Z'), new Date('2026-12-31T18:59:00Z'))).toBe('2026-12-01T00:00+05:00/2026-12-31T23:59+05:00');
    expect(saleEffectiveDate(null, new Date())).toBeNull();
  });
});

describe('Meta feed — XML', () => {
  it('TC1: yaroqli XML, majburiy maydonlar; chegirma bo‘lsa sale_price va muddati; HTML va & — buzilmaydi', () => {
    const xml = buildMetaFeed({ title: 'Nafis & Co', link: 'https://nafis.uz', description: 'Katalog' }, [
      item(),
      item({ id: '13', title: 'Charm <sumka> & kamar', salePrice: 189_000, saleEffectiveDate: '2026-12-01T00:00+05:00/2026-12-31T23:59+05:00', additionalImageLinks: ['https://cdn.nafis.uz/media/2.jpg'] }),
    ]);
    expect(XMLValidator.validate(xml)).toBe(true);
    const parsed = new XMLParser({ ignoreAttributes: false, parseTagValue: false }).parse(xml);
    const items = parsed.rss.channel.item as Record<string, unknown>[];
    expect(items).toHaveLength(2);
    for (const row of items) {
      for (const field of ['g:id', 'g:title', 'g:description', 'g:availability', 'g:condition', 'g:price', 'g:link', 'g:image_link', 'g:brand']) expect(row[field]).toBeTruthy();
    }
    expect(items[0]).not.toHaveProperty('g:sale_price');
    expect(items[1]).toMatchObject({
      'g:title': 'Charm <sumka> & kamar',
      'g:sale_price': '189000 UZS',
      'g:sale_price_effective_date': '2026-12-01T00:00+05:00/2026-12-31T23:59+05:00',
      'g:additional_image_link': 'https://cdn.nafis.uz/media/2.jpg',
    });
    expect(parsed.rss['@_xmlns:g']).toBe('http://base.google.com/ns/1.0');
  });

  it('chegirmali narx asl narxdan kichik bo‘lmasa — yozilmaydi; bo‘sh katalog ham yaroqli', () => {
    expect(buildMetaFeed({ title: 'N', link: 'https://n', description: 'd' }, [item({ salePrice: 239_000 })])).not.toContain('sale_price');
    expect(XMLValidator.validate(buildMetaFeed({ title: 'N', link: 'https://n', description: 'd' }, []))).toBe(true);
  });
});
