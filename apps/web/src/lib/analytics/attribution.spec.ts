import {
  ATTRIBUTION_TTL_MS,
  attributionFromUrl,
  captureAttribution,
  captureOnLoad,
  cleanUtm,
  readAttribution,
  resetAttributionMemory,
} from './attribution';

/** META-05: reklama manbasi (UTM, fbclid) — savat, «Bir klikda» va buyurtma sahifasi uchun bitta qoida */

const SITE = 'https://nafis.uz';
const AD =
  `${SITE}/uz/product/qora-krossovka?utm_source=instagram&utm_medium=paid_social&utm_campaign=kuzgi_aksiya` +
  '&utm_content=Reels%203&utm_term=krossovka&fbclid=IwAR2F4-dbP0l7_aem_Ab1';
const AD_UTM = {
  source: 'instagram',
  medium: 'paid_social',
  campaign: 'kuzgi_aksiya',
  content: 'Reels 3',
  term: 'krossovka',
};
const DAY = 24 * 60 * 60 * 1000;

/** Yangi sessiya (tab yopildi, ertasi kuni qaytildi): sessionStorage va sahifa xotirasi bo'sh, localStorage qoladi */
function newSession() {
  window.sessionStorage.clear();
  resetAttributionMemory();
}

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  resetAttributionMemory();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Q1/TC1: UTM va fbclid birinchi kirishda saqlanadi va buyurtmaga to‘liq yoziladi', () => {
  it('reklamadan kirib 3 sahifa aylanilgan — utm (5 ta), fbclid, tushgan sahifa va tashqi referrer', () => {
    expect(captureAttribution(AD, 'https://l.instagram.com/')).toEqual({
      utm: AD_UTM,
      fbclid: 'IwAR2F4-dbP0l7_aem_Ab1',
      landingPath: '/uz/product/qora-krossovka',
      referrer: 'https://l.instagram.com/',
    });
    // Ichki o'tishlar (UTMsiz, referrer — o'z saytimiz): katalog, boshqa mahsulot, savat
    expect(captureAttribution(`${SITE}/uz/catalog/oyoq-kiyim`, AD)).toBeNull();
    expect(captureAttribution(`${SITE}/uz/product/oq-krossovka`, `${SITE}/uz/catalog/oyoq-kiyim`)).toBeNull();
    expect(captureAttribution(`${SITE}/uz/cart`, `${SITE}/uz/product/oq-krossovka`)).toBeNull();
    expect(readAttribution()).toEqual({
      utm: AD_UTM,
      fbclid: 'IwAR2F4-dbP0l7_aem_Ab1',
      landingPath: '/uz/product/qora-krossovka',
      referrer: 'https://l.instagram.com/',
    });
  });

  it('tushgan sahifa: utm va fbclid’siz, boshqa parametrlar qoladi (aksiya sahifasi)', () => {
    captureAttribution(`${SITE}/ru/promotions?utm_source=facebook&promotion=3&fbclid=abc`, '');
    expect(readAttribution()).toEqual({
      utm: { source: 'facebook' },
      fbclid: 'abc',
      landingPath: '/ru/promotions?promotion=3',
    });
  });
});

describe('TC2: ertasi kuni UTMsiz qaytib buyurtma — kelishilgan muddat (7 kun) ichida manba saqlangan', () => {
  it('1 kundan keyin yangi sessiyada — manba va reklama tushgan sahifasi', () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 9, 7), toFake: ['Date'] });
    captureAttribution(AD, '');
    newSession();
    vi.setSystemTime(Date.now() + DAY);
    captureAttribution(`${SITE}/uz`, '');
    expect(readAttribution()).toMatchObject({ utm: AD_UTM, landingPath: '/uz/product/qora-krossovka' });
    // Muddat chegarasigacha — hali saqlangan
    expect(readAttribution(Date.now() - DAY + ATTRIBUTION_TTL_MS - 1).utm).toEqual(AD_UTM);
  });

  it('7 kundan keyin — manba yo‘q («To‘g‘ridan-to‘g‘ri»), faqat yangi sessiyaning kirish sahifasi', () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 9, 7), toFake: ['Date'] });
    captureAttribution(AD, '');
    newSession();
    vi.setSystemTime(Date.now() + ATTRIBUTION_TTL_MS);
    captureAttribution(`${SITE}/uz/catalog/kiyim`, 'https://www.google.com/');
    expect(readAttribution()).toEqual({ landingPath: '/uz/catalog/kiyim', referrer: 'https://www.google.com/' });
  });

  it('kelajakdagi vaqt (soat o‘zgartirilgan) yoki buzilgan xotira — manba hisoblanmaydi', () => {
    captureAttribution(AD, '');
    expect(readAttribution(Date.now() - 60_000).utm).toBeUndefined();
    window.localStorage.setItem('nafis:attribution:v1', '{buzilgan');
    window.sessionStorage.setItem('nafis:landing:v1', 'null');
    resetAttributionMemory();
    expect(readAttribution()).toEqual({});
  });
});

