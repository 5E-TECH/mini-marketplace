import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import type { DashboardChartItem } from '@/api/dashboard';
import type { ChartValue } from './data';
import { dayMonth, formatMoney, formatNumber, fullDayLabel, hourRange, tashkentHour, weekdayName } from './format';

/** Ustun ustidagi son shu sondan ko'p ustunda ko'rinmaydi (sig'maydi) — son tooltip/tanlovda */
const MAX_VALUE_LABELS = 7;
/** Barmoq shundan ko'p gorizontal surilsa — ustunlar bo'ylab surish (aks holda sahifa aylantirilmoqda) */
const SCRUB_THRESHOLD_PX = 8;

const dayOf = (item: DashboardChartItem) => item.date ?? item.key;

/** Grafikdagi x (ekran koordinatasi) qaysi ustunga to'g'ri keladi — ustunlar teng kenglikda */
function columnAt(plot: Element, clientX: number, count: number): number | null {
  const rect = plot.getBoundingClientRect();
  if (!rect.width) return null;
  return Math.max(0, Math.min(count - 1, Math.floor(((clientX - rect.left) / rect.width) * count)));
}

type TipAlign = 'start' | 'center' | 'end';
/** Chetdagi ustunlarda tooltip grafikdan chiqib ketmasin: chapda — chapga, o'ngda — o'ngga tekislanadi */
const alignOf = (index: number, count: number): TipAlign =>
  index < count * 0.2 ? 'start' : index >= count * 0.8 ? 'end' : 'center';

interface Tip {
  index: number;
  /** Tooltip'ning grafik chap chetidan joyi, px */
  left: number;
  by: 'mouse' | 'focus';
}

function tipFor(index: number, element: HTMLElement, count: number, by: Tip['by']): Tip {
  const align = alignOf(index, count);
  const offset = align === 'start' ? 0 : align === 'end' ? element.offsetWidth : element.offsetWidth / 2;
  return { index, left: element.offsetLeft + offset, by };
}

/** Ustunning to'liq nomi: «Yakshanba, 6-dekabr» yoki «Bugun, 14:00–15:00» */
function itemTitle(item: DashboardChartItem, unit: ChartValue['unit'], today: string): string {
  return unit === 'hour' ? `Bugun, ${hourRange(item.key)}` : fullDayLabel(dayOf(item), today);
}

/** Eng ko'p buyurtmali kun: «yakshanba», «6-dekabr», «bugun» yoki «14:00» */
function peakName(item: DashboardChartItem, value: ChartValue): string {
  if (value.unit === 'hour') return `${item.key}:00`;
  const day = dayOf(item);
  if (day === value.period.to) return 'bugun';
  return value.items.length <= 7 ? weekdayName(day) : dayMonth(day);
}

/** O'q ostidagi yozuv: 7 kunda hammasi, 30 kunda har 5-kun (bugundan sanab), soatlarda har 3/6 soat */
function axisLabel(item: DashboardChartItem, index: number, value: ChartValue, mobile: boolean): string | null {
  const count = value.items.length;
  if (value.unit === 'hour') {
    const step = mobile ? 6 : 3;
    return index % step === 0 ? `${item.key}:00` : null;
  }
  const isToday = dayOf(item) === value.period.to;
  if (count <= 7) return isToday ? 'Bugun' : item.label;
  if ((count - 1 - index) % 5 !== 0) return null;
  return isToday ? 'Bugun' : String(Number(dayOf(item).slice(8, 10)));
}

interface OrdersChartProps {
  value: ChartValue;
  mobile: boolean;
}

/**
 * Buyurtmalar grafigi (maket: AdminDashboard, AdminMobileDashboard) — kutubxonasiz, oddiy HTML ustunlar.
 * Kompyuterda ustunga sichqoncha olib borilsa yoki Tab bilan kelinsa — kun, son va tushum (TC5);
 * telefonda ustunni bosish (yoki barmoqni surish) — tepadagi qatorda o'sha kun soni.
 * Buyurtma yo'q kun — 0 va ingichka chiziq; hamma kun 0 bo'lsa ham grafik buzilmaydi (C1).
 */
