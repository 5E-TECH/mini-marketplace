import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { getMessages, getT } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { I18nProvider } from '@/i18n/provider';
import type { MenuCategory, ShopInfo } from '@/lib/api/types';
import { fitHeaderNav } from './HeaderNav';
import { MobileMenu } from './MobileMenu';
import { SiteHeader } from './SiteHeader';

/*
 * FE-02 (Q: header maketga mos; C: ko'p kategoriya — header buzilmaydi): desktop sarlavha har qanday enda bitta
 * qatorda — sig'magan kategoriyalar «Yana» ga o'tadi. Mobil menyu: aloqa tugmalari 360–430 px da to'liq o'qiladi.
 */

const navigation = vi.hoisted(() => ({ pathname: '/uz' }));
vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const shop: ShopInfo = {
  name: 'Nafis',
  phone: '+998712000000',
  telegram: 'nafis_uz',
  instagram: 'nafis.uz',
  facebook: null,
  youtube: null,
  tiktok: null,
  address: null,
  workingHours: null,
};

const category = (slug: string, name: string): MenuCategory => ({
  slug,
  name,
  icon: null,
  showOnHome: true,
  count: 3,
  children: [],
});

/** Seed'dagi 5 ta yuqori kategoriya va admin qo'shgan oltinchisi (a3-01: «Bolalar uchun») */
const SIX = [
  category('kiyim', 'Kiyim'),
  category('poyabzal', 'Poyabzal'),
  category('aksessuarlar', 'Aksessuarlar'),
  category('uy-uchun', 'Uy uchun'),
  category('gozallik', 'Goʻzallik'),
  category('bolalar', 'Bolalar uchun'),
];
const SEED = SIX.slice(0, 5);
const SEED_RU = [
  category('kiyim', 'Одежда'),
  category('poyabzal', 'Обувь'),
  category('aksessuarlar', 'Аксессуары'),
  category('uy-uchun', 'Для дома'),
  category('gozallik', 'Красота'),
];

function wrap(ui: ReactNode, locale: Locale = 'uz') {
  return render(
    <I18nProvider locale={locale} messages={getMessages(locale)}>
      {ui}
    </I18nProvider>,
  );
}

describe('fitHeaderNav', () => {
  const base = { gap: 22, promo: 102, more: 82 };

  it('hammasi sig‘sa — hammasi qatorda, «Yana» yo‘q', () => {
    expect(fitHeaderNav({ ...base, available: 600, items: [50, 80, 80] })).toBe(3);
    // Aynan sig'adi: 50 + 22 + 80 + 22 + 80 + 102
    expect(fitHeaderNav({ ...base, available: 356, items: [50, 80, 80] })).toBe(3);
  });

  it('sig‘masa — «Yana» va «Aksiyalar» uchun joy qoldirib, boshidan sig‘ganicha', () => {
    // 545 − 102 − 82 = 361: 50 + 22 + 80 + 22 + 80 = 254, keyingisi 254 + 22 + 120 = 396 > 361
    expect(fitHeaderNav({ ...base, available: 545, items: [50, 80, 80, 120, 80, 130] })).toBe(3);
    // Bitta px yetmasa ham — oxirgisi «Yana» ga (yarim ko'rinib qolmaydi): 355 − 102 − 82 = 171 → 50 + 22 + 80
    expect(fitHeaderNav({ ...base, available: 355, items: [50, 80, 80] })).toBe(2);
  });

  it('juda tor — hammasi «Yana» ichida; «Aksiyalar» yo‘q bo‘lsa uning joyi ham kategoriyalarga', () => {
    expect(fitHeaderNav({ ...base, available: 150, items: [50, 80] })).toBe(0);
    // 151 − 82 = 69 → «Kiyim» (50) sig'adi
    expect(fitHeaderNav({ ...base, promo: 0, available: 151, items: [50, 80] })).toBe(1);
  });
});

/* ---------- O'lchamlar (jsdom'da CSS va joylashuv yo'q) ---------- */

interface Layout {
  /** Oyna eni: qator eni — `max-w-[1280px]` bilan, oraliq va qidiruv eni — shu endagi klassdan */
  viewport: number;
  /**
   * Klassik aylantirish chizig'i (Windows, Linux Chrome, sichqonchali macOS; uzun sahifada ~17 px): sahifa eni
   * shuncha tor, media-so'rovlar (`lg:` va h.k.) esa oyna enidan
   */
  scrollbar?: number;
  /** Til va savat: uz 190, ru 210 px; savat soni nishoni bilan «2» +28, «12» +32, «99+» +40 px */
  actions: number;
}

/** globals.css dagi `--breakpoint-*` */
const BREAKPOINTS: Record<string, number> = { sm: 600, md: 900, lg: 1200, xl: 1280 };

/**
 * Elementning o'z Tailwind klassidan qiymat — `viewport` enda amalda bo'lgani (`gap-x-6 lg:gap-x-8` → 1440 da
 * «8»). O'lchamlar qo'lda yozilmaydi: komponentdagi oraliq, qidiruv eni yoki logotip balandligi o'zgarsa, test ham
 * shuni ko'radi (QA a3-rv-R3 oldingi testlar logotipni 85 px va qidiruvni 240 px deb qotirib qo'ygani uchun o'tib ketgan)
 */
