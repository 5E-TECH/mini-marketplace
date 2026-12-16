import type { Media } from '../generated/prisma/client.js';
import type { StorageService } from '../storage/storage.service.js';
import { foldersInContent } from './media-cleanup.service.js';
import { mediaView, ogImageOf, parseVariants, pictureSources, siteImage, thumbnailUrl } from './media.views.js';

const storage = { publicUrl: (key: string) => `https://cdn.nafis.uz/${key}` } as unknown as StorageService;
const folder = 'media/2026/12/0b8e3d6c-2f1a-4c5e-9d7b-1a2b3c4d5e6f';
const variant = (format: string, width: number, purpose = 'responsive') => ({ format, purpose, width, height: width / 2, key: `${folder}/w${width}.${format}`, sizeBytes: width });

describe('Rasm manzillari (sayt va admin)', () => {
  const variants = parseVariants([variant('webp', 800), variant('avif', 400), variant('webp', 400), variant('avif', 800), { ...variant('jpeg', 1200, 'og'), key: `${folder}/og.jpg`, height: 630 }, { bad: true }]);

  it('<picture>: avval AVIF, keyin WebP; srcset kenglik bo‘yicha o‘sib boradi', () => {
    expect(pictureSources(variants, storage)).toEqual([
      { type: 'image/avif', srcset: `https://cdn.nafis.uz/${folder}/w400.avif 400w, https://cdn.nafis.uz/${folder}/w800.avif 800w` },
      { type: 'image/webp', srcset: `https://cdn.nafis.uz/${folder}/w400.webp 400w, https://cdn.nafis.uz/${folder}/w800.webp 800w` },
    ]);
  });

  it('OG, kichik rasm va siqilmagan rasm', () => {
    expect(ogImageOf(variants, storage)).toEqual({ url: `https://cdn.nafis.uz/${folder}/og.jpg`, width: 1200, height: 630 });
    expect(thumbnailUrl({ storageKey: `${folder}/original.jpg`, variants }, storage)).toBe(`https://cdn.nafis.uz/${folder}/w400.webp`);
    // Siqish hali tugamagan: asl rasm, srcset yo'q
    expect(siteImage({ storageKey: `${folder}/original.jpg`, width: 2560, height: 1920, variants: [] }, storage)).toEqual({
      url: `https://cdn.nafis.uz/${folder}/original.jpg`,
      width: 2560,
      height: 1920,
      sources: [],
    });
    expect(ogImageOf(parseVariants(null), storage)).toBeNull();
  });

  it('muharrir matnidagi fayl papkalari (takrorsiz)', () => {
    const doc = { type: 'doc', content: [{ type: 'image', attrs: { src: `https://cdn.nafis.uz/${folder}/original.jpg` } }, { type: 'image', attrs: { src: `https://cdn.nafis.uz/${folder}/w800.webp` } }] };
    expect(foldersInContent(doc, null, { text: 'rasm yo‘q' })).toEqual([folder]);
  });
});

describe('Siqib boʻlmagan fayl (admin media)', () => {
  const failed = (errorMessage: string | null) =>
    ({ id: 9, mimeType: 'image/jpeg', originalName: 'rasm.jpg', sizeBytes: 1000, width: null, height: null, status: 'FAILED', errorMessage, storageKey: `${folder}/original.jpg`, variants: [], createdAt: new Date() }) as unknown as Media;

  it('eski versiya bazaga yozgan «Siqib bo\'lmadi» — ʻ bilan; inglizcha sabab oʻzgarmaydi', () => {
    expect(mediaView(failed("Siqib bo'lmadi: Input buffer contains unsupported image format"), storage).error).toBe('Siqib boʻlmadi: Input buffer contains unsupported image format');
    expect(mediaView(failed("Siqib boʻlmadi: VipsJpeg: file isn't a JPEG"), storage).error).toBe("Siqib boʻlmadi: VipsJpeg: file isn't a JPEG");
    expect(mediaView(failed(null), storage).error).toBeNull();
  });
});
