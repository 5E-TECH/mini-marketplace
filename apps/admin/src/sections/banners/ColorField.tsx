import { Input } from 'antd';
import { useId } from 'react';
import { BANNER_COLORS, BRAND_COLOR, bannerPalette, formatRatio, parseColor } from './color';

export interface ColorFieldProps {
  value?: string;
  onChange?(value: string): void;
  id?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}

/**
 * Fon rangi: maketdagi 4 ta tayyor rang (radio) yoki boshqa rang (`#RRGGBB` yoki tanlagich).
 * Ostida — matn kontrasti saytdagi qoida bo'yicha (sarlavha va tugma).
 */
export function ColorField({ value = '', onChange, id, ...aria }: ColorFieldProps) {
  const name = useId();
  const contrastId = useId();
  const parsed = parseColor(value);
  const effective = parsed ?? (value.trim() ? null : BRAND_COLOR);
  const palette = bannerPalette(effective);
  const describedBy = [aria['aria-describedby'], contrastId].filter(Boolean).join(' ');

  return (
    <div className="adm-bnr-color">
      <div className="adm-bnr-color__row">
        <div role="radiogroup" aria-label="Tayyor ranglar" className="adm-bnr-color__swatches">
          {BANNER_COLORS.map((color) => (
            <label key={color.value} className="adm-bnr-color__swatch" title={color.label}>
              <input
                type="radio"
                name={name}
                value={color.value}
                checked={effective === color.value}
                onChange={() => onChange?.(color.value)}
                aria-label={color.label}
              />
              <span aria-hidden="true" style={{ background: color.value }} />
            </label>
          ))}
        </div>
        <div className="adm-bnr-color__custom">
          <input
            type="color"
            className="adm-bnr-color__picker"
            value={(effective ?? BRAND_COLOR).toLowerCase()}
            onChange={(event) => onChange?.(event.target.value.toUpperCase())}
            aria-label="Boshqa rang tanlash"
          />
          <Input
            id={id}
            value={value}
            onChange={(event) => onChange?.(event.target.value)}
            placeholder={BRAND_COLOR}
            maxLength={7}
            spellCheck={false}
            autoComplete="off"
            aria-label="Rang kodi (#RRGGBB)"
            aria-invalid={aria['aria-invalid']}
            aria-describedby={describedBy}
          />
        </div>
      </div>
      {effective ? (
        <p id={contrastId} className={`adm-bnr-contrast${palette.sufficient ? '' : ' adm-bnr-contrast--low'}`}>
          {`${palette.sufficient ? 'Kontrast yetarli' : 'Kontrast yetarli emas'}: sarlavha ${formatRatio(palette.titleContrast)}, `}
          {`tugma ${formatRatio(palette.buttonContrast)} ${palette.light ? '(och fon — matn toʻq)' : '(toʻq fon — matn oq)'}`}
        </p>
      ) : (
        <span id={contrastId} hidden />
      )}
    </div>
  );
}
