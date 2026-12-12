import { Button, Spin } from 'antd';
import { ApiError, errorMessage } from '@/api/client';
import { useAdmin } from '@/auth/session';
import type { PromotionAnalysis, PromotionStatus } from '@/api/promotions';
import {
  discountBadge,
  formatDay,
  formatMoney,
  formatNumber,
  formatPeriod,
  isTashkentTime,
  tashkentToMs,
  timerParts,
} from './format';
import type { PromotionFormValues } from './form-model';
import { ClockIcon, ImageIcon, InfoIcon, WarningIcon } from './icons';
import { useNow } from './parts';

export interface PreviewState {
  /** `idle` — forma hali yetarli to'ldirilmagan */
  status: 'idle' | 'loading' | 'ready' | 'error';
  analysis?: PromotionAnalysis;
  error?: unknown;
}

interface ResultPanelProps {
  preview: PreviewState;
  values: PromotionFormValues;
  /** Namuna mahsulot rasmi (birinchi rasm) */
  image: string | null;
  /** Tahrirlanayotgan aksiya holati (o'chirilgan aksiya saytda ko'rinmaydi) */
  status?: PromotionStatus;
  onRetry(): void;
}

const pad = (value: number) => String(value).padStart(2, '0');

/** Saytdagi «Aksiyalar» sahifasi kartasi: holat va muddat, nom, belgi, taymer yoki «… gacha», bosh sahifa */
function SiteCard({ values, status }: { values: PromotionFormValues; status?: PromotionStatus }) {
  // Taymer soniyalab yuradi — faqat shu karta har soniyada qayta chiziladi
  const now = useNow(1_000);
  const hasDates = isTashkentTime(values.startsAt) && isTashkentTime(values.endsAt);
  const started = hasDates && tashkentToMs(values.startsAt) <= now;
  const ended = hasDates && tashkentToMs(values.endsAt) <= now;
  // Saytda ko'rinmaydi: «Saytda» o'chiq yoki muddati tugagan
  const off = status === 'DISABLED' || ended;
  const badge = values.value ? discountBadge(values.type, values.value) : null;
  const state = !hasDates
    ? 'Muddat tanlanmagan'
    : status === 'DISABLED'
      ? 'Oʻchirilgan — saytda koʻrinmaydi'
      : ended
        ? 'Tugagan — saytda koʻrinmaydi'
        : started
          ? `Faol · ${formatPeriod(values.startsAt, values.endsAt, now)}`
          : `Tez orada · ${formatDay(values.startsAt, now)}dan`;
  const left =
    hasDates && !off ? timerParts(tashkentToMs(values.endsAt) - Math.max(now, tashkentToMs(values.startsAt))) : null;
  const endTime = hasDates ? `${formatDay(values.endsAt, now)}, ${values.endsAt.slice(11)} gacha` : '';
  return (
    <figure className="adm-promo-site">
      <figcaption className="adm-promo-preview-caption">Aksiyalar sahifasida</figcaption>
      <div className={off ? 'adm-promo-site__card adm-promo-site__card--off' : 'adm-promo-site__card'}>
        <div className="adm-promo-site__top">
          <div className="adm-promo-site__titles">
            <span className="adm-promo-site__state">
              <span className="adm-promo-site__dot" aria-hidden="true" />
              {state}
            </span>
            <span className="adm-promo-site__name">{values.nameUz.trim() || 'Aksiya nomi'}</span>
          </div>
          {badge ? <span className="adm-promo-site__badge">{badge}</span> : null}
        </div>
        {values.showTimer && !off ? (
          left ? (
            <div
              className="adm-promo-site__timer"
              role="img"
              aria-label={`Taymer: ${left.days} kun ${left.hours} soat ${left.minutes} daqiqa`}
            >
              {(
                [
                  [left.days, 'kun'],
                  [pad(left.hours), 'soat'],
                  [pad(left.minutes), 'daqiqa'],
                  [pad(left.seconds), 'soniya'],
                ] as const
              ).map(([number, unit]) => (
                <span key={unit} className="adm-promo-site__cell">
                  <span className="adm-promo-site__num">{number}</span>
                  <span className="adm-promo-site__unit">{unit}</span>
                </span>
              ))}
            </div>
          ) : (
            <div className="adm-promo-site__until">Taymer — muddat tanlangach</div>
          )
        ) : (
          <div className="adm-promo-site__until">
            <ClockIcon size={16} />
            {endTime || 'Tugash vaqti tanlanmagan'}
          </div>
        )}
      </div>
      <ul className="adm-promo-flags" aria-label="Saytda">
        <li data-on={values.showTimer}>
          {values.showTimer ? 'Taymer: mahsulot sahifasida va kartada' : 'Taymersiz: «… gacha» yozuvi'}
        </li>
        <li data-on={values.showOnHome}>
          {values.showOnHome ? 'Bosh sahifadagi «Aksiyalar» blokida' : 'Bosh sahifada koʻrinmaydi'}
        </li>
      </ul>
    </figure>
  );
}

