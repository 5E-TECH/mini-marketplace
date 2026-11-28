import { truncateAllTables } from '../../src/prisma/seed/seed.js';
import { createTestPrisma } from '../support/test-database.js';

/**
 * BE-02 TC3: 5,000 mahsulotda katalog so'rovi (filtr + saralash) 200 ms dan tez va indeks ishlatiladi.
 */
const prisma = createTestPrisma();
const PRODUCT_COUNT = 5_000;
const LIMIT_MS = 200;

interface PlanNode {
  'Node Type': string;
  'Index Name'?: string;
  Plans?: PlanNode[];
}
interface Explain {
  Plan: PlanNode;
  'Execution Time': number;
}

function indexesUsed(node: PlanNode, found = new Set<string>()): Set<string> {
  if (node['Index Name']) found.add(node['Index Name']);
  for (const child of node.Plans ?? []) indexesUsed(child, found);
  return found;
}

async function explain(sql: string, ...params: unknown[]): Promise<Explain> {
  const [row] = await prisma.$queryRawUnsafe<{ 'QUERY PLAN': Explain[] | string }[]>(
    `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`,
    ...params,
  );
  const plan = row['QUERY PLAN'];
  const result = (typeof plan === 'string' ? (JSON.parse(plan) as Explain[]) : plan)[0];
  // CI logida dalil sifatida qoladi
  console.info(`[TC3] ${[...indexesUsed(result.Plan)].join(', ') || 'indekssiz'} — ${result['Execution Time'].toFixed(2)} ms`);
  return result;
}

async function timed<T>(run: () => Promise<T>): Promise<{ result: T; ms: number }> {
  const started = performance.now();
  const result = await run();
  return { result, ms: performance.now() - started };
}

let clothesIds: number[] = [];

beforeAll(async () => {
  await truncateAllTables(prisma);

  // 5 ota × 4 bola = 20 ta ichki kategoriya
  const childIds: number[] = [];
  for (let p = 0; p < 5; p++) {
    const parent = await prisma.category.create({ data: { slug: `ota-${p}`, nameUz: `Ota ${p}` } });
    for (let c = 0; c < 4; c++) {
      const child = await prisma.category.create({ data: { slug: `bola-${p}-${c}`, nameUz: `Bola ${p}.${c}`, parentId: parent.id } });
      childIds.push(child.id);
    }
  }
  clothesIds = childIds.slice(0, 4);

  const description = {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Sifatli mahsulot, kundalik foydalanish uchun. '.repeat(12) }] }],
  };
  const rows = Array.from({ length: PRODUCT_COUNT }, (_, i) => {
    const price = 20_000 + ((i * 7_919) % 400) * 5_000; // 20 000 — 2 015 000 so'm
    return {
      sku: `PERF-${i}`,
      slug: `perf-${i}`,
      // Har 250-chisi «krossovka» — qidiruvda kam uchraydigan so'z (20 ta)
      nameUz: i % 250 === 0 ? `Oq krossovka ${i}` : `Mahsulot ${i}`,
      nameRu: i % 250 === 0 ? `Белые кроссовки ${i}` : `Товар ${i}`,
      descriptionUz: description,
      categoryId: childIds[i % childIds.length],
      status: i % 25 === 0 ? ('HIDDEN' as const) : ('PUBLISHED' as const),
      price,
      salePrice: i % 4 === 0 ? Math.round((price * 0.8) / 1_000) * 1_000 : null,
      stock: i % 10 === 0 ? 0 : i % 50,
      isMadeToOrder: i % 30 === 0,
      viewCount: (i * 31) % 1_000,
      orderCount: (i * 17) % 200,
      publishedAt: new Date(Date.UTC(2026, 0, 1) + i * 3_600_000),
    };
  });
  for (let start = 0; start < rows.length; start += 1_000) {
    await prisma.product.createMany({ data: rows.slice(start, start + 1_000) });
  }
  // Productionda autovacuum qiladi: statistika yangilanadi, GIN indeksining kutish ro'yxati indeksga o'tadi
  await prisma.$executeRawUnsafe('VACUUM ANALYZE products');
}, 120_000);