function twValue(element: Element, utility: string, viewport: number): string | null {
  let value: string | null = null;
  let from = -1;
  for (const token of (element.getAttribute('class') ?? '').split(/\s+/)) {
    const parts = token.split(':');
    const base = parts.pop()!;
    if (!base.startsWith(`${utility}-`) || parts.some((variant) => !(variant in BREAKPOINTS))) continue;
    const min = parts.length ? BREAKPOINTS[parts[0]!]! : 0;
    if (viewport >= min && min > from) {
      value = base.slice(utility.length + 1);
      from = min;
    }
  }
  return value;
}

/** `6` → 24 (spacing 4 px), `[22px]` → 22 */
function twPx(element: Element, utility: string, viewport: number): number {
  const value = twValue(element, utility, viewport);
  if (value === null) return 0;
  const arbitrary = /^\[(\d+(?:\.\d+)?)px\]$/.exec(value);
  if (arbitrary) return Number(arbitrary[1]);
  expect(value).toMatch(/^\d+(\.\d+)?$/);
  return Number(value) * 4;
}

/**
 * Brauzerdagi haqiqiy enlar (Chrome, Inter 15 px; QA a3-rv-R3 o'lchovi, test stend): seed kategoriyalari, «Aksiyalar»,
 * «Yana» tugmasi (chevron bilan) va qidiruv matnlari. Boshqa matn — 10 px × harflar soni
 */
const TEXT_WIDTH: Record<string, number> = {
  Kiyim: 41,
  Poyabzal: 66,
  Aksessuarlar: 94,
  'Uy uchun': 69,
  Goʻzallik: 62,
  Одежда: 64,
  Обувь: 46,
  Аксессуары: 92,
  'Для дома': 76,
  Красота: 64,
  Aksiyalar: 71,
  Акции: 49,
  Yana: 56,
  Ещё: 51,
  'Mahsulot yoki artikul qidirish': 191,
  'Поиск по названию или артикулу': 234,
  'Mahsulot yoki artikul': 139,
  'Товар или артикул': 132,
};
const textWidth = (text: string | null | undefined) => TEXT_WIDTH[text ?? ''] ?? (text ?? '').length * 10;

/** Logotip eni: balandlik klassidan (`h-6` → 24 px) × SVG nisbati (viewBox) */
function logoWidth(link: Element, viewport: number) {
  const svg = link.querySelector('svg')!;
  const [, , width, height] = svg.getAttribute('viewBox')!.split(' ').map(Number);
  return (twPx(svg, 'h', viewport) * width!) / height!;
}

