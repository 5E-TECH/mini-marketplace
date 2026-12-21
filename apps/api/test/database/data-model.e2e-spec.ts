import { localized } from '../../src/common/locale.js';
import { formatTashkent, fromTashkentTime } from '../../src/common/time.js';
import type { Prisma } from '../../src/generated/prisma/client.js';
import { truncateAllTables } from '../../src/prisma/seed/seed.js';
import { createTestPrisma } from '../support/test-database.js';

/**
 * BE-02: ma'lumotlar modeli qoidalari bazaning o'zida ishlashini tekshiradi
 * (API qatlami bo'lmasa ham noto'g'ri ma'lumot yozilmaydi).
 */
const prisma = createTestPrisma();

let counter = 0;
const next = () => ++counter;

function makeCategory(data: Partial<Prisma.CategoryUncheckedCreateInput> = {}) {
  const n = next();
  return prisma.category.create({ data: { slug: `kategoriya-${n}`, nameUz: `Kategoriya ${n}`, ...data } });
}

function makeProduct(data: Partial<Prisma.ProductUncheckedCreateInput> = {}) {
  const n = next();
  return prisma.product.create({
    data: { sku: `TST-${n}`, slug: `mahsulot-${n}`, nameUz: `Mahsulot ${n}`, price: 100_000, ...data },
  });
}

function makeMedia() {
  const n = next();
  return prisma.media.create({ data: { storageKey: `test/${n}.jpg`, mimeType: 'image/jpeg', sizeBytes: 1024 } });
}

function orderData(overrides: Partial<Prisma.OrderUncheckedCreateInput> = {}): Prisma.OrderUncheckedCreateInput {
  return {
    source: 'CART',
    customerName: 'Aziz Karimov',
    customerPhone: '+998901234567',
    deliveryMethod: 'PICKUP',
    subtotal: 0,
    deliveryFee: 0,
    total: 0,
    ...overrides,
  };
}

/** Mahsulotdan buyurtma: nom, artikul va narx shu paytdagi holatida yoziladi */
function orderFor(product: { id: number; sku: string; nameUz: string; price: number; effectivePrice: number }, quantity = 1) {
  const lineTotal = product.effectivePrice * quantity;
  return prisma.order.create({
    data: {
      ...orderData({ subtotal: lineTotal, total: lineTotal }),
      items: {
        create: {
          productId: product.id,
          sku: product.sku,
          productName: product.nameUz,
          basePrice: product.price,
          unitPrice: product.effectivePrice,
          quantity,
          lineTotal,
        },
      },
    },
    include: { items: true },
  });
}

beforeAll(async () => {
  await truncateAllTables(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('TC2: artikul va slug unikal', () => {
  it('bir xil artikul bilan ikkinchi mahsulot → baza rad etadi', async () => {
    await makeProduct({ sku: 'NF-1042' });
    await expect(makeProduct({ sku: 'NF-1042' })).rejects.toMatchObject({ code: 'P2002' });
    await expect(makeProduct({ sku: 'NF-1042' })).rejects.toThrow(/products_sku_key/);
  });

  it('artikul katta harfda saqlanadi: «nf-1042» bazaga yozilmaydi (API katta harfga o‘tkazadi)', async () => {
    await expect(makeProduct({ sku: 'nf-1042' })).rejects.toThrow(/products_sku_format/);
  });

  it('bir xil slug → rad; slug formati tekshiriladi', async () => {
    await makeProduct({ slug: 'qora-krossovka' });
    await expect(makeProduct({ slug: 'qora-krossovka' })).rejects.toThrow(/products_slug_key/);
    await expect(makeProduct({ slug: 'Qora Krossovka' })).rejects.toThrow(/products_slug_format/);
  });

  it('eski sluglar alohida jadvalda, ular ham unikal', async () => {
    const first = await makeProduct();
    const second = await makeProduct();
    await prisma.productSlugRedirect.create({ data: { slug: 'eski-nom', productId: first.id } });
    await expect(prisma.productSlugRedirect.create({ data: { slug: 'eski-nom', productId: second.id } })).rejects.toThrow(
      /product_slug_redirects_pkey/,
    );
  });
});

describe('TC4: mahsulot o‘zgarsa eski buyurtma o‘zgarmaydi', () => {
  it('narx va nom o‘zgartirilsa — buyurtmada eski narx va nom qoladi', async () => {
    const product = await makeProduct({ nameUz: 'Kuzgi kurtka, qora', price: 239_000 });
    const order = await orderFor(product, 2);

    await prisma.product.update({ where: { id: product.id }, data: { price: 189_000, nameUz: 'Kuzgi kurtka (yangi)' } });

    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId: order.id } });
    expect(item).toMatchObject({ productName: 'Kuzgi kurtka, qora', unitPrice: 239_000, basePrice: 239_000, lineTotal: 478_000 });
    const saved = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(saved.total).toBe(478_000);
  });
});

