import { AD_SOURCES, AD_TARGETS, type AdSource, type AdTarget } from '@/sections/products/form/ad-link';

/** «Qaysi sahifaga» turlari (`?page=`) */
export type PageKind = 'PRODUCT' | 'CATEGORY' | 'PROMOTION' | 'HOME';
const PAGE_KIND_VALUES: readonly PageKind[] = ['PRODUCT', 'CATEGORY', 'PROMOTION', 'HOME'];
export const isPageKind = (value: unknown): value is PageKind => PAGE_KIND_VALUES.includes(value as PageKind);

/** Mahsulot formasidan ochilganda (`/ad-links?product=5&landing=order&source=…&campaign=…&adName=0`) */
export interface NewLinkPrefill {
  kind: PageKind;
  productId: number | null;
  landing: AdTarget;
  source: AdSource;
  campaign: string;
  adName: boolean;
}

const LANDING_PARAM = 'landing';

export function prefillFrom(params: URLSearchParams): NewLinkPrefill {
  const productId = Number(params.get('product'));
  const kind = params.get('page');
  const landing = params.get(LANDING_PARAM);
  const source = params.get('source');
  return {
    kind: Number.isInteger(productId) && productId > 0 ? 'PRODUCT' : isPageKind(kind) ? kind : 'PRODUCT',
    productId: Number.isInteger(productId) && productId > 0 ? productId : null,
    landing: AD_TARGETS.some((item) => item.value === landing) ? (landing as AdTarget) : 'order',
    source: AD_SOURCES.some((item) => item.value === source) ? (source as AdSource) : 'instagram',
    campaign: (params.get('campaign') ?? '').slice(0, 200),
    adName: params.get('adName') !== '0',
  };
}

/** Mahsulot formasidagi «Reklama havolasi» → shu sahifa (tanlov o'zi to'ladi) */
export function adLinksPrefillUrl(prefill: Omit<NewLinkPrefill, 'kind'> & { productId: number }): string {
  const params = new URLSearchParams({
    product: String(prefill.productId),
    [LANDING_PARAM]: prefill.landing,
    source: prefill.source,
  });
  if (prefill.campaign.trim()) params.set('campaign', prefill.campaign.trim());
  if (!prefill.adName) params.set('adName', '0');
  return `/ad-links?${params.toString()}`;
}
