import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { BagIcon } from '@/components/icons';
import { SimpleHeader } from '@/components/layout/SimpleHeader';
import { AvailabilityStatus } from '@/components/ui/AvailabilityStatus';
import { Badge } from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { FormAlert, Toast } from '@/components/ui/Notice';
import { Price } from '@/components/ui/Price';
import { ProductCard } from '@/components/ui/ProductCard';
import { ProductCardSkeleton, Skeleton } from '@/components/ui/Skeleton';
import { getT, isLocale, localePath, type Locale } from '@/i18n';
import type { ProductCardData } from '@/lib/api/types';
import { formatDiscount } from '@/lib/format';
import { localeAlternates } from '@/lib/site-url';
import { FieldsDemo } from './FieldsDemo';
import { TokenValue } from './TokenValue';

type Params = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return {
    title: getT(locale)('uiKit.title'),
    // Ichki sahifa: qidiruv tizimlariga ko'rsatilmaydi
    robots: { index: false, follow: false },
    alternates: localeAlternates(locale, '/ui-kit'),
  };
}

const COLORS: { token: string; uz: string; ru: string; className: string }[] = [
  { token: 'brand', uz: 'Brend', ru: 'Бренд', className: 'bg-brand' },
  { token: 'ink', uz: 'Siyoh', ru: 'Чернила', className: 'bg-ink' },
  { token: 'muted', uz: 'Ikkinchi matn', ru: 'Вторичный текст', className: 'bg-muted' },
  { token: 'sale', uz: 'Chegirma', ru: 'Скидка', className: 'bg-sale' },
  { token: 'ok', uz: 'Mavjud', ru: 'В наличии', className: 'bg-ok' },
  { token: 'surface', uz: 'Yuza', ru: 'Поверхность', className: 'bg-surface' },
  { token: 'line', uz: 'Chiziq', ru: 'Линия', className: 'bg-line' },
  { token: 'white', uz: 'Fon', ru: 'Фон', className: 'bg-white border border-line' },
];

function sampleProducts(locale: Locale): ProductCardData[] {
  const ru = locale === 'ru';
  const base = {
    saleEndsAt: null,
    isNew: false,
    isHit: false,
    image: null,
    category: null,
    availability: { code: 'IN_STOCK', label: '', canOrder: true, maxQuantity: 12 },
  } satisfies Partial<ProductCardData>;
  return [
    {
      ...base,
      id: 1,
      slug: 'paxta-futbolka-oversize',
      name: ru ? 'Хлопковая футболка, oversize' : 'Paxta futbolka, oversize',
      price: 239_000,
      salePrice: 189_000,
      discountPercent: 20,
    },
    {
      ...base,
      id: 2,
      slug: 'jun-sviter',
      name: ru ? 'Шерстяной свитер, молочный' : 'Jun sviter, sutrang',
      price: 299_000,
      salePrice: null,
      discountPercent: null,
      isNew: true,
    },
    {
      ...base,
      id: 3,
      slug: 'charm-sumka',
      name: ru
        ? 'Кожаная сумка через плечо, чёрная, с длинным регулируемым ремнём'
        : 'Charm sumka, qora, uzun sozlanadigan tasmali, yelkaga osiladigan',
      price: 279_000,
      salePrice: null,
      discountPercent: null,
      isHit: true,
    },
    {
      ...base,
      id: 4,
      slug: 'sport-shim',
      name: ru ? 'Спортивные брюки, серые' : 'Sport shim, kulrang',
      price: 175_000,
      salePrice: null,
      discountPercent: null,
      availability: { code: 'OUT_OF_STOCK', label: '', canOrder: false, maxQuantity: 0 },
    },
  ];
}

function Section({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={className}>
      <h2 className="mb-4 font-display text-h2 font-extrabold">{title}</h2>
      {children}
    </section>
  );
}

function Spec({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="text-xs text-muted">{label}</div>
      {children}
    </div>
  );
}

