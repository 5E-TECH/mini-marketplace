import { act, render, screen } from '@testing-library/react';
import { isValidElement, Suspense, type ReactElement, type ReactNode } from 'react';
import { renderToReadableStream } from 'react-dom/server';
import CategoryCatalogPage from '@/app/[locale]/(site)/catalog/[slug]/page';
import CatalogPage from '@/app/[locale]/(site)/catalog/page';
import HomePage from '@/app/[locale]/(site)/page';
import PromotionsPage from '@/app/[locale]/(site)/promotions/page';
import SearchPage from '@/app/[locale]/(site)/search/page';
import { CatalogSkeleton } from '@/components/catalog/CatalogSkeleton';
import { HomeContent } from '@/components/home/HomeContent';
import { CategoriesSkeleton, HomeSkeleton, ProductsSkeleton } from '@/components/home/HomeSkeleton';
import { NotFoundContent } from '@/components/pages/NotFoundView';
import { PromotionsSkeleton } from '@/components/promotions/PromotionsSkeleton';
import { SearchSkeleton } from '@/components/search/SearchSkeleton';
import { getT } from '@/i18n';
import { INLINE_BUDGET_MS, InlineWhenReady, inlineWhenReady } from './InlineWhenReady';
import { NavSuspense } from './NavSuspense';

/*
 * s1-home-nav-01 va uning sharhi: birinchi ochilishda sahifa mazmuni HTML ning o'zida (FE-01 TC2, JavaScript'siz),
 * lekin API sekin bo'lsa — sarlavha va skeleton darhol (FE-03 C, FE-13 TC2), API xato bersa — qobiq va xato chegarasi,
 * bo'sh 500 sahifa emas (FE-01 TC6, FE-13 TC4). Sayt ichidagi o'tish kutilmaydi.
 */

