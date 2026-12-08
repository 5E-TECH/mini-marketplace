import type { Banner, BannerImage, BannerInput, BannerTargetType } from '@/api/banners';
import { BRAND_COLOR, parseColor } from './color';

/** Banner formasi qiymatlari (matnlar xom holda — saqlashda kesiladi, bo'sh satr → null) */
export interface BannerFormValues {
  isActive: boolean;
  titleUz: string;
  titleRu: string;
  buttonTextUz: string;
  buttonTextRu: string;
  targetType: BannerTargetType;
  promotionId: number | null;
  categoryId: number | null;
  productId: number | null;
  url: string;
  desktopImage: BannerImage | null;
  mobileImage: BannerImage | null;
  /** Xom matn (foydalanuvchi yozayotgan bo'lishi mumkin); saqlashda '#RRGGBB' */
  backgroundColor: string;
  /** Toshkent vaqti; `null` — darhol / muddatsiz */
  startsAt: string | null;
  endsAt: string | null;
}

export const TARGET_TYPES: { value: BannerTargetType; label: string }[] = [
  { value: 'PROMOTION', label: 'Aksiya' },
  { value: 'CATEGORY', label: 'Kategoriya' },
  { value: 'PRODUCT', label: 'Mahsulot' },
  { value: 'URL', label: 'Boshqa havola' },
];

export const TARGET_LABEL: Record<BannerTargetType, string> = {
  PROMOTION: 'Aksiya',
  CATEGORY: 'Kategoriya',
  PRODUCT: 'Mahsulot',
  URL: 'Havola',
};

export function emptyBannerValues(promotionId: number | null = null): BannerFormValues {
  return {
    isActive: true,
    titleUz: '',
    titleRu: '',
    buttonTextUz: '',
    buttonTextRu: '',
    targetType: 'PROMOTION',
    promotionId,
    categoryId: null,
    productId: null,
    url: '',
    desktopImage: null,
    mobileImage: null,
    backgroundColor: BRAND_COLOR,
    startsAt: null,
    endsAt: null,
  };
}

export function bannerToValues(banner: Banner): BannerFormValues {
  return {
    isActive: banner.isActive,
    titleUz: banner.titleUz,
    titleRu: banner.titleRu ?? '',
    buttonTextUz: banner.buttonTextUz ?? '',
    buttonTextRu: banner.buttonTextRu ?? '',
    targetType: banner.targetType,
    promotionId: banner.promotionId,
    categoryId: banner.categoryId,
    productId: banner.productId,
    url: banner.url ?? '',
    desktopImage: banner.desktopImage,
    mobileImage: banner.mobileImage,
    backgroundColor: banner.backgroundColor ?? '',
    startsAt: banner.startsAtLocal,
    endsAt: banner.endsAtLocal,
  };
}

const text = (value: string | null | undefined) => {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
};

/** Forma → API tanasi. Faqat tanlangan turdagi manzil yuboriladi (qolgani null — API ham shunday saqlaydi) */
export function valuesToInput(values: BannerFormValues): BannerInput {
  const type = values.targetType;
  return {
    titleUz: values.titleUz.trim(),
    titleRu: text(values.titleRu),
    buttonTextUz: text(values.buttonTextUz),
    buttonTextRu: text(values.buttonTextRu),
    targetType: type,
    promotionId: type === 'PROMOTION' ? values.promotionId : null,
    categoryId: type === 'CATEGORY' ? values.categoryId : null,
    productId: type === 'PRODUCT' ? values.productId : null,
    url: type === 'URL' ? text(values.url) : null,
    desktopImageId: values.desktopImage?.mediaId ?? 0,
    mobileImageId: values.mobileImage?.mediaId ?? null,
    backgroundColor: parseColor(values.backgroundColor),
    isActive: values.isActive,
    startsAt: values.startsAt || null,
    endsAt: values.endsAt || null,
  };
}

/**
 * PATCH uchun faqat o'zgargan maydonlar: boshqa admin shu paytda boshqa maydonni o'zgartirgan bo'lsa, u o'chib
 * ketmaydi; muddat o'zgarmasa API uning aniq soniyalarini saqlaydi. Manzil turi o'zgarsa — turi va manzili birga.
 */
export function changedFields(next: BannerInput, before: BannerInput): Partial<BannerInput> {
  const patch: Partial<BannerInput> = {};
  for (const key of Object.keys(next) as (keyof BannerInput)[]) {
    if (next[key] !== before[key]) (patch as Record<string, unknown>)[key] = next[key];
  }
  if (
    'targetType' in patch ||
    'promotionId' in patch ||
    'categoryId' in patch ||
    'productId' in patch ||
    'url' in patch
  ) {
    patch.targetType = next.targetType;
    const field = { PROMOTION: 'promotionId', CATEGORY: 'categoryId', PRODUCT: 'productId', URL: 'url' } as const;
    const key = field[next.targetType];
    (patch as Record<string, unknown>)[key] = next[key];
  }
  return patch;
}

/** Forma o'zgarganmi (saqlanadigan ko'rinishda solishtiriladi: bo'sh joy va katta-kichik harf farqi emas) */
export function sameBannerInput(a: BannerInput, b: BannerInput): boolean {
  return (Object.keys(a) as (keyof BannerInput)[]).every((key) => a[key] === b[key]);
}

/** API xato maydoni → forma maydoni */
export function formFieldOf(apiField: string): keyof BannerFormValues | null {
  if (apiField === 'desktopImageId') return 'desktopImage';
  if (apiField === 'mobileImageId') return 'mobileImage';
  const known: (keyof BannerFormValues)[] = [
    'isActive',
    'titleUz',
    'titleRu',
    'buttonTextUz',
    'buttonTextRu',
    'targetType',
    'promotionId',
    'categoryId',
    'productId',
    'url',
    'backgroundColor',
    'startsAt',
    'endsAt',
  ];
  return known.find((field) => field === apiField) ?? null;
}
