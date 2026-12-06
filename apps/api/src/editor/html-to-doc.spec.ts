import { sanitizeContent } from './sanitize-content.js';
import { sanitizeDoc } from './sanitize-doc.js';

const BASE = 'http://localhost:9100/nafis-media/';
const IMG = `${BASE}media/2026/12/0b6f3a4e-1c2d-4e5f-8a9b-0c1d2e3f4a5b/original.jpg`;
const opts = { mediaBase: BASE };
const clean = (html: string) => sanitizeContent(html, opts);
const codes = (result: ReturnType<typeof clean>) => Object.fromEntries(result.removed.map((item) => [item.code, item.count]));
const json = (value: unknown) => JSON.stringify(value);

describe('HTML: XSS (TC1, TC2)', () => {
  it('TC1: <script>alert(1)</script> — saqlanmaydi; faqat skript bo‘lsa — matn bo‘sh (null)', () => {
    const result = clean('<p>Salom</p><script>alert(1)</script>');
    expect(result.doc).toEqual({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Salom' }] }] });
    expect(json(result.doc)).not.toMatch(/script|alert/);
    expect(codes(result).SCRIPT).toBe(1);
    expect(clean('<script>alert(1)</script>').doc).toBeNull();
  });

  it('TC2: <img onerror>, javascript: havola, begona iframe — tozalanadi; matn qoladi', () => {
    const result = clean('<p>Bu <a href="javascript:alert(1)">havola</a> va <img src=x onerror="alert(1)"></p><iframe src="https://evil.example/x"></iframe>');
    expect(result.doc).toEqual({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Bu havola va' }] }] });
    expect(json(result.doc)).not.toMatch(/alert|evil|onerror|javascript/);
    expect(codes(result)).toMatchObject({ SCRIPT: 1, UNSAFE_LINK: 1, EXTERNAL_IMAGE: 1, EMBED: 1 });
  });

  it('boshqa hujum usullari: yashirilgan javascript:, svg/math, object/embed, forma, hodisalar, CSS', () => {
    const html = [
      '<a href="JaVaScRiPt:alert(1)">a</a>',
      '<a href="java&#x09;script:alert(1)">b</a>',
      '<a href=" data:text/html,<script>alert(1)</script>">c</a>',
      '<svg onload=alert(1)><circle/></svg>',
      '<math><mtext><img src=x onerror=alert(1)></mtext></math>',
      '<object data="evil.swf"></object><embed src="evil.swf">',
      '<form action="https://evil.example"><input name=p value="x"><button>Yubor</button></form>',
      '<details open ontoggle="alert(1)"><summary>S</summary>J</details>',
      '<div style="background:url(javascript:alert(1))">d</div>',
      '<p style="position:fixed;top:0">e</p>',
      '<noscript><img src=x onerror=alert(1)></noscript>',
      '<template><script>alert(1)</script></template>',
    ].join('');
    const result = clean(html);
    expect(json(result.doc)).not.toMatch(/alert|evil|javascript|onerror|onload|ontoggle|swf|position/i);
    expect(result.doc!.content.some((node) => node.type === 'details')).toBe(true);
    // Hammasi aniqlanib, ogohlantirishda ko'rinadi
    expect(codes(result).SCRIPT).toBeGreaterThanOrEqual(5);
  });
});

describe('HTML: video (TC3)', () => {
  it('YouTube va Instagram Reels iframe — o‘tadi; boshqa iframe — o‘chiriladi', () => {
    const result = clean(
      '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ" allowfullscreen></iframe>' +
        '<iframe src="https://www.instagram.com/reel/C9abcDEF123/embed"></iframe>' +
        '<iframe src="https://player.vimeo.com/video/1"></iframe>' +
        '<iframe src="https://www.youtube.com.evil.example/embed/dQw4w9WgXcQ"></iframe>',
    );
    expect(result.doc!.content).toEqual([
      { type: 'youtube', attrs: { src: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } },
      { type: 'instagram', attrs: { src: 'https://www.instagram.com/reel/C9abcDEF123/' } },
    ]);
    expect(codes(result).EMBED).toBe(2);
  });

  it('o‘z video faylimiz (<video>) — o‘tadi, tashqisi — yo‘q', () => {
    const own = IMG.replace('original.jpg', 'original.mp4');
    const result = clean(`<video src="${own}" controls autoplay></video><video><source src="https://evil.example/v.mp4"></video>`);
    expect(result.doc!.content).toEqual([{ type: 'video', attrs: { src: own, poster: null } }]);
  });
});

describe('HTML: buzilgan va Word/Google Docs (chekka holatlar)', () => {
  it('buzilgan HTML (yopilmagan, noto‘g‘ri joylashgan teglar) — brauzer kabi tuzatiladi, hujjat yaroqli', () => {
    const result = clean('<p>Bir <b>ikki <i>uch</b> to‘rt</i><ul><li>a<li>b</ul><table><tr><td>1<td>2<tr><td>3</table><div><p>yopilmagan');
    const doc = result.doc!;
    expect(doc.content.map((node) => node.type)).toEqual(['paragraph', 'bulletList', 'table', 'paragraph']);
    expect(doc.content[0].content!.map((node) => node.text)).toEqual(['Bir ', 'ikki ', 'uch', ' to‘rt']);
    expect(doc.content[1].content).toHaveLength(2);
    // Qisqa qator to'ldiriladi
    expect(doc.content[2].content!.map((row) => row.content!.length)).toEqual([2, 2]);
    // Natija qayta tozalansa o'zgarmaydi (saqlangan hujjat yaroqli)
    expect(sanitizeDoc(doc, opts).doc).toEqual(doc);
  });

  it('Word: MsoNormal, mso-*, shrift va o‘lcham, <o:p>, shartli izohlar, ro‘yxat belgilari — olib tashlanadi', () => {
    const word = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta name=Generator content="Microsoft Word 15">
<style><!-- p.MsoNormal {margin:0cm; font-family:"Calibri",sans-serif;} --></style>
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Normal</w:View></w:WordDocument></xml><![endif]--></head>
<body lang=RU style='tab-interval:35.4pt'>
<p class=MsoNormal style='margin-bottom:0cm;line-height:normal'><b><span lang=UZ-LATN style='font-size:14.0pt;font-family:"Times New Roman",serif;color:black'>Kafolat</span></b><span style='font-size:14.0pt'> 12 oy<o:p></o:p></span></p>
<p class=MsoListParagraphCxSpFirst style='text-indent:-18.0pt;mso-list:l0 level1 lfo1'><![if !supportLists]><span style='font-family:Symbol;mso-list:Ignore'>·<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp; </span></span><![endif]><span style='color:#C00000'>Zavod nuqsoni</span><o:p></o:p></p>
<table class=MsoTableGrid border=1 style='border-collapse:collapse'><tr><td colspan=2 style='width:200pt;padding:0cm 5.4pt'><p class=MsoNormal>Oʻlcham<o:p></o:p></p></td></tr><tr><td><p class=MsoNormal>S</p></td><td><p class=MsoNormal>M</p></td></tr></table>
</body></html>`;
    const result = clean(word);
    expect(result.doc!.content).toEqual([
      { type: 'paragraph', content: [{ type: 'text', text: 'Kafolat', marks: [{ type: 'bold' }] }, { type: 'text', text: ' 12 oy' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Zavod nuqsoni', marks: [{ type: 'textStyle', attrs: { color: '#c00000' } }] }] },
      {
        type: 'table',
        content: [
          { type: 'tableRow', content: [{ type: 'tableCell', attrs: { colspan: 2, rowspan: 1, colwidth: null }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Oʻlcham' }] }] }] },
          {
            type: 'tableRow',
            content: [
              { type: 'tableCell', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'S' }] }] },
              { type: 'tableCell', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'M' }] }] },
            ],
          },
        ],
      },
    ]);
    expect(json(result.doc)).not.toMatch(/Mso|mso|Calibri|Times|font|Normal|·/);
    expect(codes(result).FORMAT).toBeGreaterThan(0);
  });

  it('Google Docs: <b style="font-weight:normal"> qalin emas; font-weight:700 — qalin; qora rang va shaffof fon — tashlanadi', () => {
    const gdocs =
      '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1a2b"><p dir="ltr" style="line-height:1.38;margin-top:0pt;margin-bottom:0pt;">' +
      '<span style="font-size:11pt;font-family:Arial,sans-serif;color:#000000;background-color:transparent;font-weight:700;vertical-align:baseline;">Qalin</span>' +
      '<span style="font-size:11pt;font-family:Arial,sans-serif;color:#000000;background-color:transparent;font-weight:400;"> oddiy </span>' +
      '<span style="color:#ff0000;font-style:italic;text-decoration:underline;">rangli</span></p></b>';
    expect(clean(gdocs).doc!.content).toEqual([
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Qalin', marks: [{ type: 'bold' }] },
          { type: 'text', text: ' oddiy ' },
          { type: 'text', text: 'rangli', marks: [{ type: 'italic' }, { type: 'underline' }, { type: 'textStyle', attrs: { color: '#ff0000' } }] },
        ],
      },
    ]);
  });

  it('Telegram nusxasi: <br> — qator ko‘chishi, bo‘sh joylar yig‘iladi, havola saqlanadi', () => {
    const result = clean('Narxi:  <b>250 000</b> so‘m<br>\n  Buyurtma: <a href="https://t.me/nafis_uz">@nafis_uz</a>');
    expect(result.doc!.content).toEqual([
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Narxi: ' },
          { type: 'text', text: '250 000', marks: [{ type: 'bold' }] },
          { type: 'text', text: ' so‘m' },
          { type: 'hardBreak' },
          { type: 'text', text: 'Buyurtma: ' },
          { type: 'text', text: '@nafis_uz', marks: [{ type: 'link', attrs: { href: 'https://t.me/nafis_uz', target: null } }] },
        ],
      },
    ]);
  });

  it('rasm (o‘zimizniki) izoh bilan, ichki ro‘yxat, savol-javob, eslatma va tugma (TipTap HTML’i) — tanib olinadi', () => {
    const result = clean(
      `<figure><img src="${IMG}" alt="Old" width="640"><figcaption>Old tomoni</figcaption></figure>` +
        '<ul><li>A<ul><li>A.1</li></ul></li></ul>' +
        '<details><summary>Savol?</summary><div data-type="detailsContent"><p>Javob</p></div></details>' +
        '<div data-type="callout" data-variant="warning"><p>Oldindan toʻlov — 50%</p></div>' +
        '<a data-type="button" data-kind="telegram" href="https://t.me/nafis_uz">Yozish</a>',
    );
    expect(result.doc!.content).toEqual([
      { type: 'image', attrs: { src: IMG, alt: 'Old', width: 640, caption: 'Old tomoni' } },
      {
        type: 'bulletList',
        content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A' }] }, { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A.1' }] }] }] }] }],
      },
      { type: 'details', content: [{ type: 'detailsSummary', content: [{ type: 'text', text: 'Savol?' }] }, { type: 'detailsContent', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Javob' }] }] }] },
      { type: 'callout', attrs: { variant: 'warning' }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Oldindan toʻlov — 50%' }] }] },
      { type: 'button', attrs: { kind: 'telegram', text: 'Yozish', href: 'https://t.me/nafis_uz' } },
    ]);
  });

  it('juda katta HTML — rad (400 bo‘ladi)', () => {
    expect(() => clean(`<p>${'a'.repeat(1_000_001)}</p>`)).toThrow(/HTML juda katta/);
  });
});
