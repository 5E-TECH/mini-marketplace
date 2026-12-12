import { Injectable } from '@nestjs/common';
import type { Locale } from '../common/locale.js';
import { localized } from '../common/locale.js';
import { searchKey } from '../common/search.js';
import { visibleCategoryWhere } from '../categories/category-visibility.js';
import { addDays, tashkentDay } from '../analytics/period.js';
import { ProductStatus } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** So'nggi 30 kun */
const WINDOW_DAYS = 30;
/** Taklif uchun ko'rib chiqiladigan eng ko'p qidirilganlar */
const POOL = 200;

interface PopularRow {
  query: string;
  label: string;
  searches: bigint;
}

/**
 * Mashhur so'rovlar (BE-15): so'nggi 30 kundagi saytdagi qidiruvlar soni bo'yicha, til bo'yicha alohida.
 * Natija bermagan so'rov (oxirgi qidiruvda 0 ta mahsulot) ro'yxatga chiqmaydi — tasodifiy yoki yomon so'z saytda ko'rinmaydi.
 * Statistika hali yo'q bo'lsa — saytda mahsuloti bor ko'rinadigan asosiy kategoriyalar nomi bilan to'ldiriladi (bo'sh qolmaydi;
 * qidiruv kategoriya nomini ham topadi, shuning uchun bu so'rovlar ham natija beradi).
 */
@Injectable()
export class PopularQueriesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Eng ko'p qidirilganlar (`limit` tagacha) */
  async top(locale: Locale, limit = 8, now = new Date()): Promise<string[]> {
    const labels = (await this.pool(locale, now)).slice(0, limit).map((row) => row.label);
    if (labels.length >= limit) return labels;
    // Yangi sayt: qidiruvlar hali kam — asosiy kategoriyalar (qidiruv kategoriya nomini ham topadi).
    // Saytda mahsuloti yo'q kategoriya taklif qilinmaydi — u ham natijasiz so'rov bo'lardi
    const published = { status: ProductStatus.PUBLISHED };
    const categories = await this.prisma.category.findMany({
      where: {
        ...visibleCategoryWhere,
        parentId: null,
        AND: [{ OR: [{ products: { some: published } }, { children: { some: { isVisible: true, products: { some: published } } } }] }],
      },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
      select: { nameUz: true, nameRu: true },
    });
    const seen = new Set(labels.map(searchKey));
    for (const category of categories) {
      if (labels.length >= limit) break;
      const label = localized(category.nameUz, category.nameRu, locale).toLowerCase();
      if (!seen.has(searchKey(label))) {
        seen.add(searchKey(label));
        labels.push(label);
      }
    }
    return labels;
  }

  /** Yozilayotgan so'zlarga mos mashhur so'rovlar: har bir so'z so'rovdagi biror so'zning boshi */
  async matching(tokens: string[], locale: Locale, limit = 5, now = new Date()): Promise<string[]> {
    if (!tokens.length) return [];
    return (await this.pool(locale, now))
      .filter((row) => {
        const words = row.query.split(' ');
        return tokens.every((token) => words.some((word) => word.startsWith(token)));
      })
      .slice(0, limit)
      .map((row) => row.label);
  }

  /** Bitta qidiruvni yozish (kun bo'yicha yig'indi). `results` — server hisoblagan natijalar soni */
  async record(locale: Locale, query: string, results: number, now = new Date()) {
    const key = searchKey(query).slice(0, 100);
    // Ko'rsatish uchun: boshqaruv belgilari va <>"` olib tashlanadi, bo'sh joylar yig'iladi
    // eslint-disable-next-line no-control-regex -- boshqaruv belgilari
    const label = query.replace(/[\u0000-\u001f\u007f<>"`]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 100);
    await this.prisma.$executeRaw`
      INSERT INTO search_query_stats (day, locale, query, label, searches, results)
      VALUES (${tashkentDay(now)}::date, ${locale}::locale, ${key}, ${label || key}, 1, ${results})
      ON CONFLICT (day, locale, query) DO UPDATE
        SET searches = search_query_stats.searches + 1, label = EXCLUDED.label, results = EXCLUDED.results`;
  }

  private async pool(locale: Locale, now: Date): Promise<PopularRow[]> {
    const from = addDays(tashkentDay(now), -(WINDOW_DAYS - 1));
    return this.prisma.$queryRaw<PopularRow[]>`
      SELECT query, (array_agg(label ORDER BY day DESC))[1] AS label, sum(searches)::bigint AS searches
      FROM search_query_stats
      WHERE locale = ${locale}::locale AND day >= ${from}::date
      GROUP BY query
      HAVING (array_agg(results ORDER BY day DESC))[1] > 0
      ORDER BY sum(searches) DESC, query ASC
      LIMIT ${POOL}`;
  }
}
