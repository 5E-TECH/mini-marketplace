import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { type LandingRef, parseLanding, targetKey } from './landing-target.js';

/** Sahifa yo'li → natijalar kaliti (`order:12`…). Eski slug (301) ham tanib olinadi. */
@Injectable()
export class LandingResolver {
  constructor(private readonly prisma: PrismaService) {}

  /** Bir nechta yo'lni bittada (buyurtmalar ro'yxati uchun). Tanilmagan — '' */
  async resolve(paths: (string | null | undefined)[]): Promise<Map<string, string>> {
    const refs = new Map<string, LandingRef | null>();
    for (const path of paths) if (path && !refs.has(path)) refs.set(path, parseLanding(path));

    const productSlugs = new Set<string>();
    const categorySlugs = new Set<string>();
    for (const ref of refs.values()) {
      if (ref?.kind === 'order' || ref?.kind === 'product') productSlugs.add(ref.slug);
      if (ref?.kind === 'category') categorySlugs.add(ref.slug);
    }
    const [products, categories] = await Promise.all([this.productIds([...productSlugs]), this.categoryIds([...categorySlugs])]);

    const out = new Map<string, string>();
    for (const [path, ref] of refs) {
      let key = '';
      if (ref?.kind === 'order' || ref?.kind === 'product') {
        const id = products.get(ref.slug);
        if (id) key = targetKey[ref.kind](id);
      } else if (ref?.kind === 'category') {
        const id = categories.get(ref.slug);
        if (id) key = targetKey.category(id);
      } else if (ref?.kind === 'promotion') {
        key = targetKey.promotion(ref.id);
      } else if (ref?.kind === 'home') {
        key = targetKey.home();
      }
      out.set(path, key);
    }
    return out;
  }

  async resolveOne(path: string | null | undefined): Promise<string> {
    return path ? ((await this.resolve([path])).get(path) ?? '') : '';
  }

  private async productIds(slugs: string[]): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    if (!slugs.length) return map;
    for (const row of await this.prisma.product.findMany({ where: { slug: { in: slugs } }, select: { id: true, slug: true } })) map.set(row.slug, row.id);
    const missing = slugs.filter((slug) => !map.has(slug));
    if (missing.length) {
      for (const row of await this.prisma.productSlugRedirect.findMany({ where: { slug: { in: missing } }, select: { slug: true, productId: true } })) {
        map.set(row.slug, row.productId);
      }
    }
    return map;
  }

  private async categoryIds(slugs: string[]): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    if (!slugs.length) return map;
    for (const row of await this.prisma.category.findMany({ where: { slug: { in: slugs } }, select: { id: true, slug: true } })) map.set(row.slug, row.id);
    const missing = slugs.filter((slug) => !map.has(slug));
    if (missing.length) {
      for (const row of await this.prisma.categorySlugRedirect.findMany({ where: { slug: { in: missing } }, select: { slug: true, categoryId: true } })) {
        map.set(row.slug, row.categoryId);
      }
    }
    return map;
  }
}
