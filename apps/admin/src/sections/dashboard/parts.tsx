import { Button } from 'antd';
import { Component, useLayoutEffect, useRef, type ErrorInfo, type ReactNode } from 'react';
import { errorMessage } from '@/api/client';
import { InvalidBlockError } from './data';

export const PlusIcon = ({ size = 16 }: { size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2.2}
    strokeLinecap="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M12 5v14M5 12h14" />
  </svg>
);

const AlertIcon = () => (
  <svg
    width={20}
    height={20}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5v5.5M12 16.5h.01" />
  </svg>
);

/** Xato matni: noto'g'ri javob qismi yoki API/tarmoq xatosi */
export function blockErrorText(error: unknown): string {
  if (error instanceof InvalidBlockError) return 'Bu blok maʼlumotini koʻrsatib boʻlmadi';
  return errorMessage(error);
}

/** Qayta yuklash tugmasi nomi: ko'rinadigan matn + qaysi blok (ekran o'quvchida bir nechta tugma farqlanadi) */
export const retryLabel = (what: string) => `Qayta yuklash: ${what}`;

interface BlockErrorProps {
  error: unknown;
  /** Blok nomi (tugmaning to'liq nomi uchun) */
  what: string;
  onRetry(): void;
}

/** Bitta blok ichidagi xato — qolgan bloklar ishlayveradi (C: «API xatosi → bitta blok xatosi») */
export function BlockError({ error, what, onRetry }: BlockErrorProps) {
  return (
    <div className="dash-error">
      <span className="dash-error__icon">
        <AlertIcon />
      </span>
      <div className="dash-error__text">
        <p className="dash-error__title">Maʼlumotni yuklab boʻlmadi</p>
        <p className="dash-error__detail">{blockErrorText(error)}</p>
      </div>
      <Button size="small" onClick={onRetry} aria-label={retryLabel(what)}>
        Qayta yuklash
      </Button>
    </div>
  );
}

/** Yuklanayotgan blok o'rnida kulrang chiziqlar */
export function Skeleton({ lines = 3, height }: { lines?: number; height?: number }) {
  if (height) return <span className="dash-skel dash-skel--box" style={{ height }} aria-hidden="true" />;
  return (
    <span className="dash-skel-lines" aria-hidden="true">
      {Array.from({ length: lines }, (_, index) => (
        <span key={index} className="dash-skel" />
      ))}
    </span>
  );
}

interface BlockBoundaryProps {
  children: ReactNode;
  /** Xato bo'lsa blok o'rnida turadigan quti (joylashuv buzilmasin) */
  className: string;
  title: string;
  /** Shu qiymat almashsa (yangi javob, boshqa davr) blok qaytadan chiziladi */
  resetKey: unknown;
  onRetry(): void;
}

/**
 * Blokni chizishda kutilmagan xato — faqat shu blok o'rnida xabar, sahifa ishlayveradi. «Qayta yuklash»
 * ma'lumotni qayta so'raydi; blok yangi javob kelganda (`resetKey`) qayta chiziladi — eski javob bilan
 * darhol yana yiqilmaydi. Davr almashganda yoki avtomatik yangilanishda ham shunday.
 */
interface BlockBoundaryState {
  error: unknown;
  resetKey: unknown;
}

export class BlockBoundary extends Component<BlockBoundaryProps, BlockBoundaryState> {
  override state: BlockBoundaryState = { error: null, resetKey: this.props.resetKey };

  static getDerivedStateFromProps(props: BlockBoundaryProps, state: BlockBoundaryState) {
    return props.resetKey === state.resetKey ? null : { error: null, resetKey: props.resetKey };
  }

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('Dashboard bloki xatosi', error, info.componentStack);
  }

  override render() {
    if (this.state.error === null) return this.props.children;
    return (
      <section className={this.props.className} aria-label={this.props.title}>
        <BlockError error={new InvalidBlockError()} what={this.props.title} onRetry={this.props.onRetry} />
      </section>
    );
  }
}

/**
 * Katta raqam kartaga sig'masa shrift kichrayadi (C: «1 250 000 000 → sig'adi»). Element `nowrap`,
 * `overflow: hidden`; boshlang'ich o'lcham CSS'dan olinadi.
 */
export function useFitText<T extends HTMLElement>(text: string) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    let measuredWidth = -1;
    const fit = (force = false) => {
      const width = element.clientWidth;
      if (!force && width === measuredWidth) return;
      measuredWidth = width;
      element.style.fontSize = '';
      const base = parseFloat(getComputedStyle(element).fontSize);
      if (!width || !Number.isFinite(base)) return;
      const min = Math.max(12, Math.floor(base * 0.5));
      let size = base;
      while (element.scrollWidth > width + 0.5 && size > min) {
        size -= 1;
        element.style.fontSize = `${size}px`;
      }
    };
    fit(true);
    const observer = new ResizeObserver(() => fit());
    observer.observe(element);
    let alive = true;
    void document.fonts?.ready.then(() => {
      if (alive) fit(true);
    });
    return () => {
      alive = false;
      observer.disconnect();
    };
  }, [text]);
  return ref;
}