describe('Q2/TC3: ikkinchi reklamadan kelish — oxirgi manba yoziladi', () => {
  it('yangi reklama eskisining o‘rniga to‘liq (qo‘shilmaydi)', () => {
    captureAttribution(AD, '');
    newSession();
    captureAttribution(
      `${SITE}/uz/order/oq-futbolka?utm_source=facebook&utm_campaign=qishki`,
      'https://m.facebook.com/',
    );
    expect(readAttribution()).toEqual({
      utm: { source: 'facebook', campaign: 'qishki' },
      landingPath: '/uz/order/oq-futbolka',
      referrer: 'https://m.facebook.com/',
    });
  });

  it('boshqa tabdagi yangi reklama ham yutadi (sahifa xotirasidagi eskisi emas)', () => {
    captureAttribution(AD, '');
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 5_000);
    // Boshqa tab localStorage ga yangisini yozdi
    window.localStorage.setItem(
      'nafis:attribution:v1',
      JSON.stringify({ at: Date.now(), utm: { source: 'telegram' }, landingPath: '/uz' }),
    );
    expect(readAttribution().utm).toEqual({ source: 'telegram' });
  });

  it('faqat fbclid bilan yangi bosish ham oxirgi manba (UTMsiz Meta reklamasi; eski UTM unga yopishmaydi)', () => {
    captureAttribution(AD, '');
    captureAttribution(`${SITE}/uz?fbclid=yangi`, '');
    expect(readAttribution()).toEqual({ fbclid: 'yangi', landingPath: '/uz' });
  });

  it('yangi UTM — faqat fbclid li yozuv o‘rniga (oxirgi manba)', () => {
    captureAttribution(`${SITE}/uz?fbclid=f0`, '');
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1_000);
    captureAttribution(`${SITE}/uz/order/a?utm_source=telegram`, '');
    expect(readAttribution()).toEqual({ utm: { source: 'telegram' }, landingPath: '/uz/order/a' });
  });
});

