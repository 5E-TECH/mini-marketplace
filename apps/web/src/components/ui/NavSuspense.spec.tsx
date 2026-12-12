import { act, render, screen } from '@testing-library/react';
import { isValidElement, Suspense, use, useEffect, type ReactElement, type ReactNode } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToReadableStream } from 'react-dom/server';
import CategoryCatalogPage from '@/app/[locale]/(site)/catalog/[slug]/page';
import CatalogPage from '@/app/[locale]/(site)/catalog/page';
import HomePage from '@/app/[locale]/(site)/page';
import PromotionsPage from '@/app/[locale]/(site)/promotions/page';
import SearchPage from '@/app/[locale]/(site)/search/page';
import { CatalogSkeleton } from '@/components/catalog/CatalogSkeleton';
import { CatalogView } from '@/components/catalog/CatalogView';
import { HomeContent } from '@/components/home/HomeContent';
import { CategoriesSkeleton, HomeSkeleton, ProductsSkeleton } from '@/components/home/HomeSkeleton';
import { NotFoundPromotions } from '@/components/pages/NotFoundPromotions';
import { NotFoundContent } from '@/components/pages/NotFoundView';
import { PromotionsSkeleton } from '@/components/promotions/PromotionsSkeleton';
import { PromotionsView } from '@/components/promotions/PromotionsView';
import { SearchResultsView } from '@/components/search/SearchResultsView';
import { SearchSkeleton } from '@/components/search/SearchSkeleton';
import { getT } from '@/i18n';
import { NavSuspense } from './NavSuspense';

