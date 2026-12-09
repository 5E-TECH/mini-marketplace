import { DatePicker, Input } from 'antd';
import dayjs from 'dayjs';
import { useId, type KeyboardEvent } from 'react';
import { formatDateTime, isLocalDateTime } from './time';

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
 */
export function DateTimeField({ value, onChange, id, native, placeholder, defaultTime, ...aria }: DateTimeFieldProps) {
  const echoId = useId();
  const current = isLocalDateTime(value) ? value : null;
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
      format="DD.MM.YYYY HH:mm"
      needConfirm={false}
      onKeyDown={keepFormOnEnter}
      placeholder={placeholder}
      aria-label={aria['aria-label']}
      aria-invalid={aria['aria-invalid']}
      aria-describedby={aria['aria-describedby']}
    />
  );
}