/** So'rov sarlavhalari: `Sec-Fetch-Dest` — hujjat (birinchi ochilish) yoki `empty` (Next routeri, `fetch()`) */
const request = vi.hoisted(() => ({ dest: null as string | null }));
vi.mock('next/headers', () => ({
  headers: async () => new Headers(request.dest ? { 'sec-fetch-dest': request.dest } : {}),
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  permanentRedirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT 308 ${url}`);
  },
}));

/** Katta mazmun (React ≈ 12.8 KB dan kattasini oddiy `Suspense` da yashirin `<div hidden>` ga chiqaradi) */
const BIG = 'mahsulot '.repeat(4000);

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

type Boundary = ReactElement<{ children: ReactNode; fallback: ReactNode; stream?: boolean }>;

async function readAll(stream: ReadableStream<Uint8Array>): Promise<string> {
  return new Response(stream).text();
}

/** Muddat soatini boshqarish: faqat `setTimeout` va `Date` (React server renderi o'z navbatini ishlatadi) */
function fakeClock() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
}

beforeEach(() => {
  request.dest = null;
});
afterEach(() => {
  vi.useRealTimers();
});

describe('inlineWhenReady', () => {
  it('FE-01 TC2: mazmun muddat ichida tayyor — chegarasiz, HTML ning o‘zida (skeleton va yashirin bo‘lak yo‘q)', async () => {
    const element = (await inlineWhenReady({
      content: Promise.resolve(<p data-testid="content">{BIG}</p>),
      fallback: <p>skeleton</p>,
    })) as Boundary;
    expect(element.type).toBe(NavSuspense);
    expect(element.props.stream).toBeFalsy();
    expect(element.props.children).not.toBeInstanceOf(Promise);

    const html = await readAll(await renderToReadableStream(<main>{element}</main>));
    expect(html).toContain(`<main><p data-testid="content">${BIG}</p></main>`);
    expect(html).not.toContain('skeleton');
    expect(html).not.toMatch(/<div hidden id="S:/);
  });

  it('FE-03 C, FE-13 TC2: API sekin — muddatdan keyin kutmaydi: sarlavha va skeleton darhol, mazmun keyin oqimda', async () => {
    fakeClock();
    const data = deferred<ReactElement>();
    let element: Boundary | null = null;
    void inlineWhenReady({ content: data.promise, fallback: <p>skeleton</p> }).then((result) => {
      element = result as Boundary;
    });
    await vi.advanceTimersByTimeAsync(INLINE_BUDGET_MS - 1);
    expect(element).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(element).not.toBeNull();
    vi.useRealTimers();
    const boundary = element as unknown as Boundary;
    expect(boundary.props.stream).toBe(true);
    expect(boundary.props.children).toBe(data.promise);

    const stream = await renderToReadableStream(
      <>
        <header>Sarlavha</header>
        <main>{boundary}</main>
      </>,
    );
    // Qobiq mazmunni kutmaydi: birinchi bo'lakda sarlavha va skeleton
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    const shell = decoder.decode((await reader.read()).value);
    expect(shell).toContain('<header>Sarlavha</header>');
    expect(shell).toContain('<p>skeleton</p>');
    expect(shell).not.toContain('mahsulotlar');

    data.resolve(<p data-testid="content">mahsulotlar</p>);
    let rest = '';
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) rest += decoder.decode(chunk.value);
    expect(rest).toContain('<p data-testid="content">mahsulotlar</p>');
  });

  it('FE-01 TC6, FE-13 TC4: API xato — qobiq baribir chiqadi (skeleton, klientda error.tsx), bo‘sh 500 emas', async () => {
    const element = (await inlineWhenReady({
      content: Promise.reject(new Error('API 500')),
      fallback: <p>skeleton</p>,
    })) as Boundary;
    expect(element.props.stream).toBe(true);

    const onError = vi.fn();
    const page = (
      <>
        <header>Sarlavha</header>
        <main>{element}</main>
        <footer>Footer</footer>
      </>
    );
    const html = await readAll(await renderToReadableStream(page, { onError }));
    expect(html).toContain('<header>Sarlavha</header>');
    expect(html).toContain('<footer>Footer</footer>');
    // Chegara klientda chiziladi — u yerda xato `error.tsx` ga («Qayta urinish») tushadi
    expect(html).toContain('<p>skeleton</p>');
    expect(html).toMatch(/<!--\$!-->|\$RX\("B:0"/);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'API 500' }), expect.anything());

    // Chegarasiz (avvalgi tuzatish) — xato butun javobni yiqitardi: Next bo'sh `__next_error__` sahifa, HTTP 500
    const bare = (
      <>
        <header>Sarlavha</header>
        <NavSuspense fallback={<p>skeleton</p>}>{Promise.reject(new Error('API 500'))}</NavSuspense>
      </>
    );
    await expect(renderToReadableStream(bare, { onError: () => undefined })).rejects.toThrow('API 500');
  });

  it('FE-13: sayt ichidagi o‘tish (Sec-Fetch-Dest: empty) — kutilmaydi, yangi chegara klientda skeleton ko‘rsatadi', async () => {
    request.dest = 'empty';
    fakeClock();
    const data = deferred<ReactElement>();
    let element: Boundary | null = null;
    void inlineWhenReady({ content: data.promise, fallback: <p>skeleton</p> }).then((result) => {
      element = result as Boundary;
    });
    await vi.advanceTimersByTimeAsync(0);
    vi.useRealTimers();
    expect(element).not.toBeNull();
    const boundary = element as unknown as Boundary;
    expect(boundary.props.stream).toBeFalsy();
    expect(boundary.props.children).toBe(data.promise);

    await act(async () => {
      render(boundary);
    });
    expect(screen.getByText('skeleton')).toBeInTheDocument();
    await act(async () => data.resolve(<p data-testid="content">mahsulotlar</p>));
    expect(screen.getByTestId('content')).toHaveTextContent('mahsulotlar');
    expect(screen.queryByText('skeleton')).toBeNull();
  });

  it('hujjat so‘rovi (Sec-Fetch-Dest: document) — muddat ichida tayyor mazmun HTML da', async () => {
    request.dest = 'document';
    const element = (await inlineWhenReady({
      content: Promise.resolve(<p>mahsulotlar</p>),
      fallback: <p>skeleton</p>,
    })) as Boundary;
    expect(element.props.stream).toBeFalsy();
    expect(element.props.children).not.toBeInstanceOf(Promise);
  });
});

/* ---------- Sahifalar ---------- */

type El = ReactElement<{ children?: ReactNode; fallback?: ReactNode; stream?: boolean }>;

/** Daraxtdagi (async komponentlar ochilmasdan) shartga mos elementlar */
function find(node: ReactNode, match: (element: El) => boolean): El[] {
  if (Array.isArray(node)) return node.flatMap((child: ReactNode) => find(child, match));
  if (!isValidElement(node)) return [];
  const element = node as El;
  return [...(match(element) ? [element] : []), ...find(element.props.children, match)];
}

const suspenses = (node: ReactNode) => find(node, (element) => element.type === Suspense);
/** Sahifadagi `NavSuspense` chegaralari: oqimdami, mazmun tayyormi, skeleton va kalit */
const boundaries = (node: ReactNode) =>
  find(node, (element) => element.type === NavSuspense).map((element) => ({
    stream: Boolean(element.props.stream),
    ready: !(element.props.children instanceof Promise),
    fallback: isValidElement(element.props.fallback) ? element.props.fallback.type : null,
    key: element.key,
  }));
const inline = (fallback: unknown, key: string | null = null) => ({ stream: false, ready: true, fallback, key });
const streamed = (fallback: unknown, key: string | null = null) => ({ stream: true, ready: false, fallback, key });

/** API: `fail` — 500 qaytaradigan, `hang` — javob bermaydigan (sekin) yo'llar */
const api = vi.hoisted(() => ({ fail: null as RegExp | null, hang: null as RegExp | null }));
const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const emptyList = { items: [], total: 0, page: 1, pageSize: 12, facets: null };

beforeEach(() => {
  api.fail = null;
  api.hang = null;
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input) => {
    const { pathname } = new URL(String(input));
    if (api.hang?.test(pathname)) return new Promise<Response>(() => undefined);
    if (api.fail?.test(pathname)) return json({ statusCode: 500, code: 'INTERNAL', message: 'xato' }, 500);
    switch (pathname) {
      case '/catalog/categories/kiyim':
        return json({ slug: 'kiyim', name: 'Kiyim', parent: null, breadcrumbs: [], count: 3, children: [] });
      case '/site/home':
        return json({
          blocks: ['PROMOTIONS', 'CATEGORIES', 'NEW_PRODUCTS', 'HIT_PRODUCTS'].map((type) => ({ type, title: null })),
          banners: [],
        });
      case '/catalog/categories':
        return json({ items: [] });
      case '/catalog/promotions':
        return json({ active: [], upcoming: [], totals: { active: 0, products: 0 } });
      case '/catalog/products':
        return json(emptyList);
      case '/catalog/search':
        return json({
          query: 'futbolka',
          total: 0,
          page: 1,
          pageSize: 12,
          fuzzy: false,
          items: [],
          facets: { categories: [], onSale: 0 },
          popularQueries: [],
        });
      default:
        return json({ statusCode: 404, code: 'NOT_FOUND', message: 'yo‘q' }, 404);
    }
  });
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/**
 * Sahifa render'ini muddat tugaguncha (soxta soat) olib boradi. Testda React `cache` ishlamaydi — har chegara o'z
 * muddatini o'zi boshlaydi (bosh sahifa bloklari `/site/home` dan keyin), shuning uchun bir necha qadam.
 */
async function pastBudget<T>(render: () => Promise<T>): Promise<T> {
  fakeClock();
  try {
    let settled = false;
    const result = render().finally(() => {
      settled = true;
    });
    for (let step = 0; step < 5 && !settled; step += 1) await vi.advanceTimersByTimeAsync(INLINE_BUDGET_MS);
    return await result;
  } finally {
    vi.useRealTimers();
  }
}

describe('Sahifalar: tayyor mazmun HTML da, sekin yoki xato — skeleton bilan oqimda', () => {
  const params = Promise.resolve({ locale: 'uz' });
  const catalog = () => CatalogPage({ params, searchParams: Promise.resolve({}) });

  it('bosh sahifa: bloklar ro‘yxati va har blok o‘z chegarasida', async () => {
    const page = await HomePage({ params });
    expect(suspenses(page)).toEqual([]);
    expect(boundaries(page)).toEqual([inline(HomeSkeleton)]);
    const [boundary] = find(page, (element) => element.type === NavSuspense);
    expect((boundary!.props.children as El).type).toBe(HomeContent);

    const blocks = await HomeContent({ locale: 'uz' });
    expect(suspenses(blocks)).toEqual([]);
    expect(boundaries(blocks)).toEqual([
      inline(ProductsSkeleton, 'PROMOTIONS'),
      inline(CategoriesSkeleton, 'CATEGORIES'),
      inline(ProductsSkeleton, 'NEW_PRODUCTS'),
      inline(ProductsSkeleton, 'HIT_PRODUCTS'),
      // «Barcha mahsulotlar» — admin bloklaridan keyin, o'z chegarasida
      inline(ProductsSkeleton, 'ALL_PRODUCTS'),
    ]);
  });

  it('bosh sahifa: /site/home sekin — butun tana skeleton bilan oqimda; sekin blok boshqalarini kutdirmaydi', async () => {
    api.hang = /^\/site\/home$/;
    const page = await pastBudget(() => HomePage({ params }));
    expect(boundaries(page)).toEqual([streamed(HomeSkeleton)]);

    // Mahsulotlar va aksiyalar sekin: kategoriyalar HTML da, mahsulot bloklari o'z skeletoni bilan
    api.hang = /^\/catalog\/(products|promotions)$/;
    const blocks = await pastBudget(() => HomeContent({ locale: 'uz' }));
    expect(boundaries(blocks)).toEqual([
      streamed(ProductsSkeleton, 'PROMOTIONS'),
      inline(CategoriesSkeleton, 'CATEGORIES'),
      streamed(ProductsSkeleton, 'NEW_PRODUCTS'),
      streamed(ProductsSkeleton, 'HIT_PRODUCTS'),
      streamed(ProductsSkeleton, 'ALL_PRODUCTS'),
    ]);
  });

  it('katalog va kategoriya: tayyor — HTML da', async () => {
    const page = await catalog();
    expect(suspenses(page)).toEqual([]);
    expect(boundaries(page)).toEqual([inline(CatalogSkeleton)]);
    expect(find(page, (element) => element.type === 'h1')).toHaveLength(1);

    const category = await CategoryCatalogPage({
      params: Promise.resolve({ locale: 'uz', slug: 'kiyim' }),
      searchParams: Promise.resolve({}),
    });
    expect(boundaries(category)).toEqual([inline(CatalogSkeleton)]);
  });

  it('katalog: mahsulotlar API 500 — sahifa yiqilmaydi, xato chegara ichida (error.tsx, «Qayta urinish»)', async () => {
    api.fail = /^\/catalog\/products$/;
    const page = (await catalog()) as El;
    expect(boundaries(page)).toEqual([streamed(CatalogSkeleton)]);
    await expect(page.props.children).rejects.toMatchObject({ status: 500 });

    const html = await readAll(await renderToReadableStream(<main>{page}</main>, { onError: () => undefined }));
    // Qobiqda skeleton, keyin chegara klient renderiga o'tkaziladi (`$RX`) — u yerda xato `error.tsx` ga tushadi
    expect(html).toMatch(
      /<!--\$\?--><template id="B:0"><\/template><main aria-busy="true"[^>]*><div[^>]*animate-shimmer/,
    );
    expect(html).toMatch(/\$RX\("B:0"/);
  });

  it('katalog va kategoriya: mahsulotlar sekin — skeleton bilan oqimda', async () => {
    api.hang = /^\/catalog\/products$/;
    expect(boundaries(await pastBudget(catalog))).toEqual([streamed(CatalogSkeleton)]);
    const category = await pastBudget(() =>
      CategoryCatalogPage({
        params: Promise.resolve({ locale: 'uz', slug: 'kiyim' }),
        searchParams: Promise.resolve({}),
      }),
    );
    expect(boundaries(category)).toEqual([streamed(CatalogSkeleton)]);
  });

  it('aksiyalar: tayyor — HTML da; API 500 — chegara ichida xato; sekin — skeleton', async () => {
    const promotions = () => PromotionsPage({ params, searchParams: Promise.resolve({}) });
    expect(boundaries(await promotions())).toEqual([inline(PromotionsSkeleton)]);

    api.fail = /^\/catalog\/promotions$/;
    const failed = (await promotions()) as El;
    expect(boundaries(failed)).toEqual([streamed(PromotionsSkeleton)]);
    await expect(failed.props.children).rejects.toMatchObject({ status: 500 });

    api.fail = null;
    api.hang = /^\/catalog\/promotions$/;
    expect(boundaries(await pastBudget(promotions))).toEqual([streamed(PromotionsSkeleton)]);
  });

  it('qidiruv natijalari (JS’siz forma ham): tayyor — HTML da; xato yoki sekin — oqimda; yangi so‘z — yangi chegara', async () => {
    const search = () => SearchPage({ params, searchParams: Promise.resolve({ q: 'futbolka' }) });
    const page = await search();
    expect(suspenses(page)).toEqual([]);
    expect(boundaries(page)).toEqual([inline(SearchSkeleton, 'futbolka')]);

    api.fail = /^\/catalog\/search$/;
    expect(boundaries(await search())).toEqual([streamed(SearchSkeleton, 'futbolka')]);

    api.fail = null;
    api.hang = /^\/catalog\/search$/;
    expect(boundaries(await pastBudget(search))).toEqual([streamed(SearchSkeleton, 'futbolka')]);
  });

  it('404: «Hozir aksiyada» — tayyor bo‘lsa HTML da, sekin bo‘lsa 404 xabari uni kutmaydi', async () => {
    const content = NotFoundContent({ locale: 'uz', t: getT('uz') });
    expect(suspenses(content)).toEqual([]);
    const [wrapper] = find(content, (element) => element.type === InlineWhenReady);
    expect(wrapper).toBeDefined();
    const props = wrapper!.props as Parameters<typeof InlineWhenReady>[0];
    expect(props.fallback).toBeNull();
    expect(boundaries(await InlineWhenReady(props))).toEqual([inline(null)]);

    api.hang = /^\/catalog\/products$/;
    const slow = find(NotFoundContent({ locale: 'uz', t: getT('uz') }), (element) => element.type === InlineWhenReady);
    const slowProps = slow[0]!.props as Parameters<typeof InlineWhenReady>[0];
    expect(boundaries(await pastBudget(() => InlineWhenReady(slowProps)))).toEqual([streamed(null)]);
  });
});
