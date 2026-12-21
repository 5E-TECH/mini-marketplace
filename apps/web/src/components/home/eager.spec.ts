import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EAGER_WAIT_MS, eagerChain, resolveEager, type EagerFlag } from './eager';

/** Blok kabi: ma'lumot `data` bilan keladi, keyin rasmlar darhol yuklanadimi — so'raladi */
function startBlock(data: Promise<boolean>) {
  const seen: { eager?: boolean } = {};
  const start = async (eager: EagerFlag): Promise<ReactNode> => {
    const hasCards = await data;
    if (!hasCards) return null;
    seen.eager = await resolveEager(eager);
    return 'kartochkalar';
  };
  return { start, seen };
}

function deferred() {
  let resolve: (value: boolean) => void = () => {};
  const promise = new Promise<boolean>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('eagerChain — rasmlari darhol yuklanadigan mahsulotlar bloki', () => {
  it('kartochkasi chiqqan birinchisi; yuqoridagilari bo‘sh chiqsa — keyingisi, undan pastdagilar lazy', async () => {
    const block = eagerChain();
    const promotions = startBlock(Promise.resolve(false));
    const fresh = startBlock(Promise.resolve(true));
    const hits = startBlock(Promise.resolve(true));
    const all = startBlock(Promise.resolve(true));
    await Promise.all([block(promotions.start), block(fresh.start), block(hits.start), block(all.start)]);
    expect([promotions.seen.eager, fresh.seen.eager, hits.seen.eager, all.seen.eager]).toEqual([
      undefined,
      true,
      false,
      false,
    ]);
  });

  it('yuqoridagi blok xato bersa — bo‘sh deb hisoblanadi', async () => {
    const block = eagerChain();
    const broken = block(() => Promise.reject(new Error('API')));
    broken.catch(() => undefined);
    const next = startBlock(Promise.resolve(true));
    await block(next.start);
    expect(next.seen.eager).toBe(true);
  });

  it('FE-03 C: yuqoridagi blok sekin — pastdagisi uni ko‘pi bilan EAGER_WAIT_MS kutadi, rasmlari lazy', async () => {
    vi.useFakeTimers();
    const block = eagerChain();
    const slow = deferred();
    void block(startBlock(slow.promise).start);
    const all = startBlock(Promise.resolve(true));
    let done = false;
    void block(all.start).then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(EAGER_WAIT_MS - 1);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
    expect(all.seen.eager).toBe(false);
    slow.resolve(true);
  });

  it('yuqoridagi blok kutish ichida bo‘sh chiqsa — pastdagisi darhol', async () => {
    vi.useFakeTimers();
    const block = eagerChain();
    const empty = deferred();
    void block(startBlock(empty.promise).start);
    const all = startBlock(Promise.resolve(true));
    const rendered = block(all.start);
    await vi.advanceTimersByTimeAsync(EAGER_WAIT_MS / 2);
    empty.resolve(false);
    await rendered;
    expect(all.seen.eager).toBe(true);
  });

  it('yuqorida kartochka chiqdi — pastdagisi o‘rtadagi sekin blokni kutmaydi', async () => {
    vi.useFakeTimers();
    const block = eagerChain();
    void block(startBlock(Promise.resolve(true)).start);
    const slow = deferred();
    void block(startBlock(slow.promise).start);
    const all = startBlock(Promise.resolve(true));
    let done = false;
    void block(all.start).then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(true);
    expect(all.seen.eager).toBe(false);
    slow.resolve(true);
  });

  it('aniq qiymat — o‘zi', async () => {
    expect(await resolveEager(true)).toBe(true);
    expect(await resolveEager(false)).toBe(false);
    expect(await resolveEager(undefined)).toBe(false);
  });
});