afterAll(async () => {
  await prisma.$disconnect();
});

describe('TC3: 5,000 mahsulotda katalog so‘rovi', () => {
  it('5,000 mahsulot yuklangan', async () => {
    expect(await prisma.product.count()).toBe(PRODUCT_COUNT);
  });

  it('kategoriya + narx 100 000–200 000 + mavjud, arzon → qimmat: indeks bilan, 200 ms dan tez', async () => {
    const plan = await explain(
      `SELECT id, slug, name_uz, price, sale_price, effective_price FROM products
       WHERE status = 'PUBLISHED' AND category_id = ANY($1::int[])
         AND effective_price BETWEEN $2 AND $3 AND (stock > 0 OR is_made_to_order)
       ORDER BY effective_price ASC, id ASC LIMIT 24`,
      clothesIds,
      100_000,
      200_000,
    );
    expect(indexesUsed(plan.Plan)).toContain('products_status_category_id_effective_price_idx');
    expect(plan['Execution Time']).toBeLessThan(LIMIT_MS);
  });

  it('«yangi» saralash: indeks bilan, 200 ms dan tez', async () => {
    const plan = await explain(
      `SELECT id, slug, name_uz, effective_price FROM products
       WHERE status = 'PUBLISHED' ORDER BY published_at DESC LIMIT 24`,
    );
    expect(indexesUsed(plan.Plan)).toContain('products_status_published_at_idx');
    expect(plan['Execution Time']).toBeLessThan(LIMIT_MS);
  });

  it('«ommabop» saralash: indeks bilan, 200 ms dan tez', async () => {
    const plan = await explain(
      `SELECT id, slug, name_uz, effective_price FROM products
       WHERE status = 'PUBLISHED' ORDER BY order_count DESC, view_count DESC LIMIT 24`,
    );
    expect(indexesUsed(plan.Plan)).toContain('products_status_order_count_view_count_idx');
    expect(plan['Execution Time']).toBeLessThan(LIMIT_MS);
  });

  it('nom bo‘yicha qisman qidiruv («krossov»): trigram indeks bilan', async () => {
    const plan = await explain(`SELECT id FROM products WHERE search_text LIKE $1`, '%krossov%');
    expect(indexesUsed(plan.Plan)).toContain('products_search_text_trgm_idx');
    const found = await prisma.product.count({ where: { searchText: { contains: 'krossov' } } });
    expect(found).toBe(PRODUCT_COUNT / 250);
    expect(plan['Execution Time']).toBeLessThan(LIMIT_MS);
  });

  it('Prisma orqali to‘liq katalog so‘rovi (jami soni bilan) 200 ms dan tez', async () => {
    const where = {
      status: 'PUBLISHED' as const,
      categoryId: { in: clothesIds },
      effectivePrice: { gte: 100_000, lte: 200_000 },
      OR: [{ stock: { gt: 0 } }, { isMadeToOrder: true }],
    };
    const query = () =>
      Promise.all([
        prisma.product.findMany({
          where,
          orderBy: [{ effectivePrice: 'asc' }, { id: 'asc' }],
          take: 24,
          select: { id: true, slug: true, nameUz: true, nameRu: true, price: true, salePrice: true, effectivePrice: true, stock: true },
        }),
        prisma.product.count({ where }),
      ]);

    await query(); // ulanishni isitish
    const { result, ms } = await timed(query);
    const [items, total] = result;
    expect(items.length).toBe(24);
    expect(total).toBeGreaterThan(24);
    expect(items.every((item) => item.effectivePrice >= 100_000 && item.effectivePrice <= 200_000)).toBe(true);
    const prices = items.map((item) => item.effectivePrice);
    expect(prices).toEqual(prices.toSorted((a, b) => a - b));
    console.info(`[TC3] Prisma: 24 ta mahsulot + jami ${total} — ${ms.toFixed(2)} ms`);
    expect(ms).toBeLessThan(LIMIT_MS);
  });
});