describe('captureOnLoad: manzildagi UTM hujjat ochilganda bir marta olinadi', () => {
  /** jsdom'da hujjat bitta: manzil `history` bilan, referrer va ochilish turi — soxta */
  function page(path: string, referrer: string, type?: string) {
    window.history.replaceState(null, '', path);
    vi.spyOn(document, 'referrer', 'get').mockReturnValue(referrer);
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue(
      (type ? [{ type }] : []) as unknown as PerformanceEntryList,
    );
  }
  afterEach(() => window.history.replaceState(null, '', '/'));

  it('til almashtirish (layout qayta o‘rnatiladi): ichki banner UTM manbaga aylanmaydi, bosish qayta yuborilmaydi', () => {
    page('/uz/product/polo?utm_source=instagram&utm_campaign=kuz', 'https://l.instagram.com/', 'navigate');
    expect(captureOnLoad()?.utm).toEqual({ source: 'instagram', campaign: 'kuz' });
    const at = JSON.parse(window.localStorage.getItem('nafis:attribution:v1') ?? '{}').at;
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000);
    // Banner (Link) → aksiya sahifasi, keyin «RU»: referrer hali ham Instagram
    page('/ru/promotions?promotion=3&utm_source=banner&utm_campaign=bahor', 'https://l.instagram.com/', 'navigate');
    expect(captureOnLoad()).toBeNull();
    expect(readAttribution().utm).toEqual({ source: 'instagram', campaign: 'kuz' });
    expect(JSON.parse(window.localStorage.getItem('nafis:attribution:v1') ?? '{}').at).toBe(at);
  });

  it('sahifa yangilandi yoki «Orqaga» bilan qayta ochildi — boshqa tabdagi yangiroq reklama ustidan yozilmaydi', () => {
    for (const type of ['reload', 'back_forward']) {
      window.localStorage.clear();
      resetAttributionMemory();
      captureAttribution(`${SITE}/uz?utm_source=facebook&utm_campaign=yangi`, 'https://m.facebook.com/');
      page('/uz/product/polo?utm_source=instagram&utm_campaign=eski', 'https://l.instagram.com/', type);
      expect(captureOnLoad()).toBeNull();
      expect(readAttribution().utm).toEqual({ source: 'facebook', campaign: 'yangi' });
    }
  });

  it('qayta ochilgan sahifada amaldagi manba yo‘q (muddati o‘tgan, xotira o‘chirilgan) — manzildagi reklama yoziladi', () => {
    page('/uz/product/polo?utm_source=instagram&utm_campaign=kuz', 'https://l.instagram.com/', 'reload');
    expect(captureOnLoad()?.utm).toEqual({ source: 'instagram', campaign: 'kuz' });
    expect(readAttribution().landingPath).toBe('/uz/product/polo');
  });

  it('Navigation Timing yo‘q yoki xato — oddiy ochilish', () => {
    window.history.replaceState(null, '', '/uz?utm_source=telegram');
    vi.spyOn(document, 'referrer', 'get').mockReturnValue('');
    vi.spyOn(performance, 'getEntriesByType').mockImplementation(() => {
      throw new Error('yo‘q');
    });
    expect(captureOnLoad()?.utm).toEqual({ source: 'telegram' });
  });
});

