import { DatePicker, Input } from 'antd';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { useMemo, useState } from 'react';
import { isTashkentTime, TASHKENT_OFFSET_MS, tashkentNow } from './format';

dayjs.extend(utc);

/** API qiymati (Toshkent vaqti) */
const VALUE_FORMAT = 'YYYY-MM-DDTHH:mm';
/** Ko'rinishi (maket: «27.11.2026, 00:00») — 24 soatlik, oy-kun adashmaydi */
const DISPLAY_FORMAT = 'DD.MM.YYYY, HH:mm';

/** «Devordagi soat» UTC rejimida: brauzer mintaqasi va yozgi vaqt sakrashi ta'sir qilmaydi */
const wallClock = (value: string) => dayjs.utc(`${value}:00Z`);

interface TashkentDateTimeProps {
  id?: string;
  value?: string;
  onChange?(value: string): void;
  /** Telefon: brauzerning o'z sana-vaqt g'ildiragi (barmoq bilan qulay) */
  native: boolean;
  placeholder?: string;
  status?: '' | 'error' | 'warning';
  /** Maydon ostidagi doimiy izoh (Form.Item o'z xato/izoh id'larini `aria-describedby` bilan beradi — ikkalasi qo'shiladi) */
  hintId?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean | 'true' | 'false';
  'aria-required'?: boolean | 'true' | 'false';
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
  hintId,
  ...aria
}: TashkentDateTimeProps) {
  const describedBy = [aria['aria-describedby'], hintId].filter(Boolean).join(' ') || undefined;
  // Bir xil qiymat — bir xil obyekt: yangi obyekt kalendardagi tasdiqlanmagan tanlovni bekor qilardi
  const picked = useMemo(() => (isTashkentTime(value) ? wallClock(value) : null), [value]);
  // Bo'sh maydonda kalendar va standart soat ham UTC rejimida, Toshkentdagi «hozir» dan (brauzer soatidan emas)
  const [pickerBase] = useState(() => wallClock(tashkentNow()));

  if (native) {
    return (
      <Input
        id={id}
        type="datetime-local"
        className="adm-promo-datetime"
        value={value}
        step={60}
        status={status}
        aria-describedby={describedBy}
        aria-invalid={aria['aria-invalid']}
        aria-required={aria['aria-required']}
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
      value={picked}
      // Faqat bo'sh maydonda: qiymat bo'lsa kalendar o'sha oyda ochiladi
      defaultPickerValue={picked ? undefined : pickerBase}
      onChange={(date) => onChange?.(date ? date.format(VALUE_FORMAT) : '')}
      // «Hozir» brauzer vaqtini olardi — o'rniga maydon yonidagi «Hozirdan» (Toshkent vaqti)
      showNow={false}
      placeholder={placeholder}
      status={status}
      aria-describedby={describedBy}
      aria-invalid={aria['aria-invalid']}
      aria-required={aria['aria-required']}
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
