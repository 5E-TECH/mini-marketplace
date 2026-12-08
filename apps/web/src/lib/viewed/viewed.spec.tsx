import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { EmptyCart } from '@/components/cart/CartStates';
import { RecentlyViewed } from '@/components/viewed/RecentlyViewed';
import { RememberViewed } from '@/components/viewed/RememberViewed';
import { getMessages } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { I18nProvider } from '@/i18n/provider';
import {
  getViewed,
  parseViewed,
  recentViewed,
  rememberViewed,
  VIEWED_MAX,
  VIEWED_STORAGE_KEY,
  VIEWED_TTL_MS,
  type ViewedProduct,
} from './store';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/uz/cart',
}));

const NOW = Date.parse('2026-12-08T10:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const plain = (value: string | null | undefined) => (value ?? '').replace(/[\u00a0\u202f]/g, ' ');

const product = (id: number, extra: Partial<ViewedProduct> = {}): Omit<ViewedProduct, 'viewedAt'> => ({
  productId: id,
  slug: `mahsulot-${id}`,
  name: `Mahsulot ${id}`,
  price: 100_000 + id,
  image: `http://media.test/p${id}/w400.webp`,
  ...extra,
});

const stored = (items: unknown[]) => localStorage.setItem(VIEWED_STORAGE_KEY, JSON.stringify({ items }));

const wrap = (node: React.ReactNode, locale: Locale = 'uz') => (
  <I18nProvider locale={locale} messages={getMessages(locale)}>
    {node}
  </I18nProvider>
);

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('viewed store', () => {
  it('parseViewed: buzilgan, begona va takror yozuvlar tashlanadi; ko‘pi bilan 8 ta', () => {
    expect(parseViewed(null)).toEqual([]);
    expect(parseViewed('{buzilgan')).toEqual([]);
    expect(parseViewed('{"items":5}')).toEqual([]);
    expect(parseViewed('null')).toEqual([]);
    const raw = JSON.stringify({
      items: [
        { ...product(1), viewedAt: NOW },
        { ...product(1, { name: 'Takror' }), viewedAt: NOW },
        { ...product(2, { slug: 'Katta Harf!' }), viewedAt: NOW },
        { ...product(3, { image: 'javascript:alert(1)' }), viewedAt: NOW },
        { ...product(4), price: -1, viewedAt: NOW },
        { ...product(5), viewedAt: 0 },
        { productId: 6, slug: 'nomsiz', price: 1, viewedAt: NOW },
        ...Array.from({ length: 12 }, (_, i) => ({ ...product(10 + i), viewedAt: NOW })),
      ],
    });
    const items = parseViewed(raw);
    expect(items).toHaveLength(VIEWED_MAX);
    expect(items[0]).toMatchObject({ productId: 1, name: 'Mahsulot 1' });
    expect(items[1]).toMatchObject({ productId: 3 });
    expect(items[1]!.image).toBeUndefined();
    expect(items.map((item) => item.productId)).not.toContain(2);
  });

  it('chegirma: faqat narxdan past bo‘lsa; muddati noto‘g‘ri sana bo‘lsa — tashlanadi', () => {
    const items = parseViewed(
      JSON.stringify({
        items: [
          { ...product(1, { salePrice: 80_000, saleEndsAt: '2026-12-10T00:00:00.000Z' }), viewedAt: NOW },
          { ...product(2, { salePrice: 200_000 }), viewedAt: NOW },
          { ...product(3, { salePrice: 50_000, saleEndsAt: 'ertaga' }), viewedAt: NOW },
        ],
      }),
    );
    expect(items[0]).toMatchObject({ salePrice: 80_000, saleEndsAt: '2026-12-10T00:00:00.000Z' });
    expect(items[1]!.salePrice).toBeUndefined();
    expect(items[2]).toMatchObject({ salePrice: 50_000 });
    expect(items[2]!.saleEndsAt).toBeUndefined();
  });

  it('rememberViewed: eng yangisi boshida, takror — ko‘chiriladi, 8 tadan oshmaydi, o‘zgarish hodisasi', () => {
    const changed = vi.fn();
    window.addEventListener('nafis:viewed-change', changed);
    for (let id = 1; id <= 9; id++) rememberViewed(product(id), NOW + id);
    rememberViewed(product(5), NOW + 100);
    window.removeEventListener('nafis:viewed-change', changed);
    expect(getViewed().map((item) => item.productId)).toEqual([5, 9, 8, 7, 6, 4, 3, 2]);
    expect(getViewed()[0]!.viewedAt).toBe(NOW + 100);
    expect(changed).toHaveBeenCalledTimes(10);
    // O'zgarmaguncha — bir xil massiv (useSyncExternalStore qayta chizmaydi)
    expect(getViewed()).toBe(getViewed());
  });

  it('xotira to‘lgan yoki bloklangan — xato chiqmaydi', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceededError');
    });
    expect(() => rememberViewed(product(1))).not.toThrow();
    expect(getViewed()).toEqual([]);
  });

  it('recentViewed: 30 kundan eskisi va istisno qilinganlar ko‘rsatilmaydi', () => {
    const items = parseViewed(
      JSON.stringify({
        items: [
          { ...product(1), viewedAt: NOW - DAY },
          { ...product(2), viewedAt: NOW - VIEWED_TTL_MS - 1 },
          { ...product(3), viewedAt: NOW - 2 * DAY },
        ],
      }),
    );
    expect(recentViewed(items, NOW).map((item) => item.productId)).toEqual([1, 3]);
    expect(recentViewed(items, NOW, new Set([3])).map((item) => item.productId)).toEqual([1]);
  });
});