describe('TC5: mahsulot o‘chirilsa buyurtma tarixi buzilmaydi', () => {
  it('buyurtma qatori qoladi (product_id = null), bog‘liq yozuvlar tozalanadi', async () => {
    const category = await makeCategory();
    const product = await makeProduct({
      categoryId: category.id,
      nameUz: 'Charm sumka, qora',
      sku: 'NF-2001',
      price: 559_000,
      attributes: { create: { nameUz: 'Material', valueUz: 'Charm' } },
      slugRedirects: { create: { slug: 'charm-sumka-eski' } },
    });
    const media = await makeMedia();
    await prisma.productImage.create({ data: { productId: product.id, mediaId: media.id, position: 0 } });
    const promotion = await prisma.promotion.create({
      data: {
        nameUz: 'Test aksiya',
        type: 'PERCENT',
        value: 10,
        scope: 'PRODUCTS',
        startsAt: fromTashkentTime('2026-12-01T00:00'),
        endsAt: fromTashkentTime('2026-12-10T23:59'),
        products: { create: { productId: product.id } },
      },
    });
    const order = await orderFor(product);

    await prisma.product.delete({ where: { id: product.id } });

    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId: order.id } });
    expect(item).toMatchObject({ productId: null, sku: 'NF-2001', productName: 'Charm sumka, qora', unitPrice: 559_000 });
    expect(await prisma.order.findUnique({ where: { id: order.id } })).not.toBeNull();
    expect(await prisma.productAttribute.count({ where: { productId: product.id } })).toBe(0);
    expect(await prisma.productImage.count({ where: { productId: product.id } })).toBe(0);
    expect(await prisma.productSlugRedirect.count({ where: { productId: product.id } })).toBe(0);
    expect(await prisma.promotionProduct.count({ where: { promotionId: promotion.id } })).toBe(0);
    // Fayl yozuvi qoladi — S3 dagi faylni tozalash BE-06 vazifasi
    expect(await prisma.media.findUnique({ where: { id: media.id } })).not.toBeNull();
  });
});

describe('TC6 va C4: kategoriya faqat 2 daraja', () => {
  it('ota → bola yaratiladi, 3-daraja rad etiladi', async () => {
    const parent = await makeCategory({ nameUz: 'Kiyim' });
    const child = await makeCategory({ nameUz: 'Futbolkalar', parentId: parent.id });
    expect(child.parentId).toBe(parent.id);
    await expect(makeCategory({ parentId: child.id })).rejects.toThrow(/faqat 2 darajali/);
  });

  it('bolasi bor kategoriyani boshqasiga bola qilish → rad', async () => {
    const parent = await makeCategory();
    await makeCategory({ parentId: parent.id });
    const other = await makeCategory();
    await expect(prisma.category.update({ where: { id: parent.id }, data: { parentId: other.id } })).rejects.toThrow(
      /Ichida kategoriyasi bor/,
    );
  });

  it('kategoriya o‘ziga ota bo‘la olmaydi', async () => {
    const category = await makeCategory();
    await expect(prisma.category.update({ where: { id: category.id }, data: { parentId: category.id } })).rejects.toThrow(
      /categories_not_own_parent/,
    );
  });

  it('mahsuloti yoki bolasi bor kategoriya tasodifan o‘chib ketmaydi', async () => {
    const parent = await makeCategory();
    const child = await makeCategory({ parentId: parent.id });
    await makeProduct({ categoryId: child.id });
    await expect(prisma.category.delete({ where: { id: child.id } })).rejects.toMatchObject({ code: 'P2003' });
    await expect(prisma.category.delete({ where: { id: parent.id } })).rejects.toMatchObject({ code: 'P2003' });
  });
});

