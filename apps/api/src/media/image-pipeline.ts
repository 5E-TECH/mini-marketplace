import { Injectable } from '@nestjs/common';
import sharp, { type Sharp, type SharpOptions } from 'sharp';
import type { RasterMime } from './file-kind.js';
import { MAX_IMAGE_PIXELS, OG_SIZE, ORIGINAL_MAX_SIDE, VARIANT_WIDTHS } from './media.constants.js';

export interface RenderedImage {
  buffer: Buffer;
  mime: string;
  ext: string;
  width: number;
  height: number;
}

export interface RenderedVariant extends RenderedImage {
  format: 'webp' | 'avif' | 'jpeg';
  purpose: 'responsive' | 'og';
}

/** Rasm buzilgan yoki o'qib bo'lmaydi — foydalanuvchiga ko'rsatiladigan xato */
export class BrokenImageError extends Error {}

const EXT: Record<RasterMime, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif' };

const open = (input: string | Buffer, options: SharpOptions = {}) => sharp(input, { limitInputPixels: MAX_IMAGE_PIXELS, ...options });

/**
 * sharp bilan rasm ishlovi. Metadata (EXIF, GPS, kamera) hech qachon chiqishga yozilmaydi —
 * sharp standart holatda uni tashlab yuboradi, burilish esa `rotate()` bilan pikselga qo'llanadi.
 */
@Injectable()
export class ImagePipeline {
  /**
   * Yuklashda (sinxron): EXIF bo'yicha to'g'ri holatga keltirish, metadata'ni olib tashlash,
   * 2560 px dan katta bo'lsa kichraytirish. Natija — saytda darhol ko'rinadigan «asl» rasm.
   */
  async normalize(input: string, mime: RasterMime): Promise<RenderedImage> {
    let pipeline = open(input).rotate().resize({ width: ORIGINAL_MAX_SIDE, height: ORIGINAL_MAX_SIDE, fit: 'inside', withoutEnlargement: true });
    if (mime === 'image/jpeg') pipeline = pipeline.jpeg({ quality: 88, mozjpeg: true });
    if (mime === 'image/png') pipeline = pipeline.png({ compressionLevel: 9 });
    if (mime === 'image/webp') pipeline = pipeline.webp({ quality: 88 });
    if (mime === 'image/avif') pipeline = pipeline.avif({ quality: 60 });
    return this.render(pipeline, mime, EXT[mime]);
  }

  /** Xavfsiz SVG (svg-guard tekshirgan) — PNG ga (ikonka va logotiplar uchun). Asl SVG saqlanmaydi. */
  async svgToPng(input: string): Promise<RenderedImage> {
    const pipeline = open(input, { density: 288 }).resize({ width: 1024, height: 1024, fit: 'inside' }).png({ compressionLevel: 9 });
    return this.render(pipeline, 'image/png', 'png');
  }

  /** Fon navbatida: har kenglik uchun WebP va AVIF (asl rasmdan katta emas) */
  async variants(original: Buffer): Promise<RenderedVariant[]> {
    const { width } = await open(original).metadata();
    const widths: number[] = VARIANT_WIDTHS.filter((size) => size <= width);
    if (!widths.length) widths.push(width);
    const result: RenderedVariant[] = [];
    for (const size of widths) {
      const base = () => open(original).resize({ width: size, withoutEnlargement: true });
      result.push({ ...(await this.render(base().webp({ quality: 80, effort: 4 }), 'image/webp', 'webp')), format: 'webp', purpose: 'responsive' });
      // tune 'ssim' — sharp 0.35 dan oldingi natija: standart ('auto' = 'iq') bir xil sifat raqamida fayl ~2,4 barobar katta va sekinroq
      result.push({ ...(await this.render(base().avif({ quality: 50, effort: 4, tune: 'ssim' }), 'image/avif', 'avif')), format: 'avif', purpose: 'responsive' });
    }
    return result;
  }

  /**
   * Ijtimoiy tarmoq ulashishi uchun 1200×630 (og:image): mahsulot to'liq ko'rinadi va markazda,
   * bo'sh joy oq. JPEG — Telegram, WhatsApp va Facebook hammasi ko'rsatadi.
   */
  async og(original: Buffer): Promise<RenderedVariant> {
    const pipeline = open(original)
      .resize({ ...OG_SIZE, fit: 'contain', position: 'centre', background: '#ffffff' })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 85, mozjpeg: true });
    return { ...(await this.render(pipeline, 'image/jpeg', 'jpg')), format: 'jpeg', purpose: 'og' };
  }

  private async render(pipeline: Sharp, mime: string, ext: string): Promise<RenderedImage> {
    try {
      const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
      return { buffer: data, mime, ext, width: info.width, height: info.height };
    } catch (error) {
      throw new BrokenImageError((error as Error).message);
    }
  }
}
