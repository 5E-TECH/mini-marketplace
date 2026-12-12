import { vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { StorageService } from '../storage/storage.service.js';
import type { EditorDoc, EditorNode } from './editor.schema.js';
import { imageKeys, withImageFiles } from './site-images.js';
import { SiteImagesService } from './site-images.service.js';

const base = 'https://cdn.nafis.uz/';
const folder = (n: number) => `media/2026/12/0b8e3d6c-2f1a-4c5e-9d7b-${String(n).padStart(12, '0')}`;
const src = (n: number, file = 'original.jpg') => `${base}${folder(n)}/${file}`;
const image = (n: number, attrs: Record<string, unknown> = {}, file?: string): EditorNode => ({ type: 'image', attrs: { src: src(n, file), alt: null, ...attrs } });
const doc = (...content: EditorNode[]): EditorDoc => ({ type: 'doc', content });
const variant = (n: number, format: string, width: number, purpose = 'responsive') => ({
  format,
  purpose,
  width,
  height: (width * 3) / 4,
  key: purpose === 'og' ? `${folder(n)}/og.jpg` : `${folder(n)}/w${width}.${format}`,
  sizeBytes: width,
});

/** Galereya, jadval katagi va savol-javob ichidagi rasmlar ham */
const nested = doc(
  image(1, { width: '50%', caption: 'Mato' }),
  { type: 'gallery', content: [image(2), image(3)] },
  {
    type: 'table',
    content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [image(1)] }] }],
  },
  { type: 'details', content: [{ type: 'detailsSummary' }, { type: 'detailsContent', content: [image(4, {}, 'w800.webp')] }] },
  { type: 'image', attrs: { src: 'https://boshqa.uz/media/2026/12/rasm.jpg' } },
  { type: 'paragraph', content: [{ type: 'text', text: 'Rasm yo‘q' }] },
);

describe('Muharrir rasmlari saytda — siqilgan variantlar bilan (FE-12, FE-14 TC7)', () => {
  it('hujjatdagi hamma rasm kalitlari: ichma-ich bloklarda ham, takrorsiz; boshqa manzil — yo‘q', () => {
    expect(imageKeys([nested, null, doc(image(3))], base)).toEqual([
      `${folder(1)}/original.jpg`,
      `${folder(2)}/original.jpg`,
      `${folder(3)}/original.jpg`,
      `${folder(4)}/w800.webp`,
    ]);
    expect(imageKeys([null, doc({ type: 'paragraph' })], base)).toEqual([]);
  });

  it('rasmga asl o‘lcham va AVIF/WebP srcset qo‘shiladi; topilmagan rasm va asl hujjat o‘zgarmaydi', () => {
    const before = JSON.stringify(nested);
    const sources = [{ type: 'image/avif', srcset: `${src(1, 'w400.avif')} 400w` }];
    const files = new Map([
      [`${folder(1)}/original.jpg`, { width: 2560, height: 1920, sources }],
      [`${folder(2)}/original.jpg`, { width: 1200, height: 900, sources: [] }],
    ]);
    const out = withImageFiles(nested, base, files);
    expect(JSON.stringify(nested)).toBe(before);

    const [single, gallery, table, details, external] = out.content;
    expect(single?.attrs).toEqual({ src: src(1), alt: null, width: '50%', caption: 'Mato', naturalWidth: 2560, naturalHeight: 1920, sources });
    expect(gallery?.content?.[0]?.attrs).toMatchObject({ naturalWidth: 1200, naturalHeight: 900, sources: [] });
    // Bazada yo'q (yoki variant manzili) — o'zgarishsiz
    expect(gallery?.content?.[1]).toEqual(image(3));
    expect(table?.content?.[0]?.content?.[0]?.content?.[0]?.attrs).toMatchObject({ naturalWidth: 2560, sources });
    expect(details).toEqual(nested.content[3]);
    expect(external).toEqual(nested.content[4]);
    expect(withImageFiles(null, base, files)).toBeNull();
  });

  it('servis: bitta so‘rov (faqat rasm fayllari), tartib saqlanadi; rasm bo‘lmasa — so‘rovsiz', async () => {
    const findMany = vi.fn(() =>
      Promise.resolve([
        {
          storageKey: `${folder(1)}/original.jpg`,
          width: 2560,
          height: 1920,
          variants: [variant(1, 'webp', 800), variant(1, 'avif', 400), variant(1, 'webp', 400), variant(1, 'avif', 800), variant(1, 'jpeg', 1200, 'og')],
        },
      ]),
    );
    const prisma = { media: { findMany } } as unknown as PrismaService;
    const storage = { publicUrl: (key: string) => `${base}${key}` } as unknown as StorageService;
    const service = new SiteImagesService(prisma, storage);

    const [description, terms, empty] = await service.attach(doc(image(1)), doc(image(2)), null);
    expect(findMany).toHaveBeenCalledTimes(1);
    expect(findMany).toHaveBeenCalledWith({
      where: { storageKey: { in: [`${folder(1)}/original.jpg`, `${folder(2)}/original.jpg`] }, mimeType: { startsWith: 'image/' } },
      select: { storageKey: true, width: true, height: true, variants: true },
    });
    expect(description?.content[0]?.attrs).toEqual({
      src: src(1),
      alt: null,
      naturalWidth: 2560,
      naturalHeight: 1920,
      sources: [
        { type: 'image/avif', srcset: `${src(1, 'w400.avif')} 400w, ${src(1, 'w800.avif')} 800w` },
        { type: 'image/webp', srcset: `${src(1, 'w400.webp')} 400w, ${src(1, 'w800.webp')} 800w` },
      ],
    });
    expect(terms).toEqual(doc(image(2)));
    expect(empty).toBeNull();

    findMany.mockClear();
    const text = doc({ type: 'paragraph', content: [{ type: 'text', text: 'Matn' }] });
    expect(await service.attach(text, null)).toEqual([text, null]);
    expect(findMany).not.toHaveBeenCalled();
  });
});