function Warnings({ analysis, values }: { analysis: PromotionAnalysis; values: PromotionFormValues }) {
  const hiddenBelowCost = analysis.belowCostCount - analysis.belowCost.length;
  // Tannarx summasi — faqat Administratorga (API Menejerga yubormaydi); Menejer qaysi mahsulot ekanini ko'radi
  const withCost = useAdmin().role === 'ADMIN';
  return (
    <>
      {values.type === 'AMOUNT' && analysis.notDiscountedCount > 0 ? (
        <div className="adm-promo-warn adm-promo-warn--error" role="alert">
          <WarningIcon className="adm-promo-warn__icon" />
          <div>
            <strong>
              Chegirma summasi {formatNumber(analysis.notDiscountedCount)} ta mahsulot narxidan katta yoki teng
            </strong>{' '}
            — bunday aksiyani saqlab boʻlmaydi. Summani kamaytiring yoki qamrovni toraytiring.
          </div>
        </div>
      ) : null}
      {analysis.belowCostCount > 0 ? (
        <div className="adm-promo-warn adm-promo-warn--cost">
          <WarningIcon className="adm-promo-warn__icon" />
          <div>
            <strong>{formatNumber(analysis.belowCostCount)} ta mahsulotda narx tannarxdan past boʻladi:</strong>
            <ul className="adm-promo-warn__list">
              {analysis.belowCost.map((product) => (
                <li key={product.id}>
                  {product.nameUz}{' '}
                  {withCost && typeof product.costPrice === 'number' ? (
                    <span className="adm-promo-warn__price">
                      {formatMoney(product.salePrice ?? product.price)} &lt; tannarx {formatMoney(product.costPrice)}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
            {hiddenBelowCost > 0 ? <span>va yana {formatNumber(hiddenBelowCost)} ta</span> : null}
          </div>
        </div>
      ) : null}
      {analysis.overlaps.length ? (
        <div className="adm-promo-warn adm-promo-warn--info">
          <InfoIcon className="adm-promo-warn__icon" />
          <div>
            {analysis.overlaps.map((overlap) => (
              <p key={overlap.id}>
                {formatNumber(overlap.sharedCount)} ta mahsulot «{overlap.name}» aksiyasida ham bor — eng katta chegirma
                qoʻllanadi.
              </p>
            ))}
            <p>Yangi narx Meta katalogiga avtomatik yuboriladi.</p>
          </div>
        </div>
      ) : null}
    </>
  );
}

/**
 * Ekran o'quvchi uchun qisqa xulosa: «10 ta mahsulotga qoʻllanadi; 2 tasida narx tannarxdan past; 1 ta aksiya bilan
 * toʻqnashuv». Butun blok live region emas — har qayta hisoblashda narxlar va nomlar qayta o'qilmasin.
 */
function summaryOf(analysis: PromotionAnalysis | undefined): string {
  if (!analysis) return '';
  const parts = [`${formatNumber(analysis.affectedCount)} ta mahsulotga qoʻllanadi`];
  if (analysis.belowCostCount > 0) parts.push(`${formatNumber(analysis.belowCostCount)} tasida narx tannarxdan past`);
  if (analysis.overlaps.length) parts.push(`${formatNumber(analysis.overlaps.length)} ta aksiya bilan toʻqnashuv`);
  return parts.join('; ');
}

/**
 * «Natija» bloki (maket: AdminPromo, o'ng ustun; telefonda — saqlash tugmasidan oldin): nechta mahsulotga
 * qo'llanadi, saytda qanday ko'rinadi (mahsulot kartasi va aksiya kartasi), tannarx va to'qnashuv ogohlantirishlari.
 * Hisob — serverda (`POST /admin/promotions/preview`): yaxlitlash va qamrov sayt bilan bir xil.
 */
export function ResultPanel({ preview, values, image, status, onRetry }: ResultPanelProps) {
  const { analysis } = preview;
  const sample = analysis?.sample[0];
  const more = analysis?.sample.slice(1) ?? [];
  const fieldMessage = preview.error instanceof ApiError ? preview.error.fields[0]?.message : undefined;

  return (
    <section className="adm-promo-section adm-promo-result" aria-labelledby="promo-result-title">
      <h2 id="promo-result-title" className="adm-promo-section__title">
        Natija
      </h2>
      {/* Hisoblanayotganda oldingi xulosa qoladi: natija o'zgarmasa qayta o'qilmaydi */}
      <p className="sr-only" role="status">
        {preview.status === 'idle' || preview.status === 'error' ? '' : summaryOf(analysis)}
      </p>
      {/*
        antd Spin kontentni o'rasa, butun blokni `aria-live` qiladi — shuning uchun yuklanish belgisi alohida,
        kontent ustida (oldingi natija xira bo'lib turadi)
      */}
      <div
        className={
          preview.status === 'loading'
            ? 'adm-promo-result__body adm-promo-result__body--loading'
            : 'adm-promo-result__body'
        }
        aria-busy={preview.status === 'loading'}
      >
        {preview.status === 'loading' ? <Spin size="small" className="adm-promo-result__spin" /> : null}
        {preview.status === 'idle' ? (
          <p className="adm-promo-result__hint">
            Chegirmani kiriting va mahsulotlarni tanlang — nechta mahsulotga qoʻllanishi va saytda qanday koʻrinishi shu
            yerda chiqadi.
          </p>
        ) : preview.status === 'error' ? (
          <div className="adm-promo-result__hint" role="alert">
            {fieldMessage ?? `Natijani hisoblab boʻlmadi: ${errorMessage(preview.error)}`}{' '}
            {fieldMessage ? null : (
              <Button type="link" size="small" className="adm-promo-retry" onClick={onRetry}>
                Qayta urinish
              </Button>
            )}
          </div>
        ) : analysis ? (
          <>
            <div className="adm-promo-result__count">
              <span className="adm-promo-result__number">{formatNumber(analysis.affectedCount)}</span>{' '}
              <span>ta mahsulotga qoʻllanadi</span>
            </div>
            {analysis.scopeCount === 0 ? (
              <p className="adm-promo-result__sub">
                Qamrovda saytda koʻrinadigan (nashr etilgan) mahsulot yoʻq. Qoralama va yashirilgan mahsulotlarga
                chegirma ular nashr etilganda koʻrinadi.
              </p>
            ) : analysis.notDiscountedCount > 0 && values.type !== 'AMOUNT' ? (
              <p className="adm-promo-result__sub">
                Yana {formatNumber(analysis.notDiscountedCount)} ta mahsulotda yangi narx eski narxdan kichik emas —
                ularga taʼsir qilmaydi.
              </p>
            ) : null}

            {sample ? (
              <figure className="adm-promo-product">
                <div className="adm-promo-product__image" role="img" aria-label={`Rasm: ${sample.nameUz}`}>
                  {image ? <img src={image} alt="" /> : <ImageIcon size={32} />}
                  <span className="adm-promo-product__badge">−{sample.discountPercent}%</span>
                </div>
                <figcaption className="adm-promo-product__text">
                  <span className="adm-promo-preview-caption">Saytda shunday koʻrinadi</span>
                  <span className="adm-promo-product__name">{sample.nameUz}</span>
                  <span className="adm-promo-product__price">{formatMoney(sample.salePrice ?? sample.price)}</span>
                  <span className="adm-promo-product__old">{formatMoney(sample.price)}</span>
                </figcaption>
              </figure>
            ) : null}
            {more.length ? (
              <ul className="adm-promo-samples" aria-label="Yana narxlar">
                {more.map((product) => (
                  <li key={product.id}>
                    <span className="adm-promo-samples__name">{product.nameUz}</span>
                    <span className="adm-promo-samples__prices">
                      <s>{formatMoney(product.price)}</s> →{' '}
                      <strong>{formatMoney(product.salePrice ?? product.price)}</strong>{' '}
                      <span className="adm-promo-samples__pct">−{product.discountPercent}%</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            <Warnings analysis={analysis} values={values} />
          </>
        ) : null}
      </div>
      <SiteCard values={values} status={status} />
    </section>
  );
}
