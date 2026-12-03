import { open } from 'node:fs/promises';
import { fileTypeFromBuffer } from 'file-type';
import { looksLikeSvg } from './svg-guard.js';

export type RasterMime = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/avif';
export type VideoMime = 'video/mp4' | 'video/webm';

export type FileKind =
  | { kind: 'image'; mime: RasterMime; ext: string }
  | { kind: 'svg'; mime: 'image/svg+xml'; ext: 'svg' }
  | { kind: 'video'; mime: VideoMime; ext: string }
  | { kind: 'rejected'; reason: string };

const RASTER: Record<string, RasterMime> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif' };
const VIDEO: Record<string, VideoMime> = { mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm' };

/** Ma'lum, lekin qabul qilinmaydigan turlar — nima qilish kerakligi bilan */
const HINTS: Record<string, string> = {
  heic: "HEIC (iPhone) formati qabul qilinmaydi — telefonda «Eng mos» (Most Compatible) formatini tanlang yoki JPG qilib yuklang",
  heif: 'HEIF formati qabul qilinmaydi — JPG yoki PNG qilib yuklang',
  gif: 'GIF qabul qilinmaydi — JPG, PNG yoki WebP yuklang (harakatli rasm o‘rniga MP4 video)',
  mov: 'MOV video qabul qilinmaydi — MP4 ga o‘tkazib yuklang',
  tif: 'TIFF qabul qilinmaydi — JPG yoki PNG qilib yuklang',
  bmp: 'BMP qabul qilinmaydi — JPG yoki PNG qilib yuklang',
};

/**
 * Fayl turi **ichidagi baytlar** bo'yicha (nomi va brauzer aytgan turi hisobga olinmaydi):
 * `.jpg` deb nomlangan `.exe` — rad.
 */
export async function detectFileKind(path: string): Promise<FileKind> {
  const handle = await open(path, 'r');
  let head: Buffer;
  try {
    const buffer = Buffer.alloc(4100);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    head = buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
  if (!head.length) return { kind: 'rejected', reason: "Fayl bo'sh" };

  const type = await fileTypeFromBuffer(head);
  // SVG — matn: `<?xml …>` sarlavhasi bilan kelsa file-type uni «xml» deydi
  if ((!type || type.ext === 'xml' || type.ext === 'svg') && looksLikeSvg(head.toString('utf8'))) return { kind: 'svg', mime: 'image/svg+xml', ext: 'svg' };
  if (type) {
    if (RASTER[type.ext]) return { kind: 'image', mime: RASTER[type.ext]!, ext: type.ext === 'jpg' ? 'jpg' : type.ext };
    if (VIDEO[type.ext]) return { kind: 'video', mime: VIDEO[type.ext]!, ext: type.ext === 'm4v' ? 'mp4' : type.ext };
    return { kind: 'rejected', reason: HINTS[type.ext] ?? `Bu fayl turi qabul qilinmaydi (ichi: ${type.ext.toUpperCase()})` };
  }
  return { kind: 'rejected', reason: "Fayl turi aniqlanmadi — bu rasm yoki video emas" };
}