export default async function UiKitPage({ params }: { params: Params }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getT(locale);
  const products = sampleProducts(locale);

  return (
    <>
      <SimpleHeader locale={locale} />
      <main className="mx-auto flex w-full max-w-[1200px] flex-col gap-11 px-4 py-8 md:px-8 md:py-14">
        <div>
          <h1 className="font-display text-[32px] leading-10 font-extrabold tracking-[-0.02em] md:text-[40px] md:leading-[48px]">
            nafis<span className="text-sale">.</span> {t('uiKit.title')}
          </h1>
          <p className="mt-1.5 text-body text-muted">{t('uiKit.intro')}</p>
        </div>

        <Section title={t('uiKit.colors')}>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-8">
            {COLORS.map((color) => (
              <div key={color.token}>
                <div className={`h-[72px] rounded-btn-sm ${color.className}`} />
                <div className="mt-2 text-sm font-semibold">{locale === 'ru' ? color.ru : color.uz}</div>
                <div className="text-caption text-muted">--color-{color.token}</div>
                <TokenValue name={color.token} />
              </div>
            ))}
          </div>
        </Section>

        <div className="grid grid-cols-1 gap-12 lg:grid-cols-3">
          <Section title={t('uiKit.typography')}>
            <div className="flex flex-col gap-4">
              <Spec label="Sarlavha 1 · Manrope 800 · 28/36">
                <div className="font-display text-h1 font-extrabold">{t('uiKit.sampleHeading1')}</div>
              </Spec>
              <Spec label="Sarlavha 2 · Manrope 800 · 20/26">
                <div className="font-display text-h2 font-extrabold">{t('uiKit.sampleHeading2')}</div>
              </Spec>
              <Spec label="Sarlavha 3 · Manrope 700 · 17/24">
                <div className="font-display text-h3 font-bold">{t('uiKit.sampleHeading3')}</div>
              </Spec>
              <Spec label="Narx · Manrope 800 · 28/36">
                <Price locale={locale} price={239_000} salePrice={189_000} size="lg" />
              </Spec>
              <Spec label="Matn · Inter 400 · 15/24">
                <div className="text-body">{t('uiKit.sampleBody')}</div>
              </Spec>
              <Spec label="Izoh · Inter 400 · 13/18">
                <div className="text-caption text-muted">{t('uiKit.sampleCaption')}</div>
              </Spec>
            </div>
          </Section>

          <div className="flex flex-col gap-8">
            <Section title={t('uiKit.buttons')}>
              <div className="flex flex-col gap-2.5">
                <Button block>{t('uiKit.primary')}</Button>
                <Button variant="outline" block>
                  {t('uiKit.outline')}
                </Button>
                <div className="grid grid-cols-2 gap-2.5">
                  <Button variant="secondary" size="md">
                    {t('uiKit.secondary')}
                  </Button>
                  <Button size="md" disabled>
                    {t('uiKit.disabled')}
                  </Button>
                </div>
              </div>
            </Section>
            <Section title={t('uiKit.badges')}>
              <div className="flex flex-wrap gap-2">
                <Badge variant="sale">{formatDiscount(20)}</Badge>
                <Badge variant="new">{t('badge.new')}</Badge>
                <Badge variant="hit">{t('badge.hit')}</Badge>
                <Badge variant="available">{t('badge.available')}</Badge>
                <Badge variant="low">{t('badge.lowStock')}</Badge>
                <Badge variant="out">{t('badge.outOfStock')}</Badge>
              </div>
            </Section>
          </div>

          <Section title={t('uiKit.prices')}>
            <div className="flex flex-col gap-3">
              <Price locale={locale} price={1_250_000} size="lg" />
              <Price locale={locale} price={239_000} salePrice={189_000} />
              <Price locale={locale} price={49_000} />
            </div>
          </Section>
        </div>

        <Section title={t('uiKit.productCard')}>
          <div className="grid grid-cols-2 gap-x-3 gap-y-[18px] sm:grid-cols-3 lg:grid-cols-4 lg:gap-6">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} locale={locale} />
            ))}
          </div>
        </Section>

        <Section title={t('uiKit.fields')}>
          <FieldsDemo />
        </Section>

        <div className="grid grid-cols-1 gap-12 md:grid-cols-2">
          <Section title={t('uiKit.availability')}>
            <div className="flex flex-col gap-3">
              <AvailabilityStatus locale={locale} code="IN_STOCK" count={12} />
              <AvailabilityStatus locale={locale} code="LOW_STOCK" count={3} />
              <AvailabilityStatus locale={locale} code="MADE_TO_ORDER" />
              <p className="-mt-1 text-xs leading-[17px] text-muted">{t('availability.madeToOrderHint')}</p>
              <AvailabilityStatus locale={locale} code="OUT_OF_STOCK" />
            </div>
          </Section>

          <Section title={t('uiKit.notifications')}>
            <div className="flex flex-col gap-3 rounded-panel bg-surface p-4">
              <Toast
                title={t('toast.addedToCart')}
                description={products[0]?.name}
                action={
                  <Link
                    href={localePath(locale, '/cart')}
                    className="hit-area flex h-9 items-center rounded-[10px] bg-white px-3 text-[13px] font-semibold whitespace-nowrap text-ink no-underline hover:text-ink"
                  >
                    {t('toast.goToCart')}
                  </Link>
                }
              />
              <Toast kind="info" icon="copy" title={t('toast.linkCopied')} />
              <Toast
                kind="error"
                title={t('error.offline')}
                action={
                  <button
                    type="button"
                    className="hit-area h-9 rounded-[10px] border border-sale bg-white px-3 text-[13px] font-semibold text-sale"
                  >
                    {t('common.retry')}
                  </button>
                }
              />
              <FormAlert>
                <b>{t('form.nameRequired')}</b>
              </FormAlert>
            </div>
          </Section>
        </div>

        <div className="grid grid-cols-1 gap-12 md:grid-cols-2">
          <Section title={t('uiKit.skeleton')}>
            <div className="flex flex-col gap-3.5">
              <Skeleton className="h-3.5 w-1/2" />
              <Skeleton className="h-[26px] w-2/5 rounded-lg" />
              <div className="grid grid-cols-2 gap-x-3 gap-y-[18px]">
                <ProductCardSkeleton />
                <ProductCardSkeleton />
              </div>
            </div>
          </Section>

          <Section title={t('uiKit.states')}>
            <div className="rounded-panel border border-line py-10">
              <EmptyState
                icon={<BagIcon size={44} />}
                title={t('empty.cartTitle')}
                text={t('empty.cartText')}
                actions={
                  <>
                    <ButtonLink href={localePath(locale, '/promotions')} block>
                      {t('empty.seePromotions')}
                    </ButtonLink>
                    <ButtonLink href={localePath(locale, '/catalog')} variant="outline" block>
                      {t('empty.toCatalog')}
                    </ButtonLink>
                  </>
                }
              />
            </div>
          </Section>
        </div>
      </main>
    </>
  );
}
