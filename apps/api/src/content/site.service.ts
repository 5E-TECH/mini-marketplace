import { Injectable } from '@nestjs/common';
import { type Locale, localized } from '../common/locale.js';
import { SettingsService } from '../settings/settings.service.js';
import { BannersService } from './banners.service.js';
import { HomeBlocksService } from './home-blocks.js';
import { PagesService, SYSTEM_PAGES } from './pages.service.js';

type Json = Record<string, unknown>;
type Localized = { uz?: string | null; ru?: string | null } | null | undefined;

const text = (value: Localized, locale: Locale) => (value?.uz ? localized(value.uz, value.ru, locale) : null);
const str = (value: unknown) => (typeof value === 'string' && value ? value : null);
const num = (value: unknown) => (typeof value === 'number' ? value : null);

/**
 * Sayt uchun ochiq ma'lumot: sarlavha/footer (kontaktlar, e'lon satri, footer sahifalari, tillar),
 * bosh sahifa (bloklar tartibi va bannerlar), statik sahifalar. Javoblar 60 soniya keshlanadi —
 * admin o'zgarishi saytda 1 daqiqa ichida ko'rinadi.
 */
@Injectable()
export class SiteService {
  constructor(
    private readonly settings: SettingsService,
    private readonly banners: BannersService,
    private readonly blocks: HomeBlocksService,
    private readonly pages: PagesService,
  ) {}

  async config(locale: Locale) {
    const s = await this.settings.rawMany(['shop', 'announcement', 'delivery', 'meta', 'languages', 'seo']);
    const announcement = s.announcement;
    return {
      shop: this.shop(s.shop, locale),
      /** Yuqori e'lon satri (o'chirilgan bo'lsa — null) */
      announcement:
        announcement.enabled && str(announcement.textUz)
          ? { text: localized(announcement.textUz as string, str(announcement.textRu), locale), path: str(announcement.path) }
          : null,
      footerPages: await this.pages.footer(locale),
      languages: { default: 'uz', available: s.languages.ruEnabled === false ? ['uz'] : ['uz', 'ru'] },
      delivery: this.delivery(s.delivery, locale),
      meta: { pixelId: str(s.meta.pixelId), domainVerification: str(s.meta.domainVerification) },
      /** Bosh sahifaning Google sarlavhasi va tavsifi (ru bo'sh — o'zbekchasi); null — saytdagi standart matn */
      seo: {
        title: localized(str(s.seo.seoTitleUz), str(s.seo.seoTitleRu), locale),
        description: localized(str(s.seo.seoDescriptionUz), str(s.seo.seoDescriptionRu), locale),
      },
    };
  }

  /** Bosh sahifa: ko'rinadigan bloklar tartib bilan va hozir faol bannerlar (bo'lmasa — bo'sh ro'yxat) */
  async home(locale: Locale) {
    const [blocks, banners] = await Promise.all([this.blocks.visible(locale), this.banners.visible(locale)]);
    return { blocks, banners };
  }

  /** Statik sahifa; «Yetkazib berish va to'lov» — narxlar jadvali bilan, «Aloqa» — kontaktlar bilan */
  async page(slug: string, locale: Locale) {
    const page = await this.pages.publicPage(slug, locale);
    if (slug === SYSTEM_PAGES.delivery) return { ...page, delivery: this.delivery(await this.settings.raw('delivery'), locale) };
    if (slug === SYSTEM_PAGES.contacts) return { ...page, contacts: this.shop(await this.settings.raw('shop'), locale) };
    return page;
  }

  private shop(shop: Json, locale: Locale) {
    return {
      name: str(shop.name) ?? 'Tarvuz market',
      phone: str(shop.phone),
      telegram: str(shop.telegram),
      instagram: str(shop.instagram),
      facebook: str(shop.facebook),
      youtube: str(shop.youtube),
      tiktok: str(shop.tiktok),
      address: text(shop.address as Localized, locale),
      workingHours: text(shop.workingHours as Localized, locale),
    };
  }

  /** Narxlar so'mda; null — «Menejer bilan kelishiladi» */
  private delivery(delivery: Json, locale: Locale) {
    return {
      tashkentCity: num(delivery.tashkentCity),
      tashkentRegion: num(delivery.tashkentRegion),
      otherRegions: num(delivery.otherRegions),
      freeFrom: num(delivery.freeFrom),
      pickupAddress: text(delivery.pickupAddress as Localized, locale),
    };
  }
}
