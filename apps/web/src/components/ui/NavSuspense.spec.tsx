import { act, render, screen } from '@testing-library/react';
import { Suspense, use, useEffect, type ReactNode } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToReadableStream } from 'react-dom/server';
import { NavSuspense } from './NavSuspense';

/*
 * FE-01 TC2: JavaScript o'chiq bo'lsa ham bosh sahifa, katalog, aksiyalar va qidiruv natijalari ko'rinadi.
 * FE-13 TC2, FE-03 C: sekin yuklanishda (birinchi ochilishda ham, sayt ichidan o'tilganda ham) — skeleton.
 * Qaysi yo'l tanlanishi (sahifalar) — InlineWhenReady.spec.tsx.
 */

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

  it('stream (server kutmadi — API sekin): birinchi ochilishda ham skeleton, mazmun keyin; gidratsiya xatosiz', async () => {
    const data = deferred<string>();
    const ui = (
      <main>
        <NavSuspense stream fallback={<p>skeleton</p>}>
          <Content data={data.promise} />
        </NavSuspense>
      </main>
    );
    // Qobiq (skeleton bilan) mazmunni kutmasdan keladi
    const stream = await renderToReadableStream(ui);
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    const shell = decoder.decode((await reader.read()).value);
    expect(shell).toContain('<p>skeleton</p>');
    expect(shell).not.toContain('data-testid="content"');

    data.resolve('mahsulotlar');
    let rest = '';
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) rest += decoder.decode(chunk.value);
    expect(rest).toMatch(/<div hidden id="S:0"><p data-testid="content">mahsulotlar<\/p>/);
  });

  it('stream: gidratsiyada ham shu chegara — server HTML bilan kelishmovchilik yo‘q, mazmun qayta yaratilmaydi', async () => {
    const data = Promise.resolve('mahsulotlar');
    const ui = (
      <main>
        <NavSuspense stream fallback={<p>skeleton</p>}>
          <Content data={data} />
        </NavSuspense>
      </main>
    );
    // Ma'lumot tayyor: Suspense chegarasi belgilari bilan (`<!--$-->`) — klient ham Suspense chizishi kerak
    const html = await ssr(ui);
    expect(html).toContain('<main><!--$--><p data-testid="content">mahsulotlar</p><!--/$--></main>');

    const container = document.createElement('div');
    container.innerHTML = html;
    document.body.append(container);
    const node = container.querySelector('[data-testid="content"]');
    const errors = vi.fn();
    let root!: ReturnType<typeof hydrateRoot>;
    await act(async () => {
      root = hydrateRoot(container, ui, { onRecoverableError: errors });
    });
    expect(errors).not.toHaveBeenCalled();
    expect(container.querySelector('[data-testid="content"]')).toBe(node);
    act(() => root.unmount());
    container.remove();
  });
});