describe('nom — har til uchun (uz sahifada ruscha nom chiqmaydi)', () => {
  it('rememberViewed: tillar bo‘yicha nomlar yig‘iladi, oxirgi ko‘rilgani — `name`; buzilgan nomlar tashlanadi', () => {
    rememberViewed({ ...product(1, { name: 'Jun sviter, kulrang' }), locale: 'uz' }, NOW);
    rememberViewed({ ...product(1, { name: 'Шерстяной свитер, серый' }), locale: 'ru' }, NOW + 1);
    expect(getViewed()[0]).toMatchObject({
      name: 'Шерстяной свитер, серый',
      names: { uz: 'Jun sviter, kulrang', ru: 'Шерстяной свитер, серый' },
    });
    // Yana uz da ochildi — ruschasi saqlanadi
    rememberViewed({ ...product(1, { name: 'Jun sviter (yangi)' }), locale: 'uz' }, NOW + 2);
    expect(getViewed()[0]!.names).toEqual({ uz: 'Jun sviter (yangi)', ru: 'Шерстяной свитер, серый' });
    const items = parseViewed(
      JSON.stringify({ items: [{ ...product(2), names: { uz: '  ', ru: 5, en: 'Sweater' }, viewedAt: NOW }] }),
    );
    expect(items[0]!.names).toBeUndefined();
  });

  it('joriy tildagi nom; bu tilda hali ochilmagan — boshqa tildagisi; eski yozuv (names yo‘q) — `name`', () => {
    stored([
      {
        ...product(1),
        name: 'Шерстяной свитер',
        names: { uz: 'Jun sviter', ru: 'Шерстяной свитер' },
        viewedAt: NOW - 1,
      },
      { ...product(2), name: 'Классические часы', names: { ru: 'Классические часы' }, viewedAt: NOW - 2 },
      { ...product(3), name: 'Kurtka', viewedAt: NOW - 3 },
    ]);
    const { unmount } = render(wrap(<RecentlyViewed />));
    expect(screen.getAllByRole('link').map((link) => link.querySelector('.line-clamp-2')!.textContent)).toEqual([
      'Jun sviter',
      'Классические часы',
      'Kurtka',
    ]);
    expect(screen.getByRole('img', { name: /Jun sviter/ })).toBeInTheDocument();
    unmount();
    render(wrap(<RecentlyViewed />, 'ru'));
    expect(screen.getAllByRole('link').map((link) => link.querySelector('.line-clamp-2')!.textContent)).toEqual([
      'Шерстяной свитер',
      'Классические часы',
      'Kurtka',
    ]);
  });
});

