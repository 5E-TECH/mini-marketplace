import { hashPassword } from '../../common/password.js';
import { searchTokens } from '../../common/search.js';
import { slugify } from '../../common/slug.js';
import { fromTashkentTime, toTashkentInput } from '../../common/time.js';
import { salePriceFor } from '../../promotions/discount.js';
import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import {
  AdminRole,
  AuditActorType,
  DeliveryMethod,
  DiscountType,
  OrderSource,
  OrderStatus,
  PageStatus,
  ProductStatus,
  PromotionScope,
  PromotionStatus,
} from '../../generated/prisma/enums.js';
import {
  ADDRESSES,
  CATEGORY_TREE,
  CUSTOMERS,
  doc,
  EDITOR_TEMPLATES,
  HOME_BLOCKS,
  PAGES,
  PRODUCT_BASES,
  SETTINGS,
  UTM_SETS,
} from './data.js';

export interface SeedOptions {
  /** Barcha jadvallarni tozalab, qaytadan to'ldirish */
  reset?: boolean;
  adminPassword: string;
  managerPassword: string;
  /** Aksiya va buyurtma sanalari shu vaqtga nisbatan qo'yiladi */
  now?: Date;
}

export interface SeedCounts {
  categories: number;
  products: number;
  promotions: number;
  orders: number;
  admins: number;
  pages: number;
  settings: number;
  adLinks: number;
}

export type SeedResult = { skipped: true } | { skipped: false; counts: SeedCounts };

export const SEED_LOGINS = { admin: 'admin', manager: 'menejer' } as const;

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const FREE_DELIVERY_FROM = 500_000;

