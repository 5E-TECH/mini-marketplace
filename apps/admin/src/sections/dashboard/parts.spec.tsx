import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BlockBoundary, useFitText } from './parts';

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

function Fit({ text }: { text: string }) {
  const ref = useFitText<HTMLSpanElement>(text);
  return (
    <span ref={ref} data-testid="fit">
      {text}
    </span>
  );
}

describe('useFitText (C2: 1 250 000 000 kartaga sig‘adi)', () => {
  it('sig‘maguncha shrift 1 px dan kichrayadi, lekin asl o‘lchamning yarmidan kichik emas', () => {
    const base = 32;
    let width = 200;
    vi.spyOn(window, 'getComputedStyle').mockImplementation(() => ({ fontSize: `${base}px` }) as CSSStyleDeclaration);
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(() => width);
    // Matn kengligi shriftga mutanosib: 32 px da 320 px
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) {
      const size = this instanceof HTMLElement && this.style.fontSize ? parseFloat(this.style.fontSize) : base;
      return size * 10;
    });

    const { rerender } = render(<Fit text="1 250 000 000 soʻm" />);
    const element = screen.getByTestId('fit');
    expect(element.style.fontSize).toBe('20px');

    // Tor karta — eng kichigi 16 px (32 ning yarmi)
    width = 100;
    rerender(<Fit text="9 999 999 999 soʻm" />);
    expect(element.style.fontSize).toBe('16px');

    // Sig'adigan raqam — asl o'lcham (CSS'dagi)
    width = 400;
    rerender(<Fit text="1 000 soʻm" />);
    expect(element.style.fontSize).toBe('');
  });
});
