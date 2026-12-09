import { useCallback, useId, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { AdLinkPeriod, SavedAdLink } from '@/api/ad-links';
import { PageHeader } from '@/components/PageHeader';
import { useIsMobile } from '@/hooks/useMediaQuery';
import { DEFAULT_PERIOD, isPeriod } from '@/sections/dashboard/data';
import { useAdLinks, useReadiness } from './data';
import { LinksTable } from './LinksTable';
import { NewLinkCard } from './NewLinkCard';
import { ReadinessCard } from './ReadinessCard';
import { prefillFrom } from './paths';
import { useNewLink } from './useNewLink';
import './ad-links.css';

/** «Ads Manager'da target yoqish» (maket AdminLinks) */
function GuideCard() {
  const id = useId();
  return (
    <section className="adm-card adm-al-card" aria-labelledby={`${id}-title`}>
      <h2 className="adm-al-card__title" id={`${id}-title`}>
        Ads Managerʼda target yoqish
      </h2>
      <ol className="adm-al-steps">
        <li>Tayyor havolani nusxalang.</li>
        <li>Ads Managerʼda «Sales» maqsadli kampaniya oching.</li>
        <li>Konversiya joyi — Website, hodisa — Purchase. Pixel oʻzi koʻrinadi.</li>
        <li>Eʼlonda havolani «Website URL» maydoniga qoʻying — UTM belgilari bilan, oʻzgartirmasdan.</li>
        <li>Buyurtmalar shu sahifadagi jadvalda va dashboardda koʻrinadi.</li>
      </ol>
    </section>
  );
}

/**
 * Reklama havolalari (ADM-12, TZ 7.4, maket AdminLinks): sahifa + manba + kampaniya → UTM belgili havola, nusxalash
 * va QR-kod, reklamaga tayyorlik, Ads Manager yo'riqnomasi, havolalar va natijalar. Faqat Administrator.
 * Davr `?period=today|7d|30d` (dashboard bilan bir xil); mahsulot formasidan `?product=…&landing=…` bilan ochiladi.
 */
export default function AdLinksPage() {
  const mobile = useIsMobile();
  const [params, setParams] = useSearchParams();
  const requested = params.get('period');
  const period: AdLinkPeriod = isPeriod(requested) ? requested : DEFAULT_PERIOD;
  const [prefill] = useState(() => prefillFrom(params));

  const form = useNewLink(prefill);
  const readiness = useReadiness(form.input);
  const list = useAdLinks(period);
  const [highlight, setHighlight] = useState<{ id: number; seq: number } | null>(null);

  const { update: updateReadiness } = readiness;
  const { refetch } = list;
  const onSaved = useCallback(
    (saved: SavedAdLink) => {
      updateReadiness(saved.readiness);
      setHighlight((previous) => ({ id: saved.id, seq: (previous?.seq ?? 0) + 1 }));
      refetch();
    },
    [updateReadiness, refetch],
  );

  const changePeriod = (next: AdLinkPeriod) =>
    setParams(
      (current) => {
        const updated = new URLSearchParams(current);
        if (next === DEFAULT_PERIOD) updated.delete('period');
        else updated.set('period', next);
        return updated;
      },
      { replace: true },
    );

  return (
    <>
      <PageHeader
        title="Reklama havolalari"
        description="Mahsulotning buyurtma sahifasi havolasini oling, Meta reklamasiga qoʻying va natijasini kuzating"
      />
      <div className="adm-al">
        <NewLinkCard form={form} onSaved={onSaved} />
        <div className="adm-al-pair">
          <ReadinessCard
            readiness={readiness}
            target={form.input?.target ?? null}
            pageUrl={form.pageUrl}
            option={form.option}
          />
          <GuideCard />
        </div>
        <LinksTable list={list} period={period} onPeriodChange={changePeriod} highlight={highlight} mobile={mobile} />
      </div>
    </>
  );
}
