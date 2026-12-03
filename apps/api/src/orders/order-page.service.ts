import { Injectable } from '@nestjs/common';
import { type Locale, localized } from '../common/locale.js';
import { PageStatus } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CatalogService } from '../products/catalog.service.js';

/** Huquqiy sahifalar — buyurtma sahifasi pastida (seed'dagi sluglar) */
const LEGAL_PAGES = { offer: 'ommaviy-oferta', privacy: 'maxfiylik-siyosati', delivery: 'yetkazib-berish-va-tolov' } as const;

interface Localized {
  uz?: string;
  ru?: string;
}
interface ShopSettings {
  phone?: string;
  telegram?: string;
  instagram?: string;
  address?: Localized;
  workingHours?: Localized;
}
interface OrderPageSettings {
  benefits?: { titleUz: string; textUz: string; titleRu?: string; textRu?: string }[];
  faq?: { questionUz: string; answerUz: string; questionRu?: string; answerRu?: string }[];
}

/**
 * Reklama uchun buyurtma sahifasi (`/uz/order/<slug>`): bitta so'rovda hamma narsa —
 * mahsulot, narx va taymer, mavjudlik, tavsif, to'lov shartlari, afzalliklar, savol-javob, aloqa, huquqiy havolalar.
 * Mahsulot tugasa yoki sotuvdan olinsa — 404 emas: holat va boshqa mahsulotlar.
 */
@Injectable()
export class OrderPageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
  ) {}

  async get(slug: string, locale: Locale) {
    const lookup = await this.catalog.orderPage(slug, locale);
    if ('movedTo' in lookup) return lookup;

    const common = await this.common(locale);
    if ('unavailable' in lookup) {
      return {
        status: 'UNAVAILABLE' as const,
        statusLabel: locale === 'ru' ? 'Нет в продаже' : "Sotuvda yo'q",
        product: lookup.unavailable,
        suggestions: await this.catalog.suggestions(lookup.productId, lookup.categoryId, locale),
        ...common,
        seo: this.seo(lookup.unavailable.slug, lookup.unavailable.name, null, locale),
      };
    }

    const available = lookup.product.availability.canOrder;
    return {
      status: available ? ('AVAILABLE' as const) : ('SOLD_OUT' as const),
      statusLabel: available ? null : locale === 'ru' ? 'Закончился' : 'Tugadi',
      product: lookup.product,
      suggestions: available ? [] : await this.catalog.suggestions(lookup.productId, lookup.categoryId, locale),
      ...common,
      seo: this.seo(lookup.product.slug, lookup.product.seo.title, lookup.product.seo.description, locale),
    };
  }

  private async common(locale: Locale) {
    const [settings, pages] = await Promise.all([
      this.prisma.setting.findMany({ where: { key: { in: ['shop', 'orderPage'] } } }),
      this.prisma.page.findMany({ where: { slug: { in: Object.values(LEGAL_PAGES) }, status: PageStatus.PUBLISHED }, select: { slug: true } }),
    ]);
    const value = (key: string) => settings.find((setting) => setting.key === key)?.value ?? {};
    const shop = value('shop') as ShopSettings;
    const orderPage = value('orderPage') as OrderPageSettings;
    const published = new Set(pages.map((page) => page.slug));
    const text = (field?: Localized) => (field ? localized(field.uz ?? '', field.ru, locale) || null : null);

    return {
      benefits: (orderPage.benefits ?? []).map((item) => ({ title: localized(item.titleUz, item.titleRu, locale), text: localized(item.textUz, item.textRu, locale) })),
      faq: (orderPage.faq ?? []).map((item) => ({ question: localized(item.questionUz, item.questionRu, locale), answer: localized(item.answerUz, item.answerRu, locale) })),
      contacts: {
        phone: shop.phone ?? null,
        telegram: shop.telegram ?? null,
        instagram: shop.instagram ?? null,
        address: text(shop.address),
        workingHours: text(shop.workingHours),
      },
      /** Statik sahifa sluglari (nashr etilmagan bo'lsa — null) */
      legalPages: Object.fromEntries(Object.entries(LEGAL_PAGES).map(([key, slug]) => [key, published.has(slug) ? slug : null])),
    };
  }

  /** OG — shu sahifaning o'z manzili, kanonik — mahsulot sahifasi (TZ 4.1) */
  private seo(slug: string, title: string, description: string | null, locale: Locale) {
    return { title, description, path: `/${locale}/order/${slug}`, canonicalPath: `/${locale}/product/${slug}` };
  }
}
