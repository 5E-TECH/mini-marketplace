import { XMLParser, XMLValidator } from 'fast-xml-parser';
import {
  buildMetaFeed,
  type FeedItem,
  feedDescription,
  feedPlainText,
  feedText,
  feedTitle,
  metaAvailability,
  metaContentId,
  metaPrice,
  saleEffectiveDate,
  xmlEscape,
} from './meta-feed.js';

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

  it('QA m3-01: matndagi «<» va «>» teg emas — saytdagidek qoladi; HTML manbasining belgilari bir marta ochiladi', () => {
    expect(feedText('QA Test m3 Kabel <2 m> & adapter', 200)).toBe('QA Test m3 Kabel <2 m> & adapter');
    expect(feedText('Hajmi: 5 < 10 va 20 > 3 ml.', 200)).toBe('Hajmi: 5 < 10 va 20 > 3 ml.');
    expect(feedText('Kabel uzunligi: 2 m dan kam emas, 0 < x va y > 1.', 200)).toBe('Kabel uzunligi: 2 m dan kam emas, 0 < x va y > 1.');
    expect(feedText('Charm <sumka> va <USB-C> kabel', 200)).toBe('Charm <sumka> va <USB-C> kabel');
    // Haqiqiy teglar (atributlari bilan) va izoh — olib tashlanadi
    expect(feedText('<p class="lead">Paxta</p><br/><a href="https://nafis.uz?a=1&b=2" title=\'x > y\'>mato</a><!-- izoh <b> -->', 200)).toBe('Paxta mato');
    // HTML manbasi: belgilar bir marta — «&amp;lt;b&amp;gt;» → «&lt;b&gt;» matni; «&lt;b&gt;» → «<b>» matni (teg sifatida o'chmaydi)
    expect(feedText('<p>0 &lt; x &amp;&amp; y &gt; 1, &lt;b&gt; &amp;lt;b&amp;gt; &quot;Nafis&quot; &#39;uz&#39; &#x41;&nbsp;B</p>', 200)).toBe(
      '0 < x && y > 1, <b> &lt;b&gt; "Nafis" \'uz\' A B',
    );
    // Noto'g'ri raqamli belgi saqlanadi, XML'da taqiqlangan belgi olib tashlanadi
    expect(feedText('<p>a &#0; b &#1; c &#xD800; d</p>', 200)).toBe('a &#0; b c &#xD800; d');
  });

  it('QA m3-01 (review): «<S>», «<B>», «<A>», «<i love>» — matn; teg faqat bo\'sh element, atributli yoki jufti bor element', () => {
    for (const text of ['Futbolka <S> va <B> sinf', 'Razmerlar: <S>, <M>, <L>', 'Ulagich turi <A> va <B>', 'Sumka <i love> it', 'Razmer <s>, <m>, <l>', 'Vitamin <b> kompleksi']) {
      expect(feedText(text, 200)).toBe(text);
    }
    // Teg yo'q — oddiy matn: belgilar ochilmaydi, saytdagidek
    expect(feedText('AT&amp;T kabel, Tom &lt;3', 200)).toBe('AT&amp;T kabel, Tom &lt;3');
    // Haqiqiy HTML (katta harfli ham) — jufti bor yoki atributli, bo'sh element doim
    expect(feedText('<B>Qalin</B> matn<BR>keyin <i>qiya</i> va <a href="/x">havola</a>', 200)).toBe('Qalin matn keyin qiya va havola');
  });

  it('QA m3-01 (review): nom va brend oddiy matn — teglar olinmaydi, belgilar ochilmaydi (saytdagidek)', () => {
    expect(feedTitle('Futbolka <S> qora')).toBe('Futbolka <S> qora');
    expect(feedTitle('Paxta <b>qalin</b> AT&amp;T  kabel\u0001')).toBe('Paxta <b>qalin</b> AT&amp;T kabel');
    expect(feedTitle('a'.repeat(250))).toBe(`${'a'.repeat(199)}…`);
    expect(feedPlainText('Tom &lt;3 <Brand>', 100)).toBe('Tom &lt;3 <Brand>');
    expect(feedPlainText('  ', 100)).toBe('');
  });

  it('QA m3-01: feed XML yaroqli, nom va tavsif saytdagi matn bilan bir xil', () => {
    const title = feedTitle('QA Test m3 Kabel <2 m> & adapter');
    const description = feedText('Kabel uzunligi: 2 m dan kam emas, 0 < x va y > 1. Hajmi: 5 < 10 va 20 > 3 ml.', 5000);
    const xml = buildMetaFeed({ title: 'Nafis', link: 'https://nafis.uz', description: 'Katalog' }, [item({ title, description })]);
    expect(XMLValidator.validate(xml)).toBe(true);
    expect(xml).toContain('<g:title>QA Test m3 Kabel &lt;2 m&gt; &amp; adapter</g:title>');
    const parsed = new XMLParser({ parseTagValue: false }).parse(xml);
    expect(parsed.rss.channel.item).toMatchObject({
      'g:title': 'QA Test m3 Kabel <2 m> & adapter',
      'g:description': 'Kabel uzunligi: 2 m dan kam emas, 0 < x va y > 1. Hajmi: 5 < 10 va 20 > 3 ml.',
    });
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