describe('TC7: vaqt UTC da saqlanadi, Toshkent vaqtida ko‘rsatiladi', () => {
  it('aksiya tugashi 23:59 (Toshkent) → bazada 18:59 UTC', async () => {
    const promotion = await prisma.promotion.create({
      data: {
        nameUz: 'Yangi yil',
        type: 'PERCENT',
        value: 15,
        scope: 'ALL',
        startsAt: fromTashkentTime('2026-12-20T00:00'),
        endsAt: fromTashkentTime('2026-12-31T23:59'),
      },
    });

    const [row] = await prisma.$queryRaw<{ utc: string; tashkent: string }[]>`
      SELECT to_char(ends_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') AS utc,
             to_char(ends_at AT TIME ZONE 'Asia/Tashkent', 'YYYY-MM-DD HH24:MI') AS tashkent
      FROM promotions WHERE id = ${promotion.id}`;
    expect(row).toEqual({ utc: '2026-12-31 18:59', tashkent: '2026-12-31 23:59' });

    const saved = await prisma.promotion.findUniqueOrThrow({ where: { id: promotion.id } });
    expect(saved.endsAt.toISOString()).toBe('2026-12-31T18:59:00.000Z');
    expect(formatTashkent(saved.endsAt)).toBe('31.12.2026 23:59');
  });

  it('barcha vaqt ustunlari timestamptz, barcha pul ustunlari butun son', async () => {
    const naive = await prisma.$queryRaw<{ column: string }[]>`
      SELECT table_name || '.' || column_name AS column FROM information_schema.columns
      WHERE table_schema = current_schema() AND data_type = 'timestamp without time zone'`;
    expect(naive).toEqual([]);

    const money = await prisma.$queryRaw<{ column: string; type: string }[]>`
      SELECT table_name || '.' || column_name AS column, data_type AS type FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND column_name IN ('price', 'cost_price', 'sale_price', 'effective_price', 'subtotal', 'delivery_fee', 'total',
                            'base_price', 'unit_price', 'line_total')
      ORDER BY 1`;
    expect(money.length).toBe(10);
    expect(money.every((column) => column.type === 'integer')).toBe(true);
  });
});

describe('C1: manfiy narx yoki qoldiq → rad', () => {
  it.each([
    [{ price: -1 }, /products_price_non_negative/],
    [{ stock: -1 }, /products_stock_non_negative/],
    [{ costPrice: -5 }, /products_cost_price_non_negative/],
    [{ price: 100_000, salePrice: 120_000 }, /products_sale_price_valid/],
  ])('%o', async (data, error) => {
    await expect(makeProduct(data)).rejects.toThrow(error);
  });

  it('qoldiqni noldan pastga tushirish → rad', async () => {
    const product = await makeProduct({ stock: 3 });
    await expect(prisma.product.update({ where: { id: product.id }, data: { stock: { decrement: 4 } } })).rejects.toThrow(
      /products_stock_non_negative/,
    );
  });
});

describe('C2: ruscha nomi bo‘sh mahsulot', () => {
  it('saqlanadi, rus tilida o‘zbekcha nom qaytadi', async () => {
    const product = await makeProduct({ nameUz: 'Qoʻl kremi, limonli', nameRu: null });
    const saved = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(saved.nameRu).toBeNull();
    expect(localized(saved.nameUz, saved.nameRu, 'ru')).toBe('Qoʻl kremi, limonli');
  });
});

describe('C3: juda uzun tavsif', () => {
  it('100 000 belgili to‘liq tavsif saqlanadi va o‘zgarmasdan qaytadi', async () => {
    const text = 'Oʻlcham jadvali. '.repeat(6_250).slice(0, 100_000);
    const description = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
    const product = await makeProduct({ descriptionUz: description });
    const saved = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(saved.descriptionUz).toEqual(description);
    expect(text.length).toBe(100_000);
  });

  it('qisqa tavsif chegarasidan oshsa → aniq xato (qaysi ustun)', async () => {
    await expect(makeProduct({ shortDescriptionUz: 'a'.repeat(501) })).rejects.toThrow(/too long/);
  });
});

