import { describe, expect, it } from 'vitest';
import {
  BANNER_DESIGNS,
  BANNER_HEIGHT,
  BANNER_ICON_PATHS,
  BANNER_ICONS,
  BANNER_WIDTH,
  bannerFileName,
  textsFromName,
  type BannerDesign,
} from './designs';
import {
  clampLines,
  containTarget,
  coverSource,
  fitParagraph,
  fitTitle,
  resolveFit,
  sceneFor,
  wrapWords,
  type Box,
} from './layout';

/** Har harf `size * 0.6` kenglikda (bo'shliq ham) — o'lchov brauzersiz */
const measureAt = (text: string, size: number) => [...text].length * size * 0.6;
const at = (size: number) => (text: string) => measureAt(text, size);

const inside = (inner: Box, outer: Box) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.w <= outer.x + outer.w &&
  inner.y + inner.h <= outer.y + outer.h;
const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const CANVAS: Box = { x: 0, y: 0, w: BANNER_WIDTH, h: BANNER_HEIGHT };

describe('dizaynlar', () => {
  it('6 ta, nomi va id si takrorlanmaydi, har bir joylashuv bor', () => {
    expect(BANNER_DESIGNS).toHaveLength(6);
    expect(new Set(BANNER_DESIGNS.map((design) => design.id)).size).toBe(6);
    expect(new Set(BANNER_DESIGNS.map((design) => design.name)).size).toBe(6);
    expect(new Set(BANNER_DESIGNS.map((design) => design.layout))).toEqual(
      new Set(['left', 'right', 'wide', 'circle']),
    );
  });

  it('har bir belgining chizig‘i bor', () => {
    for (const icon of BANNER_ICONS) expect(BANNER_ICON_PATHS[icon].length).toBeGreaterThan(0);
  });
});

describe('sceneFor — banner joylari', () => {
  const layouts = ['left', 'right', 'wide', 'circle'] as const;

  it.each(layouts)('%s: surat, afzalliklar va tugma bir-birini yopmaydi, banner ichida', (layout) => {
    for (const count of [1, 2, 3]) {
      const scene = sceneFor(layout, count);
      const cta: Box = { x: 0, y: scene.ctaTop, w: BANNER_WIDTH, h: 82 };
      expect(inside(scene.photo, CANVAS)).toBe(true);
      expect(scene.photo.y).toBeGreaterThanOrEqual(scene.header.bottom);
      expect(overlaps(scene.photo, cta)).toBe(false);
      expect(scene.features.cells).toHaveLength(count);
      for (const cell of scene.features.cells) {
        expect(inside(cell, CANVAS)).toBe(true);
        expect(overlaps(cell, scene.photo)).toBe(false);
        expect(overlaps(cell, cta)).toBe(false);
      }
      const [first, second] = scene.features.cells;
      if (first && second) expect(overlaps(first, second)).toBe(false);
    }
  });

  it('afzallik yo‘q — katak ham yo‘q', () => {
    expect(sceneFor('left', 0).features.cells).toEqual([]);
  });

  it('doira — eni va bo‘yi teng', () => {
    const { photo } = sceneFor('circle', 3);
    expect(photo.shape).toBe('circle');
    expect(photo.w).toBe(photo.h);
    expect(photo.radius).toBe(photo.w / 2);
  });
});

describe('matnni joylash', () => {
  it('wrapWords: kenglikka sig‘dirib qatorlarga; sig‘masa — null', () => {
    expect(wrapWords(['aa', 'bb', 'cc'], at(10), 30, 3)).toEqual([['aa', 'bb'], ['cc']]);
    expect(wrapWords(['aa', 'bb', 'cc'], at(10), 30, 1)).toBeNull();
    expect(wrapWords(['aaaaaa'], at(10), 30, 3)).toBeNull();
  });

  it('fitTitle: qisqa nom — eng katta shriftda bir qatorda', () => {
    const fit = fitTitle('GOLD FLY', measureAt, {
      maxWidth: 1080,
      maxHeight: 300,
      maxLines: 3,
      maxSize: 118,
      minSize: 48,
      lineHeight: 0.95,
    });
    expect(fit).toEqual({ size: 118, lines: [['GOLD', 'FLY']] });
  });

  it('fitTitle: uzun nom — shrift kichrayadi, qatorlar balandlikka sig‘adi', () => {
    const options = { maxWidth: 1080, maxHeight: 206, maxLines: 3, maxSize: 118, minSize: 48, lineHeight: 0.95 };
    const fit = fitTitle('TONGKAT ALI PLATINUM KAPSULALARI ERKAKLAR UCHUN', measureAt, options);
    expect(fit.size).toBeLessThan(118);
    expect(fit.lines.length * fit.size * options.lineHeight).toBeLessThanOrEqual(options.maxHeight);
    for (const line of fit.lines) expect(measureAt(line.join(' '), fit.size)).toBeLessThanOrEqual(options.maxWidth);
    expect(fit.lines.flat().join(' ')).toBe('TONGKAT ALI PLATINUM KAPSULALARI ERKAKLAR UCHUN');
  });

  it('fitTitle: hech qanday shriftda sig‘masa — eng kichigida, oxiri «…»', () => {
    const fit = fitTitle('A'.repeat(200), measureAt, {
      maxWidth: 1080,
      maxHeight: 60,
      maxLines: 3,
      maxSize: 118,
      minSize: 48,
      lineHeight: 0.95,
    });
    expect(fit.size).toBe(48);
    expect(fit.lines).toHaveLength(1);
    const line = fit.lines[0]!.join(' ');
    expect(line.endsWith('…')).toBe(true);
    expect(measureAt(line, 48)).toBeLessThanOrEqual(1080);
  });

  it('fitTitle: bo‘sh — qatorsiz', () => {
    expect(
      fitTitle('   ', measureAt, { maxWidth: 1, maxHeight: 1, maxLines: 1, maxSize: 10, minSize: 5, lineHeight: 1 })
        .lines,
    ).toEqual([]);
  });

  it('fitParagraph: afzallik matni — so‘z bo‘linmaydi, sig‘masa shrift kichrayadi', () => {
    const fit = fitParagraph('Toshkent va viloyatlarga yetkazamiz', measureAt, {
      maxWidth: 188,
      maxLines: 4,
      maxSize: 28,
      minSize: 20,
    });
    expect(fit.lines.length).toBeLessThanOrEqual(4);
    for (const line of fit.lines) expect(measureAt(line, fit.size)).toBeLessThanOrEqual(188);
    expect(fit.lines.join(' ')).toBe('Toshkent va viloyatlarga yetkazamiz');
  });

  it('clampLines: juda uzun so‘z harflab bo‘linadi, sig‘maganining oxiri «…»', () => {
    const lines = clampLines(['abcdefghij', 'klm'], at(10), 30, 2);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe('abcde');
    expect(lines[1]!.endsWith('…')).toBe(true);
    for (const line of lines) expect(measureAt(line, 10)).toBeLessThanOrEqual(30);
  });

  it('clampLines: sig‘sa — o‘zgarishsiz', () => {
    expect(clampLines(['ab', 'cd'], at(10), 20, 2)).toEqual(['ab', 'cd']);
    expect(clampLines(['ab', 'cd'], at(10), 30, 2)).toEqual(['ab cd']);
  });
});

