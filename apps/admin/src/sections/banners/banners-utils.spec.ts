import { describe, expect, it } from 'vitest';
import type { Banner } from '@/api/banners';
import { bannerToValues, changedFields, emptyBannerValues, formFieldOf, valuesToInput } from './banner-form';
import { bannerPalette, contrastRatio, formatRatio, parseColor } from './color';
import { checkImageSize, coverCrop, SITE_IMAGE_BOX } from './crop';
import { deadCategoryTarget, isSafeLink, linkProblem, LINK_MESSAGE } from './link';
import { editorKey, leavesEditor, parseEditor } from './paths';
import { bannerStateOf, formatDateTime, formatPeriod, tashkentNow, tashkentToMs } from './time';

describe('rang va kontrast (TC5) — saytdagi qoida bilan bir xil', () => {
  it('to‘q fonda matn oq, tugma oq fonda banner rangi bilan; och fonda matn to‘q, tugma brend rangida', () => {
    expect(bannerPalette('#1F3A2E')).toMatchObject({
      text: '#FFFFFF',
      buttonBackground: '#FFFFFF',
      buttonText: '#1F3A2E',
      light: false,
    });
    expect(bannerPalette('#C73E15')).toMatchObject({ text: '#FFFFFF', light: false });
    expect(bannerPalette('#EDE7DF')).toMatchObject({
      text: '#16181D',
      buttonBackground: '#1F3A2E',
      buttonText: '#FFFFFF',
      light: true,
    });
    // Chegara yaqinidagi rang: oq tugma 4.25:1 bo'lardi — sayt uni och deb hisoblaydi
    expect(bannerPalette('#2E8B57')).toMatchObject({ text: '#16181D', light: true });
  });

  it('fon berilmasa yoki noto‘g‘ri bo‘lsa — brend rangi', () => {
    expect(bannerPalette(null).background).toBe('#1F3A2E');
    expect(bannerPalette('red').background).toBe('#1F3A2E');
    expect(parseColor(' #ede7df ')).toBe('#EDE7DF');
    expect(parseColor('#12')).toBeNull();
  });

  it('istalgan #RRGGBB fonda sarlavha ≥ 3:1, tugma ≥ 4.5:1 (WCAG AA)', () => {
    const steps = ['00', '33', '66', '80', '99', 'B3', 'CC', 'FF'];
    for (const r of steps) {
      for (const g of steps) {
        for (const b of steps) {
          const palette = bannerPalette(`#${r}${g}${b}`);
          expect(palette.titleContrast, `#${r}${g}${b}`).toBeGreaterThanOrEqual(3);
          expect(palette.buttonContrast, `#${r}${g}${b}`).toBeGreaterThanOrEqual(4.5);
          expect(palette.sufficient).toBe(true);
        }
      }
    }
  });

  it('kontrast nisbati va ko‘rinishi', () => {
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#16181D', '#EDE7DF')).toBeCloseTo(contrastRatio('#EDE7DF', '#16181D'), 10);
    expect(formatRatio(4.56)).toBe('4,5:1');
    expect(formatRatio(12)).toBe('12,0:1');
  });
});