function stubLayout(layout: Layout) {
  // Desktop qatoridagi kategoriyalar (mobil menyu oynasida ham `nav` bor)
  const nav = () => document.querySelector('header .md\\:flex > nav') as HTMLElement;
  const row = () => nav().parentElement as HTMLElement;
  const list = () => nav().firstElementChild as HTMLElement;
  const more = () => nav().querySelector('[aria-expanded]')?.parentElement as HTMLElement;

  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    let width = 0;
    const vp = layout.viewport;
    if (this === row()) width = Math.min(vp - (layout.scrollbar ?? 0), twPx(row(), 'max-w', vp));
    // Logotip — qatordagi birinchi element (nomi brendga bog'liq emas)
    else if (this === row().firstElementChild) width = logoWidth(this, vp);
    else if (this.parentElement === row() && this.querySelector('a[href$="/cart"]')) width = layout.actions;
    // Kategoriyalar (ro'yxat boshidagi eni 0 li tirgakning matni yo'q — 0)
    else if (this.parentElement === list()) width = this.textContent ? textWidth(this.textContent) : 0;
    else if (this === more()) width = textWidth(this.querySelector('button')?.textContent);
    else if (this.parentElement === nav() && this.tagName === 'A') width = textWidth(this.textContent);
    return { width, height: 44, top: 0, left: 0, right: width, bottom: 44, x: 0, y: 0, toJSON: () => ({}) };
  });
  const computed = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => {
    const style = computed(element);
    const vp = layout.viewport;
    const flex = (twValue(element, 'flex', vp) ?? '').match(/^\[(\d+)_(\d+)_(\d+)px\]$/);
    const values: Record<string, string> =
      element === row()
        ? { paddingLeft: `${twPx(element, 'px', vp)}px`, paddingRight: `${twPx(element, 'px', vp)}px` }
        : element.getAttribute('role') === 'search'
          ? { flexGrow: flex?.[1] ?? '0', minWidth: `${twPx(element, 'min-w', vp)}px` }
          : element.tagName === 'TEMPLATE'
            ? { display: 'none' }
            : {};
    if (element === row() || element === nav() || element === list()) {
      values.columnGap = `${twPx(element, 'gap-x', vp)}px`;
    }
    return new Proxy(style, {
      get: (target, key: string) => {
        if (key in values) return values[key];
        const value: unknown = Reflect.get(target, key);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  });
}

function renderHeader(categories: MenuCategory[], locale: Locale = 'uz') {
  return wrap(
    <SiteHeader
      locale={locale}
      t={getT(locale)}
      categories={categories}
      promo={{ names: 'Kuzgi aksiya', badge: '−20%' }}
      pages={[]}
      shop={shop}
    />,
    locale,
  );
}

const categoriesNav = () => screen.getByRole('navigation', { name: /Kategoriyalar|Категории/ });
/** Qatorda ko'rinadigan havolalar (sig'maganlari `invisible` — brauzerda ko'rinmaydi va Tab ularga bormaydi) */
const visibleLinks = () => {
  const nav = categoriesNav();
  return within(nav)
    .getAllByRole('link')
    .filter((link) => link.parentElement === nav || link.parentElement === nav.firstElementChild)
    .filter((link) => !link.classList.contains('invisible'))
    .map((link) => link.textContent);
};
/** Tab tartibi: ko'rinadigan havola va tugmalar DOM tartibida */
const tabOrder = () =>
  Array.from(categoriesNav().querySelectorAll<HTMLElement>('a, button'))
    .filter((item) => !item.classList.contains('invisible') && !item.closest('[hidden], .invisible'))
    .map((item) => item.textContent);

afterEach(() => vi.restoreAllMocks());

describe('SiteHeader — bitta qator', () => {
  it('a3-01: 1440 px, 6 kategoriya («Bolalar uchun») — sig‘maganlari «Yana» ichida, qator ikkiga bo‘linmaydi', () => {
    stubLayout({ viewport: 1440, actions: 190 });
    renderHeader(SIX);
    // Qator o'ralmaydi (ilgari `flex-wrap` — til va savat ikkinchi qatorga tushardi)
    const row = categoriesNav().parentElement!;
    expect(row).not.toHaveClass('flex-wrap');
    expect(row).toHaveClass('md:flex');
    // 1280 − 64 − 191.6 (logo) − 200 (qidiruv) − 190 − 3 × 20 = 574.4 < 572 + 93 → «Yana» bilan 574.4 − 93 − 78 =
    // 403.4: Kiyim, Poyabzal, Aksessuarlar, Uy uchun (336; «Goʻzallik» bilan 420)
    expect(visibleLinks()).toEqual(['Kiyim', 'Poyabzal', 'Aksessuarlar', 'Uy uchun', 'Aksiyalar']);

    const more = within(categoriesNav()).getByRole('button', { name: 'Yana' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    const panel = document.getElementById(more.getAttribute('aria-controls')!)!;
    expect(panel).not.toBeVisible();

    fireEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(panel).toBeVisible();
    expect(
      within(panel)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['Goʻzallik', '/uz/catalog/gozallik'],
      ['Bolalar uchun', '/uz/catalog/bolalar'],
    ]);
    // Tab tartibi: ko'rinadigan kategoriyalar → «Yana» → ro'yxat → «Aksiyalar»
    expect(tabOrder()).toEqual([
      'Kiyim',
      'Poyabzal',
      'Aksessuarlar',
      'Uy uchun',
      'Yana',
      'Goʻzallik',
      'Bolalar uchun',
      'Aksiyalar',
    ]);

    // Esc — yopiladi, fokus tugmaga qaytadi
    within(panel).getAllByRole('link')[0]!.focus();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(more).toHaveFocus();

    // Tashqarini bosish ham yopadi
    fireEvent.click(more);
    fireEvent.pointerDown(document.body);
    expect(more).toHaveAttribute('aria-expanded', 'false');
  });

  it('s1-home-nav-04: 1024 px, 5 kategoriya — qator bitta, sig‘maganlari «Yana» da; keng ekranda hammasi qatorda', () => {
    stubLayout({ viewport: 1024, actions: 190 });
    renderHeader(SEED);
    // 1024 − 64 − 191.6 − 200 − 190 − 60 = 318.4 → 318.4 − 93 − 78 = 147.4: «Kiyim» + «Poyabzal» (129)
    expect(visibleLinks()).toEqual(['Kiyim', 'Poyabzal', 'Aksiyalar']);
    expect(within(categoriesNav()).getByRole('button', { name: 'Yana' })).toBeInTheDocument();
  });

  describe('QA a3-rv-R3: 192 px li «Tarvuz market» logotipi bilan seed’dagi 5 kategoriya ≥ 1280 px da qatorda', () => {
    const SEED_ROW = ['Kiyim', 'Poyabzal', 'Aksessuarlar', 'Uy uchun', 'Goʻzallik', 'Aksiyalar'];
    const SEED_ROW_RU = ['Одежда', 'Обувь', 'Аксессуары', 'Для дома', 'Красота', 'Акции'];

    it('logotip 24 px (≥ 20 px, bir qatorli), qisqarmaydi; qator oralig‘i va qidiruv eni har qanday enda bir xil', () => {
      stubLayout({ viewport: 1440, actions: 190 });
      renderHeader(SEED);
      const row = categoriesNav().parentElement!;
      const logo = row.firstElementChild!;
      expect(logo).toHaveClass('shrink-0');
      expect(twPx(logo.querySelector('svg')!, 'h', 1440)).toBe(24);
      expect(logoWidth(logo, 1440)).toBeCloseTo(191.6, 1);
      const search = within(row).getByRole('search');
      for (const viewport of [900, 1024, 1185, 1280, 1440, 1920]) {
        // 20 px: logotip atrofidagi bo'sh joy talabidan (balandligining yarmi — 12 px) katta, maketdagi 32 px emas
        expect(twPx(row, 'gap-x', viewport)).toBe(20);
        expect(twPx(search, 'min-w', viewport)).toBe(200);
        // Boshlang'ich eni = eng kichik eni: qator to'lganda kategoriyalar qisqarmaydi (qidiruv o'z eniga qadar o'sadi)
        expect(twValue(search, 'flex', viewport)).toBe('[1_1_200px]');
      }
    });

    it.each([1280, 1366, 1440, 1920])('%i px — uz va ru: hammasi qatorda, «Yana» yo‘q', (viewport) => {
      stubLayout({ viewport, actions: 190 });
      const uz = renderHeader(SEED);
      // 1280 − 64 − 191.6 − 200 − 190 − 3 × 20 = 574.4 ≥ 420 + 93 (zaxira 61). Oldin (32 px, 240 px): 498.4 — 3 tasi
      expect(visibleLinks()).toEqual(SEED_ROW);
      expect(within(categoriesNav()).queryByRole('button')).toBeNull();
      uz.unmount();
      vi.restoreAllMocks();

      stubLayout({ viewport, actions: 210 });
      renderHeader(SEED_RU, 'ru');
      // 1280 − 64 − 191.6 − 200 − 210 − 60 = 554.4 ≥ 430 + 71 (zaxira 53). Oldin: 478.4 — 3 tasi
      expect(visibleLinks()).toEqual(SEED_ROW_RU);
      expect(within(categoriesNav()).queryByRole('button')).toBeNull();
    });

    it('savatda mahsulot bor (soni nishoni +28 px) — 1280 px da ham hammasi qatorda', () => {
      stubLayout({ viewport: 1280, actions: 190 + 28 });
      const uz = renderHeader(SEED);
      expect(visibleLinks()).toEqual(SEED_ROW);
      uz.unmount();
      vi.restoreAllMocks();

      stubLayout({ viewport: 1280, actions: 210 + 28 });
      renderHeader(SEED_RU, 'ru');
      // 554.4 − 28 = 526.4 ≥ 501
      expect(visibleLinks()).toEqual(SEED_ROW_RU);
    });

    it.each([
      ['2', 28],
      ['12', 32],
    ])(
      '1280 px oynada klassik aylantirish chizig‘i (sahifa 1263 px) va savatda «%s» — uz va ru da ham hammasi qatorda',
      (_badge, badge) => {
        stubLayout({ viewport: 1280, scrollbar: 17, actions: 190 + badge });
        const uz = renderHeader(SEED);
        // 1263 − 64 − 191.6 − 200 − 190 − 60 = 557.4 ≥ 513 (zaxira 44 — «12» bilan ham 12)
        expect(visibleLinks()).toEqual(SEED_ROW);
        uz.unmount();
        vi.restoreAllMocks();

        stubLayout({ viewport: 1280, scrollbar: 17, actions: 210 + badge });
        renderHeader(SEED_RU, 'ru');
        // 1263 − 64 − 191.6 − 200 − 210 − 60 = 537.4 ≥ 501 (zaxira 36; «12» bilan 4). 24 px oraliqda 525.4 − 28 < 501 —
        // «Красота» «Ещё» ga tushardi (ko'rib chiqish)
        expect(visibleLinks()).toEqual(SEED_ROW_RU);
        expect(within(categoriesNav()).queryByRole('button')).toBeNull();
      },
    );

    it('C: savatda «99+» (+40 px) — 1280 px da hammasi qatorda; aylantirish chizig‘i bilan ru da bittasi «Ещё» da', () => {
      stubLayout({ viewport: 1280, actions: 210 + 40 });
      const ru = renderHeader(SEED_RU, 'ru');
      // 554.4 − 40 = 514.4 ≥ 501
      expect(visibleLinks()).toEqual(SEED_ROW_RU);
      ru.unmount();
      vi.restoreAllMocks();

      // 537.4 − 40 = 497.4 < 501: qator baribir bitta, «Красота» — «Ещё» ichida
      stubLayout({ viewport: 1280, scrollbar: 17, actions: 210 + 40 });
      renderHeader(SEED_RU, 'ru');
      expect(visibleLinks()).toEqual(['Одежда', 'Обувь', 'Аксессуары', 'Для дома', 'Акции']);
      expect(within(categoriesNav()).getByRole('button', { name: 'Ещё' })).toBeInTheDocument();
    });

    it.each([
      ['uz', 190, 'Mahsulot yoki artikul', 'Mahsulot yoki artikul qidirish'],
      ['ru', 210, 'Товар или артикул', 'Поиск по названию или артикулу'],
    ] as const)(
      '%s: qidiruvda qisqa matn — 5 kategoriya, aylantirish chizig‘i va savatda «12» bilan ham to‘liq ko‘rinadi',
      (locale, actions, short, full) => {
        const layout = { viewport: 1280, scrollbar: 17, actions: actions + 32 };
        stubLayout(layout);
        renderHeader(locale === 'uz' ? SEED : SEED_RU, locale);
        const row = categoriesNav().parentElement!;
        const input = within(within(row).getByRole('search')).getByRole('combobox');
        // Ko'rinadigan matn va maydon nomi bir xil (ovozli boshqaruv ko'rinib turgan so'z bilan topadi)
        expect(input).toHaveAttribute('placeholder', short);
        expect(input).toHaveAccessibleName(short);

        // Qidiruv eni — qatorning qolgani: 5 kategoriya va «Aksiyalar» qatorda (oraliqlari bilan)
        const links = within(categoriesNav()).getAllByRole('link');
        expect(visibleLinks()).toHaveLength(6);
        const nav = links.reduce((sum, link) => sum + link.getBoundingClientRect().width, 0) + 5 * 22;
        const others = [row.firstElementChild!, row.lastElementChild!].reduce(
          (sum, element) => sum + element.getBoundingClientRect().width,
          0,
        );
        const padding = 2 * twPx(row, 'px', layout.viewport);
        const search =
          row.getBoundingClientRect().width - padding - others - nav - 3 * twPx(row, 'gap-x', layout.viewport);
        // Maydon ichida matnga qoladigani: − chap 14, o'ng 6, ikonka 18 va oraliq 10 px (brauzerda o'lchangan: 48)
        const inner = search - 48;
        // uz: 1263 − 64 − 191.6 − 222 − 513 − 60 = 212.4 → 164.4 ≥ 139; ru: 204.4 → 156.4 ≥ 132.
        // To'liq matn (191 / 234 px) bu yerda kesilib «…» bo'lardi (ko'rib chiqish)
        expect(textWidth(short)).toBeLessThanOrEqual(inner);
        expect(textWidth(full)).toBeGreaterThan(inner);
      },
    );

    it.each([
      [900, [], []],
      [1024, ['Kiyim', 'Poyabzal'], ['Одежда', 'Обувь']],
      [1185, ['Kiyim', 'Poyabzal', 'Aksessuarlar'], ['Одежда', 'Обувь', 'Аксессуары']],
    ])('%i px — tor oynada sig‘maganlari «Yana» da (s1-home-nav-04)', (viewport, shownUz, shownRu) => {
      stubLayout({ viewport, actions: 190 });
      const uz = renderHeader(SEED);
      expect(visibleLinks()).toEqual([...shownUz, 'Aksiyalar']);
      expect(within(categoriesNav()).getByRole('button', { name: 'Yana' })).toBeInTheDocument();
      uz.unmount();
      vi.restoreAllMocks();

      stubLayout({ viewport, actions: 210 });
      renderHeader(SEED_RU, 'ru');
      expect(visibleLinks()).toEqual([...shownRu, 'Акции']);
      expect(within(categoriesNav()).getByRole('button', { name: 'Ещё' })).toBeInTheDocument();
    });
  });

  it('ruscha: «Ещё»; ko‘p kategoriya — «Все категории» ham ro‘yxat oxirida', () => {
    stubLayout({ viewport: 1440, actions: 270 });
    const many = Array.from({ length: 9 }, (_, i) => category(`k-${i}`, `Категория ${i}`));
    renderHeader(many, 'ru');
    const more = within(categoriesNav()).getByRole('button', { name: 'Ещё' });
    fireEvent.click(more);
    const panel = document.getElementById(more.getAttribute('aria-controls')!)!;
    const names = within(panel)
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(names.at(-1)).toBe('Все категории');
    expect(within(panel).getByRole('link', { name: 'Все категории' })).toHaveAttribute('href', '/ru/catalog');
    // Qatordagilar va ro'yxatdagilar birga — 6 ta kategoriya (cheklov) va «Все категории», takrorsiz
    expect([...visibleLinks().filter((name) => name !== 'Акции'), ...names]).toEqual([
      ...many.slice(0, 6).map((item) => item.name),
      'Все категории',
    ]);
  });

  it('oyna kengaysa — kategoriyalar qatorga qaytadi (ResizeObserver)', () => {
    const observers: ResizeObserverCallback[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: ResizeObserverCallback) {
          observers.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );
    const layout = { viewport: 1024, actions: 190 };
    stubLayout(layout);
    renderHeader(SEED);
    expect(visibleLinks()).toEqual(['Kiyim', 'Poyabzal', 'Aksiyalar']);

    layout.viewport = 1440;
    act(() => observers.forEach((callback) => callback([], {} as ResizeObserver)));
    expect(visibleLinks()).toEqual(['Kiyim', 'Poyabzal', 'Aksessuarlar', 'Uy uchun', 'Goʻzallik', 'Aksiyalar']);
    expect(within(categoriesNav()).queryByRole('button')).toBeNull();
    vi.unstubAllGlobals();
  });

  it('qatordagi ko‘rinmas qo‘shni (oqimdagi `<template>`) joy va oraliq olmaydi', () => {
    const observers: ResizeObserverCallback[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: ResizeObserverCallback) {
          observers.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );
    // Aylantirish chizig'i va savatda «12»: 1263 − 64 − 191.6 − 200 − 222 − 60 = 525.4 ≥ 513
    stubLayout({ viewport: 1280, scrollbar: 17, actions: 190 + 32 });
    renderHeader(SEED);
    // Qidiruv `Suspense` i oqimda kelsa, qatorda vaqtincha `<template id="B:0">` turadi (display: none)
    const row = categoriesNav().parentElement!;
    row.insertBefore(document.createElement('template'), row.querySelector('form'));
    act(() => observers.forEach((callback) => callback([], {} as ResizeObserver)));
    // Ortiqcha 20 px oraliq hisoblansa, «Goʻzallik» «Yana» ga tushib qolardi (525.4 − 20 < 513)
    expect(visibleLinks()).toEqual(['Kiyim', 'Poyabzal', 'Aksessuarlar', 'Uy uchun', 'Goʻzallik', 'Aksiyalar']);
    vi.unstubAllGlobals();
  });
});

describe('Ochiq bo‘lim menyuda belgilanadi (tagida chiziq, aria-current)', () => {
  const child = (slug: string, name: string) => ({ slug, name, icon: null, count: 1 });
  const TREE = SEED.map((item) =>
    item.slug === 'kiyim'
      ? { ...item, children: [child('shimlar', 'Shimlar'), child('koylaklar', 'Koʻylaklar')] }
      : item,
  );
  /** Belgilanganlar: [matn, aria-current] — qatordagi havolalar, «Yana» va uning ro'yxati */
  const marked = () =>
    Array.from(categoriesNav().querySelectorAll('[aria-current]')).map((item) => [
      item.textContent,
      item.getAttribute('aria-current'),
    ]);
  const underlined = () =>
    Array.from(categoriesNav().querySelectorAll('a, button'))
      .filter((item) => item.classList.contains('after:border-b-2'))
      .map((item) => item.textContent);

  afterEach(() => {
    navigation.pathname = '/uz';
  });

  it.each([
    ['/uz/catalog/kiyim', 'Kiyim', 'page'],
    ['/uz/catalog/poyabzal', 'Poyabzal', 'page'],
    // Bola kategoriya sahifasi — otasi belgilanadi
    ['/uz/catalog/shimlar', 'Kiyim', 'true'],
    ['/uz/promotions', 'Aksiyalar', 'page'],
  ])('%s → «%s»', (pathname, name, value) => {
    navigation.pathname = pathname;
    stubLayout({ viewport: 1440, actions: 190 });
    renderHeader(TREE);
    expect(marked()).toEqual([[name, value]]);
    expect(underlined()).toEqual([name]);
  });

  it.each([
    '/uz',
    '/uz/cart',
    '/uz/search',
    '/uz/product/kiyim',
    // Boshqa kategoriya nomining boshi yoki 404 manzil — belgilanmaydi (server va brauzer HTML'i bir xil)
    '/uz/catalog/kiyimlar',
    '/uz/catalog/kiyim/x',
    '/ru/catalog/kiyim-2',
  ])('%s — hech biri belgilanmaydi', (pathname) => {
    navigation.pathname = pathname;
    stubLayout({ viewport: 1440, actions: 190 });
    renderHeader(TREE);
    expect(marked()).toEqual([]);
    expect(underlined()).toEqual([]);
  });

  it('ochiq bo‘lim qatorga sig‘masa — «Yana» va ro‘yxatdagi havola; sig‘ish hisobi o‘zgarmaydi', () => {
    navigation.pathname = '/uz/catalog/bolalar';
    stubLayout({ viewport: 1440, actions: 190 });
    renderHeader(SIX);
    expect(visibleLinks()).toEqual(['Kiyim', 'Poyabzal', 'Aksessuarlar', 'Uy uchun', 'Aksiyalar']);
    expect(underlined()).toEqual(['Yana']);
    const more = within(categoriesNav()).getByRole('button', { name: 'Yana' });
    expect(more).toHaveAttribute('aria-current', 'true');
    fireEvent.click(more);
    const panel = within(document.getElementById(more.getAttribute('aria-controls')!)!);
    const bar = 'shadow-[inset_3px_0_0_var(--color-brand)]';
    expect(panel.getByRole('link', { name: 'Bolalar uchun' })).toHaveAttribute('aria-current', 'page');
    expect(panel.getByRole('link', { name: 'Bolalar uchun' })).toHaveClass(bar, 'font-semibold');
    expect(panel.getByRole('link', { name: 'Goʻzallik' })).not.toHaveAttribute('aria-current');
    expect(panel.getByRole('link', { name: 'Goʻzallik' })).not.toHaveClass(bar);
    // Qatordan chiqarilgan havola joy olmaydi: `relative` uni qatorga qaytarmasin
    const hidden = Array.from(categoriesNav().firstElementChild!.querySelectorAll('a.invisible'));
    expect(hidden.map((link) => link.textContent)).toEqual(['Goʻzallik', 'Bolalar uchun']);
    for (const link of hidden) {
      expect(link).toHaveClass('absolute');
      expect(link).not.toHaveClass('relative');
    }
  });

  it('menyuga kirmagan (7-dan keyingi) kategoriya — «Barcha kategoriyalar» bo‘limi', () => {
    stubLayout({ viewport: 1440, actions: 190 });
    const many = Array.from({ length: 8 }, (_, i) => category(`k-${i}`, `K${i}`));
    navigation.pathname = '/uz/catalog/k-7';
    renderHeader(many);
    const nav = categoriesNav();
    const all = nav.querySelector('a[href="/uz/catalog"]:not(.invisible)')!;
    expect(all).toHaveAttribute('aria-current', 'true');
  });

  it('chiziq havolani kengaytirmaydi: matn qalinligi o‘zgarmaydi', () => {
    navigation.pathname = '/uz/catalog/kiyim';
    stubLayout({ viewport: 1440, actions: 190 });
    renderHeader(SEED);
    const link = within(categoriesNav()).getByRole('link', { name: 'Kiyim' });
    expect(link).toHaveClass('text-brand', 'relative', 'after:absolute');
    expect(link.className).not.toMatch(/(^|\s)(font-|p[xlr]?-|m[xlr]?-|border)/);
  });
});

describe('SiteHeader — JavaScript o‘chiq (server HTML)', () => {
  const serverHtml = (categories: MenuCategory[], locale: Locale = 'uz') => {
    const html = renderToString(
      <I18nProvider locale={locale} messages={getMessages(locale)}>
        <SiteHeader
          locale={locale}
          t={getT(locale)}
          categories={categories}
          promo={{ names: 'Kuzgi aksiya', badge: '−20%' }}
          pages={[]}
          shop={shop}
        />
      </I18nProvider>,
    );
    // Desktop qatoridagi kategoriyalar
    const nav = [...html.matchAll(/<nav aria-label="(?:Kategoriyalar|Категории)"[^>]*>([\s\S]*?)<\/nav>/g)].at(-1);
    expect(nav).toBeDefined();
    return nav![1]!;
  };

  it('a2 (QA): «Yana» — katalogga havola (<noscript>), «Aksiyalar» dan oldin; JS bilan chizilmaydi', () => {
    const nav = serverHtml(SIX);
    const noscript = /<noscript[^>]*>([\s\S]*?)<\/noscript>/.exec(nav);
    expect(noscript).not.toBeNull();
    // Sig'magan kategoriyalar katalogda: hamma kategoriya JS'siz ham topiladi
    expect(noscript![1]).toMatch(/^<a [^>]*href="\/uz\/catalog"[^>]*>Yana<\/a>$/);
    expect(nav.indexOf('<noscript')).toBeGreaterThan(nav.indexOf('aria-expanded'));
    expect(nav.indexOf('<noscript')).toBeLessThan(nav.indexOf('href="/uz/promotions"'));

    const ru = serverHtml(SEED_RU, 'ru');
    expect(/<noscript[^>]*>([\s\S]*?)<\/noscript>/.exec(ru)![1]).toMatch(/href="\/ru\/catalog"[^>]*>Ещё<\/a>$/);

    // Brauzerda (JS bilan) `<noscript>` ichi chizilmaydi — qatorda ortiqcha «Yana» havolasi yo'q
    stubLayout({ viewport: 1440, actions: 190 });
    renderHeader(SEED);
    expect(within(categoriesNav()).queryByRole('link', { name: 'Yana' })).toBeNull();
  });

  it('qatordagi kategoriyalar bo‘sh joyga yoyiladi (teshik qolmaydi), birinchisi sig‘masa — «…» bilan qisqaradi', () => {
    const nav = serverHtml(SIX);
    const list = /<div class="([^"]*flex-wrap[^"]*)">([\s\S]*?)<\/div>/.exec(nav);
    expect(list).not.toBeNull();
    const [, listClass = '', items = ''] = list!;
    expect(listClass).toContain('overflow-hidden');
    // Ro'yxat boshida eni 0 li tirgak (JS bilan, o'lchanmaguncha): oralig'ini o'zi qaytaradi, birinchi kategoriya ham
    // sig'masa uni ikkinchi qatorga o'tkazadi. JS'siz yo'q — birinchi kategoriya doim qatorda
    expect(items).toMatch(/^<span aria-hidden="true" class="[^"]*\bw-0\b[^"]*"><\/span><a /);
    const anchor = /^<span [^>]*class="([^"]*)"/.exec(items)![1]!.split(' ');
    expect(anchor).toEqual(expect.arrayContaining(['-mr-[22px]', 'noscript:hidden']));
    // JS'siz oraliq qisqaroq (18 px — «Yana» havolasi bilan ham 1280 px da 5 kategoriya sig'adi)
    expect(listClass.split(' ')).toEqual(expect.arrayContaining(['gap-x-[22px]', 'noscript:gap-x-[18px]']));
    // 1280 − 64 − 191.6 − 200 − 190 − 60 = 574.4 ≥ 332 + 4 × 18 + (18 + 36 «Yana») + (18 + 71 «Aksiyalar») = 547
    const links = [...items.matchAll(/<a [^>]*class="([^"]*)"[^>]*>(.*?)<\/a>/g)].map(
      ([, classes = '', inner = '']) => ({
        classes: classes.split(' '),
        inner,
      }),
    );
    expect(links.map((link) => link.inner.replace(/<[^>]+>/g, ''))).toEqual(SIX.map((item) => item.name));
    for (const link of links) expect(link.classes).toEqual(expect.arrayContaining(['shrink-0', 'noscript:grow']));
    // Birinchisi sig'masa «Одеж…» bo'lib qisqaradi: tor oynada ro'yxat bo'sh qolib, «Yana» oldida teshik bo'lmaydi
    // (ko'rib chiqish: ru 900–916 px da edi). Qolganlari qisqarmaydi — sig'masa ikkinchi qatorga o'tadi
    const [first, ...rest] = links;
    expect(first!.classes).toEqual(expect.arrayContaining(['noscript:min-w-0', 'noscript:shrink']));
    expect(first!.inner).toBe('<span class="noscript:truncate">Kiyim</span>');
    for (const link of rest) {
      expect(link.classes).not.toContain('noscript:shrink');
      expect(link.inner).not.toContain('<');
    }
  });
});

