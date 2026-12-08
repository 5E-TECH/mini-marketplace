import { render, screen } from '@testing-library/react';
import type { ProductCardData } from '@/lib/api/types';
import { AvailabilityStatus } from './AvailabilityStatus';
import { Badge } from './Badge';
import { Button } from './Button';
import { Price } from './Price';
import { NARROW_CARD_PRICE, ProductCard } from './ProductCard';
import { ProductCardSkeleton } from './Skeleton';

vi.mock('next/image', () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

const plain = (value: string | null) => (value ?? '').replace(/ /g, ' ');

const product = (overrides: Partial<ProductCardData> = {}): ProductCardData => ({
  id: 1,
  slug: 'paxta-futbolka-oversize',
  name: 'Paxta futbolka, oversize',
  price: 239_000,
  salePrice: 189_000,
  discountPercent: 20,
  saleEndsAt: null,
  availability: { code: 'IN_STOCK', label: 'Bor', canOrder: true, maxQuantity: 12 },
  isNew: false,
  isHit: false,
  image: null,
  category: null,
  ...overrides,
});

describe('Price', () => {
  it('chegirmasiz — bitta narx, valyuta bilan', () => {
    const { container } = render(<Price locale="uz" price={1_250_000} />);
    expect(plain(container.textContent)).toBe('1 250 000 soʻm');
    expect(container.querySelector('s')).toBeNull();
  });

  it('chegirmada — yangi narx qizil, eski narx chizilgan', () => {
    const { container } = render(<Price locale="ru" price={239_000} salePrice={189_000} />);
    const current = container.querySelector('.text-sale');
    expect(plain(current?.textContent ?? null)).toBe('Цена со скидкой: 189 000 сум');
    expect(plain(container.querySelector('s')?.textContent ?? null)).toBe('Старая цена: 239 000');
    // Ko'rinadigan qism — faqat raqamlar, izohlar ekran o'quvchi uchun
    expect([...container.querySelectorAll('.sr-only')].map((el) => el.textContent?.trim())).toEqual([
      'Цена со скидкой:',
      'Старая цена:',
    ]);
  });

  it("chegirmali narx asl narxdan katta bo'lsa — chegirma ko'rsatilmaydi", () => {
    const { container } = render(<Price locale="uz" price={100_000} salePrice={120_000} />);
    expect(container.querySelector('s')).toBeNull();
  });
});

describe('ProductCard', () => {
  it('chegirma belgisi, nom, narx va detail havolasi', () => {
    render(<ProductCard product={product()} locale="uz" />);
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe('/uz/product/paxta-futbolka-oversize');
    expect(screen.getByText('−20%')).toBeTruthy();
    expect(screen.getByText('Paxta futbolka, oversize')).toBeTruthy();
  });

  it("rasm yo'q — o'rnini bosuvchi fon, tavsif bilan", () => {
    render(<ProductCard product={product()} locale="uz" />);
    expect(screen.getByRole('img', { name: 'Rasm: Paxta futbolka, oversize' })).toBeTruthy();
  });

  it('rasm bor — alt matni bilan', () => {
    render(
      <ProductCard
        product={product({ image: { url: 'http://media.test/1.jpg', alt: 'Oq futbolka', width: 1200, height: 1500 } })}
        locale="ru"
      />,
    );
    expect(screen.getByRole('img', { name: 'Oq futbolka' }).getAttribute('src')).toBe('http://media.test/1.jpg');
  });

  it('tugagan mahsulot — «Tugagan» belgisi chegirmadan ustun', () => {
    render(
      <ProductCard
        product={product({ availability: { code: 'OUT_OF_STOCK', label: '', canOrder: false, maxQuantity: 0 } })}
        locale="uz"
      />,
    );
    expect(screen.getByText('Tugagan')).toBeTruthy();
    expect(screen.queryByText('−20%')).toBeNull();
  });

  it('yangi va xit belgilari (chegirmasiz)', () => {
    const { rerender } = render(
      <ProductCard product={product({ salePrice: null, discountPercent: null, isNew: true })} locale="ru" />,
    );
    expect(screen.getByText('Новинка')).toBeTruthy();
    rerender(<ProductCard product={product({ salePrice: null, discountPercent: null, isHit: true })} locale="uz" />);
    expect(screen.getByText('Xit')).toBeTruthy();
  });
  it('S2/TC2: tor kartochkada (< 162 px — mobil qator, 360 px to‘r) narx joyi 2 qator — skeleton bilan bir xil shart', () => {
    // Narx joyi kartochka eniga bog'liq (`@container`), narxga emas: chegirmali narx 156 px da 2 qatorga o'tadi
    const { container, rerender } = render(<ProductCard product={product()} locale="uz" />);
    const card = container.querySelector('a')!;
    expect(card).toHaveClass('@container');
    const price = card.lastElementChild!;
    expect(price.className).toContain(NARROW_CARD_PRICE);
    rerender(<ProductCard product={product({ salePrice: null, discountPercent: null })} locale="uz" />);
    expect(container.querySelector('a')!.lastElementChild!.className).toContain('@max-[162px]:min-h-10');

    const skeleton = render(<ProductCardSkeleton />).container.firstElementChild!;
    expect(skeleton).toHaveClass('@container');
    // Narx qatori: mobil 24 px, tor kartochkada 40 px (2 qator), desktop 28 px
    expect(skeleton.lastElementChild).toHaveClass('h-6', '@max-[162px]:h-10', 'md:h-7');
  });
});

describe('Badge, Button, AvailabilityStatus', () => {
  it('belgi variantlari tokenlar bilan', () => {
    const { container } = render(<Badge variant="low">Kam qoldi</Badge>);
    expect(container.firstElementChild?.className).toContain('bg-warn-soft');
  });

  it('tugma: standart type="button", faol emas holati', () => {
    render(<Button disabled>Faol emas</Button>);
    const button = screen.getByRole('button', { name: 'Faol emas' }) as HTMLButtonElement;
    expect(button.type).toBe('button');
    expect(button.disabled).toBe(true);
  });

  it('tugma balandligi ≥ 44 px (h-11 yoki 52 px)', () => {
    render(
      <>
        <Button>Katta</Button>
        <Button size="md">Orta</Button>
      </>,
    );
    expect(screen.getByRole('button', { name: 'Katta' }).className).toContain('h-[52px]');
    expect(screen.getByRole('button', { name: 'Orta' }).className).toContain('h-11');
  });

  it('mavjudlik: «Mavjud — 12 dona», «Kam qoldi — 3 dona»', () => {
    const { container, rerender } = render(<AvailabilityStatus locale="uz" code="IN_STOCK" count={12} />);
    expect(container.textContent).toBe('Mavjud — 12 dona');
    rerender(<AvailabilityStatus locale="ru" code="LOW_STOCK" count={3} />);
    expect(container.textContent).toBe('Осталось мало — 3 шт.');
    rerender(<AvailabilityStatus locale="uz" code="OUT_OF_STOCK" count={0} />);
    expect(container.textContent).toBe('Tugagan');
  });
});
