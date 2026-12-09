import type { CSSProperties } from 'react';
import { bannerPalette } from './color';

export interface BannerPreviewProps {
  title: string;
  /** Saytda tugma faqat havola va matn bo'lsa chiqadi */
  buttonText: string | null;
  backgroundColor: string | null;
  /** Rasm (telefon kartochkasidagidek o'ngda) */
  imageUrl?: string | null;
  size?: 'row' | 'large';
  /** Ekran o'quvchisi uchun (`role="img"`) */
  label: string;
}

/**
 * Bannerning taxminiy ko'rinishi — saytdagi telefon kartochkasi kabi (BannerSlider): rangli fon, chapda sarlavha va
 * tugma, o'ngda rasm. Ranglar saytdagi qoida bilan (`bannerPalette`).
 */
export function BannerPreview({
  title,
  buttonText,
  backgroundColor,
  imageUrl,
  size = 'row',
  label,
}: BannerPreviewProps) {
  const palette = bannerPalette(backgroundColor);
  const style = {
    '--bnr-bg': palette.background,
    '--bnr-ink': palette.text,
    '--bnr-btn-bg': palette.buttonBackground,
    '--bnr-btn-ink': palette.buttonText,
  } as CSSProperties;
  return (
    <div role="img" aria-label={label} className={`adm-bnr-preview adm-bnr-preview--${size}`} style={style}>
      <span className="adm-bnr-preview__text">
        <span className="adm-bnr-preview__title">{title || 'Sarlavha'}</span>
        {buttonText ? <span className="adm-bnr-preview__button">{buttonText}</span> : null}
      </span>
      {imageUrl ? (
        <span className="adm-bnr-preview__image">
          <img src={imageUrl} alt="" loading="lazy" decoding="async" />
        </span>
      ) : null}
    </div>
  );
}
