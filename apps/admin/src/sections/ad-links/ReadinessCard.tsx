import { Button, Spin } from 'antd';
import { useId } from 'react';
import { Link } from 'react-router';
import type { AdLinkTargetInput, PageOption, ReadinessCheck, ReadinessCode } from '@/api/ad-links';
import { CheckIcon, CrossIcon, ExternalIcon } from './icons';
import type { useReadiness } from './data';

type ReadinessView = ReturnType<typeof useReadiness>;

interface ReadinessCardProps {
  readiness: ReadinessView;
  target: AdLinkTargetInput | null;
  /** Saytdagi sahifa (UTMsiz — bosish sanalmaydi) */
  pageUrl: string | null;
  /** Tanlangan sahifa (ro'yxatdagi holati bilan) */
  option: PageOption | null;
}

const PAGE_LINK: Record<AdLinkTargetInput['type'], string> = {
  ORDER_PAGE: 'Buyurtma sahifasini koʻrish',
  PRODUCT_PAGE: 'Mahsulot sahifasini koʻrish',
  CATEGORY: 'Kategoriya sahifasini koʻrish',
  PROMOTION: 'Aksiya sahifasini koʻrish',
  HOME: 'Bosh sahifani koʻrish',
};

/** Muammo bo'lsa — qayerda tuzatiladi */
function fixLink(check: ReadinessCheck, target: AdLinkTargetInput | null): { to: string; label: string } | null {
  if (check.ok) return null;
  // Pixel, Conversions API va domen — Sozlamalardagi Meta kartasi
  const meta: ReadinessCode[] = ['PIXEL', 'DOMAIN'];
  if (meta.includes(check.code)) return { to: '/settings#settings-meta', label: 'Sozlamalarni ochish' };
  if (check.code === 'LEGAL') return { to: '/settings', label: 'Sozlamalarni ochish' };
  if (target && (check.code === 'TARGET' || check.code === 'OPEN_GRAPH')) {
    if (target.type === 'ORDER_PAGE' || target.type === 'PRODUCT_PAGE') {
      return { to: `/products/${target.productId}`, label: 'Mahsulotni ochish' };
    }
    if (target.type === 'PROMOTION') return { to: `/promotions/${target.promotionId}`, label: 'Aksiyani ochish' };
    if (target.type === 'CATEGORY') return { to: '/categories', label: 'Kategoriyalarni ochish' };
  }
  return null;
}

/**
 * Sayt yashirin ota kategoriya ostidagi kategoriyani ochmaydi (404), API tekshiruvi esa hozircha faqat kategoriyaning
 * o'zini ko'radi — ro'yxatdagi holat bo'yicha tuzatiladi (API buni tekshira boshlasa, uning javobi o'zgarmaydi).
 */
function withSiteRules(checks: ReadinessCheck[], target: AdLinkTargetInput | null, option: PageOption | null) {
  if (target?.type !== 'CATEGORY' || !option?.parentHidden) return checks;
  return checks.map((check) =>
    check.code === 'TARGET' && check.ok
      ? { ...check, ok: false, message: 'Ota kategoriya yashirilgan — sahifa saytda ochilmaydi' }
      : check,
  );
}

/**
 * «Reklamaga tayyorlik» (TZ 7.4, API `readiness`): sahifa sotuvda/ko'rinadimi, Open Graph, Pixel va Conversions API,
 * domen tasdig'i, aloqa va oferta. Har bir muammo sababi va tuzatish joyi bilan (TC8, TC9).
 */
export function ReadinessCard({ readiness, target, pageUrl, option }: ReadinessCardProps) {
  const id = useId();
  const data = readiness.data;
  const checks = data ? withSiteRules(data.readiness.checks, target, option) : [];
  const status = data ? (data.readiness.ready && checks.every((check) => check.ok) ? 'ready' : 'not-ready') : null;

  return (
    <section
      className="adm-card adm-al-card adm-al-ready"
      aria-labelledby={`${id}-title`}
      aria-busy={readiness.loading}
    >
      <div className="adm-al-card__head">
        <h2 className="adm-al-card__title" id={`${id}-title`}>
          Reklamaga tayyorlik
        </h2>
        {status ? (
          <span className={`adm-al-badge adm-al-badge--${status}`}>
            {status === 'ready' ? 'Tayyor' : 'Tayyor emas'}
          </span>
        ) : null}
      </div>

      {!target ? (
        <p className="adm-al-muted">Sahifani tanlang — tekshiruv shu yerda chiqadi.</p>
      ) : readiness.error && !data ? (
        <div className="adm-al-error" role="alert">
          <span>Tekshirib boʻlmadi: {readiness.error}</span>
          <Button size="small" onClick={readiness.retry}>
            Qayta urinish
          </Button>
        </div>
      ) : !data ? (
        <div className="adm-al-loading">
          <Spin size="small" /> Tekshirilmoqda…
        </div>
      ) : (
        <>
          <ul className={readiness.loading ? 'adm-al-checks is-pending' : 'adm-al-checks'}>
            {checks.map((check) => {
              const fix = fixLink(check, target);
              return (
                <li key={check.code} className={check.ok ? 'is-ok' : 'is-bad'}>
                  {check.ok ? <CheckIcon size={18} /> : <CrossIcon size={18} />}
                  <span className="adm-al-checks__text">
                    <span>
                      <span className="sr-only">{check.ok ? 'Bajarilgan: ' : 'Muammo: '}</span>
                      {check.message}
                    </span>
                    {fix ? (
                      <Link to={fix.to} className="adm-al-fix">
                        {fix.label}
                      </Link>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
          {readiness.error ? (
            <div className="adm-al-error" role="alert">
              <span>Qayta tekshirib boʻlmadi: {readiness.error}</span>
              <Button size="small" onClick={readiness.retry}>
                Qayta urinish
              </Button>
            </div>
          ) : null}
        </>
      )}

      {target && pageUrl ? (
        <a className="adm-al-page-link" href={pageUrl} target="_blank" rel="noopener noreferrer">
          {PAGE_LINK[target.type]}
          <ExternalIcon />
          <span className="sr-only"> (yangi oynada)</span>
        </a>
      ) : null}
    </section>
  );
}