describe('Triggerlar: saytdagi narx va qidiruv matni', () => {
  it('effective_price = chegirma narxi, chegirma yo‘q bo‘lsa — asosiy narx', async () => {
    const product = await makeProduct({ price: 239_000 });
    expect(product.effectivePrice).toBe(239_000);

    const onSale = await prisma.product.update({ where: { id: product.id }, data: { salePrice: 191_000 } });
    expect(onSale.effectivePrice).toBe(191_000);

    const back = await prisma.product.update({ where: { id: product.id }, data: { salePrice: null } });
    expect(back.effectivePrice).toBe(239_000);

    // Qo'lda yozib bo'lmaydi — trigger qayta hisoblaydi
    const forced = await prisma.product.update({ where: { id: product.id }, data: { effectivePrice: 1 } });
    expect(forced.effectivePrice).toBe(239_000);
  });

  it('qidiruv matni (BE-15): kichik lotin — kirill o‘giriladi, oʻ/o‘/o’ apostroflari tashlanadi, belgilar — bo‘sh joy', async () => {
    const product = await makeProduct({ sku: 'NF-3001', nameUz: 'Qo‘l kremi', nameRu: 'Крем для рук', brand: 'Aroma' });
    expect(product.searchText).toBe('nf 3001 qol kremi krem dlya ruk aroma');
    const renamed = await prisma.product.update({ where: { id: product.id }, data: { nameUz: 'Qoʻl kremi, YANGI' } });
    expect(renamed.searchText).toBe('nf 3001 qol kremi yangi krem dlya ruk aroma');
  });

  it('qidiruv so‘zlari search_text oxiriga qo‘shiladi; faqat ular o‘zgarsa ham qayta hisoblanadi (trigger ustunlari)', async () => {
    const product = await makeProduct({ sku: 'NF-3002', nameUz: 'Silk Touch, 50 ml', searchKeywords: 'Смазка, lubrikant' });
    expect(product.searchText).toBe('nf 3002 silk touch 50 ml smazka lubrikant');
    // Faqat search_keywords ustuni (UPDATE OF … ro'yxatida bo'lmasa — eski matn qolardi)
    await prisma.$executeRaw`UPDATE products SET search_keywords = 'гель, Oʻyinchoq' WHERE id = ${product.id}`;
    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).searchText).toBe('nf 3002 silk touch 50 ml gel oyinchoq');
    const cleared = await prisma.product.update({ where: { id: product.id }, data: { searchKeywords: null } });
    expect(cleared.searchText).toBe('nf 3002 silk touch 50 ml');
  });
});

describe('Buyurtma qoidalari', () => {
  it('buyurtma raqami 1001 dan boshlanadi, rahmat sahifasi tokeni va Meta event_id avtomatik', async () => {
    const order = await prisma.order.create({ data: orderData() });
    expect(order.id).toBeGreaterThanOrEqual(1001);
    expect(order.publicToken).toMatch(/^[0-9a-f-]{36}$/);
    expect(order.metaEventId).toMatch(/^[0-9a-f-]{36}$/);
    expect(order.publicToken).not.toBe(order.metaEventId);
  });

  it.each([
    [{ customerPhone: '901234567' }, /orders_phone_format/],
    [{ subtotal: 100_000, deliveryFee: 30_000, total: 100_000 }, /orders_total_matches/],
    [{ deliveryMethod: 'COURIER' as const, address: null }, /orders_courier_needs_address/],
    [{ customerName: '   ' }, /orders_customer_name_not_blank/],
  ])('%o → rad', async (overrides, error) => {
    await expect(prisma.order.create({ data: orderData(overrides) })).rejects.toThrow(error);
  });

  it('olib ketishda manzilsiz, yetkazish narxi kelishilmagan (null) holda — qabul', async () => {
    const order = await prisma.order.create({
      data: orderData({ deliveryMethod: null, deliveryFee: null, subtotal: 50_000, total: 50_000 }),
    });
    expect(order.total).toBe(50_000);
  });

  it('bir xil idempotency kaliti bilan ikkinchi buyurtma → rad', async () => {
    await prisma.order.create({ data: orderData({ idempotencyKey: 'checkout-abc' }) });
    await expect(prisma.order.create({ data: orderData({ idempotencyKey: 'checkout-abc' }) })).rejects.toMatchObject({
      code: 'P2002',
    });
  });

  it('buyurtma qatori: miqdor > 0 va jami = narx × miqdor', async () => {
    const order = await prisma.order.create({ data: orderData() });
    const item = { orderId: order.id, sku: 'NF-1', productName: 'X', basePrice: 10_000, unitPrice: 10_000 };
    await expect(prisma.orderItem.create({ data: { ...item, quantity: 0, lineTotal: 0 } })).rejects.toThrow(
      /order_items_quantity_positive/,
    );
    await expect(prisma.orderItem.create({ data: { ...item, quantity: 2, lineTotal: 10_000 } })).rejects.toThrow(
      /order_items_line_total_matches/,
    );
  });
});

