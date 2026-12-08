import { DatePicker, Input } from 'antd';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { isTashkentTime, TASHKENT_OFFSET_MS, tashkentNow } from './format';

dayjs.extend(utc);

/** API qiymati (Toshkent vaqti) */
const VALUE_FORMAT = 'YYYY-MM-DDTHH:mm';
/** Ko'rinishi (maket: «27.11.2026, 00:00») — 24 soatlik, oy-kun adashmaydi */
const DISPLAY_FORMAT = 'DD.MM.YYYY, HH:mm';

interface TashkentDateTimeProps {
  id?: string;
  value?: string;
  onChange?(value: string): void;
  /** Telefon: brauzerning o'z sana-vaqt g'ildiragi (barmoq bilan qulay) */
  native: boolean;
  placeholder?: string;
  status?: '' | 'error' | 'warning';
  'aria-describedby'?: string;
}

/**
 * Toshkent vaqtidagi sana-vaqt («2026-12-01T00:00»). Qiymat soat mintaqasiz «devordagi soat» bo'lib saqlanadi:
 * brauzer qaysi mintaqada bo'lmasin, kiritilgan raqamlar o'zgarmay API'ga boradi (API ularni Toshkent vaqti deb oladi).
 * Kompyuterda — Ant Design DatePicker (UTC rejimida, yozgi vaqt sakrashi yo'q), telefonda — `datetime-local`.
 */
export function TashkentDateTime({
  id,
  value = '',
  onChange,
  native,
  placeholder,
  status,
  ...aria
}: TashkentDateTimeProps) {
  if (native) {
    return (
      <Input
        id={id}
        type="datetime-local"
        className="adm-promo-datetime"
        value={value}
        step={60}
        status={status}
        aria-describedby={aria['aria-describedby']}
        // Ba'zi brauzerlar soniya bilan beradi («…T09:00:00») — daqiqagacha
        onChange={(event) => onChange?.(event.target.value.slice(0, 16))}
      />
    );
  }
  return (
    <DatePicker
      id={id}
      className="adm-promo-datetime"
      showTime={{ format: 'HH:mm' }}
      format={DISPLAY_FORMAT}
      value={isTashkentTime(value) ? dayjs.utc(`${value}:00Z`) : null}
      onChange={(date) => onChange?.(date ? date.format(VALUE_FORMAT) : '')}
      // «Hozir» brauzer vaqtini olardi — o'rniga maydon yonidagi «Hozirdan» (Toshkent vaqti)
      showNow={false}
      placeholder={placeholder}
      status={status}
      aria-describedby={aria['aria-describedby']}
      allowClear
    />
  );
}

/** Brauzer soati Toshkentdan boshqa mintaqada (hozirgi siljish +05:00 emas) */
export function browserOutsideTashkent(now: number = Date.now()): boolean {
  return -new Date(now).getTimezoneOffset() * 60_000 !== TASHKENT_OFFSET_MS;
}

/** «14:05» — hozir Toshkentda */
export const tashkentClock = (now: number = Date.now()) => tashkentNow(now).slice(11, 16);
