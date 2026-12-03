export const MEDIA_QUEUE = 'media';
export const MediaJob = { Process: 'process', Sweep: 'sweep' } as const;

export const MB = 1024 * 1024;
/** Bir so'rovda ko'pi bilan (mahsulotda ham ko'pi bilan 10 ta rasm) */
export const MAX_FILES_PER_UPLOAD = 10;
/** Turi bo'yicha hajm chegarasi */
export const SIZE_LIMITS = { image: 15 * MB, svg: 1 * MB, video: 50 * MB } as const;
/** «Dekompressiya bombasi»ga qarshi: 50 megapikseldan katta rasm ochilmaydi */
export const MAX_IMAGE_PIXELS = 50_000_000;
/** Asl rasm (tozalangan) shu o'lchamdan oshmaydi — sayt variantlarni ishlatadi, asl esa zaxira */
export const ORIGINAL_MAX_SIDE = 2560;
/** Sayt uchun kengliklar (srcset); asl rasmdan katta variant yaratilmaydi */
export const VARIANT_WIDTHS = [400, 800, 1200, 1600] as const;
export const OG_SIZE = { width: 1200, height: 630 } as const;
/** Hech qayerga bog'lanmagan yuklama shuncha vaqtdan keyin o'chiriladi (qoralama uchun vaqt) */
export const ORPHAN_GRACE_MS = 24 * 3600_000;
/** Navbatga tushmay qolgan (PENDING) rasm shuncha vaqtdan keyin qayta navbatga qo'yiladi */
export const STUCK_PENDING_MS = 15 * 60_000;

export const ALLOWED_TYPES_TEXT = 'JPG, PNG, WebP, AVIF, SVG (rasm) va MP4, WebM (video)';