describe('MobileMenu — aloqa tugmalari', () => {
  beforeAll(() => {
    const proto = HTMLDialogElement.prototype;
    if (!proto.showModal || !String(proto.showModal).includes('[native code]')) {
      proto.showModal = function showModal(this: HTMLDialogElement) {
        this.setAttribute('open', '');
      };
      proto.close = function close(this: HTMLDialogElement) {
        this.removeAttribute('open');
        this.dispatchEvent(new Event('close'));
      };
    }
  });

  describe('ochiq bo‘lim mobil menyuda ham belgilanadi', () => {
    const CATEGORIES: MenuCategory[] = [
      { ...category('kiyim', 'Kiyim'), children: [{ slug: 'shimlar', name: 'Shimlar', icon: null, count: 1 }] },
      category('atirlar', 'Atirlar'),
    ];
    const openMenu = (pathname: string) => {
      navigation.pathname = pathname;
      vi.stubGlobal('scrollTo', vi.fn());
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }));
      wrap(
        <MobileMenu
          categories={CATEGORIES}
          promo={{ names: 'Kuzgi aksiya', badge: null }}
          pages={[{ slug: 'yetkazish', title: 'Yetkazish' }]}
          shop={shop}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Menyu' }));
      return Array.from(
        screen.getByRole('navigation', { name: 'Asosiy menyu' }).querySelectorAll('a[aria-current]'),
        (link) => link.getAttribute('href'),
      );
    };
    afterEach(() => {
      navigation.pathname = '/uz';
      vi.unstubAllGlobals();
    });

    it.each([
      ['/uz/catalog/atirlar'],
      ['/uz/catalog/kiyim'],
      ['/uz/catalog/shimlar'],
      ['/uz/promotions'],
      ['/uz/page/yetkazish'],
    ])('%s — faqat shu havola', (pathname) => {
      expect(openMenu(pathname)).toEqual([pathname]);
    });

    const BAR = 'shadow-[inset_3px_0_0_var(--color-brand)]';
    const promoCard = () => screen.getByRole('link', { name: /^Aksiyalar/ });
    const section = () => screen.getByRole('button', { name: /^Kiyim/ });
    const all = () => screen.getByRole('link', { name: /^Hammasini koʻrish/ });

    it('belgi ko‘zga ham ko‘rinadi: kategoriya — chap chiziq, «Aksiyalar» — hoshiya, sahifa — qalin', () => {
      openMenu('/uz/catalog/atirlar');
      expect(screen.getByRole('link', { name: /^Atirlar/ })).toHaveClass(BAR, 'font-bold');
      expect(section()).not.toHaveClass(BAR);
      cleanup();
      openMenu('/uz/promotions');
      // Yuqori kontrast rejimida `ring` (soya) chizilmaydi — o'rniga chegara
      expect(promoCard()).toHaveClass('ring-2', 'forced-colors:border-2');
      cleanup();
      openMenu('/uz/page/yetkazish');
      expect(screen.getByRole('link', { name: 'Yetkazish' })).toHaveClass('font-semibold');
    });

    it('bola kategoriya — otasi ham belgilanadi, bo‘lim yig‘ilsa ham qoladi; «Hammasi» esa yo‘q', () => {
      openMenu('/uz/catalog/shimlar');
      expect(screen.getByRole('link', { name: /^Shimlar/ })).toHaveClass('border-brand', 'font-semibold');
      expect(all()).not.toHaveClass('border-brand');
      expect(all()).not.toHaveClass('text-brand');
      fireEvent.click(section());
      expect(section()).toHaveAttribute('aria-expanded', 'false');
      expect(section()).toHaveAttribute('aria-current', 'true');
      expect(section()).toHaveClass(BAR, 'font-bold');
    });

    it('ota kategoriyaning o‘zi — «Hammasi» belgilanadi', () => {
      openMenu('/uz/catalog/kiyim');
      // Yuqori kontrast rejimida rang va soya yo'qoladi — ikkalasida ham qalin chegara qoladi
      expect(all()).toHaveClass('border-brand', 'text-brand', 'forced-colors:border-l-4');
      expect(section()).toHaveClass(BAR, 'forced-colors:border-l-4');
    });

    it('bosh sahifada hech biri belgilanmaydi — bo‘lim ochilsa ham «Hammasi» belgilangandek ko‘rinmaydi', () => {
      expect(openMenu('/uz')).toEqual([]);
      fireEvent.click(section());
      expect(section()).not.toHaveAttribute('aria-current');
      expect(section()).not.toHaveClass(BAR);
      expect(all()).not.toHaveClass('border-brand');
      expect(promoCard()).not.toHaveClass('ring-2');
      expect(screen.getByRole('link', { name: /^Atirlar/ })).not.toHaveClass(BAR);
    });
  });

  it('s1-home-nav-05: uchta tugma — ichki chet 4 px (390 px da «Позвонить» ikonka bilan sig‘adi), 390 dan tor — ikonkasiz', () => {
    vi.stubGlobal('scrollTo', vi.fn());
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    wrap(<MobileMenu categories={[]} promo={null} pages={[]} shop={shop} />, 'ru');
    fireEvent.click(screen.getByRole('button', { name: 'Меню' }));
    const call = screen.getByRole('link', { name: 'Позвонить' });
    const buttons = call.parentElement!;
    expect(buttons).toHaveClass('grid-cols-3', 'max-[389px]:[&>a>svg]:hidden');
    // 390 px: (390 − 4 × 16 − 2 × 8) / 3 = 103 px tugma − 2 × 4 − 16 (ikonka) − 4 = 75 px ≥ «Позвонить» (≈ 73 px)
    for (const button of buttons.children) {
      expect(button).toHaveClass('px-1', 'gap-1');
      expect(button).not.toHaveClass('px-1.5');
    }
    expect(within(call).getByText('Позвонить')).toHaveClass('truncate');
    vi.unstubAllGlobals();
  });
});