describe('Toshkent vaqti va holat (TC2)', () => {
  const now = Date.parse('2026-12-08T14:49:00Z'); // Toshkentda 19:49

  it('Toshkent vaqti brauzer mintaqasiga bog‘liq emas', () => {
    expect(tashkentNow(now)).toBe('2026-12-08T19:49');
    expect(tashkentToMs('2026-12-08T19:49')).toBe(now);
    expect(Number.isNaN(tashkentToMs('08.12.2026'))).toBe(true);
  });

  it('holat: o‘chirilgan → boshlanmagan → tugagan → faol (tugash daqiqasida endi ko‘rinmaydi)', () => {
    expect(bannerStateOf({ isActive: false, startsAt: null, endsAt: null }, now)).toBe('DISABLED');
    expect(bannerStateOf({ isActive: true, startsAt: '2026-12-08T19:50', endsAt: null }, now)).toBe('SCHEDULED');
    expect(bannerStateOf({ isActive: true, startsAt: '2026-12-08T19:49', endsAt: null }, now)).toBe('ACTIVE');
    expect(bannerStateOf({ isActive: true, startsAt: null, endsAt: '2026-12-08T19:49' }, now)).toBe('ENDED');
    expect(bannerStateOf({ isActive: true, startsAt: null, endsAt: '2026-12-08T19:50' }, now)).toBe('ACTIVE');
  });

  it('muddat matni (maket: «1–30-noyabr», «Muddatsiz»)', () => {
    expect(formatPeriod('2026-11-01T00:00', '2026-11-30T23:59', now)).toBe('1–30-noyabr');
    expect(formatPeriod('2026-11-28T00:00', '2026-12-05T23:59', now)).toBe('28-noyabr – 5-dekabr');
    expect(formatPeriod('2026-12-28T00:00', '2027-01-05T23:59', now)).toBe('28-dekabr 2026 – 5-yanvar 2027');
    expect(formatPeriod('2026-12-01T00:00', null, now)).toBe('1-dekabrdan');
    expect(formatPeriod(null, '2026-12-31T23:59', now)).toBe('31-dekabrgacha');
    expect(formatPeriod(null, null, now)).toBe('Muddatsiz');
    expect(formatDateTime('2026-12-01T09:05')).toBe('1-dekabr 2026, 09:05');
  });
});

describe('rasm o‘lchami va qirqish (C: noto‘g‘ri o‘lcham)', () => {
  it('tavsiyaga mos rasm — ogohlantirishsiz', () => {
    expect(checkImageSize('desktop', { width: 1440, height: 560 }).message).toBeNull();
    expect(checkImageSize('desktop', { width: 2560, height: 996 }).message).toBeNull();
    expect(checkImageSize('mobile', { width: 750, height: 560 }).message).toBeNull();
  });

  it('kichik va nisbati boshqa rasm — sababi bilan', () => {
    expect(checkImageSize('desktop', { width: 1200, height: 467 })).toMatchObject({ small: true, ratio: false });
    expect(checkImageSize('desktop', { width: 2000, height: 2000 })).toMatchObject({ small: false, ratio: true });
    expect(checkImageSize('mobile', { width: 400, height: 800 }).message).toBe(
      'Rasm 400×800 — tavsiya 750×560: kichik (xira koʻrinadi) va nisbati boshqa — saytda chetlari qirqiladi',
    );
  });

  it('saytda ko‘rinadigan qism — markazdan, kartochka nisbatida', () => {
    const wide = coverCrop({ width: 1440, height: 560 }, SITE_IMAGE_BOX.desktop.wide);
    expect(wide.height).toBe(1);
    expect(wide.width).toBeCloseTo(596 / 420 / (1440 / 560), 6);
    expect(wide.x).toBeCloseTo((1 - wide.width) / 2, 6);
    const square = coverCrop({ width: 800, height: 800 }, SITE_IMAGE_BOX.desktop.wide);
    expect(square).toMatchObject({ x: 0, width: 1 });
    expect(square.height).toBeCloseTo(420 / 596, 6);
    expect(square.y).toBeCloseTo((1 - 420 / 596) / 2, 6);
  });

  it('saytdagi kartochka kengligi ekranga bog‘liq: eng keng (1280 px+) va eng tor (900 px) holat', () => {
    // Sayt: (min(vw, 1280) − 64 padding − 24 oraliq) / 2 × 420; telefonda 116×184, 380 px dan torda 100×184
    expect(SITE_IMAGE_BOX.desktop.wide).toEqual({ width: (1280 - 64 - 24) / 2, height: 420 });
    expect(SITE_IMAGE_BOX.desktop.narrow).toEqual({ width: (900 - 64 - 24) / 2, height: 420 });
    expect(SITE_IMAGE_BOX.mobile).toEqual({ wide: { width: 116, height: 184 }, narrow: { width: 100, height: 184 } });
    const narrow = coverCrop({ width: 1440, height: 560 }, SITE_IMAGE_BOX.desktop.narrow);
    expect(narrow.width).toBeCloseTo(406 / 420 / (1440 / 560), 6);
    // Tor ekranda ko'rinadigan qism keng ekrandagining ichida
    const wide = coverCrop({ width: 1440, height: 560 }, SITE_IMAGE_BOX.desktop.wide);
    expect(narrow.x).toBeGreaterThan(wide.x);
    expect(narrow.x + narrow.width).toBeLessThan(wide.x + wide.width);
  });
});

