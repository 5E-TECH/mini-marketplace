import { BANNER_IMAGE_SIZES, type BannerImageKind } from '@/api/banners';

/**
 * Saytda rasm kartochkasi (apps/web/src/components/home/BannerSlider.tsx): rasm `object-cover` bilan markazdan
 * qirqiladi, kartochka eni ekranga qarab o'zgaradi:
 * - desktop (≥ 900 px): ikki ustunning biri — `(min(ekran, 1280) − 64 − 24) / 2` × 420: 1280 px+ da 596, 900 px da 406;
 * - telefon: 116×184 (380 px+), torroq telefonda 100×184. Telefonda mobil rasm bo'lmasa — desktop rasmi.
 * `wide` — eng keng holat (ramka), `narrow` — eng tor holat (shu qism har qanday ekranda ko'rinadi).
 */
export const SITE_IMAGE_BOX = {
  desktop: { wide: { width: 596, height: 420 }, narrow: { width: 406, height: 420 } },
  mobile: { wide: { width: 116, height: 184 }, narrow: { width: 100, height: 184 } },
} as const;

/** Nisbat shunchadan ko'p farq qilsa — «noto'g'ri o'lcham» */
const RATIO_TOLERANCE = 0.05;

/** Rasmning saytda ko'rinadigan qismi — ulushlarda (0…1) */
export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function coverCrop(image: { width: number; height: number }, box: { width: number; height: number }): CropRect {
  const imageRatio = image.width / image.height;
  const boxRatio = box.width / box.height;
  if (imageRatio > boxRatio) {
    const width = boxRatio / imageRatio;
    return { x: (1 - width) / 2, y: 0, width, height: 1 };
  }
  const height = imageRatio / boxRatio;
  return { x: 0, y: (1 - height) / 2, width: 1, height };
}

export interface ImageSizeCheck {
  /** Tavsiyadan kichik — xira */
  small: boolean;
  /** Nisbati boshqa — chetlari qirqiladi */
  ratio: boolean;
  message: string | null;
}

/** Yuklangan rasm tavsiya etilgan o'lchamga mosmi (desktop 1440×560, mobil 750×560) */
export function checkImageSize(
  kind: BannerImageKind,
  image: { width: number | null; height: number | null },
): ImageSizeCheck {
  const expected = BANNER_IMAGE_SIZES[kind];
  if (!image.width || !image.height) return { small: false, ratio: false, message: null };
  const small = image.width < expected.width || image.height < expected.height;
  const expectedRatio = expected.width / expected.height;
  const ratio = Math.abs(image.width / image.height - expectedRatio) / expectedRatio > RATIO_TOLERANCE;
  const size = `${image.width}×${image.height}`;
  const recommended = `${expected.width}×${expected.height}`;
  let message: string | null = null;
  if (small && ratio) {
    message = `Rasm ${size} — tavsiya ${recommended}: kichik (xira koʻrinadi) va nisbati boshqa — saytda chetlari qirqiladi`;
  } else if (small) {
    message = `Rasm ${size} — tavsiya ${recommended} dan kichik: katta ekranda xira koʻrinishi mumkin`;
  } else if (ratio) {
    message = `Rasm ${size} — nisbati ${recommended} ga mos emas: saytda chetlari qirqiladi`;
  }
  return { small, ratio, message };
}