describe('TC1/TC6: reklama sahifasida JS yuklanmasdan bosilgan havola yoki til almashtirgich', () => {
  const LANDED = `${SITE}/uz/order/polo?utm_source=instagram&utm_campaign=kuz&fbclid=f1`;

  it('manba keyingi sahifada referrer’dan olinadi (to‘liq yuklash, tabda hali hech narsa yozilmagan)', () => {
    expect(captureAttribution(`${SITE}/ru/order/polo`, LANDED)).toEqual({
      utm: { source: 'instagram', campaign: 'kuz' },
      fbclid: 'f1',
      landingPath: '/uz/order/polo',
    });
    expect(readAttribution()).toEqual({
      utm: { source: 'instagram', campaign: 'kuz' },
      fbclid: 'f1',
      landingPath: '/uz/order/polo',
    });
  });

  it('eski reklama faol bo‘lsa ham — referrer’dagi yangi reklama yoziladi (oxirgi manba), bosish yuboriladi', () => {
    captureAttribution(AD, '');
    newSession();
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 3 * DAY);
    expect(captureAttribution(`${SITE}/ru/order/polo`, LANDED)).toEqual({
      utm: { source: 'instagram', campaign: 'kuz' },
      fbclid: 'f1',
      landingPath: '/uz/order/polo',
    });
    expect(readAttribution()).toEqual({
      utm: { source: 'instagram', campaign: 'kuz' },
      fbclid: 'f1',
      landingPath: '/uz/order/polo',
    });
  });

  it('referrer’dagi reklama amaldagi manbaning o‘zi — qayta yozilmaydi (vaqt va bosish yangilanmaydi)', () => {
    captureAttribution(AD, '');
    const at = JSON.parse(window.localStorage.getItem('nafis:attribution:v1') ?? '{}').at;
    newSession();
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + DAY);
    // Manzildagi tartib va registr boshqacha — tozalangandan keyin bir xil
    const sameAd =
      `${SITE}/uz/product/qora-krossovka?fbclid=IwAR2F4-dbP0l7_aem_Ab1&utm_term=krossovka&utm_content=Reels%203` +
      '&utm_campaign=Kuzgi_Aksiya&utm_medium=paid_social&utm_source=Instagram';
    expect(captureAttribution(`${SITE}/ru/cart`, sameAd)).toBeNull();
    expect(JSON.parse(window.localStorage.getItem('nafis:attribution:v1') ?? '{}').at).toBe(at);
    expect(readAttribution().utm).toEqual(AD_UTM);
  });

  it('oldingi sahifa manbani yozgan yoki faol manba bor — referrer’dagi fbclid’siz UTM (ichki banner) olinmaydi', () => {
    captureAttribution(`${SITE}/uz`, '');
    expect(captureAttribution(`${SITE}/uz/cart`, `${SITE}/uz/promotions?utm_source=banner`)).toBeNull();
    expect(readAttribution()).toEqual({ landingPath: '/uz' });

    newSession();
    captureAttribution(AD, '');
    // Banner sahifasidan yangi tab (ctrl+bosish, target=_blank rel=noopener): sessiya bo'sh
    newSession();
    expect(captureAttribution(`${SITE}/uz/cart`, `${SITE}/uz/promotions?utm_source=banner`)).toBeNull();
    expect(readAttribution().utm).toEqual(AD_UTM);
  });

  it('eski reklama tabidan ochilgan yangi tab — boshqa tabdagi yangiroq reklamani bosmaydi (vaqt va bosish ham)', () => {
    // 1-tab: X reklamasi
    captureAttribution(LANDED, 'https://l.instagram.com/');
    // 2-tab, ertasi kuni: Y reklamasi (oxirgi manba)
    newSession();
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + DAY);
    captureAttribution(AD, 'https://l.instagram.com/');
    const at = JSON.parse(window.localStorage.getItem('nafis:attribution:v1') ?? '{}').at;
    // 1-tabdan yangi tab: referrer — X ning manzili (utm va fbclid bilan)
    newSession();
    expect(captureAttribution(`${SITE}/uz/cart`, LANDED)).toBeNull();
    expect(readAttribution().utm).toEqual(AD_UTM);
    expect(JSON.parse(window.localStorage.getItem('nafis:attribution:v1') ?? '{}').at).toBe(at);
  });

  it('o‘sha reklama qayta bosilgan (yangi fbclid) — eski tabdagi fbclid uni bosmaydi', () => {
    captureAttribution(LANDED, '');
    newSession();
    captureAttribution(LANDED.replace('fbclid=f1', 'fbclid=f2'), '');
    newSession();
    expect(captureAttribution(`${SITE}/ru/cart`, LANDED)).toBeNull();
    expect(readAttribution().fbclid).toBe('f2');
  });

  it('olingan reklamalar ro‘yxati — takrorsiz, eng ko‘pi 20 ta', () => {
    for (let index = 0; index < 25; index += 1) {
      captureAttribution(`${SITE}/uz?utm_source=s${index}`, '');
      captureAttribution(`${SITE}/uz?utm_source=s${index}`, '');
    }
    const seen = JSON.parse(window.localStorage.getItem('nafis:attribution-seen:v1') ?? '[]') as { s: string }[];
    expect(seen).toHaveLength(20);
    expect(new Set(seen.map(({ s }) => s)).size).toBe(20);
  });
});

describe('TC4: Meta qo‘ygan e’lon nomi (`{{ad.name}}` o‘rniga) utm_content da to‘g‘ri', () => {
  it.each([
    ['Reels%203%20%E2%80%94%20Bahorgi%20ko%27ylak', "Reels 3 — Bahorgi ko'ylak"],
    ['Reels+3+%7C+Kuz', 'Reels 3 | Kuz'],
    [
      '%D0%9E%D1%81%D0%B5%D0%BD%D0%BD%D1%8F%D1%8F%20%D1%80%D0%B0%D1%81%D0%BF%D1%80%D0%BE%D0%B4%D0%B0%D0%B6%D0%B0',
      'Осенняя распродажа',
    ],
    ['Video_A%26B%20%2350%25', 'Video_A&B #50%'],
    ['%F0%9F%94%A5%20Chegirma', '🔥 Chegirma'],
    // Qo'shma emoji (ZWJ bilan) bo'linmaydi
    ['%F0%9F%91%A8%E2%80%8D%F0%9F%91%A9%E2%80%8D%F0%9F%91%A7%20Oila', '\u{1F468}\u200d\u{1F469}\u200d\u{1F467} Oila'],
  ])('utm_content=%s → «%s» (registr, apostrof va belgilar saqlanadi)', (encoded, name) => {
    captureAttribution(`${SITE}/uz/order/a?utm_source=Instagram&utm_campaign=Kuzgi_Aksiya&utm_content=${encoded}`, '');
    expect(readAttribution().utm).toEqual({ source: 'instagram', campaign: 'kuzgi_aksiya', content: name });
  });

  it('Meta o‘rniga qo‘ymagan makros (`{{ad.name}}`) — e’lon nomi emas', () => {
    captureAttribution(
      `${SITE}/uz/order/a?utm_source=instagram&utm_content={{ad.name}}&utm_term=%7B%7Bplacement%7D%7D`,
      '',
    );
    expect(readAttribution().utm).toEqual({ source: 'instagram' });
  });
});

