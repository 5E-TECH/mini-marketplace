import { render } from '@testing-library/react';
import { ProductImage } from '@/components/ui/ProductImage';

/**
 * TC7 (FE-14): kartochka rasmlari — AVIF/WebP (API siqqan variantlar), o'lchamli (`sizes`, `width/height`),
 * birinchi ekrandagisi lazy emas, qolganlari lazy. Siqilmagan rasm next/image orqali (optimizator).
 */
const SOURCES = [
  { type: 'image/avif', srcset: 'http://media.test/a-400.avif 400w, http://media.test/a-800.avif 800w' },
  { type: 'image/webp', srcset: 'http://media.test/a-400.webp 400w, http://media.test/a-800.webp 800w' },
];
const IMAGE = { url: 'http://media.test/a.jpg', alt: null, width: 1600, height: 2000, sources: SOURCES };

describe('ProductImage — TC7', () => {
  it('siqilgan variantlar bilan <picture>: AVIF, keyin WebP, sizes, lazy, o‘lchamli', () => {
    const { container } = render(<ProductImage image={IMAGE} alt="Paxta futbolka" sizes="50vw" />);
    const sources = [...container.querySelectorAll('picture source')];
    expect(sources.map((source) => source.getAttribute('type'))).toEqual(['image/avif', 'image/webp']);
    expect(sources.every((source) => source.getAttribute('sizes') === '50vw')).toBe(true);
    expect(sources[0]?.getAttribute('srcset')).toContain('a-800.avif 800w');
    const img = container.querySelector('picture img')!;
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('fetchpriority')).toBeNull();
    expect(img.getAttribute('width')).toBe('1600');
    expect(img.getAttribute('height')).toBe('2000');
    expect(img.getAttribute('alt')).toBe('Paxta futbolka');
  });

  it('birinchi ekrandagi rasm (priority) lazy emas, yuqori ustuvorlik bilan', () => {
    const { container } = render(<ProductImage image={IMAGE} alt="Paxta futbolka" priority />);
    const img = container.querySelector('picture img')!;
    expect(img.getAttribute('loading')).toBe('eager');
    expect(img.getAttribute('fetchpriority')).toBe('high');
  });

  it('variantlar hali yo‘q — next/image (optimizator AVIF/WebP beradi), lazy', () => {
    const { container } = render(<ProductImage image={{ ...IMAGE, sources: [] }} alt="Paxta futbolka" />);
    expect(container.querySelector('picture')).toBeNull();
    const img = container.querySelector('img')!;
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('sizes')).toContain('50vw');
  });
});