export function OrdersChart({ value, mobile }: OrdersChartProps) {
  const { items, unit } = value;
  const today = value.period.to;
  const count = items.length;
  const max = items.reduce((best, item) => Math.max(best, item.orders), 0);
  const currentIndex =
    unit === 'hour'
      ? Math.min(tashkentHour(value.generatedAt), count - 1)
      : items.findIndex((item) => dayOf(item) === today);
  const defaultIndex = currentIndex >= 0 ? currentIndex : count - 1;

  const [selected, setSelected] = useState<number | null>(null);
  /** Sichqoncha yoki Tab bilan kelingan ustun (tooltip), tooltip'ning chap chetdan joyi (px) va nima ochgani */
  const [hovered, setHovered] = useState<Tip | null>(null);
  const [focusIndex, setFocusIndex] = useState(defaultIndex);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  /** Telefonda barmoq tegingan joy; `scrubbing` — barmoq chapga-o'ngga surilmoqda */
  const touch = useRef<{ x: number; y: number; scrubbing: boolean } | null>(null);
  /** Surish tugagach brauzer `click` yuborsa — tanlov bosilgan ustunga qaytib ketmasin */
  const skipClick = useRef(false);
  const tipRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<HTMLDivElement>(null);

  const shownIndex = selected ?? defaultIndex;
  const highlighted = mobile ? shownIndex : (hovered?.index ?? selected ?? defaultIndex);
  const dense = count > MAX_VALUE_LABELS;

  const moveTo = (index: number) => {
    const next = Math.max(0, Math.min(count - 1, index));
    setFocusIndex(next);
    if (mobile) setSelected(next);
    buttons.current[next]?.focus();
  };

  const select = (index: number) => {
    setSelected(index);
    setFocusIndex(index);
  };

  // Tooltip qo'shni ustunlarni yopadi (WCAG 1.4.13): Escape bilan yopiladi (fokus qayerda bo'lsa ham);
  // sichqoncha bilan ochilgani ustida turish mumkin — sichqoncha grafik ustunlari va tooltip'dan chiqsa yopiladi
  const tipOpenBy = hovered?.by ?? null;
  useEffect(() => {
    if (!tipOpenBy) return;
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setHovered(null);
    };
    const onPointerElsewhere = (event: globalThis.MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (tipRef.current?.contains(target) || buttons.current.some((bar) => bar?.contains(target))) return;
      setHovered(null);
    };
    document.addEventListener('keydown', onEscape);
    if (tipOpenBy === 'mouse') document.addEventListener('mouseover', onPointerElsewhere);
    return () => {
      document.removeEventListener('keydown', onEscape);
      document.removeEventListener('mouseover', onPointerElsewhere);
    };
  }, [tipOpenBy]);

  /** Sichqoncha ustundan tooltip ustiga o'tsa — tooltip ochiq qoladi (uni o'qish mumkin, WCAG 1.4.13) */
  const leaveBar = (event: MouseEvent<HTMLButtonElement>, index: number) => {
    const next = event.relatedTarget;
    if (next instanceof Node && tipRef.current?.contains(next)) return;
    setHovered((current) => (current?.index === index ? null : current));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const moves: Record<string, number> = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: count - 1 };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    moveTo(next);
  };

  /**
   * Telefonda: ustunni bosish — o'sha kun (`click`); barmoqni chapga-o'ngga surish — tanlov ham suriladi
   * (ingichka ustunni topish oson). Tepaga-pastga surish sahifani aylantiradi va tanlovni o'zgartirmaydi:
   * barmoq tekkanda hech narsa tanlanmaydi, surish faqat gorizontal harakatdan keyin boshlanadi.
   */
  const indexAt = (event: PointerEvent<HTMLButtonElement>) => {
    const plot = event.currentTarget.parentElement;
    return plot ? columnAt(plot, event.clientX, count) : null;
  };
  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    skipClick.current = false;
    if (!mobile || event.pointerType === 'mouse') return;
    touch.current = { x: event.clientX, y: event.clientY, scrubbing: false };
  };
  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const start = touch.current;
    if (!start) return;
    if (!start.scrubbing) {
      const dx = Math.abs(event.clientX - start.x);
      const dy = Math.abs(event.clientY - start.y);
      if (dx < SCRUB_THRESHOLD_PX || dx <= dy) return;
      start.scrubbing = true;
    }
    const index = indexAt(event);
    if (index !== null) select(index);
  };
  const endTouch = () => {
    if (touch.current?.scrubbing) skipClick.current = true;
    touch.current = null;
  };

  const showTip = (index: number, element: HTMLElement, by: Tip['by']) => {
    if (!mobile) setHovered(tipFor(index, element, count, by));
  };

  /**
   * Tooltip ustiga o'tish mumkin (WCAG 1.4.13), lekin u zich grafikda (30 kun, soatlar) bir nechta qo'shni
   * ustunni yopadi — tooltip ustida ham sichqoncha qaysi ustun ustida ekani x bo'yicha olinadi: yuqoriga
   * (tooltip'ga) o'tilsa o'sha ustun qoladi, yonga surilsa — qo'shni ustun; bosilsa — o'sha ustun tanlanadi.
   */
  useEffect(() => {
    const plot = plotRef.current;
    if (mobile || !plot) return;
    const columnOnTip = (event: globalThis.MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || !tipRef.current?.contains(target)) return null;
      const index = columnAt(plot, event.clientX, count);
      const bar = index === null ? null : buttons.current[index];
      return index !== null && bar ? { index, bar } : null;
    };
    const onMove = (event: globalThis.MouseEvent) => {
      const column = columnOnTip(event);
      if (!column) return;
      setHovered((current) =>
        current?.index === column.index && current.by === 'mouse'
          ? current
          : tipFor(column.index, column.bar, count, 'mouse'),
      );
    };
    const onClick = (event: globalThis.MouseEvent) => {
      const column = columnOnTip(event);
      if (!column) return;
      setSelected(column.index);
      setFocusIndex(column.index);
    };
    plot.addEventListener('mousemove', onMove);
    plot.addEventListener('click', onClick);
    return () => {
      plot.removeEventListener('mousemove', onMove);
      plot.removeEventListener('click', onClick);
    };
  }, [mobile, count]);

  const shown = items[shownIndex];
  const tipItem = !mobile && hovered ? items[hovered.index] : undefined;
  const tipRatio = tipItem && max > 0 ? tipItem.orders / max : 0;

  return (
    <div className={mobile ? 'dash-chart dash-chart--mobile' : 'dash-chart'}>
      {mobile && shown ? (
        <p className="dash-chart__selected" aria-live="polite">
          <span className="dash-chart__selected-label">{itemTitle(shown, unit, today)}:</span>{' '}
          <strong>{formatNumber(shown.orders)} ta buyurtma</strong>
        </p>
      ) : null}
      <div
        ref={plotRef}
        className={dense ? 'dash-chart__plot dash-chart__plot--dense' : 'dash-chart__plot'}
        role="group"
        aria-label={`Buyurtmalar grafigi, ${count} ta ${unit === 'hour' ? 'soat' : 'kun'}`}
      >
        {items.map((item, index) => {
          const ratio = max > 0 ? item.orders / max : 0;
          const title = itemTitle(item, unit, today);
          const future = unit === 'hour' && currentIndex >= 0 && index > currentIndex;
          return (
            <button
              key={item.key}
              ref={(element) => {
                buttons.current[index] = element;
              }}
              type="button"
              className={[
                'dash-bar',
                index === highlighted && 'dash-bar--active',
                item.orders === 0 && 'dash-bar--zero',
                future && 'dash-bar--future',
              ]
                .filter(Boolean)
                .join(' ')}
              style={{ '--dash-h': ratio } as CSSProperties}
              tabIndex={index === focusIndex ? 0 : -1}
              aria-label={`${title}: ${formatNumber(item.orders)} ta buyurtma${
                item.revenue > 0 ? `, ${formatMoney(item.revenue)}` : ''
              }`}
              aria-pressed={mobile ? index === shownIndex : undefined}
              onClick={() => {
                if (skipClick.current) {
                  skipClick.current = false;
                  return;
                }
                select(index);
              }}
              onKeyDown={(event) => onKeyDown(event, index)}
              onMouseEnter={(event) => showTip(index, event.currentTarget, 'mouse')}
              onMouseLeave={(event) => leaveBar(event, index)}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endTouch}
              onPointerCancel={endTouch}
              onFocus={(event) => {
                setFocusIndex(index);
                showTip(index, event.currentTarget, 'focus');
              }}
              onBlur={() => setHovered((current) => (current?.index === index ? null : current))}
            >
              <span className="dash-bar__track">
                {dense ? null : (
                  <span className="dash-bar__value" aria-hidden="true">
                    {formatNumber(item.orders)}
                  </span>
                )}
                <span className="dash-bar__fill" />
              </span>
            </button>
          );
        })}
        {tipItem ? (
          // Matni ustun nomida ham bor (aria-label) — ekran o'quvchi uchun bog'lanmaydi, faqat ko'rinadigan yordam
          <div
            ref={tipRef}
            role="tooltip"
            className={`dash-tip dash-tip--${alignOf(hovered?.index ?? 0, count)}`}
            style={{ '--dash-h': tipRatio, '--dash-left': `${hovered?.left ?? 0}px` } as CSSProperties}
          >
            <span className="dash-tip__title">{itemTitle(tipItem, unit, today)}</span>
            <span className="dash-tip__value">{formatNumber(tipItem.orders)} ta buyurtma</span>
            {tipItem.revenue > 0 ? <span className="dash-tip__extra">{formatMoney(tipItem.revenue)}</span> : null}
          </div>
        ) : null}
      </div>
      <div className={dense ? 'dash-chart__axis dash-chart__axis--dense' : 'dash-chart__axis'} aria-hidden="true">
        {items.map((item, index) => {
          const label = axisLabel(item, index, value, mobile);
          return (
            <span key={item.key} className={index === highlighted ? 'dash-axis dash-axis--active' : 'dash-axis'}>
              {label}
            </span>
          );
        })}
      </div>
      {mobile ? (
        <p className="dash-chart__note">
          Ustunni bosing — oʻsha {unit === 'hour' ? 'soat' : 'kun'} soni chiqadi. {chartPeakText(value)}.
        </p>
      ) : null}
    </div>
  );
}

/** Sarlavha yonidagi yozuv (desktop): «Eng koʻp: yakshanba, 17 ta» */
export function chartPeakText(value: ChartValue): string {
  const max = value.items.reduce((best, item) => Math.max(best, item.orders), 0);
  const peak = max > 0 ? value.items.find((item) => item.orders === max) : undefined;
  return peak ? `Eng koʻp: ${peakName(peak, value)}, ${formatNumber(peak.orders)} ta` : 'Bu davrda buyurtma yoʻq';
}
