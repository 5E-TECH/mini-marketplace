import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, NetworkError } from '@/api/client';
import { useEditorAutosave } from './useEditorAutosave';

const KEY = 'nafis:test:page:1:uz';

let online = true;

beforeEach(() => {
  vi.useFakeTimers();
  online = true;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const flushAsync = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

function setup(save: (value: string, signal: AbortSignal) => Promise<string | void>) {
  return renderHook(
    ({ value, dirty }: { value: string; dirty: boolean }) => useEditorAutosave({ storageKey: KEY, value, dirty, save }),
    { initialProps: { value: 'Birinchi', dirty: false } },
  );
}

describe('useEditorAutosave', () => {
  it('yozish to‘xtagach serverga yuboradi, qurilmadagi nusxa o‘chadi', async () => {
    const save = vi.fn(async () => '2026-12-08T10:00:00.000Z');
    const { result, rerender } = setup(save);
    rerender({ value: 'Ikkinchi', dirty: true });
    act(() => {
      vi.advanceTimersByTime(400);
    });
    // Avval qurilmaga
    expect(JSON.parse(localStorage.getItem(KEY) ?? 'null')).toMatchObject({ value: 'Ikkinchi' });
    rerender({ value: 'Ikkinchi matn', dirty: true });
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    await flushAsync();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith('Ikkinchi matn', expect.any(AbortSignal));
    expect(result.current.status).toEqual({ kind: 'saved', at: '2026-12-08T10:00:00.000Z', where: 'server' });
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('C: saqlash paytida internet uzildi — matn qurilmada, aloqa tiklanganda o‘zi yuboriladi', async () => {
    const save = vi
      .fn<(value: string) => Promise<string | void>>()
      .mockRejectedValueOnce(new NetworkError())
      .mockResolvedValue(undefined);
    const { result, rerender } = setup(save);
    rerender({ value: 'Internet yoʻq paytdagi matn', dirty: true });
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    await flushAsync();
    expect(result.current.status.kind).toBe('offline');
    expect(JSON.parse(localStorage.getItem(KEY) ?? 'null')).toMatchObject({ value: 'Internet yoʻq paytdagi matn' });

    // Aloqa yo'q — qayta urinish so'rov yubormaydi
    online = false;
    act(() => {
      vi.advanceTimersByTime(15_000);
    });
    await flushAsync();
    expect(save).toHaveBeenCalledTimes(1);

    online = true;
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await flushAsync();
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith('Internet yoʻq paytdagi matn', expect.any(AbortSignal));
    expect(result.current.status.kind).toBe('saved');
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('internet yo‘q bo‘lsa so‘rov yuborilmaydi, matn qurilmada qoladi', async () => {
    online = false;
    const save = vi.fn(async () => undefined);
    const { result, rerender } = setup(save);
    rerender({ value: 'Oflayn', dirty: true });
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    await flushAsync();
    expect(save).not.toHaveBeenCalled();
    expect(result.current.status.kind).toBe('offline');
    expect(JSON.parse(localStorage.getItem(KEY) ?? 'null')).toMatchObject({ value: 'Oflayn' });
  });

  it('qayta ochilganda qurilmadagi yuborilmagan nusxa taklif qilinadi', () => {
    localStorage.setItem(KEY, JSON.stringify({ value: 'Qolib ketgan', savedAt: '2026-12-08T09:00:00.000Z' }));
    const { result } = setup(vi.fn());
    expect(result.current.backup).toEqual({ value: 'Qolib ketgan', savedAt: '2026-12-08T09:00:00.000Z' });
    act(() => {
      result.current.discardBackup();
    });
    expect(result.current.backup).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('server xatosi — «saqlanmadi», qurilmadagi nusxa qoladi', async () => {
    const save = vi.fn(async () => {
      throw new ApiError(422, { code: 'VALIDATION', message: 'Matn juda uzun' });
    });
    const { result, rerender } = setup(save);
    rerender({ value: 'Uzun', dirty: true });
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    await flushAsync();
    expect(result.current.status).toEqual({ kind: 'failed', message: 'Saqlanmadi: Matn juda uzun' });
    expect(localStorage.getItem(KEY)).not.toBeNull();
  });
});
