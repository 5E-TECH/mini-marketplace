import { DatePicker, Input } from 'antd';
import dayjs from 'dayjs';
import { useId, useState, type FocusEvent, type KeyboardEvent } from 'react';
import { DATE_TIME_FORMATS, settledDateTime, typedDateTime } from '@/components/date-time-text';
import { formatDateTime } from './time';

const VALUE_FORMAT = 'YYYY-MM-DDTHH:mm';

/** Enter sanani tasdiqlaydi, lekin butun formani yubormaydi (yozib Enter bosgan odam bannerni saqlamoqchi emas) */
const keepFormOnEnter = (event: KeyboardEvent<HTMLElement>) => {
  if (event.key === 'Enter') event.preventDefault();
};

export interface DateTimeFieldProps {
  /** Toshkent vaqti «2026-12-31T23:59»; `null` — bo'sh */
  value?: string | null;
  onChange?(value: string | null): void;
  id?: string;
  /** Telefonda — brauzerning o'z sana-vaqt tanlagichi (16 px, butun ekran) */
  native: boolean;
  placeholder: string;
  /** Sana tanlanganda vaqt: boshlanish — 00:00, tugash — 23:59 */
  defaultTime: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
  'aria-label'?: string;
}

/**
 * Sana va vaqt (Toshkent). Qiymat — devor soati satri: brauzer mintaqasi qatnashmaydi (dayjs ham, `datetime-local`
 * ham shu soatni o'zgartirmay beradi). Telefonda ostida o'qiladigan ko'rinish — brauzer o'z tilida yozadi.
 * Kompyuterda yozib kiritish aksiya formasidagidek («31.12.2026, 23:59», vergulsiz ham); tushunilmagan matn
 * maydonda qoladi va forma qiymati bo'ladi — Form.Item tekshiruvi xato ko'rsatadi (jimgina «Muddatsiz» bo'lmaydi).
 */
export function DateTimeField({ value, onChange, id, native, placeholder, defaultTime, ...aria }: DateTimeFieldProps) {
  const echoId = useId();
  // Qiymat tushunilmagan matn bo'lsa, tanlagich oldingi sanada qoladi — yozilgan matn maydonda ko'rinib turadi
  const settled = settledDateTime(value);
  const [held, setHeld] = useState(settled ?? null);
  if (settled !== undefined && settled !== held) setHeld(settled);
  const current = settled === undefined ? held : settled;
  if (native) {
    return (
      <div className="adm-bnr-datetime">
        <Input
          id={id}
          type="datetime-local"
          value={current ?? ''}
          onChange={(event) => onChange?.(event.target.value || null)}
          onKeyDown={keepFormOnEnter}
          aria-label={aria['aria-label']}
          aria-invalid={aria['aria-invalid']}
          aria-describedby={[aria['aria-describedby'], current ? echoId : null].filter(Boolean).join(' ') || undefined}
          allowClear
        />
        {current ? (
          <span id={echoId} className="adm-bnr-datetime__echo">
            {formatDateTime(current)} · Toshkent
          </span>
        ) : null}
      </div>
    );
  }
  return (
    <DatePicker
      id={id}
      className="adm-bnr-datetime__picker"
      value={current ? dayjs(current) : null}
      onChange={(next) => onChange?.(next ? next.format(VALUE_FORMAT) : null)}
      showTime={{ format: 'HH:mm', defaultOpenValue: dayjs(`2000-01-01T${defaultTime}`) }}
      format={DATE_TIME_FORMATS}
      needConfirm={false}
      preserveInvalidOnBlur
      onBlur={(event: FocusEvent<HTMLElement>) => {
        // Faqat maydonning o'zidan: kalendardagi tugma (OK) ham `blur` beradi — uning bo'sh `value` si «o'chirildi» emas
        if (!(event.target instanceof HTMLInputElement)) return;
        const typed = typedDateTime(event.target.value, value);
        if (typed) onChange?.(typed.value);
      }}
      onKeyDown={keepFormOnEnter}
      placeholder={placeholder}
      aria-label={aria['aria-label']}
      aria-invalid={aria['aria-invalid']}
      aria-describedby={aria['aria-describedby']}
    />
  );
}