/*
 * FE-01 TC2: JavaScript o'chiq bo'lsa ham bosh sahifa, katalog, aksiyalar va qidiruv natijalari ko'rinadi.
 * FE-13 TC2, FE-03 C: sayt ichidan o'tilganda sekin yuklanishda — skeleton.
 */

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  permanentRedirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT 308 ${url}`);
  },
}));

/** Katta mazmun (React ≈ 12.8 KB dan kattasini `Suspense` dan tashqariga — yashirin `<div hidden>` ga chiqaradi) */
const BIG = 'mahsulot '.repeat(4000);

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function Content({ data }: { data: Promise<string> }) {
  return <p data-testid="content">{use(data)}</p>;
}

async function ssr(node: ReactNode): Promise<string> {
  const stream = await renderToReadableStream(node);
  await stream.allReady;
  return new Response(stream).text();
}

describe('NavSuspense', () => {
  it('FE-01 TC2: server HTML ida mazmun joyida — skeleton va yashirin bo‘lak yo‘q (oddiy Suspense — yashirin)', async () => {
    const data = Promise.resolve(BIG);
    const html = await ssr(
      <main>
        <NavSuspense fallback={<p>skeleton</p>}>
          <Content data={data} />
        </NavSuspense>
      </main>,
    );
    expect(html).toContain(`<main><p data-testid="content">${BIG}</p></main>`);
    expect(html).not.toContain('skeleton');
    expect(html).not.toMatch(/<div hidden id="S:/);

    // Oddiy Suspense bilan JS'siz brauzer faqat skeletonni ko'radi: mazmun yashirin bo'lakda, uni skript almashtiradi
    const plain = await ssr(
      <main>
        <Suspense fallback={<p>skeleton</p>}>
          <Content data={data} />
        </Suspense>
      </main>,
    );
    expect(plain).toContain('<p>skeleton</p>');
    expect(plain).toMatch(/<div hidden id="S:0">/);
  });

  it('gidratsiya: xato yo‘q, mazmun qayta yaratilmaydi, keyingi yangilanishda ham chegarasiz qoladi', async () => {
    const mounts = vi.fn();
    function Counter({ label }: { label: string }) {
      useEffect(() => mounts(), []);
      return <p data-testid="content">{label}</p>;
    }
    const ui = (label: string) => (
      <NavSuspense fallback={<p>skeleton</p>}>
        <Counter label={label} />
      </NavSuspense>
    );
    const container = document.createElement('div');
    container.innerHTML = await ssr(ui('birinchi'));
    document.body.append(container);
    const node = container.querySelector('[data-testid="content"]');
    const errors = vi.fn();

    let root!: ReturnType<typeof hydrateRoot>;
    await act(async () => {
      root = hydrateRoot(container, ui('birinchi'), { onRecoverableError: errors });
    });
    expect(errors).not.toHaveBeenCalled();
    expect(container.querySelector('[data-testid="content"]')).toBe(node);
    expect(mounts).toHaveBeenCalledTimes(1);

    // Filtr, saralash, router.refresh(): shu nusxa yangi mazmun oladi — daraxt o'zgarmaydi, qayta yaratilmaydi
    await act(async () => root.render(ui('ikkinchi')));
    expect(container.querySelector('[data-testid="content"]')).toBe(node);
    expect(node).toHaveTextContent('ikkinchi');
    expect(mounts).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
    container.remove();
  });

  it('FE-13: sayt ichidan o‘tilganda (klientda yangi chizilgan) — ma’lumot kelguncha skeleton', async () => {
    const data = deferred<string>();
    await act(async () => {
      render(
        <NavSuspense fallback={<p>skeleton</p>}>
          <Content data={data.promise} />
        </NavSuspense>,
      );
    });
    expect(screen.getByText('skeleton')).toBeInTheDocument();
    expect(screen.queryByTestId('content')).toBeNull();

    await act(async () => data.resolve('mahsulotlar'));
    expect(screen.getByTestId('content')).toHaveTextContent('mahsulotlar');
    expect(screen.queryByText('skeleton')).toBeNull();
  });
});

/* ---------- Sahifalar: asosiy mazmun oddiy Suspense ortida emas ---------- */

type El = ReactElement<{ children?: ReactNode; fallback?: ReactNode }>;

/** Daraxtdagi (async komponentlar ochilmasdan) shartga mos elementlar */
function find(node: ReactNode, match: (element: El) => boolean): El[] {
  if (Array.isArray(node)) return node.flatMap((child: ReactNode) => find(child, match));
  if (!isValidElement(node)) return [];
  const element = node as El;
  return [...(match(element) ? [element] : []), ...find(element.props.children, match)];
}

const suspenses = (node: ReactNode) => find(node, (element) => element.type === Suspense);
/** `NavSuspense` ichidagi komponent va uning skeletoni */
const boundaries = (node: ReactNode) =>
  find(node, (element) => element.type === NavSuspense).map((element) => ({
    content: (element.props.children as El).type,
    fallback: (element.props.fallback as El).type,
    key: element.key,
  }));

const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input) => {
    const { pathname } = new URL(String(input));
    if (pathname === '/catalog/categories/kiyim') {
      return json({ slug: 'kiyim', name: 'Kiyim', parent: null, breadcrumbs: [], count: 3, children: [] });
    }
    if (pathname === '/site/home') {
      return json({
        blocks: ['PROMOTIONS', 'CATEGORIES', 'NEW_PRODUCTS', 'HIT_PRODUCTS'].map((type) => ({ type, title: null })),
        banners: [],
      });
    }
    return new Response(null, { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('FE-01 TC2: sahifa mazmuni birinchi ochilishda HTML da (Suspense ortida emas)', () => {
  const params = Promise.resolve({ locale: 'uz' });

  it('bosh sahifa va uning bloklari', async () => {
    const page = await HomePage({ params });
    expect(suspenses(page)).toEqual([]);
    expect(boundaries(page)).toEqual([{ content: HomeContent, fallback: HomeSkeleton, key: null }]);

    const blocks = await HomeContent({ locale: 'uz' });
    expect(suspenses(blocks)).toEqual([]);
    expect(boundaries(blocks).map(({ fallback, key }) => [key, fallback])).toEqual([
      ['PROMOTIONS', ProductsSkeleton],
      ['CATEGORIES', CategoriesSkeleton],
      ['NEW_PRODUCTS', ProductsSkeleton],
      ['HIT_PRODUCTS', ProductsSkeleton],
    ]);
  });

  it('katalog va kategoriya', async () => {
    const catalog = await CatalogPage({ params, searchParams: Promise.resolve({}) });
    expect(suspenses(catalog)).toEqual([]);
    expect(boundaries(catalog)).toEqual([{ content: CatalogView, fallback: CatalogSkeleton, key: null }]);

    const category = await CategoryCatalogPage({
      params: Promise.resolve({ locale: 'uz', slug: 'kiyim' }),
      searchParams: Promise.resolve({}),
    });
    expect(suspenses(category)).toEqual([]);
    expect(boundaries(category)).toEqual([{ content: CatalogView, fallback: CatalogSkeleton, key: null }]);
  });

  it('aksiyalar', async () => {
    const page = await PromotionsPage({ params, searchParams: Promise.resolve({}) });
    expect(suspenses(page)).toEqual([]);
    expect(boundaries(page)).toEqual([{ content: PromotionsView, fallback: PromotionsSkeleton, key: null }]);
  });

  it('qidiruv natijalari (JS’siz forma yuborilganda ham): yangi so‘z — yangi chegara (sayt ichida skeleton)', async () => {
    const page = await SearchPage({ params, searchParams: Promise.resolve({ q: 'futbolka' }) });
    expect(suspenses(page)).toEqual([]);
    expect(boundaries(page)).toEqual([{ content: SearchResultsView, fallback: SearchSkeleton, key: 'futbolka' }]);
  });

  it('404 (mos yo‘li yo‘q manzil ham): «Hozir aksiyada» — HTML ning o‘zida, sayt ichida alohida oqimda', () => {
    const content = NotFoundContent({ locale: 'uz', t: getT('uz') });
    expect(suspenses(content)).toEqual([]);
    const found = find(content, (element) => element.type === NavSuspense);
    expect(found).toHaveLength(1);
    const boundary = found[0]!;
    expect((boundary.props.children as El).type).toBe(NotFoundPromotions);
    expect(boundary.props.fallback).toBeNull();
  });
});
