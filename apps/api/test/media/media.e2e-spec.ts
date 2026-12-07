import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { ImagePipeline } from '../../src/media/image-pipeline.js';
import { MediaCleanupService } from '../../src/media/media-cleanup.service.js';
import { truncateAllTables } from '../../src/prisma/seed/seed.js';
import { StorageService } from '../../src/storage/storage.service.js';
import { createAdmin, createTestApp, loginAgent, type TestApp } from '../support/app.js';

/**
 * BE-06: rasm va fayl yuklash — haqiqiy MinIO (alohida test bucketi), sharp va BullMQ navbati bilan.
 */

/** Rasm kengligiga qarab siqishni «yiqitadigan» ishlov: shu kenglikdagi rasm har doim yoki bir marta yiqiladi */
class FlakyPipeline extends ImagePipeline {
  readonly alwaysFail = new Set<number>();
  readonly failOnce = new Set<number>();
  readonly calls = new Map<number, number>();

  override async variants(original: Buffer) {
    const { width } = await sharp(original).metadata();
    this.calls.set(width, (this.calls.get(width) ?? 0) + 1);
    if (this.alwaysFail.has(width)) throw new Error('sinov: siqish yiqildi');
    if (this.failOnce.delete(width)) throw new Error('sinov: bir martalik xato');
    return super.variants(original);
  }
}

let t: TestApp;
let admin: ReturnType<typeof request.agent>;
let manager: ReturnType<typeof request.agent>;
const flaky = new FlakyPipeline();
const PATH = '/admin/media';

type MediaBody = {
  id: number;
  status: string;
  url: string;
  width: number;
  height: number;
  sizeBytes: number;
  mimeType: string;
  originalName: string;
  kind: string;
  error: string | null;
  sources: { type: string; srcset: string }[];
  variants: { format: string; purpose: string; width: number; height: number; sizeBytes: number; url: string }[];
  ogImage: { url: string; width: number; height: number } | null;
};

const solid = (width: number, height: number, color = '#c0392b') => sharp({ create: { width, height, channels: 3, background: color } }).jpeg().toBuffer();
const download = async (url: string) => {
  const res = await fetch(url);
  return { status: res.status, type: res.headers.get('content-type'), cache: res.headers.get('cache-control'), body: Buffer.from(await res.arrayBuffer()) };
};

function upload(files: { buffer: Buffer; name: string }[], agent = admin) {
  let req = agent.post(PATH);
  for (const file of files) req = req.attach('files', file.buffer, file.name);
  return req;
}

