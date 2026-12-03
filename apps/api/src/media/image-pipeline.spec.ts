import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { BrokenImageError, ImagePipeline } from './image-pipeline.js';

const pipeline = new ImagePipeline();
let dir: string;
beforeAll(() => (dir = mkdtempSync(join(tmpdir(), 'pipeline-'))));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

let n = 0;
const save = (buffer: Buffer) => {
  const path = join(dir, `i${++n}`);
  writeFileSync(path, buffer);
  return path;
};

/** Pikselning RGBA qiymati */
async function pixel(buffer: Buffer, x: number, y: number) {
  const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const offset = (y * info.width + x) * 4;
  return [...data.subarray(offset, offset + 4)];
}

describe('ImagePipeline.normalize — yuklashda tozalash', () => {
  it('TC3: telefonda burilgan (EXIF orientation 6) → to‘g‘ri holatda; GPS va boshqa EXIF yo‘q', async () => {
    // Kamera 400×200 yozgan, «90° ga burib ko'rsat» degan; GPS koordinatasi bor
    const phone = await sharp({ create: { width: 400, height: 200, channels: 3, background: '#3366cc' } })
      .jpeg()
      .withExif({ IFD0: { Make: 'Phone', Model: 'X' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '41/1 18/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '69/1 16/1 0/1' } })
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const before = await sharp(phone).metadata();
    expect(before.orientation).toBe(6);
    expect(before.exif?.toString('latin1')).toContain('Phone');

    const result = await pipeline.normalize(save(phone), 'image/jpeg');
    expect(result).toMatchObject({ mime: 'image/jpeg', ext: 'jpg', width: 200, height: 400 });
    const after = await sharp(result.buffer).metadata();
    expect(after.exif).toBeUndefined();
    expect(after.orientation).toBeUndefined();
    expect(after.icc).toBeUndefined();
  });

  it('TC2: PNG shaffof fon saqlanadi', async () => {
    const png = await sharp({ create: { width: 300, height: 300, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: { create: { width: 100, height: 100, channels: 4, background: '#e74c3c' } }, left: 100, top: 100 }])
      .png()
      .toBuffer();
    const result = await pipeline.normalize(save(png), 'image/png');
    expect(result.mime).toBe('image/png');
    expect((await sharp(result.buffer).metadata()).hasAlpha).toBe(true);
    expect((await pixel(result.buffer, 5, 5))[3]).toBe(0);
    expect(await pixel(result.buffer, 150, 150)).toEqual([231, 76, 60, 255]);

    for (const variant of await pipeline.variants(result.buffer)) {
      expect((await sharp(variant.buffer).metadata()).hasAlpha).toBe(true);
      expect((await pixel(variant.buffer, 2, 2))[3]).toBe(0);
    }
  });

  it('2560 px dan katta → kichraytiriladi (nisbat saqlanadi)', async () => {
    const big = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: '#888' } }).jpeg().toBuffer();
    expect(await pipeline.normalize(save(big), 'image/jpeg')).toMatchObject({ width: 2560, height: 1920 });
  });

  it('buzilgan rasm → BrokenImageError (ilova yiqilmaydi)', async () => {
    const jpeg = await sharp({ create: { width: 200, height: 200, channels: 3, background: '#123456' } }).jpeg().toBuffer();
    const broken = Buffer.concat([jpeg.subarray(0, 300), Buffer.alloc(200, 0x41)]);
    await expect(pipeline.normalize(save(broken), 'image/jpeg')).rejects.toBeInstanceOf(BrokenImageError);
  });

  it('xavfsiz SVG → PNG (1024 px gacha)', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#2ecc71"/></svg>');
    const result = await pipeline.svgToPng(save(svg));
    expect(result).toMatchObject({ mime: 'image/png', ext: 'png', width: 1024, height: 1024 });
    expect(await pixel(result.buffer, 512, 512)).toEqual([46, 204, 113, 255]);
  });
});

describe('ImagePipeline — variantlar va OG', () => {
  it('kengliklar 400/800/1200/1600, har biri WebP va AVIF; asl rasmdan katta emas', async () => {
    const photo = await sharp({ create: { width: 1300, height: 975, channels: 3, background: '#aa7744' } }).jpeg().toBuffer();
    const variants = await pipeline.variants(photo);
    expect(variants.map((variant) => `${variant.format}:${variant.width}x${variant.height}`)).toEqual([
      'webp:400x300',
      'avif:400x300',
      'webp:800x600',
      'avif:800x600',
      'webp:1200x900',
      'avif:1200x900',
    ]);
    for (const variant of variants) expect((await sharp(variant.buffer).metadata()).format).toBe(variant.format === 'avif' ? 'heif' : 'webp');
  });

  it('kichik rasm (300 px) — bitta o‘lcham, kattalashtirilmaydi', async () => {
    const small = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#000' } }).png().toBuffer();
    expect((await pipeline.variants(small)).map((variant) => variant.width)).toEqual([300, 300]);
  });

  it('TC5: OG — 1200×630 JPEG, mahsulot to‘liq va markazda, chetlari oq', async () => {
    // Tik (portret) mahsulot surati: to'q fon ustida qizil «mahsulot»
    const product = await sharp({ create: { width: 600, height: 900, channels: 3, background: '#c0392b' } }).jpeg().toBuffer();
    const og = await pipeline.og(product);
    expect(og).toMatchObject({ format: 'jpeg', purpose: 'og', width: 1200, height: 630 });
    const [r, g, b] = await pixel(og.buffer, 600, 315);
    expect(r).toBeGreaterThan(170);
    expect(g).toBeLessThan(80);
    expect(b).toBeLessThan(80);
    // 600×900 → 420×630: chap va o'ng tomonda oq maydon
    expect((await pixel(og.buffer, 20, 315)).slice(0, 3)).toEqual([255, 255, 255]);
    expect((await pixel(og.buffer, 1180, 315)).slice(0, 3)).toEqual([255, 255, 255]);
  });

  it('OG: shaffof PNG → oq fon (qora emas)', async () => {
    const transparent = await sharp({ create: { width: 400, height: 400, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
    expect((await pixel((await pipeline.og(transparent)).buffer, 600, 315)).slice(0, 3)).toEqual([255, 255, 255]);
  });
});