describe('havola (C: noto‘g‘ri havola) — API qoidasi', () => {
  it.each(['/promotions', '/catalog/kiyim?sort=new', 'https://t.me/nafis_uz'])('%s — to‘g‘ri', (value) => {
    expect(isSafeLink(value)).toBe(true);
    expect(linkProblem(value)).toBeNull();
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,x',
    '//evil.uz',
    'promotions',
    'https://user:pw@x.uz',
    '/a b',
    '/a\\b',
    // `new URL` ularni https://t.me/x ga aylantiradi, lekin sayt `^https://` ni talab qiladi — havola ishlamaydi
    'https:/t.me/x',
    'https:t.me/x',
  ])('%s — rad', (value) => {
    expect(isSafeLink(value)).toBe(false);
    expect(linkProblem(value)).toBe(LINK_MESSAGE);
  });

  it('tilli yo‘l (/uz/…, /ru/…) — sayt tilni o‘zi qo‘shadi, tilsiz yozish so‘raladi', () => {
    expect(linkProblem('/uz/catalog/kiyim')).toBe('Havolani tilsiz yozing — sayt tilni oʻzi qoʻshadi: /catalog/kiyim');
    expect(linkProblem('/RU?x=1')).toBe('Havolani tilsiz yozing — sayt tilni oʻzi qoʻshadi: /?x=1');
    expect(linkProblem('/ru')).toBe('Havolani tilsiz yozing — sayt tilni oʻzi qoʻshadi: /');
    // So'z boshi tasodifan uz/ru bilan boshlansa — tegilmaydi
    expect(linkProblem('/uzum')).toBeNull();
    expect(linkProblem('/russia-sale')).toBeNull();
  });

  it('xato xabaridagi misol havola — yangi brend nomi bilan (API xabari bilan bir xil matn), o‘zi ham to‘g‘ri', () => {
    expect(LINK_MESSAGE).toBe(
      'Havola https:// yoki / bilan boshlanishi kerak (masalan, /promotions yoki https://t.me/tarvuz_market)',
    );
    expect(linkProblem('https://t.me/tarvuz_market')).toBeNull();
  });

  it('http:// — alohida tushuntirish; bo‘sh — xato emas', () => {
    expect(linkProblem('http://nafis.uz')).toBe('Havola https:// bilan boshlanishi kerak (http:// xavfsiz emas)');
    expect(linkProblem('  ')).toBeNull();
    expect(linkProblem(`/${'a'.repeat(500)}`)).toBe('Koʻpi bilan 500 belgi');
  });

  it('a3-rv-R2: yashirin yoki yoʻq kategoriyaga olib boradigan banner saytda chiqmaydi (API `deadCategoryTarget`)', () => {
    const of = (targetType: Banner['targetType'], ...codes: string[]) =>
      deadCategoryTarget({ targetType, warnings: codes.map((code) => ({ code, message: code })) });
    expect(of('CATEGORY', 'TARGET_HIDDEN')).toBe('HIDDEN');
    expect(of('URL', 'RU_MISSING', 'TARGET_HIDDEN')).toBe('HIDDEN');
    expect(of('CATEGORY', 'TARGET_MISSING')).toBe('MISSING');
    expect(of('URL', 'TARGET_MISSING')).toBe('MISSING');
    // Aksiya va mahsulot banneri chiqadi — faqat hech qayerga olib bormaydi
    expect(of('PROMOTION', 'TARGET_MISSING')).toBeNull();
    expect(of('PRODUCT', 'TARGET_MISSING')).toBeNull();
    expect(of('URL', 'NO_MOBILE_IMAGE')).toBeNull();
  });
});