describe('RecentlyViewed / bo‘sh savat (TC6)', () => {
  it('ko‘rilgan mahsulot yo‘q — blok chiqmaydi', () => {
    const { container } = render(wrap(<RecentlyViewed />));
    expect(container).toBeEmptyDOMElement();
  });

  it('nom, kichik rasm, narx va mahsulot havolasi; aksiya amalda — qizil chegirmali narx', () => {
    stored([
      { ...product(1, { salePrice: 80_000, saleEndsAt: '2026-12-10T00:00:00.000Z' }), viewedAt: NOW - 1000 },
      { ...product(2), viewedAt: NOW - 2000 },
    ]);
    render(wrap(<RecentlyViewed />));
    const section = screen.getByRole('region', { name: 'Siz koʻrgan mahsulotlar' });
    const links = within(section).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/uz/product/mahsulot-1',
      '/uz/product/mahsulot-2',
    ]);
    expect(plain(links[0]!.textContent)).toBe('Mahsulot 180 000 soʻm');
    expect(within(links[0]!).getByRole('img', { name: /Mahsulot 1/ })).toHaveAttribute(
      'src',
      'http://media.test/p1/w400.webp',
    );
    expect(links[0]!.querySelector('b')).toHaveClass('text-sale');
    expect(links[1]!.querySelector('b')).toHaveClass('text-ink');
    expect(plain(links[1]!.querySelector('b')!.textContent)).toBe('100 002 soʻm');
  });

  it('aksiya muddati o‘tgan — oddiy narx', () => {
    stored([{ ...product(1, { salePrice: 80_000, saleEndsAt: '2026-12-01T00:00:00.000Z' }), viewedAt: NOW - DAY }]);
    render(wrap(<RecentlyViewed />));
    const price = screen.getByRole('link').querySelector('b')!;
    expect(plain(price.textContent)).toBe('100 001 soʻm');
    expect(price).not.toHaveClass('text-sale');
  });

  it('mobilda 2 ta, kengroqda 4 ta; rasm ochilmasa — belgisi', () => {
    stored([1, 2, 3, 4, 5].map((id) => ({ ...product(id), viewedAt: NOW - id })));
    render(wrap(<RecentlyViewed />));
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(4);
    expect(items.map((item) => item.classList.contains('max-sm:hidden'))).toEqual([false, false, true, true]);
    fireEvent.error(within(items[0]!).getByRole('img'));
    expect(within(items[0]!).getByRole('img', { name: /Mahsulot 1/ }).tagName).toBe('SPAN');
  });

  it('bo‘sh savat: sarlavha, aksiyalar va katalog havolalari, pastida «Siz koʻrgan mahsulotlar»', () => {
    stored([{ ...product(1), viewedAt: NOW - 1000 }]);
    render(wrap(<EmptyCart />));
    expect(screen.getByRole('heading', { name: 'Savatingiz hozircha boʻsh' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Aksiyalarni koʻrish' })).toHaveAttribute('href', '/uz/promotions');
    expect(screen.getByRole('link', { name: 'Katalogga oʻtish' })).toHaveAttribute('href', '/uz/catalog');
    expect(screen.getByRole('heading', { level: 2, name: 'Siz koʻrgan mahsulotlar' })).toBeInTheDocument();
  });

  it('ru: «Вы смотрели», havolalar /ru', () => {
    stored([{ ...product(1), viewedAt: NOW - 1000 }]);
    render(wrap(<EmptyCart />, 'ru'));
    expect(screen.getByRole('heading', { level: 2, name: 'Вы смотрели' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Mahsulot 1/ })).toHaveAttribute('href', '/ru/product/mahsulot-1');
  });

  it('RememberViewed: mahsulot sahifasi ochilganda yoziladi, boshqa tab — darhol yangilanadi', () => {
    render(
      wrap(
        <>
          <RememberViewed product={{ ...product(7), locale: 'uz' }} />
          <RecentlyViewed />
        </>,
      ),
    );
    expect(getViewed().map((item) => item.productId)).toEqual([7]);
    expect(getViewed()[0]!.names).toEqual({ uz: 'Mahsulot 7' });
    expect(screen.getByRole('link', { name: /Mahsulot 7/ })).toBeInTheDocument();
    act(() => {
      stored([{ ...product(8), viewedAt: NOW }]);
      window.dispatchEvent(new StorageEvent('storage', { key: VIEWED_STORAGE_KEY }));
    });
    expect(screen.getByRole('link', { name: /Mahsulot 8/ })).toBeInTheDocument();
  });
});
