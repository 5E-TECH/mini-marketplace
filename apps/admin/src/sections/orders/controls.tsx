import { App, Button, DatePicker, Input, Select, type InputRef } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useEffect, useEffectEvent, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { errorMessage } from '@/api/client';
import { fetchDashboard } from '@/api/dashboard';
import {
  DIRECT_UTM,
  exportOrders,
  fetchOrders,
  ORDER_SOURCES,
  type OrderFilter,
  type OrderSource,
  type OrderStatus,
} from '@/api/orders';
import { addDays } from '@/sections/dashboard/format';
import {
  DIRECT_LABEL,
  formatMoney,
  formatNumber,
  ordersCount,
  SOURCE_LABEL,
  STATUS_LABEL,
  tashkentDay,
} from './format';
import { DownloadIcon, SearchIcon } from './icons';
import { MAX_QUERY_LENGTH, MAX_UTM_LENGTH, type ListState } from './list-query';

// --- qidiruv --------------------------------------------------------------------

export const SEARCH_DEBOUNCE_MS = 350;

interface SearchBoxProps {
  /** URL'dagi qiymat */
  value: string;
  onSearch(value: string): void;
  mobile: boolean;
  /** Telefondagi qidiruv tugmasi bosildi (har bosishda +1) — maydonga fokus, darhol yozish mumkin bo'lsin */
  focusSignal?: number;
}

/**
 * Raqam, ism yoki telefon (oxirgi raqamlari ham — «4567») bo'yicha qidiruv: yozish to'xtagach 350 ms da,
 * Enter bilan darhol. Natija kelguncha eski ro'yxat joyida qoladi.
 */