async function waitStatus(id: number, done: (status: string) => boolean = (status) => status !== 'PENDING', timeoutMs = 30_000): Promise<MediaBody> {
  const started = Date.now();
  for (;;) {
    const body = (await admin.get(`${PATH}/${id}`).expect(200)).body as MediaBody;
    if (done(body.status)) return body;
    if (Date.now() - started > timeoutMs) throw new Error(`#${id} holati o'zgarmadi: ${body.status}`);
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
}

beforeAll(async () => {
  t = await createTestApp({ overrides: [{ provide: ImagePipeline, useValue: flaky }] });
  await truncateAllTables(t.prisma);
  const administrator = await createAdmin(t.prisma);
  const menejer = await createAdmin(t.prisma, { role: 'MANAGER' });
  admin = await loginAgent(t.server, administrator.login, administrator.password);
  manager = await loginAgent(t.server, menejer.login, menejer.password);
});

afterAll(async () => {
  await t?.app.close();
});

describe('Rollar va noto‘g‘ri kiritma', () => {
  it('tokensiz 401; Administrator ham, Menejer ham yuklay oladi (ikkalasi mahsulot bilan ishlaydi)', async () => {
    const image = await solid(64, 64);
    await request(t.server).post(PATH).attach('files', image, 'a.jpg').expect(401);
    await request(t.server).get(`${PATH}/1`).expect(401);
    await request(t.server).delete(`${PATH}/1`).expect(401);
    const res = await upload([{ buffer: image, name: 'menejer.jpg' }], manager).expect(201);
    await manager.get(`${PATH}/${res.body[0].id}`).expect(200);
  });

  it('fayl yo‘q, noto‘g‘ri maydon, noto‘g‘ri raqam → 400 tushunarli xabar bilan', async () => {
    expect((await admin.post(PATH).send({}).expect(400)).body).toMatchObject({ code: 'NO_FILES', fields: [{ field: 'files' }] });
    const wrongField = await admin.post(PATH).attach('file', await solid(10, 10), 'a.jpg').expect(400);
    expect(wrongField.body.fields).toEqual([{ field: 'file', message: 'Fayllar «files» maydonida yuborilishi kerak' }]);
    expect((await admin.get(`${PATH}/abc`).expect(400)).body.fields).toEqual([{ field: 'id', message: 'Fayl raqami noto‘g‘ri' }]);
    await admin.get(`${PATH}/999999`).expect(404);
  });
});

describe('Yuklash va siqish (TC1–TC7)', () => {
  it('TC1 + TC7: 5 MB JPG → darhol ko‘rinadi; WebP/AVIF o‘lchamlari, eng katta variant asl hajmdan ancha kichik; to‘g‘ri Content-Type va kesh', async () => {
    const raw = randomBytes(1000 * 750 * 3);
    const photo = await sharp(raw, { raw: { width: 1000, height: 750, channels: 3 } }).resize(4000, 3000, { kernel: 'cubic' }).jpeg({ quality: 92 }).toBuffer();
    expect(photo.length).toBeGreaterThan(4.5 * 1024 * 1024);

    const res = await upload([{ buffer: photo, name: 'kurtka-katta.jpg' }]).expect(201);
    const [created] = res.body as MediaBody[];
    expect(created).toMatchObject({ kind: 'image', mimeType: 'image/jpeg', status: 'PENDING', width: 2560, height: 1920, originalName: 'kurtka-katta.jpg', sources: [], ogImage: null });
    // Siqish tugamasa ham asl (tozalangan) rasm ochiladi
    const original = await download(created!.url);
    expect(original).toMatchObject({ status: 200, type: 'image/jpeg', cache: 'public, max-age=31536000, immutable' });

    // 4000×3000 tasodifiy piksel — eng og'ir holat; CI'ning 2 yadroli mashinasida ~25 s (lokal ~5 s)
    const ready = await waitStatus(created!.id, undefined, 90_000);
    expect(ready.status).toBe('READY');
    expect(ready.variants.filter((v) => v.purpose === 'responsive').map((v) => `${v.format}:${v.width}`)).toEqual([
      'webp:400', 'avif:400', 'webp:800', 'avif:800', 'webp:1200', 'avif:1200', 'webp:1600', 'avif:1600',
    ]);
    const largest = Math.max(...ready.variants.filter((v) => v.purpose === 'responsive').map((v) => v.sizeBytes));
    expect(largest).toBeLessThan(photo.length / 3);
    expect(ready.sources.map((source) => source.type)).toEqual(['image/avif', 'image/webp']);

    const webp = await download(ready.variants.find((v) => v.format === 'webp' && v.width === 800)!.url);
    expect(webp).toMatchObject({ status: 200, type: 'image/webp', cache: 'public, max-age=31536000, immutable' });
    expect((await sharp(webp.body).metadata()).width).toBe(800);
    expect((await download(ready.variants.find((v) => v.format === 'avif')!.url)).type).toBe('image/avif');
  }, 120_000);

  it('TC2: PNG shaffof fon → buzilmaydi (asl va variantlarda)', async () => {
    const png = await sharp({ create: { width: 500, height: 500, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: { create: { width: 200, height: 200, channels: 4, background: '#2980b9' } }, left: 150, top: 150 }])
      .png()
      .toBuffer();
    const [created] = (await upload([{ buffer: png, name: 'logo.png' }]).expect(201)).body as MediaBody[];
    const ready = await waitStatus(created!.id);
    for (const url of [ready.url, ...ready.variants.filter((v) => v.purpose === 'responsive').map((v) => v.url)]) {
      const { body } = await download(url);
      const { data } = await sharp(body).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      expect(data[3]).toBe(0);
    }
  });

  it('TC3: telefonda burilgan rasm → to‘g‘ri holatda, GPS va EXIF yo‘q', async () => {
    const phone = await sharp({ create: { width: 600, height: 300, channels: 3, background: '#16a085' } })
      .jpeg()
      .withExif({ IFD0: { Make: 'Phone' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '41/1 18/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '69/1 16/1 0/1' } })
      .withMetadata({ orientation: 6 })
      .toBuffer();
    expect((await sharp(phone).metadata()).exif).toBeDefined();
    const [created] = (await upload([{ buffer: phone, name: 'IMG_0001.jpg' }]).expect(201)).body as MediaBody[];
    expect(created).toMatchObject({ width: 300, height: 600 });
    const stored = await sharp((await download(created!.url)).body).metadata();
    expect(stored).toMatchObject({ width: 300, height: 600 });
    expect(stored.exif).toBeUndefined();
    expect(stored.orientation).toBeUndefined();
  });

  it('TC4: 10 ta rasm birga → hammasi, tartib saqlanadi; 11-chi → rad, hech narsa saqlanmaydi', async () => {
    const files = await Promise.all(Array.from({ length: 10 }, async (_, index) => ({ buffer: await solid(40 + index, 40), name: `rasm-${index + 1}.jpg` })));
    const res = await upload(files).expect(201);
    expect((res.body as MediaBody[]).map((media) => media.originalName)).toEqual(files.map((file) => file.name));
    expect((res.body as MediaBody[]).map((media) => media.width)).toEqual(files.map((_, index) => 40 + index));

    const before = await t.prisma.media.count();
    const eleven = [...files, { buffer: await solid(30, 30), name: 'rasm-11.jpg' }];
    const rejected = await upload(eleven).expect(400);
    expect(rejected.body).toMatchObject({ code: 'TOO_MANY_FILES', message: "Bir martada ko'pi bilan 10 ta fayl yuklash mumkin" });
    expect(await t.prisma.media.count()).toBe(before);
  });

  it('TC5: OG-rasm → 1200×630, mahsulot markazda', async () => {
    const product = await solid(600, 900, '#c0392b');
    const [created] = (await upload([{ buffer: product, name: 'tik.jpg' }]).expect(201)).body as MediaBody[];
    const ready = await waitStatus(created!.id);
    expect(ready.ogImage).toMatchObject({ width: 1200, height: 630 });
    const og = await download(ready.ogImage!.url);
    expect(og.type).toBe('image/jpeg');
    const { data, info } = await sharp(og.body).raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([1200, 630]);
    const at = (x: number, y: number) => [...data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3)];
    expect(at(600, 315)[0]).toBeGreaterThan(170);
    expect(at(30, 315)).toEqual([255, 255, 255]);
  });

  it('hammaga ochiq faqat media/ papkasi: bucketdagi boshqa fayl va ro‘yxat yopiq', async () => {
    const storage = t.app.get(StorageService);
    await storage.put('private/hisobot.txt', Buffer.from('maxfiy'), 'text/plain');
    expect((await download(storage.publicUrl('private/hisobot.txt'))).status).toBe(403);
    const [image] = (await upload([{ buffer: await solid(30, 30), name: 'ochiq.jpg' }]).expect(201)).body as MediaBody[];
    expect(image!.url).toContain('/media/');
    expect((await download(image!.url)).status).toBe(200);
    // Bucket ro'yxati (hamma fayl nomlari) ham yopiq
    expect((await download(storage.publicUrl(''))).status).toBe(403);
    await storage.deletePrefix('private/');
  });

  it('TC6: muharrir ichiga rasm va video → yuklanadi va URL qaytadi', async () => {
    const [image] = (await upload([{ buffer: await solid(320, 200), name: 'matn-ichida.jpg' }]).expect(201)).body as MediaBody[];
    expect((await download(image!.url)).status).toBe(200);

    const mp4 = Buffer.concat([Buffer.from('000000186674797069736f6d0000020069736f6d69736f32', 'hex'), randomBytes(2048)]);
    const [video] = (await upload([{ buffer: mp4, name: 'sharh.mp4' }]).expect(201)).body as MediaBody[];
    expect(video).toMatchObject({ kind: 'video', mimeType: 'video/mp4', status: 'READY', variants: [], width: null });
    expect(await download(video!.url)).toMatchObject({ status: 200, type: 'video/mp4', cache: 'public, max-age=31536000, immutable' });
  });

  it('xavfsiz SVG → PNG ga aylantiriladi (asl SVG saqlanmaydi)', async () => {
    const svg = Buffer.from('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" fill="#8e44ad"/></svg>');
    const [icon] = (await upload([{ buffer: svg, name: 'ikonka.svg' }]).expect(201)).body as MediaBody[];
    expect(icon).toMatchObject({ mimeType: 'image/png', width: 1024, height: 1024, originalName: 'ikonka.svg' });
    expect(icon!.url).toMatch(/original\.png$/);
    expect((await download(icon!.url)).type).toBe('image/png');
  });
});

describe('Chekka holatlar', () => {
  it('.exe nomi .jpg qilingan → 415, hech narsa saqlanmaydi', async () => {
    const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(58), Buffer.from([0x80, 0, 0, 0]), Buffer.alloc(64), Buffer.from('PE\0\0'), randomBytes(4096)]);
    const before = await t.prisma.media.count();
    const res = await upload([{ buffer: await solid(20, 20), name: 'yaxshi.jpg' }, { buffer: exe, name: 'rasm.jpg' }]).expect(415);
    expect(res.body).toMatchObject({
      code: 'UNSUPPORTED_FILE_TYPE',
      message: expect.stringContaining('«rasm.jpg» (2-fayl): Bu fayl turi qabul qilinmaydi (ichi: EXE)'),
      fields: [{ field: 'files.1', message: 'Bu fayl turi qabul qilinmaydi (ichi: EXE)' }],
    });
    expect(await t.prisma.media.count()).toBe(before);
  });

  it('skriptli SVG → rad', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(document.cookie)</script></svg>');
    const res = await upload([{ buffer: svg, name: 'logo.svg' }]).expect(400);
    expect(res.body).toMatchObject({ code: 'UNSAFE_SVG', message: '«logo.svg»: SVG ichida skript bor — xavfsizlik uchun qabul qilinmaydi' });
  });

  it('buzilgan rasm → tushunarli xato; navbat to‘xtamaydi', async () => {
    const jpeg = await solid(300, 300);
    const broken = Buffer.concat([jpeg.subarray(0, 400), Buffer.alloc(300, 0x41)]);
    const res = await upload([{ buffer: broken, name: 'buzuq.jpg' }]).expect(400);
    expect(res.body).toMatchObject({ code: 'BROKEN_IMAGE', message: "«buzuq.jpg»: rasm buzilgan yoki o'qib bo'lmaydi. Boshqa faylni tanlang" });
    // Keyingi yuklash odatdagidek ishlaydi
    const [next] = (await upload([{ buffer: await solid(90, 90), name: 'keyingi.jpg' }]).expect(201)).body as MediaBody[];
    expect((await waitStatus(next!.id)).status).toBe('READY');
  });

  it('chegaradan katta → 413 va tushunarli xabar (rasm 15 MB, video 50 MB)', async () => {
    const jpegHead = (await solid(10, 10)).subarray(0, 600);
    const bigImage = Buffer.concat([jpegHead, Buffer.alloc(16 * 1024 * 1024)]);
    const image = await upload([{ buffer: bigImage, name: 'ulkan.jpg' }]).expect(413);
    expect(image.body).toMatchObject({ code: 'FILE_TOO_LARGE', message: "«ulkan.jpg» — 16 MB. Rasm ko'pi bilan 15 MB bo'lishi mumkin" });

    const bigVideo = Buffer.concat([Buffer.from('000000186674797069736f6d0000020069736f6d69736f32', 'hex'), Buffer.alloc(51 * 1024 * 1024)]);
    const video = await upload([{ buffer: bigVideo, name: 'uzun.mp4' }]).expect(413);
    expect(video.body).toMatchObject({ code: 'FILE_TOO_LARGE', message: "Fayl juda katta: video ko'pi bilan 50 MB, rasm — 15 MB" });
  }, 60_000);

  it('siqish yiqilsa → qayta uriniladi; doim yiqilsa → FAILED, asl rasm ko‘rinib turadi, boshqalari siqiladi', async () => {
    flaky.failOnce.add(211);
    flaky.alwaysFail.add(212);
    const files = [
      { buffer: await solid(211, 100), name: 'bir-marta.jpg' },
      { buffer: await solid(212, 100), name: 'har-doim.jpg' },
      { buffer: await solid(213, 100), name: 'oddiy.jpg' },
    ];
    const [once, always, normal] = (await upload(files).expect(201)).body as MediaBody[];

    expect((await waitStatus(once!.id)).status).toBe('READY');
    expect(flaky.calls.get(211)).toBe(2);
    expect((await waitStatus(normal!.id)).status).toBe('READY');

    const failed = await waitStatus(always!.id, (status) => status === 'FAILED');
    expect(failed).toMatchObject({ status: 'FAILED', error: "Siqib bo'lmadi: sinov: siqish yiqildi", variants: [] });
    expect(flaky.calls.get(212)).toBe(4);
    expect((await download(failed.url)).status).toBe(200);
  }, 60_000);
});

