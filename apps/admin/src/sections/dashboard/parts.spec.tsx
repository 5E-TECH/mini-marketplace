import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BlockBoundary } from './parts';

function Block({ crash }: { crash: boolean }) {
  if (crash) throw new Error('chizishda xato (test)');
  return <p>Blok ishlayapti</p>;
}

const boundary = (resetKey: number, crash: boolean, onRetry: () => void) => (
  <BlockBoundary className="dash-block" title="Reklama manbalari" resetKey={resetKey} onRetry={onRetry}>
    <Block crash={crash} />
  </BlockBoundary>
);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('BlockBoundary (C3: chizishdagi xato faqat shu blokda)', () => {
  it('«Qayta yuklash» maʼlumotni qayta so‘raydi; blok yangi javob kelganda qayta chiziladi', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const onRetry = vi.fn();
    const { rerender } = render(boundary(1, true, onRetry));
    expect(screen.getByRole('region', { name: 'Reklama manbalari' })).toHaveTextContent('Maʼlumotni yuklab boʻlmadi');

    fireEvent.click(screen.getByRole('button', { name: 'Qayta yuklash: Reklama manbalari' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    // Javob hali o'sha — eski maʼlumot bilan qayta chizib yana yiqilmaydi, xabar joyida
    expect(screen.getByText('Maʼlumotni yuklab boʻlmadi')).toBeInTheDocument();
    rerender(boundary(1, false, onRetry));
    expect(screen.queryByText('Blok ishlayapti')).toBeNull();

    // Yangi javob (yoki boshqa davr, avtomatik yangilanish) — blok qayta chiziladi
    rerender(boundary(2, false, onRetry));
    expect(screen.getByText('Blok ishlayapti')).toBeInTheDocument();
  });
});