export function SearchBox({ value, onSearch, mobile, focusSignal = 0 }: SearchBoxProps) {
  const [text, setText] = useState(value);
  const sent = useRef(value);
  const input = useRef<InputRef>(null);

  // URL tashqaridan o'zgarsa («Orqaga», «Tozalash») — maydon ham; o'zimiz yuborgan qiymat yozilayotgan matnni bosmaydi
  useEffect(() => {
    if (value === sent.current) return;
    sent.current = value;
    setText(value);
  }, [value]);

  const submit = (next: string) => {
    const trimmed = next.trim().slice(0, MAX_QUERY_LENGTH);
    if (trimmed === sent.current.trim()) return;
    sent.current = trimmed;
    onSearch(trimmed);
  };

  useEffect(() => {
    if (focusSignal) input.current?.focus();
  }, [focusSignal]);

  const submitLater = useEffectEvent((next: string) => submit(next));
  useEffect(() => {
    const timer = window.setTimeout(() => submitLater(text), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [text]);

  return (
    <Input
      ref={input}
      type="search"
      className="adm-od-search"
      value={text}
      allowClear
      maxLength={MAX_QUERY_LENGTH}
      prefix={<SearchIcon size={mobile ? 18 : 16} />}
      placeholder="Raqam, ism yoki telefon"
      aria-label="Raqam, ism yoki telefon"
      // Telefon raqami yoziladi — raqamli klaviatura emas: ism ham qidiriladi
      enterKeyHint="search"
      autoComplete="off"
      spellCheck={false}
      onChange={(event) => {
        setText(event.target.value);
        if (event.target.value === '') submit('');
      }}
      onPressEnter={() => {
        submit(text);
        if (mobile) input.current?.blur();
      }}
    />
  );
}

// --- holat tablari ----------------------------------------------------------------

type StatusKey = OrderStatus | 'all';
const DESKTOP_KEYS: readonly StatusKey[] = ['all', 'NEW', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED'];
/** Telefonda (maket: AdminMobile) — avval ishlanadiganlari, «Hammasi», keyin yopilganlari (suriladi) */
const MOBILE_KEYS: readonly StatusKey[] = ['NEW', 'CONFIRMED', 'SHIPPED', 'all', 'DELIVERED', 'CANCELLED'];

const statusOf = (key: StatusKey) => (key === 'all' ? undefined : key);
const keyLabel = (key: StatusKey) => (key === 'all' ? 'Hammasi' : STATUS_LABEL[key]);

interface StatusTabsProps {
  value: OrderStatus | undefined;
  counts: Record<StatusKey, number> | undefined;
  onChange(status: OrderStatus | undefined): void;
  /** Ro'yxat bloki (`aria-controls`) */
  controls: string;
  mobile: boolean;
}

function moveFocus(event: KeyboardEvent<HTMLButtonElement>, index: number, total: number): number | null {
  const last = total - 1;
  if (event.key === 'ArrowRight') return index === last ? 0 : index + 1;
  if (event.key === 'ArrowLeft') return index === 0 ? last : index - 1;
  if (event.key === 'Home') return 0;
  if (event.key === 'End') return last;
  return null;
}

/**
 * Holat tablari sonlari bilan (maket: kompyuterda chiziqli tablar, «Yangi» soni qizil; telefonda segment).
 * Sonlar qolgan filtrlar (sana, manba, qidiruv) bilan — tab bosilganda ro'yxatdagi jami shu son bo'ladi.
 */
export function StatusTabs({ value, counts, onChange, controls, mobile }: StatusTabsProps) {
  const keys = mobile ? MOBILE_KEYS : DESKTOP_KEYS;
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const active = keys.findIndex((key) => statusOf(key) === value);

  useEffect(() => {
    // Telefonda tanlangan tab ko'rinsin (masalan «Bekor qilindi» bilan ochilganda)
    if (mobile) refs.current[active]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [mobile, active]);

  return (
    <div
      role="tablist"
      aria-label="Holat boʻyicha"
      className={mobile ? 'adm-od-tabs adm-od-tabs--segment' : 'adm-od-tabs'}
    >
      {keys.map((key, index) => {
        const count = counts?.[key];
        const urgent = key === 'NEW' && Boolean(count);
        return (
          <button
            key={key}
            ref={(element) => {
              refs.current[index] = element;
            }}
            type="button"
            role="tab"
            aria-selected={index === active}
            aria-controls={controls}
            tabIndex={index === active ? 0 : -1}
            className="adm-od-tab"
            onClick={() => onChange(statusOf(key))}
            onKeyDown={(event) => {
              const next = moveFocus(event, index, keys.length);
              if (next === null) return;
              event.preventDefault();
              refs.current[next]?.focus();
            }}
          >
            {keyLabel(key)}{' '}
            {count === undefined ? null : (
              <span
                className={
                  urgent
                    ? mobile
                      ? 'adm-od-tab__count adm-od-tab__count--hot'
                      : 'adm-od-tab__badge'
                    : 'adm-od-tab__count'
                }
              >
                {formatNumber(count)}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// --- reklama manbalari ------------------------------------------------------------

export interface UtmOption {
  value: string;
  label: string;
}

/** Bir marta: so'nggi 30 kundagi manbalar (dashboard bilan bir xil guruhlash) */
let knownSources: Promise<string[]> | null = null;

function loadKnownSources(): Promise<string[]> {
  knownSources ??= fetchDashboard('30d').then(
    (summary) => {
      const seen = new Set<string>();
      for (const item of summary.sources.items) {
        if (item.utmSourceFilter !== DIRECT_UTM) seen.add(item.utmSourceFilter);
      }
      return [...seen];
    },
    () => {
      // Olinmadi — keyingi ochilishda qayta so'raladi; hozircha qo'lda yozish mumkin
      knownSources = null;
      return [];
    },
  );
  return knownSources;
}

/** Testlar uchun */
export function resetKnownSourcesForTests() {
  knownSources = null;
}

export const utmOptionLabel = (value: string) => (value === DIRECT_UTM ? DIRECT_LABEL : value);

/** «Reklama» filtri variantlari: to'g'ridan-to'g'ri, so'nggi 30 kundagi manbalar, tanlangan va yozilayotgan qiymat */
export function useUtmOptions(current: string | undefined, typed: string): UtmOption[] {
  const [sources, setSources] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    void loadKnownSources().then((list) => {
      if (alive) setSources(list);
    });
    return () => {
      alive = false;
    };
  }, []);
  const values = [DIRECT_UTM, ...sources];
  if (current && !values.includes(current)) values.push(current);
  const text = typed.trim().slice(0, MAX_UTM_LENGTH);
  if (text && !values.some((value) => value.toLowerCase() === text.toLowerCase())) values.push(text);
  return values.map((value) => ({ value, label: utmOptionLabel(value) }));
}

// --- filtrlar ---------------------------------------------------------------------

type FilterPatch = Partial<Pick<ListState, 'from' | 'to' | 'source' | 'utmSource'>>;

interface FilterControlsProps {
  state: ListState;
  /** Toshkent kuni — tez tanlash va kelajak kunlarini o'chirish uchun */
  today: string;
  onChange(patch: FilterPatch): void;
  /** Telefon: ustma-ust, sana ikki maydonda («dan», «gacha») */
  stacked?: boolean;
}

const DAY_FORMAT = 'DD.MM.YYYY';
const toDay = (value: Dayjs | null | undefined) => (value ? value.format('YYYY-MM-DD') : undefined);

/** Tez tanlash: Toshkent kunlari bo'yicha (API kunlari ham Toshkent vaqtida) */
export function datePresets(today: string): { label: string; from: string; to: string }[] {
  return [
    { label: 'Bugun', from: today, to: today },
    { label: 'Kecha', from: addDays(today, -1), to: addDays(today, -1) },
    { label: 'Soʻnggi 7 kun', from: addDays(today, -6), to: today },
    { label: 'Soʻnggi 30 kun', from: addDays(today, -29), to: today },
    { label: 'Shu oy', from: `${today.slice(0, 8)}01`, to: today },
  ];
}

const SOURCE_OPTIONS = ORDER_SOURCES.map((source) => ({ value: source, label: SOURCE_LABEL[source] }));

/** Sana, manba (savat / bir klikda / buyurtma sahifasi) va reklama (utm_source) filtrlari */
export function FilterControls({ state, today, onChange, stacked }: FilterControlsProps) {
  const [typed, setTyped] = useState('');
  const utmOptions = useUtmOptions(state.utmSource, typed);
  const presets = useMemo(() => datePresets(today), [today]);
  // Qiymatlar barqaror bo'lsin: har 30 s dagi yangilanishda yangi massiv — oraliqning yarim tanlangan boshini o'chirardi
  const fromValue = useMemo(() => (state.from ? dayjs(state.from) : null), [state.from]);
  const toValue = useMemo(() => (state.to ? dayjs(state.to) : null), [state.to]);
  const range = useMemo<[Dayjs | null, Dayjs | null]>(() => [fromValue, toValue], [fromValue, toValue]);
  const rangePresets = useMemo(
    () =>
      presets.map((preset) => ({
        label: preset.label,
        value: [dayjs(preset.from), dayjs(preset.to)] as [Dayjs, Dayjs],
      })),
    [presets],
  );
  const futureDisabled = (date: Dayjs) => date.format('YYYY-MM-DD') > today;

  const source = (
    <Select<OrderSource>
      className="adm-od-filter adm-od-filter--source"
      value={state.source}
      placeholder="Manba: hammasi"
      aria-label="Manba"
      allowClear
      options={SOURCE_OPTIONS}
      onChange={(value) => onChange({ source: value ?? undefined })}
    />
  );
  const utm = (
    <Select<string>
      className="adm-od-filter adm-od-filter--utm"
      value={state.utmSource}
      placeholder="Reklama: hammasi"
      aria-label="Reklama manbasi (utm_source)"
      allowClear
      showSearch={{ filterOption: true, optionFilterProp: ['label', 'value'], onSearch: setTyped }}
      options={utmOptions}
      notFoundContent="Manba nomini yozing"
      onChange={(value) => {
        setTyped('');
        onChange({ utmSource: value ?? undefined });
      }}
    />
  );

  if (stacked) {
    return (
      <div className="adm-od-mfilters">
        <fieldset className="adm-od-mfilters__group">
          <legend>Sana</legend>
          <div className="adm-od-chips" role="group" aria-label="Tez tanlash">
            <button
              type="button"
              className="adm-od-chip"
              aria-pressed={!state.from && !state.to}
              onClick={() => onChange({ from: undefined, to: undefined })}
            >
              Hammasi
            </button>
            {presets.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className="adm-od-chip"
                aria-pressed={state.from === preset.from && state.to === preset.to}
                onClick={() => onChange({ from: preset.from, to: preset.to })}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <div className="adm-od-mfilters__dates">
            <DatePicker
              value={fromValue}
              format={DAY_FORMAT}
              placeholder="dan"
              aria-label="Sana: dan"
              inputReadOnly
              disabledDate={(date) => futureDisabled(date) || Boolean(state.to && toDay(date)! > state.to)}
              onChange={(value) => onChange({ from: toDay(value) })}
            />
            <DatePicker
              value={toValue}
              format={DAY_FORMAT}
              placeholder="gacha"
              aria-label="Sana: gacha"
              inputReadOnly
              disabledDate={(date) => futureDisabled(date) || Boolean(state.from && toDay(date)! < state.from)}
              onChange={(value) => onChange({ to: toDay(value) })}
            />
          </div>
        </fieldset>
        <label className="adm-od-mfilters__group">
          <span className="adm-od-mfilters__label">Manba</span>
          {source}
        </label>
        <label className="adm-od-mfilters__group">
          <span className="adm-od-mfilters__label">Reklama manbasi</span>
          {utm}
        </label>
      </div>
    );
  }

  return (
    <>
      <DatePicker.RangePicker
        className="adm-od-filter adm-od-filter--dates"
        value={range}
        format={DAY_FORMAT}
        placeholder={['Sana: dan', 'gacha']}
        aria-label="Sana oraligʻi"
        allowEmpty={[true, true]}
        disabledDate={futureDisabled}
        presets={rangePresets}
        onChange={(values) => onChange({ from: toDay(values?.[0]), to: toDay(values?.[1]) })}
      />
      {source}
      {utm}
    </>
  );
}

// --- Excel --------------------------------------------------------------------------

const exportFileName = () => `buyurtmalar-${tashkentDay(new Date())}.xlsx`;

function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Brauzer faylni olishga ulgursin
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

interface ExportButtonProps {
  filter: OrderFilter;
  /** Ro'yxatdagi son va summa (shu filtr bilan) — fayldagi bilan bir xil (TC7) */
  summary: { total: number; totalSum: number } | undefined;
  /** Eksport paytidagi son/summa ro'yxatdagidan farq qildi (oxirgi yangilanishdan beri buyurtma keldi) — ro'yxat yangilansin */
  onStale?(): void;
  compact?: boolean;
}

/**
 * «Excelʼga eksport» — ekrandagi filtr bilan (sahifasiz: hamma mos buyurtmalar). Fayldagi qatorlar soni va «Jami»
 * ustuni yig'indisi ro'yxat tepasidagi son va summa bilan bir xil — API ikkalasini bitta filtr bilan hisoblaydi.
 */
export function ExportButton({ filter, summary, onStale, compact }: ExportButtonProps) {
  const { message } = App.useApp();
  const [busy, setBusy] = useState(false);
  const onClick = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const file = await exportOrders(filter);
      saveFile(file, exportFileName());
      // Ro'yxat 30 s gacha eski bo'lishi mumkin — son va summa eksportdan keyin darhol, xuddi shu filtr bilan so'raladi
      // (fayl sarlavhasidagi `X-Total-Count` brauzerga ochilmagan). Farq qilsa — ro'yxat ham yangilanadi
      const fresh = await fetchOrders({ ...filter, page: 1, pageSize: 1 }).catch(() => null);
      const numbers = fresh ?? summary;
      if (fresh && summary && (fresh.total !== summary.total || fresh.totalSum !== summary.totalSum)) onStale?.();
      void message.success(
        numbers
          ? `Excel fayl tayyor: ${ordersCount(numbers.total)}, jami ${formatMoney(numbers.totalSum)}`
          : 'Excel fayl tayyor',
      );
    } catch (error) {
      void message.error(errorMessage(error), 6);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button
      icon={<DownloadIcon />}
      loading={busy}
      disabled={summary?.total === 0}
      onClick={() => void onClick()}
      aria-label={compact ? 'Excelʼga eksport' : undefined}
    >
      {compact ? null : 'Excelʼga eksport'}
    </Button>
  );
}