describe('Aksiya, banner, rasm va jurnal qoidalari', () => {
  const period = { startsAt: fromTashkentTime('2026-12-01T00:00'), endsAt: fromTashkentTime('2026-12-10T23:59') };

  it.each([
    [{ type: 'PERCENT' as const, value: 100 }, /promotions_percent_below_100/],
    [{ type: 'AMOUNT' as const, value: 0 }, /promotions_value_positive/],
    [{ type: 'PERCENT' as const, value: 10, endsAt: period.startsAt }, /promotions_period_valid/],
    [{ type: 'PERCENT' as const, value: 10, rounding: 500 }, /promotions_rounding_allowed/],
  ])('aksiya %o → rad', async (data, error) => {
    await expect(prisma.promotion.create({ data: { nameUz: 'X', scope: 'ALL', ...period, ...data } })).rejects.toThrow(error);
  });

  it('banner havolasi javascript: → rad, https va ichki havola → qabul', async () => {
    const media = await makeMedia();
    const banner = { titleUz: 'Kuzgi aksiya', targetType: 'URL' as const, desktopImageId: media.id };
    await expect(prisma.banner.create({ data: { ...banner, url: 'javascript:alert(1)' } })).rejects.toThrow(/banners_url_safe/);
    await expect(prisma.banner.create({ data: { ...banner, url: 'https://nafis.uz/uz/promotions' } })).resolves.toBeTruthy();
    await expect(prisma.banner.create({ data: { ...banner, url: '/uz/promotions' } })).resolves.toBeTruthy();
  });

  it('mahsulotda 10 tagacha rasm: 11-o‘rin va takroriy o‘rin → rad', async () => {
    const product = await makeProduct();
    const media = await makeMedia();
    await prisma.productImage.create({ data: { productId: product.id, mediaId: media.id, position: 9 } });
    await expect(prisma.productImage.create({ data: { productId: product.id, mediaId: media.id, position: 10 } })).rejects.toThrow(
      /product_images_position_range/,
    );
    await expect(prisma.productImage.create({ data: { productId: product.id, mediaId: media.id, position: 9 } })).rejects.toMatchObject({
      code: 'P2002',
    });
  });

  it('harakatlar jurnali: yoziladi, lekin o‘zgartirib ham, o‘chirib ham bo‘lmaydi', async () => {
    const log = await prisma.auditLog.create({
      data: { actorType: 'SYSTEM', actorName: 'Tizim', action: 'promotion.activate', entityType: 'promotion', entityId: '1' },
    });
    await expect(prisma.auditLog.update({ where: { id: log.id }, data: { actorName: 'Boshqa' } })).rejects.toThrow(
      /o'zgartirib yoki o'chirib bo'lmaydi/,
    );
    await expect(prisma.auditLog.delete({ where: { id: log.id } })).rejects.toThrow(/o'zgartirib yoki o'chirib bo'lmaydi/);
  });

  it('admin login kichik harfda, unikal', async () => {
    const admin = { passwordHash: 'x', fullName: 'Test', role: 'MANAGER' as const };
    await prisma.adminUser.create({ data: { ...admin, login: 'menejer2' } });
    await expect(prisma.adminUser.create({ data: { ...admin, login: 'Menejer3' } })).rejects.toThrow(/admin_users_login_format/);
    await expect(prisma.adminUser.create({ data: { ...admin, login: 'menejer2' } })).rejects.toMatchObject({ code: 'P2002' });
  });
});