describe('C1: utm ichida skript yoki 2000 belgi — tozalanadi va kesiladi', () => {
  it('skript belgilari, boshqaruv va ko‘rinmas belgilar olib tashlanadi', () => {
    const script = encodeURIComponent('<script>alert("x")</script>');
    captureAttribution(
      `${SITE}/uz?utm_source=${encodeURIComponent('ig"\'><img src=x onerror=alert(1)>')}` +
        `&utm_campaign=${encodeURIComponent('kuz\n\u0007\u202eaksiya\u200b')}&utm_content=${script}` +
        `&fbclid=${encodeURIComponent('ab"c <d>')}`,
      '',
    );
    expect(readAttribution()).toMatchObject({
      utm: {
        source: 'igimg src=x onerror=alert(1)',
        campaign: 'kuzaksiya',
        content: 'scriptalert("x")/script',
      },
      fbclid: 'abcd',
    });
    const { utm } = readAttribution();
    // eslint-disable-next-line no-control-regex
    for (const value of Object.values(utm ?? {})) expect(value).not.toMatch(/[<>`\u0000-\u001f\u202e\u200b]/);
  });

  it('2000 belgi — API chegarasigacha (utm 255, fbclid/sahifa/referrer 500), emoji yarmidan bo‘linmaydi', () => {
    const long = 'x'.repeat(2000);
    captureAttribution(
      `${SITE}/uz/${'p'.repeat(2000)}?utm_source=${long}&utm_content=${'a'.repeat(254)}${encodeURIComponent('🔥')}` +
        `&fbclid=${long}`,
      `https://ref.example/${long}`,
    );
    const result = readAttribution();
    expect(result.utm?.source).toHaveLength(255);
    // 254 + emoji (2 birlik) = 256 > 255 — emoji butunlay tushib qoladi, yarim surrogat qolmaydi
    expect(result.utm?.content).toBe('a'.repeat(254));
    expect(result.fbclid).toHaveLength(500);
    expect(result.landingPath).toHaveLength(500);
    expect(result.referrer).toHaveLength(500);
    expect(JSON.stringify(result)).not.toMatch(/\\ud8/);
  });

  it('cleanUtm: bo‘sh, bo‘shliq yoki faqat skript belgilari — qiymat yo‘q', () => {
    expect(cleanUtm('source', '   ')).toBeUndefined();
    expect(cleanUtm('source', '<>`')).toBeUndefined();
    expect(cleanUtm('content', 42)).toBeUndefined();
    expect(cleanUtm('content', '  Reels “3”  ')).toBe('Reels “3”');
  });

  it('xotiradagi qiymat ham o‘qilganda qayta tozalanadi (qo‘lda o‘zgartirilgan localStorage)', () => {
    window.localStorage.setItem(
      'nafis:attribution:v1',
      JSON.stringify({ at: Date.now(), utm: { source: '<b>IG</b>', content: 5 }, fbclid: 'a b', landingPath: 7 }),
    );
    expect(readAttribution()).toEqual({ utm: { source: 'big/b' }, fbclid: 'ab' });
  });
});

describe('C2: cookie va xotira o‘chirilgan — sessiya ichida ishlaydi, xato yo‘q', () => {
  function blockStorage() {
    const denied = () => {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    };
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(denied);
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(denied);
  }

  it('localStorage/sessionStorage ga murojaat xato tashlaydi — manba sahifa xotirasida', () => {
    blockStorage();
    expect(() => captureAttribution(AD, '')).not.toThrow();
    // Sayt ichidagi o'tishlar (Link) — o'sha sahifa xotirasi
    expect(() => captureAttribution(`${SITE}/uz/cart`, AD)).not.toThrow();
    expect(readAttribution()).toEqual({
      utm: AD_UTM,
      fbclid: 'IwAR2F4-dbP0l7_aem_Ab1',
      landingPath: '/uz/product/qora-krossovka',
    });
  });

  it('UTMsiz kirish ham — kirish sahifasi xotirada', () => {
    blockStorage();
    captureAttribution(`${SITE}/ru/catalog/kiyim`, '');
    captureAttribution(`${SITE}/ru/cart`, `${SITE}/ru/catalog/kiyim`);
    expect(readAttribution()).toEqual({ landingPath: '/ru/catalog/kiyim' });
  });

  it('xotira to‘la (setItem xato) — yangi reklama eski yozuvdan ustun', () => {
    captureAttribution(AD, '');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1_000);
    captureAttribution(`${SITE}/uz?utm_source=facebook`, '');
    expect(readAttribution().utm).toEqual({ source: 'facebook' });
  });
});

