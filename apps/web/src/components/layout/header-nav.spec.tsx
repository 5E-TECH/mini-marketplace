import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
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

/** Seed'dagi 5 kategoriya va admin qo'shgan oltinchisi (a3-01: «Bolalar uchun») */
const SIX = [
  category('kiyim', 'Kiyim'),
  category('poyabzal', 'Poyabzal'),
  category('sumkalar', 'Sumkalar'),
  category('aksessuarlar', 'Aksessuarlar'),
  category('uy-uchun', 'Uy uchun'),
  category('bolalar', 'Bolalar uchun'),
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

/* ---------- O'lchamlar (jsdom'da joylashuv yo'q — brauzerdagi qiymatlar) ---------- */

interface Layout {
  /** Qator eni (konteyner 1280 px bilan cheklangan) */
  row: number;
  /** Til va savat */
  actions: number;
}

/** Kategoriya havolasi eni: 10 px × harflar soni */
const textWidth = (element: Element) => (element.textContent ?? '').length * 10;

function stubLayout(layout: Layout) {
  // Desktop qatoridagi kategoriyalar (mobil menyu oynasida ham `nav` bor)
  const nav = () => document.querySelector('header .md\\:flex > nav') as HTMLElement;
  const row = () => nav().parentElement as HTMLElement;
  const list = () => nav().firstElementChild as HTMLElement;
  const more = () => nav().querySelector('[aria-expanded]')?.parentElement as HTMLElement;

  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    let width = 0;
    if (this === row()) width = layout.row;
    // Logotip — qatordagi birinchi element (nomi brendga bog'liq emas)
    else if (this === row().firstElementChild) width = 85;
    else if (this.parentElement === row() && this.querySelector('a[href$="/cart"]')) width = layout.actions;
    else if (this.parentElement === list()) width = textWidth(this);
    else if (this === more()) width = 60;
    else if (this.parentElement === nav() && this.tagName === 'A') width = 80;
    return { width, height: 44, top: 0, left: 0, right: width, bottom: 44, x: 0, y: 0, toJSON: () => ({}) };
  });
  const computed = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => {
    const style = computed(element);
    const values: Record<string, string> =
      element === row()
        ? { paddingLeft: '32px', paddingRight: '32px', columnGap: '32px' }
        : element === nav() || element === list()
          ? { columnGap: '22px' }
          : element.getAttribute('role') === 'search'
            ? { flexGrow: '1', minWidth: '240px' }
            : element.tagName === 'TEMPLATE'
              ? { display: 'none' }
              : {};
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
    stubLayout({ row: 1280, actions: 190 });
    renderHeader(SIX);
    // Qator o'ralmaydi (ilgari `flex-wrap` — til va savat ikkinchi qatorga tushardi)
    const row = categoriesNav().parentElement!;
    expect(row).not.toHaveClass('flex-wrap');
    expect(row).toHaveClass('md:flex');
    // 1280 − 64 − 85 (logo) − 240 (qidiruv) − 190 − 3 × 32 = 605 < 650 + 102 → «Yana» bilan 605 − 102 − 82 = 421:
    // Kiyim, Poyabzal, Sumkalar, Aksessuarlar (396)
    expect(visibleLinks()).toEqual(['Kiyim', 'Poyabzal', 'Sumkalar', 'Aksessuarlar', 'Aksiyalar']);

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
      ['Uy uchun', '/uz/catalog/uy-uchun'],
      ['Bolalar uchun', '/uz/catalog/bolalar'],
    ]);
    // Tab tartibi: ko'rinadigan kategoriyalar → «Yana» → ro'yxat → «Aksiyalar»
    expect(tabOrder()).toEqual([
      'Kiyim',
      'Poyabzal',
      'Sumkalar',
      'Aksessuarlar',
      'Yana',
      'Uy uchun',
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
    stubLayout({ row: 1024, actions: 190 });
    renderHeader(SIX.slice(0, 5));
    // 1024 − 64 − 85 − 240 − 190 − 96 = 349 → 349 − 102 − 82 = 165: «Kiyim» + «Poyabzal» (152)
    expect(visibleLinks()).toEqual(['Kiyim', 'Poyabzal', 'Aksiyalar']);
    expect(within(categoriesNav()).getByRole('button', { name: 'Yana' })).toBeInTheDocument();
  });

  it('5 kategoriya, 1440 px — maketdagidek hammasi qatorda, «Yana» yo‘q', () => {
    stubLayout({ row: 1280, actions: 190 });
    renderHeader(SIX.slice(0, 5));
    // 605 ≥ 410 + 4 × 22 + 102
    expect(visibleLinks()).toEqual(['Kiyim', 'Poyabzal', 'Sumkalar', 'Aksessuarlar', 'Uy uchun', 'Aksiyalar']);
    expect(within(categoriesNav()).queryByRole('button')).toBeNull();
  });

  it('ruscha: «Ещё»; ko‘p kategoriya — «Все категории» ham ro‘yxat oxirida', () => {
    stubLayout({ row: 1280, actions: 270 });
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
    const layout = { row: 1024, actions: 190 };
    stubLayout(layout);
    renderHeader(SIX.slice(0, 5));
    expect(visibleLinks()).toEqual(['Kiyim', 'Poyabzal', 'Aksiyalar']);

    layout.row = 1280;
    act(() => observers.forEach((callback) => callback([], {} as ResizeObserver)));
    expect(visibleLinks()).toEqual(['Kiyim', 'Poyabzal', 'Sumkalar', 'Aksessuarlar', 'Uy uchun', 'Aksiyalar']);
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
    stubLayout({ row: 1280, actions: 190 });
    renderHeader(SIX.slice(0, 5));
    // Qidiruv `Suspense` i oqimda kelsa, qatorda vaqtincha `<template id="B:0">` turadi (display: none)
    const row = categoriesNav().parentElement!;
    row.insertBefore(document.createElement('template'), row.querySelector('form'));
    act(() => observers.forEach((callback) => callback([], {} as ResizeObserver)));
    // Ortiqcha 32 px oraliq hisoblansa, «Uy uchun» «Yana» ga tushib qolardi (605 − 32 < 600)
    expect(visibleLinks()).toEqual(['Kiyim', 'Poyabzal', 'Sumkalar', 'Aksessuarlar', 'Uy uchun', 'Aksiyalar']);
    vi.unstubAllGlobals();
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
