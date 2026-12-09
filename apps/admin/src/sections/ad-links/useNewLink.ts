import { useEffect, useMemo, useState } from 'react';
import { fetchProductPage, type AdLinkInput, type AdLinkTargetInput, type PageOption } from '@/api/ad-links';
import { errorMessage, isAbortError } from '@/api/client';
import { config } from '@/config';
import {
  adPagePath,
  buildAdLink,
  normalizeCampaign,
  type AdPage,
  type AdSource,
  type AdTarget,
} from '@/sections/products/form/ad-link';
import type { ListKind, PageKind } from './PagePicker';
import type { NewLinkPrefill } from './paths';

/** «Yangi havola» formasi: tanlov, undan — sahifa, tayyor havola va API so'rovi tanasi */
export function useNewLink(prefill: NewLinkPrefill) {
  const [kind, setKind] = useState<PageKind>(prefill.kind);
  const [selected, setSelected] = useState<Record<ListKind, PageOption | null>>({
    PRODUCT: null,
    CATEGORY: null,
    PROMOTION: null,
  });
  const [landing, setLanding] = useState<AdTarget>(prefill.landing);
  const [source, setSource] = useState<AdSource>(prefill.source);
  const [campaign, setCampaign] = useState(prefill.campaign);
  const [adName, setAdName] = useState(prefill.adName);
  const [prefillError, setPrefillError] = useState<string | null>(null);

  // Mahsulot formasidan kelgan mahsulot — nomi va slug'i
  useEffect(() => {
    const id = prefill.productId;
    if (id === null) return;
    const controller = new AbortController();
    fetchProductPage(id, controller.signal).then(
      (option) => setSelected((previous) => (previous.PRODUCT ? previous : { ...previous, PRODUCT: option })),
      (reason: unknown) => {
        if (!isAbortError(reason)) setPrefillError(`Mahsulot №${id} ochilmadi: ${errorMessage(reason)}`);
      },
    );
    return () => controller.abort();
  }, [prefill.productId]);

  const option = kind === 'HOME' ? null : selected[kind];

  const derived = useMemo(() => {
    let page: AdPage | null = null;
    let target: AdLinkTargetInput | null = null;
    if (kind === 'HOME') {
      page = { type: 'HOME' };
      target = { type: 'HOME' };
    } else if (option) {
      if (kind === 'PRODUCT') {
        const type = landing === 'order' ? 'ORDER_PAGE' : 'PRODUCT_PAGE';
        page = { type, slug: option.slug };
        target = { type, productId: option.id };
      } else if (kind === 'CATEGORY') {
        page = { type: 'CATEGORY', slug: option.slug };
        target = { type: 'CATEGORY', categoryId: option.id };
      } else {
        page = { type: 'PROMOTION', id: option.id };
        target = { type: 'PROMOTION', promotionId: option.id };
      }
    }
    const path = page ? adPagePath(page) : null;
    const url = path ? buildAdLink({ siteUrl: config.siteUrl, path, source, campaign, adName }) : null;
    const input: AdLinkInput | null = target ? { target, source, campaign, adName, locale: 'uz' } : null;
    return { page, path, url, input };
  }, [kind, option, landing, source, campaign, adName]);

  return {
    kind,
    setKind,
    option,
    select: (next: PageOption | null) => {
      if (kind !== 'HOME') setSelected((previous) => ({ ...previous, [kind]: next }));
    },
    landing,
    setLanding,
    source,
    setSource,
    campaign,
    setCampaign,
    normalized: normalizeCampaign(campaign),
    adName,
    setAdName,
    prefillError,
    /** Saytdagi sahifa (UTMsiz) — «Sahifani ko'rish» */
    pageUrl: derived.path === null ? null : `${config.siteUrl}${derived.path}`,
    ...derived,
  };
}

export type NewLinkForm = ReturnType<typeof useNewLink>;