describe('C3: UTMsiz kirish — «To‘g‘ridan-to‘g‘ri»', () => {
  it('buyurtmada utm va fbclid yo‘q, faqat sessiyaning birinchi sahifasi', () => {
    expect(captureAttribution(`${SITE}/uz/product/a?color=red`, '')).toBeNull();
    captureAttribution(`${SITE}/uz/cart`, `${SITE}/uz/product/a?color=red`);
    expect(readAttribution()).toEqual({ landingPath: '/uz/product/a?color=red' });
  });

  it('bo‘sh utm parametrlari ham manba emas', () => {
    expect(captureAttribution(`${SITE}/uz?utm_source=&utm_campaign=%20%20&fbclid=`, '')).toBeNull();
    expect(readAttribution().utm).toBeUndefined();
  });
});

describe('C4: ichki havolalar UTM ni o‘chirmaydi', () => {
  it('UTMsiz ichki o‘tish va to‘g‘ridan-to‘g‘ri qaytish saqlangan manbani o‘chirmaydi', () => {
    captureAttribution(AD, '');
    captureAttribution(`${SITE}/uz/page/oferta`, AD);
    captureAttribution(`${SITE}/ru/product/qora-krossovka`, `${SITE}/uz/page/oferta`);
    captureAttribution(`${SITE}/uz`, '');
    expect(readAttribution().utm).toEqual(AD_UTM);
  });

  it('o‘z saytimizdagi UTM li havola (banner) reklama manbasini almashtirmaydi va bosish emas', () => {
    captureAttribution(AD, '');
    expect(captureAttribution(`${SITE}/uz/catalog/kiyim?utm_source=banner&utm_campaign=bosh`, `${SITE}/uz`)).toBeNull();
    expect(readAttribution().utm).toEqual(AD_UTM);
  });
});

describe('attributionFromUrl', () => {
  it('o‘z saytimiz referrer emas; buzuq manzil — null', () => {
    expect(attributionFromUrl(`${SITE}/uz/order/a`, `${SITE}/uz`)).toEqual({ landingPath: '/uz/order/a' });
    expect(attributionFromUrl(`${SITE}/uz/order/a`, 'buzuq')).toEqual({ landingPath: '/uz/order/a' });
    expect(attributionFromUrl('buzuq')).toBeNull();
    expect(captureAttribution('buzuq', '')).toBeNull();
  });

  it('takrorlangan parametr — birinchisi; noma’lum utm_* kalitlari olinmaydi', () => {
    expect(attributionFromUrl(`${SITE}/uz?utm_source=ig&utm_source=fb&utm_x=1&utm_id=9`)).toEqual({
      utm: { source: 'ig' },
      landingPath: '/uz',
    });
  });
});