describe('panel manzili', () => {
  it('?id, ?new, ?promotion (ADM-08)', () => {
    expect(parseEditor(new URLSearchParams('id=3'))).toEqual({ mode: 'edit', id: 3 });
    expect(parseEditor(new URLSearchParams('new=1'))).toEqual({ mode: 'new', promotionId: null });
    expect(parseEditor(new URLSearchParams('promotion=5'))).toEqual({ mode: 'new', promotionId: 5 });
    expect(parseEditor(new URLSearchParams('id=abc'))).toBeNull();
    expect(parseEditor(new URLSearchParams(''))).toBeNull();
    expect(editorKey('?id=3&x=1')).toBe('edit:3');
  });

  it('saqlanmagan forma: boshqa bannerga yoki ro‘yxatga o‘tish to‘xtatiladi, boshqa parametr — yo‘q', () => {
    const loc = (search: string, pathname = '/banners') => ({ pathname, search, hash: '', state: null, key: search });
    const block = (from: string, to: string, path?: string) =>
      leavesEditor({ currentLocation: loc(from), nextLocation: loc(to, path), historyAction: 'PUSH' as never });
    expect(block('?id=1', '?id=2')).toBe(true);
    expect(block('?id=1', '')).toBe(true);
    expect(block('?id=1', '?id=1', '/products')).toBe(true);
    expect(block('?id=1', '?id=1&tab=ru')).toBe(false);
  });
});

describe('forma ↔ API', () => {
  const banner = {
    id: 3,
    titleUz: 'Kuzgi aksiya',
    titleRu: null,
    buttonTextUz: 'Koʻrish',
    buttonTextRu: null,
    targetType: 'PROMOTION',
    promotionId: 1,
    categoryId: null,
    productId: null,
    url: null,
    target: { type: 'PROMOTION', name: 'Kuzgi aksiya', path: '/promotions?promotion=1' },
    desktopImage: { mediaId: 41, url: 'u', thumbnailUrl: 'u', width: 1440, height: 560, status: 'READY' },
    mobileImage: null,
    backgroundColor: null,
    position: 0,
    isActive: true,
    startsAt: '2026-10-31T19:00:00.000Z',
    endsAt: null,
    startsAtLocal: '2026-11-01T00:00',
    endsAtLocal: null,
    state: 'ACTIVE',
    stateLabel: 'Faol',
    warnings: [],
    updatedAt: '',
  } satisfies Banner;

  it('bo‘sh matn → null, matn kesiladi, faqat tanlangan turdagi manzil', () => {
    const values = {
      ...bannerToValues(banner),
      titleUz: '  Yangi  ',
      titleRu: '   ',
      targetType: 'URL' as const,
      url: ' /promotions ',
    };
    expect(valuesToInput(values)).toMatchObject({
      titleUz: 'Yangi',
      titleRu: null,
      targetType: 'URL',
      promotionId: null,
      url: '/promotions',
      desktopImageId: 41,
      mobileImageId: null,
      backgroundColor: null,
      startsAt: '2026-11-01T00:00',
    });
  });

  it('PATCH — faqat o‘zgargan maydonlar; manzil turi o‘zgarsa — turi va manzili birga', () => {
    const before = valuesToInput(bannerToValues(banner));
    expect(changedFields({ ...before, titleRu: 'Осень' }, before)).toEqual({ titleRu: 'Осень' });
    expect(changedFields({ ...before, promotionId: 2 }, before)).toEqual({ targetType: 'PROMOTION', promotionId: 2 });
    expect(changedFields({ ...before, targetType: 'URL', promotionId: null, url: '/x' }, before)).toEqual({
      targetType: 'URL',
      promotionId: null,
      url: '/x',
    });
    expect(changedFields(before, before)).toEqual({});
  });

  it('yangi banner: aksiyadan ochilganda aksiya tanlangan, rang — brend', () => {
    expect(emptyBannerValues(5)).toMatchObject({
      targetType: 'PROMOTION',
      promotionId: 5,
      backgroundColor: '#1F3A2E',
      isActive: true,
    });
    expect(formFieldOf('desktopImageId')).toBe('desktopImage');
    expect(formFieldOf('endsAt')).toBe('endsAt');
    expect(formFieldOf('ids')).toBeNull();
  });
});
