/** Jurnaldagi o'zgarish: `{ "price": { "old": 239000, "new": 189000 } }`. Ichki obyektlar nuqta bilan: `meta.pixelId`. */
export type AuditChanges = Record<string, { old: unknown; new: unknown }>;

export const REDACTED = '[yashirilgan]';

/** Qiymati hech qachon jurnalga tushmaydigan maydonlar (nomining istalgan qismida) */
const SENSITIVE = /(password|passwd|parol|token|secret|hash|api[_-]?key|private[_-]?key)/i;

export const isSensitiveKey = (path: string) => path.split('.').some((segment) => SENSITIVE.test(segment));

/** Har doim o'zgaradigan yoki hisoblanadigan ustunlar — jurnalda shovqin */
const DEFAULT_IGNORED = new Set([
  'createdAt',
  'updatedAt',
  'version',
  'searchText',
  'effectivePrice',
  'draft',
  'draftSavedAt',
  'lastUsedAt',
  'lastLoginAt',
]);

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date) && [Object.prototype, null].includes(Object.getPrototypeOf(value));

function normalize(value: unknown): unknown {
  if (value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'bigint') return value.toString();
  return value;
}

function flatten(value: unknown, prefix = '', out: Record<string, unknown> = {}): Record<string, unknown> {
  if (isPlainObject(value) && (prefix === '' || Object.keys(value).length > 0)) {
    for (const [key, nested] of Object.entries(value)) flatten(nested, prefix ? `${prefix}.${key}` : key, out);
  } else if (prefix) {
    out[prefix] = normalize(value);
  }
  return out;
}

/** Kalitlar tartibiga bog'liq bo'lmagan taqqoslash (JSON qiymatlar uchun) */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (isPlainObject(value)) {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stable(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(normalize(value)) ?? 'null';
}

export interface DiffOptions {
  /** Faqat shu maydonlar (yuqori daraja nomi bo'yicha) */
  only?: readonly string[];
  /** Qo'shimcha e'tiborga olinmaydigan maydonlar */
  ignore?: readonly string[];
}

/**
 * Eski va yangi holat farqi. Hech narsa o'zgarmagan bo'lsa `null` — jurnalga yozilmaydi.
 * Maxfiy maydonlarda (parol, token, kalit) qiymat o'rniga «[yashirilgan]» yoziladi — faqat o'zgargani ko'rinadi.
 */
export function diffChanges(before: unknown, after: unknown, options: DiffOptions = {}): AuditChanges | null {
  const old = flatten(before ?? {});
  const next = flatten(after ?? {});
  const ignored = new Set([...DEFAULT_IGNORED, ...(options.ignore ?? [])]);
  const only = options.only ? new Set(options.only) : undefined;

  const changes: AuditChanges = {};
  for (const key of new Set([...Object.keys(old), ...Object.keys(next)])) {
    const top = key.split('.')[0];
    if (ignored.has(top) || (only && !only.has(top))) continue;
    if (stable(old[key]) === stable(next[key])) continue;
    changes[key] = isSensitiveKey(key)
      ? { old: REDACTED, new: REDACTED }
      : { old: old[key] ?? null, new: next[key] ?? null };
  }
  return Object.keys(changes).length > 0 ? changes : null;
}

/** Erkin ma'lumotdagi maxfiy qiymatlarni yashiradi (jurnalga to'g'ridan-to'g'ri yoziladigan `changes` uchun). */
export function redact(value: unknown, path = ''): unknown {
  if (path && isSensitiveKey(path)) {
    // «eski → yangi» shakli saqlanadi: o'zgargani ko'rinadi, qiymati yo'q
    return isPlainObject(value) && 'old' in value && 'new' in value ? { old: REDACTED, new: REDACTED } : REDACTED;
  }
  if (Array.isArray(value)) return value.map((item) => redact(item, path));
  if (isPlainObject(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, nested]) => [key, redact(nested, path ? `${path}.${key}` : key)]));
  }
  return normalize(value);
}