/** Barcha jadvallarni tozalaydi (migratsiyalar jadvalidan tashqari). Faqat seed va testlar uchun. */
export async function truncateAllTables(prisma: PrismaClient): Promise<void> {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  if (tables.length === 0) return;
  const list = tables.map(({ tablename }) => `"${tablename.replaceAll('"', '""')}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
  await prisma.$executeRawUnsafe(`ALTER SEQUENCE "orders_id_seq" RESTART WITH 1001`);
}

/**
 * Sinov ma'lumotlari: kategoriyalar, 50 mahsulot, aksiyalar, buyurtmalar, 2 rol (admin va menejer),
 * sozlamalar, statik sahifalar, bosh sahifa bloklari va muharrir shablonlari.
 *
 * Baza bo'sh bo'lmasa hech narsa qilmaydi (`reset: true` bilan — tozalab qayta to'ldiradi).
 * Tasodifiy qiymatlar doimiy urug'dan: har safar bir xil ma'lumot chiqadi.
 */
export async function seed(prisma: PrismaClient, options: SeedOptions): Promise<SeedResult> {
  if (options.reset) {
    await truncateAllTables(prisma);
  } else {
    const [{ rows }] = await prisma.$queryRaw<{ rows: number }[]>`
      SELECT ((SELECT count(*) FROM products) + (SELECT count(*) FROM categories) + (SELECT count(*) FROM admin_users))::int AS rows`;
    if (rows > 0) return { skipped: true };
  }

  const [adminHash, managerHash] = await Promise.all([
    hashPassword(options.adminPassword),
    hashPassword(options.managerPassword),
  ]);
  const now = options.now ?? new Date();

  const counts = await prisma.$transaction((tx) => fill(tx, { now, adminHash, managerHash }), {
    maxWait: 10_000,
    timeout: 60_000,
  });
  return { skipped: false, counts };
}

interface FillContext {
  now: Date;
  adminHash: string;
  managerHash: string;
}

interface SeededProduct {
  id: number;
  sku: string;
  slug: string;
  nameUz: string;
  price: number;
  salePrice: number | null;
  promotionId: number | null;
  status: ProductStatus;
  stock: number;
  isMadeToOrder: boolean;
  categorySlug: string;
}

async function fill(tx: Prisma.TransactionClient, { now, adminHash, managerHash }: FillContext): Promise<SeedCounts> {
  const rand = mulberry32(20_261_201);
  const int = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
  const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);
  const dayStart = (offsetDays: number) => fromTashkentTime(`${toTashkentInput(at(offsetDays * DAY_MS)).slice(0, 10)}T00:00`);
  const dayEnd = (offsetDays: number) => fromTashkentTime(`${toTashkentInput(at(offsetDays * DAY_MS)).slice(0, 10)}T23:59`);

  // ── Adminlar: ikki rol ──
  const admin = await tx.adminUser.create({
    data: { login: SEED_LOGINS.admin, passwordHash: adminHash, fullName: 'Administrator', role: AdminRole.ADMIN },
  });
  await tx.adminUser.create({
    data: { login: SEED_LOGINS.manager, passwordHash: managerHash, fullName: 'Menejer', role: AdminRole.MANAGER },
  });

  // ── Sozlamalar ──
  for (const [key, value] of Object.entries(SETTINGS)) {
    await tx.setting.upsert({
      where: { key },
      create: { key, value: value as Prisma.InputJsonValue },
      update: { value: value as Prisma.InputJsonValue },
    });
  }

  // ── Kategoriyalar (2 daraja) ──
  const categoryIds = new Map<string, number>();
  for (const [position, parent] of CATEGORY_TREE.entries()) {
    const created = await tx.category.create({
      data: { slug: parent.slug, nameUz: parent.uz, nameRu: parent.ru, position },
    });
    categoryIds.set(parent.slug, created.id);
    for (const [childPosition, child] of (parent.children ?? []).entries()) {
      const createdChild = await tx.category.create({
        data: {
          slug: child.slug,
          nameUz: child.uz,
          nameRu: child.ru,
          position: childPosition,
          parentId: created.id,
          // Eski havola namunasi: /category/kurtkalar → /category/ustki-kiyim
          slugRedirects: child.slug === 'ustki-kiyim' ? { create: { slug: 'kurtkalar' } } : undefined,
        },
      });
      categoryIds.set(child.slug, createdChild.id);
    }
  }

  // ── Mahsulotlar: 25 asos × 2 variant = 50 ──
  const products: SeededProduct[] = [];
  let index = 0;
  for (const base of PRODUCT_BASES) {
    for (const variant of base.variants) {
      const i = index++;
      const nameUz = `${base.uz}, ${variant[0]}`;
      // Oxirgi ikkitasida ruscha nom yo'q — rus saytida o'zbekcha nom chiqishini ko'rish uchun
      const nameRu = i >= 48 ? null : `${base.ru}, ${variant[1]}`;
      const status =
        i === 44 || i === 45 ? ProductStatus.DRAFT : i === 46 || i === 47 ? ProductStatus.HIDDEN : ProductStatus.PUBLISHED;
      const isMadeToOrder = i % 13 === 7;
      const stock = isMadeToOrder || i % 9 === 4 ? 0 : i % 6 === 1 ? int(1, 3) : int(5, 40);
      const costRatio = base.category === 'ustki-kiyim' ? 0.85 : 0.55;
      const variantName = base.variantName ?? ['Rang', 'Цвет'];
      const attributes = [...base.attributes, [variantName[0], variantName[1], variant[0], variant[1]]];

      const created = await tx.product.create({
        data: {
          sku: `NF-${1001 + i}`,
          slug: slugify(nameUz),
          status,
          categoryId: categoryIds.get(base.category),
          nameUz,
          nameRu,
          shortDescriptionUz: `${base.brand} · ${base.attributes[0][2]}`,
          shortDescriptionRu: nameRu ? `${base.brand} · ${base.attributes[0][3]}` : null,
          descriptionUz: doc(
            `${nameUz} — kundalik foydalanish uchun qulay va sifatli tanlov.`,
            'Toshkent boʻylab 1 kunda yetkazamiz. Mahsulotni koʻrib, yoqsa toʻlaysiz.',
          ),
          descriptionRu: nameRu
            ? doc(`${nameRu} — удобный и качественный выбор на каждый день.`, 'Доставка по Ташкенту за 1 день. Оплата после осмотра.')
            : undefined,
          // Birinchi mahsulotda alohida to'lov va yetkazish matni (qolganlarida umumiy matn)
          deliveryTermsUz: i === 0 ? doc('Bu mahsulot uchun Toshkent boʻylab yetkazish bepul.') : undefined,
          deliveryTermsRu: i === 0 ? doc('Для этого товара доставка по Ташкенту бесплатная.') : undefined,
          brand: base.brand,
          videoUrl: i === 0 ? 'https://www.youtube.com/watch?v=aqz-KE-bpKQ' : null,
          price: base.price,
          costPrice: Math.round((base.price * costRatio) / 1000) * 1000,
          stock,
          isMadeToOrder,
          isNew: status === ProductStatus.PUBLISHED && i % 5 === 0,
          isHit: i % 7 === 3,
          viewCount: int(0, 600),
          publishedAt: status === ProductStatus.DRAFT ? null : at(-((i % 30) + 1) * DAY_MS),
          attributes: {
            create: attributes.map(([attrNameUz, attrNameRu, valueUz, valueRu], position) => ({
              position,
              nameUz: attrNameUz,
              nameRu: attrNameRu,
              valueUz,
              valueRu,
            })),
          },
          // Eski havola namunasi: nom o'zgargandan keyin eski slug yangisiga olib boradi
          slugRedirects: i === 0 ? { create: { slug: 'paxta-futbolka-oq' } } : undefined,
        },
      });
      products.push({
        id: created.id,
        sku: created.sku,
        slug: created.slug,
        nameUz,
        price: created.price,
        salePrice: null,
        promotionId: null,
        status,
        stock,
        isMadeToOrder,
        categorySlug: base.category,
      });
    }
  }

  // ── Aksiyalar: faol, rejalashtirilgan (2), tugagan, o'chirilgan ──
  const inCategory = (...slugs: string[]) => products.filter((product) => slugs.includes(product.categorySlug));
  const clothes = CATEGORY_TREE.find((category) => category.slug === 'kiyim')?.children?.map((child) => child.slug) ?? [];

  const autumn = await tx.promotion.create({
    data: {
      nameUz: 'Kuzgi aksiya',
      nameRu: 'Осенняя акция',
      type: DiscountType.PERCENT,
      value: 20,
      rounding: 1000,
      scope: PromotionScope.CATEGORIES,
      status: PromotionStatus.ACTIVE,
      startsAt: dayStart(-10),
      endsAt: dayEnd(20),
      categories: { create: [{ categoryId: categoryIds.get('kiyim')! }] },
    },
  });
  // Faol aksiya narxini mahsulotlarga yozamiz (keyinchalik buni aksiyalar vazifasi qiladi — BE-08)
  for (const product of inCategory(...clothes)) {
    product.salePrice = salePriceFor(product.price, autumn);
    product.promotionId = autumn.id;
    await tx.product.update({
      where: { id: product.id },
      data: { salePrice: product.salePrice, activePromotionId: autumn.id, saleEndsAt: autumn.endsAt },
    });
  }

  await tx.promotion.create({
    data: {
      nameUz: 'Krossovka haftaligi',
      nameRu: 'Неделя кроссовок',
      type: DiscountType.AMOUNT,
      value: 50_000,
      rounding: 1000,
      scope: PromotionScope.PRODUCTS,
      status: PromotionStatus.SCHEDULED,
      startsAt: dayStart(3),
      endsAt: dayEnd(10),
      products: { create: inCategory('krossovkalar').slice(0, 3).map((product) => ({ productId: product.id })) },
    },
  });

  const newYear = now.getUTCMonth() === 11 && now.getUTCDate() >= 20 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
  await tx.promotion.create({
    data: {
      nameUz: 'Yangi yil',
      nameRu: 'Новый год',
      type: DiscountType.PERCENT,
      value: 15,
      rounding: 1000,
      scope: PromotionScope.ALL,
      status: PromotionStatus.SCHEDULED,
      startsAt: fromTashkentTime(`${newYear}-12-20T00:00`),
      endsAt: fromTashkentTime(`${newYear}-12-31T23:59`),
      showTimer: true,
    },
  });

  const lastSummer = now.getUTCMonth() >= 8 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  await tx.promotion.create({
    data: {
      nameUz: 'Yozgi chegirma',
      nameRu: 'Летняя скидка',
      type: DiscountType.PERCENT,
      value: 30,
      rounding: 10_000,
      scope: PromotionScope.PRODUCTS,
      status: PromotionStatus.ENDED,
      startsAt: fromTashkentTime(`${lastSummer}-08-01T00:00`),
      endsAt: fromTashkentTime(`${lastSummer}-08-31T23:59`),
      products: { create: inCategory('sumkalar', 'kozoynaklar').map((product) => ({ productId: product.id })) },
    },
  });

  await tx.promotion.create({
    data: {
      nameUz: 'Soatlarga maxsus narx',
      nameRu: 'Спеццена на часы',
      type: DiscountType.FIXED_PRICE,
      value: 749_000,
      rounding: 1,
      scope: PromotionScope.PRODUCTS,
      status: PromotionStatus.DISABLED,
      startsAt: dayStart(-5),
      endsAt: dayEnd(5),
      disabledAt: at(-2 * DAY_MS),
      products: {
        create: inCategory('soatlar')
          .filter((product) => product.nameUz.startsWith('Klassik soat'))
          .map((product) => ({ productId: product.id })),
      },
    },
  });

  // ── Buyurtmalar: 20 ta, oxirgi ~2 hafta ──
  const orderable = products.filter(
    (product) => product.status === ProductStatus.PUBLISHED && (product.stock > 0 || product.isMadeToOrder),
  );
  const statuses: OrderStatus[] = [
    'NEW', 'NEW', 'CONFIRMED', 'NEW', 'SHIPPED', 'CONFIRMED', 'DELIVERED', 'NEW', 'DELIVERED', 'CANCELLED',
    'SHIPPED', 'DELIVERED', 'CONFIRMED', 'DELIVERED', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'DELIVERED', 'CONFIRMED', 'DELIVERED',
  ];
  const sources: OrderSource[] = [OrderSource.CART, OrderSource.ORDER_PAGE, OrderSource.ONE_CLICK, OrderSource.CART];
  const orderCounts = new Map<number, number>();
  /** Reklama bilan kelgan buyurtmalar — ulardan reklama havolalari yasaladi (BE-14) */
  const adLanding: { kind: 'order' | 'product'; product: SeededProduct; utm: NonNullable<(typeof UTM_SETS)[number]> }[] = [];

  for (const [i, status] of statuses.entries()) {
    const createdAt = at(-(i * 16 + int(0, 5)) * HOUR_MS - int(1, 50) * 60_000);
    const source = sources[i % sources.length];
    const customer = CUSTOMERS[i % CUSTOMERS.length];
    const utm = source === OrderSource.ORDER_PAGE ? UTM_SETS[Math.floor(i / 4) % 2 === 0 ? 0 : 4] : UTM_SETS[i % UTM_SETS.length];

    const picked = pickDistinct(orderable, source === OrderSource.CART ? int(1, 3) : 1, rand);
    const items = picked.map((product) => {
      const quantity = source === OrderSource.ONE_CLICK ? 1 : int(1, 2);
      const unitPrice = product.salePrice ?? product.price;
      orderCounts.set(product.id, (orderCounts.get(product.id) ?? 0) + 1);
      return {
        productId: product.id,
        promotionId: product.promotionId,
        sku: product.sku,
        productName: product.nameUz,
        basePrice: product.price,
        unitPrice,
        quantity,
        lineTotal: unitPrice * quantity,
      };
    });
    const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);

    const deliveryMethod =
      source === OrderSource.CART ? (i % 8 === 0 ? DeliveryMethod.PICKUP : DeliveryMethod.COURIER) : null;
    const address =
      deliveryMethod === DeliveryMethod.COURIER || (source === OrderSource.ORDER_PAGE && i % 3 === 0)
        ? ADDRESSES[i % ADDRESSES.length]
        : null;
    const deliveryFee = deliveryFeeFor(deliveryMethod, address, subtotal);
    const reached = (offsetMs: number) => new Date(Math.min(createdAt.getTime() + offsetMs, now.getTime()));
    const isAfter = (...list: OrderStatus[]) => list.includes(status);
    const landingSlug = picked[0].slug;
    if (utm) adLanding.push({ kind: source === OrderSource.ORDER_PAGE ? 'order' : 'product', product: picked[0], utm });

    await tx.order.create({
      data: {
        status,
        source,
        locale: customer.locale,
        customerName: customer.name,
        customerPhone: `+99890${String(int(1_000_000, 9_999_999))}`,
        deliveryMethod,
        address,
        comment: i % 5 === 2 ? 'Iltimos, kechqurun qoʻngʻiroq qiling' : null,
        subtotal,
        deliveryFee,
        total: subtotal + (deliveryFee ?? 0),
        utmSource: utm?.source,
        utmMedium: utm?.medium,
        utmCampaign: utm?.campaign,
        utmContent: utm?.content,
        fbclid: utm?.fbclid,
        landingPath:
          source === OrderSource.ORDER_PAGE
            ? `/${customer.locale}/order/${landingSlug}`
            : utm
              ? `/${customer.locale}/product/${landingSlug}`
              : null,
        idempotencyKey: `seed-order-${i + 1}`,
        thankYouViewedAt: reached(3_000),
        telegramSentAt: reached(5_000),
        confirmedAt: isAfter('CONFIRMED', 'SHIPPED', 'DELIVERED') ? reached(40 * 60_000) : null,
        shippedAt: isAfter('SHIPPED', 'DELIVERED') ? reached(DAY_MS) : null,
        deliveredAt: isAfter('DELIVERED') ? reached(2 * DAY_MS) : null,
        cancelledAt: isAfter('CANCELLED') ? reached(2 * HOUR_MS) : null,
        createdAt,
        items: { create: items },
      },
    });
  }
  for (const [productId, orderCount] of orderCounts) {
    await tx.product.update({ where: { id: productId }, data: { orderCount } });
  }

  // ── Statistika (BE-14): 30 kunlik ko'rishlar, reklama havolalari va ular bilan kirishlar ──
  const tashkentDayAt = (offsetDays: number) => new Date(`${toTashkentInput(at(offsetDays * DAY_MS)).slice(0, 10)}T00:00:00Z`);
  const viewRows: Prisma.ProductViewStatCreateManyInput[] = [];
  for (let offset = 0; offset < 30; offset++) {
    for (const product of products) {
      if (product.status !== ProductStatus.PUBLISHED) continue;
      const views = int(0, 2);
      if (views) viewRows.push({ productId: product.id, day: tashkentDayAt(-offset), views });
    }
  }
  await tx.productViewStat.createMany({ data: viewRows });

  const adLinks = new Map<string, (typeof adLanding)[number]>();
  for (const landing of adLanding) {
    const key = `${landing.kind}:${landing.product.id}|${landing.utm.source}|${landing.utm.campaign}`;
    if (!adLinks.has(key) && adLinks.size < 3) adLinks.set(key, landing);
  }
  for (const landing of adLinks.values()) {
    const targetKey = `${landing.kind}:${landing.product.id}`;
    await tx.adLink.create({
      data: {
        targetType: landing.kind === 'order' ? 'ORDER_PAGE' : 'PRODUCT_PAGE',
        productId: landing.product.id,
        targetKey,
        targetName: landing.product.nameUz,
        utmSource: landing.utm.source,
        utmMedium: landing.utm.medium,
        utmCampaign: landing.utm.campaign,
        utmContent: landing.utm.medium === 'paid_social' ? '{{ad.name}}' : '',
        createdAt: at(-20 * DAY_MS),
      },
    });
    await tx.visitStat.createMany({
      data: Array.from({ length: 14 }, (_, offset) => ({
        day: tashkentDayAt(-offset),
        utmSource: landing.utm.source,
        utmMedium: landing.utm.medium,
        utmCampaign: landing.utm.campaign,
        target: targetKey,
        visits: int(8, 60),
      })),
    });
  }

  // ── Qidiruv (BE-15): 30 kunlik mashhur so'rovlar; natijalar soni — bazadagi mahsulotlardan ──
  const searches: { locale: 'uz' | 'ru'; label: string; perDay: [number, number] }[] = [
    { locale: 'uz', label: 'futbolka', perDay: [3, 9] },
    { locale: 'uz', label: 'krossovka', perDay: [2, 7] },
    { locale: 'uz', label: 'sumka', perDay: [1, 5] },
    { locale: 'uz', label: 'kurtka', perDay: [1, 4] },
    { locale: 'uz', label: 'sviter', perDay: [0, 3] },
    { locale: 'uz', label: 'koʻylak', perDay: [0, 3] },
    { locale: 'ru', label: 'футболка', perDay: [1, 4] },
    { locale: 'ru', label: 'кроссовки', perDay: [1, 3] },
    { locale: 'ru', label: 'сумка', perDay: [0, 2] },
  ];
  for (const search of searches) {
    const tokens = searchTokens(search.label);
    const results = await tx.product.count({ where: { status: ProductStatus.PUBLISHED, AND: tokens.map((token) => ({ searchText: { contains: token } })) } });
    const rows: Prisma.SearchQueryStatCreateManyInput[] = [];
    for (let offset = 0; offset < 30; offset++) {
      const count = int(search.perDay[0], search.perDay[1]);
      if (count) rows.push({ day: tashkentDayAt(-offset), locale: search.locale, query: tokens.join(' '), label: search.label, searches: count, results });
    }
    await tx.searchQueryStat.createMany({ data: rows });
  }

  // ── Kontent: sahifalar, bosh sahifa bloklari, shablonlar ──
  for (const [position, page] of PAGES.entries()) {
    await tx.page.create({
      data: {
        slug: page.slug,
        titleUz: page.uz,
        titleRu: page.ru,
        contentUz: page.contentUz,
        contentRu: page.contentRu ?? undefined,
        status: PageStatus.PUBLISHED,
        position,
        publishedAt: at(-30 * DAY_MS),
      },
    });
  }
  for (const [position, block] of HOME_BLOCKS.entries()) {
    await tx.homeBlock.create({ data: { type: block.type, position, titleUz: block.uz, titleRu: block.ru } });
  }
  for (const template of EDITOR_TEMPLATES) {
    await tx.editorTemplate.create({ data: template });
  }

  const counts: SeedCounts = {
    categories: categoryIds.size,
    products: products.length,
    promotions: 5,
    orders: statuses.length,
    admins: 2,
    pages: PAGES.length,
    settings: Object.keys(SETTINGS).length,
    adLinks: adLinks.size,
  };

  await tx.auditLog.create({
    data: {
      actorType: AuditActorType.SYSTEM,
      actorName: 'Tizim',
      action: 'system.seed',
      entityType: 'system',
      changes: { ...counts, createdAdminId: admin.id },
    },
  });

  return counts;
}

function deliveryFeeFor(method: DeliveryMethod | null, address: string | null, subtotal: number): number | null {
  if (method === null) return null; // menejer bilan kelishiladi
  if (method === DeliveryMethod.PICKUP) return 0;
  if (subtotal >= FREE_DELIVERY_FROM) return 0;
  if (address?.startsWith('Toshkent viloyati')) return 45_000;
  if (address?.startsWith('Toshkent')) return 30_000;
  return null; // boshqa viloyatlar — narx kelishiladi
}

function pickDistinct<T>(list: T[], count: number, rand: () => number): T[] {
  const pool = [...list];
  const picked: T[] = [];
  while (picked.length < count && pool.length > 0) {
    picked.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  }
  return picked;
}

/** Urug'li tasodifiy sonlar: seed har safar bir xil ma'lumot beradi. */
function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}