describe('suratni joylash', () => {
  it('resolveFit: avtomatik — nisbati yaqin bo‘lsa to‘ldiradi, uzoq bo‘lsa butunligicha', () => {
    expect(resolveFit('auto', 0.8, 790 / 830)).toBe('cover');
    expect(resolveFit('auto', 1, 790 / 830)).toBe('cover');
    expect(resolveFit('auto', 16 / 9, 790 / 830)).toBe('contain');
    expect(resolveFit('auto', 9 / 16, 790 / 830)).toBe('contain');
    expect(resolveFit('auto', Number.NaN, 1)).toBe('contain');
    expect(resolveFit('cover', 16 / 9, 1)).toBe('cover');
    expect(resolveFit('contain', 1, 1)).toBe('contain');
  });

  it('coverSource: o‘rtasidan, joy nisbatida kesadi', () => {
    expect(coverSource(2000, 1000, { x: 0, y: 0, w: 500, h: 500 })).toEqual({ x: 500, y: 0, w: 1000, h: 1000 });
    expect(coverSource(1000, 2000, { x: 0, y: 0, w: 500, h: 500 })).toEqual({ x: 0, y: 500, w: 1000, h: 1000 });
  });

  it('containTarget: butunligicha, joyning o‘rtasida', () => {
    expect(containTarget(2000, 1000, { x: 100, y: 100, w: 500, h: 500 })).toEqual({ x: 100, y: 225, w: 500, h: 250 });
  });
});

describe('textsFromName — nomdan sarlavha va yorliq', () => {
  it.each([
    ['Spanish Gold Fly — ayollar uchun tomchilar', 'Spanish Gold Fly', 'Ayollar uchun tomchilar'],
    ['Atir, 50 ml, ayollar uchun', 'Atir', '50 ml, ayollar uchun'],
    ['Musk Tahara atiri (Boutique)', 'Musk Tahara atiri', ''],
    ['Tutti Frutti taʼmli lubrikant (OraLove)', 'Tutti Frutti taʼmli lubrikant', ''],
    ['Erkaklar uchun vakuum nasos', 'Erkaklar uchun vakuum nasos', ''],
    ['  Klassik   soat - kumush rang ', 'Klassik soat', 'Kumush rang'],
    ['', '', ''],
    // Qavs ichidagi vergul yoki tire nomni bo'lmaydi
    ['Krem (50 ml, SPF 30)', 'Krem', ''],
    ['Atir (erkaklar - ayollar) 100 ml', 'Atir 100 ml', ''],
    ['(Sovgʻa) — toʻplam', 'toʻplam', ''],
    ['(Sovgʻa)', 'Sovgʻa', ''],
  ])('%s', (name, title, tag) => {
    expect(textsFromName(name)).toEqual({ title, tag });
  });

  it('uzun sarlavha — soʻz oʻrtasidan emas, «…» bilan (60 belgigacha)', () => {
    const { title } = textsFromName(
      'Bolalar uchun rivojlantiruvchi oʻyinchoq toʻplami yogʻoch kubiklar va raqamlar 50 dona',
    );
    expect(title).toBe('Bolalar uchun rivojlantiruvchi oʻyinchoq toʻplami yogʻoch…');
    expect(title.length).toBeLessThanOrEqual(60);
  });

  it('uzun yorliq — tashlanadi (sarlavha qoladi)', () => {
    expect(textsFromName('Krem — juda uzun tavsif matni, bannerdagi yorliqqa sig‘maydi')).toEqual({
      title: 'Krem',
      tag: '',
    });
  });
});

describe('bannerFileName', () => {
  const design = BANNER_DESIGNS[0] as BannerDesign;
  it('nomdan lotin harflari, oʻzbekcha apostrofsiz', () => {
    expect(bannerFileName('Goʻzallik — Gold Fly!', design)).toBe('banner-gozallik-gold-fly-gold.jpg');
    expect(bannerFileName('Шпанская мушка', design)).toBe('banner-gold.jpg');
    expect(bannerFileName('', design)).toBe('banner-gold.jpg');
  });
});
