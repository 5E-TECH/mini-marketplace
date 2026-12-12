import { Button, Form, Input, InputNumber, type FormItemProps, type InputRef } from 'antd';
import { useEffect, useId, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { formatAmount, parseAmount } from './settings-form';

// --- ikonkalar (maket: AdminSettings, AdminLog) ----------------------------------------------------------

const svg = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  focusable: false,
};

export const PlusIcon = () => (
  <svg width={14} height={14} strokeWidth={2.2} {...svg}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const CopyIcon = () => (
  <svg width={16} height={16} strokeWidth={1.8} {...svg}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V5a2 2 0 0 1 2-2h8" />
  </svg>
);

export const HistoryIcon = () => (
  <svg width={18} height={18} strokeWidth={1.8} {...svg}>
    <path d="M12 8v4l3 2" />
    <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6L3.5 8.5" />
    <path d="M3.5 4v4.5H8" />
  </svg>
);

export const MoreIcon = () => (
  <svg width={18} height={18} strokeWidth={2.4} {...svg}>
    <path d="M6 12h.01M12 12h.01M18 12h.01" />
  </svg>
);

export const DownloadIcon = () => (
  <svg width={16} height={16} strokeWidth={1.8} {...svg}>
    <path d="M12 4v12M7 11l5 5 5-5" />
    <path d="M4 20h16" />
  </svg>
);

export const LockIcon = () => (
  <svg width={16} height={16} strokeWidth={1.8} {...svg}>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </svg>
);

export const ChevronIcon = () => (
  <svg width={18} height={18} strokeWidth={2} {...svg}>
    <path d="M6 9l6 6 6-6" />
  </svg>
);

// --- karta ----------------------------------------------------------------------------------------------

interface SettingsCardProps {
  /** Sahifa ichidagi manzil: `/settings#settings-meta` shu kartaga olib keladi (tepadagi ogohlantirishdan) */
  id?: string;
  title: string;
  description?: ReactNode;
  /** Sarlavha yonida (o'ngda): holat belgisi yoki tugma */
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Kartalar manzili (`/settings#…`): admin panel tepasidagi ogohlantirish shu yerga olib keladi (layout/SystemAlerts) */
export const SETTINGS_ANCHOR = { meta: 'settings-meta', telegram: 'settings-telegram' } as const;

/** Sozlamalar bloki (maket: oq karta, 16 px burchak, sarlavha 16 px) */
export function SettingsCard({ id, title, description, aside, children, className }: SettingsCardProps) {
  const titleId = useId();
  return (
    <section id={id} className={['adm-st-card', className].filter(Boolean).join(' ')} aria-labelledby={titleId}>
      <div className="adm-st-card__head">
        <div className="adm-st-card__heading">
          <h2 id={titleId} className="adm-st-card__title">
            {title}
          </h2>
          {description ? <p className="adm-st-card__desc">{description}</p> : null}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export type BadgeTone = 'success' | 'danger' | 'neutral';

export function StatusBadge({ tone, children }: { tone: BadgeTone; children: ReactNode }) {
  return <span className={`adm-st-badge adm-st-badge--${tone}`}>{children}</span>;
}

// --- maydonlar --------------------------------------------------------------------------------------------

/** Til belgisi maydon ichida (UZ / RU) */
/** Bo'sh joysiz qiymatlar (ID, kod, token): nusxalanganda qo'shilib qolgan bo'sh joy xato bermasin */
export const trimValue = (value: unknown) => (typeof value === 'string' ? value.trim() : value);

export const LangTag = ({ lang }: { lang: 'uz' | 'ru' }) => (
  <span className="adm-st-lang" aria-hidden="true">
    {lang.toUpperCase()}
  </span>
);

interface LocalizedFieldProps {
  /** Forma nomi: ['shop', 'address'] → ['shop','address','uz'] va [..., 'ru'] */
  name: (string | number)[];
  label: string;
  /** O'zbekcha majburiy (ruscha to'ldirilsa ham) */
  requiredUz?: boolean;
  /** uz bo'sh, ru to'ldirilgan bo'lsa xabar */
  uzMessage: string;
  maxLength: number;
  placeholderUz?: string;
  placeholderRu?: string;
  className?: string;
}

/** Ikki tildagi matn: «UZ» va «RU» maydonlari bitta nom ostida (ruscha bo'sh bo'lsa saytda o'zbekcha chiqadi) */
export function LocalizedField({
  name,
  label,
  requiredUz,
  uzMessage,
  maxLength,
  placeholderUz,
  placeholderRu,
  className,
}: LocalizedFieldProps) {
  const ruName = [...name, 'ru'];
  return (
    <div className={['adm-st-localized', className].filter(Boolean).join(' ')}>
      <Form.Item
        name={[...name, 'uz']}
        label={label}
        dependencies={[ruName]}
        rules={[
          ({ getFieldValue }) => ({
            validator: (_rule, value: string | undefined) =>
              !(value ?? '').trim() && (requiredUz || (getFieldValue(ruName) ?? '').trim())
                ? Promise.reject(new Error(uzMessage))
                : Promise.resolve(),
          }),
          { max: maxLength, message: `Koʻpi bilan ${maxLength} belgi` },
        ]}
      >
        <Input prefix={<LangTag lang="uz" />} placeholder={placeholderUz} autoComplete="off" />
      </Form.Item>
      <Form.Item name={ruName} rules={[{ max: maxLength, message: `Koʻpi bilan ${maxLength} belgi` }]}>
        <Input
          prefix={<LangTag lang="ru" />}
          placeholder={placeholderRu}
          aria-label={`${label} (ruscha)`}
          lang="ru"
          autoComplete="off"
        />
      </Form.Item>
    </div>
  );
}

const MAX_PRICE = 100_000_000;

/** Narx maydoni (so'm, butun son): «25 000» ko'rinishida; bo'sh — null */
export function MoneyField({
  name,
  label,
  placeholder,
  extra,
}: {
  name: (string | number)[];
  label: string;
  placeholder?: string;
  extra?: FormItemProps['extra'];
}) {
  return (
    <Form.Item
      name={name}
      label={label}
      extra={extra}
      rules={[{ type: 'number', max: MAX_PRICE, message: 'Koʻpi bilan 100 000 000 soʻm' }]}
    >
      <InputNumber<number>
        className="adm-st-money"
        controls={false}
        min={0}
        max={MAX_PRICE}
        precision={0}
        inputMode="numeric"
        placeholder={placeholder}
        formatter={(value) => formatAmount(value)}
        // Bo'sh qoldirilsa — null (antd bo'sh satrni null qiladi; Number('') esa 0 bo'lardi)
        parser={(value) => parseAmount(value) as unknown as number}
        changeOnBlur
      />
    </Form.Item>
  );
}

// --- maxfiy qiymat --------------------------------------------------------------------------------------

interface SecretFieldProps {
  name: (string | number)[];
  label: string;
  /** Saqlangan qiymat bormi va uning oxirgi 4 belgisi */
  saved: { set: boolean; hint: string | null; unreadable: boolean };
  /** «Almashtirish» bosilgan (yangi qiymat kiritilmoqda) */
  replacing: boolean;
  onReplacingChange(replacing: boolean): void;
  rules: FormItemProps['rules'];
  placeholder: string;
  /** Saqlangan qiymat haqida qo'shimcha matn (masalan, token server sozlamasidan) */
  savedNote?: ReactNode;
  /** Yangi qiymat maydoni ostidagi izoh */
  extra?: ReactNode;
}

/**
 * Token maydoni parol emas: `type=password` + `new-password` bo'lsa brauzer parol menejeri token o'rniga parol
 * yaratishni taklif qiladi va saqlangach tokenni «parol» sifatida saqlab qo'yadi (keyin kirish sahifasiga ham
 * qo'yishi mumkin). Shuning uchun oddiy matn maydoni, belgilar CSS bilan yashiriladi (`-webkit-text-security`),
 * parol menejerlari chetlatiladi. CSS buni bilmaydigan eski brauzerda — `type=password` (yashirinligi muhimroq).
 */
const textSecurity = () =>
  typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('-webkit-text-security', 'disc');

export const secretInputProps = () =>
  ({
    type: textSecurity() ? 'text' : 'password',
    className: 'adm-st-secret__field',
    autoComplete: 'off',
    'data-1p-ignore': 'true',
    'data-lpignore': 'true',
    'data-bwignore': 'true',
    'data-form-type': 'other',
  }) as const;

/** Token nusxalanmaydi va kesib olinmaydi (C: «faqat almashtiriladi») */
const blockClipboard = (event: SyntheticEvent) => event.preventDefault();
/**
 * Token kabi maxfiy qiymat: saqlangani hech qachon ko'rsatilmaydi va nusxalanmaydi (API ham qaytarmaydi) — faqat
 * oxirgi 4 belgisi. «Almashtirish» → yangi qiymat maydoni; saqlanmaguncha eskisi ishlayveradi.
 */
export function SecretField({
  name,
  label,
  saved,
  replacing,
  onReplacingChange,
  rules,
  placeholder,
  savedNote,
  extra,
}: SecretFieldProps) {
  const labelId = useId();
  const hasSaved = saved.set && !saved.unreadable;
  const form = Form.useFormInstance();
  // «Almashtirish» bosilganda fokus yangi maydonga o'tadi (sahifa ochilganda emas)
  const [focusInput, setFocusInput] = useState(false);
  const inputRef = useRef<InputRef>(null);
  useEffect(() => {
    if (focusInput && replacing) inputRef.current?.focus();
  }, [focusInput, replacing]);

  if (hasSaved && !replacing) {
    const masked = `••••••••${(saved.hint ?? '').replace(/^…/, '')}`;
    return (
      <div className="adm-st-secret">
        <span className="adm-st-field-label" id={labelId}>
          {label}
        </span>
        <div className="adm-st-secret__row">
          <span className="adm-st-secret__mask" role="note" aria-labelledby={labelId} aria-describedby={`${labelId}-n`}>
            <span aria-hidden="true">{masked}</span>
            <span className="sr-only">Saqlangan, oxirgi 4 belgisi {(saved.hint ?? '').replace(/^…/, '')}</span>
          </span>
          <Button
            onClick={() => {
              setFocusInput(true);
              onReplacingChange(true);
            }}
            aria-label={`${label}ni almashtirish`}
          >
            Almashtirish
          </Button>
        </div>
        <p className="adm-st-help" id={`${labelId}-n`}>
          {savedNote ?? 'Saqlangan. Xavfsizlik uchun koʻrsatilmaydi va nusxalab boʻlmaydi — faqat almashtiriladi.'}
        </p>
      </div>
    );
  }

  return (
    <div className="adm-st-secret">
      {saved.unreadable ? (
        <p className="adm-st-help adm-st-help--warn" role="note">
          Saqlangan qiymatni oʻqib boʻlmadi (server kaliti almashgan) — yangisini kiriting.
        </p>
      ) : null}
      <div className="adm-st-secret__row adm-st-secret__row--edit">
        <Form.Item
          name={name}
          label={label}
          rules={rules}
          extra={extra}
          normalize={trimValue}
          className="adm-st-secret__input"
        >
          <Input
            {...secretInputProps()}
            placeholder={placeholder}
            ref={inputRef}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            onCopy={blockClipboard}
            onCut={blockClipboard}
            onDragStart={blockClipboard}
          />
        </Form.Item>
        {hasSaved ? (
          <Button
            className="adm-st-secret__cancel"
            onClick={() => {
              form.setFieldValue(name, '');
              setFocusInput(false);
              onReplacingChange(false);
            }}
          >
            Bekor qilish
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** Saqlangan qiymat (maydon o'zgartirilgan bo'lsa ko'rsatiladi: «saqlanmaguncha eskisi amal qiladi») */
export function savedHint(current: string | undefined, saved: string): ReactNode {
  if ((current ?? '').trim() === saved.trim()) return undefined;
  return saved ? `Saqlangan: ${saved}` : 'Hozir kiritilmagan';
}