describe('Mahsulot va tozalash', () => {
  let categoryId: number;
  beforeAll(async () => {
    categoryId = (await t.prisma.category.create({ data: { slug: 'media-kat', nameUz: 'Kiyim' } })).id;
  });

  async function readyImage(name: string, color = '#d35400') {
    const [media] = (await upload([{ buffer: await solid(900, 900, color), name }]).expect(201)).body as MediaBody[];
    return waitStatus(media!.id);
  }

  it('saytda: rasm AVIF/WebP srcset bilan, og:image — asosiy rasmdan; video mahsulot rasmi bo‘lmaydi', async () => {
    const main = await readyImage('asosiy.jpg');
    const [video] = (await upload([{ buffer: Buffer.concat([Buffer.from('000000186674797069736f6d0000020069736f6d69736f32', 'hex'), randomBytes(512)]), name: 'v.mp4' }]).expect(201))
      .body as MediaBody[];
    const created = await admin
      .post('/admin/products')
      .send({ nameUz: 'Rasmli futbolka', price: 150_000, categoryId, stock: 5, status: 'PUBLISHED', images: [{ mediaId: video!.id }] })
      .expect(400);
    expect(created.body.fields).toEqual([{ field: 'images.0.mediaId', message: 'Bu rasm emas (video mahsulot rasmlariga qo‘yilmaydi)' }]);

    const product = (await admin.post('/admin/products').send({ nameUz: 'Rasmli futbolka', price: 150_000, categoryId, stock: 5, status: 'PUBLISHED', images: [{ mediaId: main.id }] }).expect(201)).body;
    const detail = (await request(t.server).get(`/catalog/products/${product.slug}`).expect(200)).body;
    expect(detail.images[0]).toMatchObject({ url: main.url, width: 900, sources: [{ type: 'image/avif' }, { type: 'image/webp' }] });
    expect(detail.images[0].sources[1].srcset).toContain('w800.webp 800w');
    expect(detail.seo.ogImage).toEqual(main.ogImage);
    expect((await request(t.server).get('/catalog/products').expect(200)).body.items[0].image.sources).toHaveLength(2);
  });

  it('o‘chirilgan mahsulot rasmlari va tavsifidagi rasm tozalanadi; boshqa mahsulotdagi umumiy rasm qoladi', async () => {
    const own = await readyImage('oz-rasmi.jpg');
    const shared = await readyImage('umumiy.jpg');
    const inText = await readyImage('matndagi.jpg');
    const description = { type: 'doc', content: [{ type: 'image', attrs: { src: inText.url } }] };

    const doomed = (
      await admin
        .post('/admin/products')
        .send({ nameUz: "O'chiriladigan", price: 100_000, categoryId, images: [{ mediaId: own.id }, { mediaId: shared.id }], descriptionUz: description })
        .expect(201)
    ).body;
    await admin.post('/admin/products').send({ nameUz: 'Qoladigan', price: 100_000, categoryId, images: [{ mediaId: shared.id }] }).expect(201);

    await admin.delete(`/admin/products/${doomed.id}`).expect(204);
    expect(await t.prisma.media.findMany({ where: { id: { in: [own.id, shared.id, inText.id] } }, select: { id: true } })).toEqual([{ id: shared.id }]);
    // Xotiradan ham: asl rasm va variantlar endi ochilmaydi
    for (const url of [own.url, own.variants[0]!.url, own.ogImage!.url, inText.url]) expect((await download(url)).status).toBeGreaterThanOrEqual(400);
    expect((await download(shared.url)).status).toBe(200);

    await admin.delete(`${PATH}/${shared.id}`).expect(409);
  });

  it('kunlik tozalash: hech qayerga bog‘lanmagan eski yuklama o‘chadi; sahifa matnidagi va yangisi qoladi', async () => {
    const orphan = await readyImage('tashlab-ketilgan.jpg');
    const onPage = await readyImage('sahifada.jpg');
    const fresh = await readyImage('yangi.jpg');
    await t.prisma.page.create({ data: { slug: 'media-sahifa', titleUz: 'Sahifa', contentUz: { type: 'doc', content: [{ type: 'image', attrs: { src: onPage.url } }] } } });
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 3600_000);
    await t.prisma.media.updateMany({ where: { id: { in: [orphan.id, onPage.id] } }, data: { createdAt: twoDaysAgo } });

    const result = await t.app.get(MediaCleanupService).sweep();
    expect(result.deleted).toBeGreaterThanOrEqual(1);
    const left = (await t.prisma.media.findMany({ where: { id: { in: [orphan.id, onPage.id, fresh.id] } }, select: { id: true } })).map((media) => media.id);
    expect(left.sort((a, b) => a - b)).toEqual([onPage.id, fresh.id].sort((a, b) => a - b));
    expect((await download(orphan.url)).status).toBeGreaterThanOrEqual(400);

    // Ishlatilmayotganini admin o'zi ham o'chira oladi
    await admin.delete(`${PATH}/${fresh.id}`).expect(204);
    await admin.get(`${PATH}/${fresh.id}`).expect(404);
  });
});
