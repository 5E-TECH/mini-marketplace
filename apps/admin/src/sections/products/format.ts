import { LOW_STOCK_LABEL_AT, type ProductSort, type ProductStatus, type StockFilter } from '@/api/products';

const NBSP = ' ';

/** 189000 → «189 000» (maketdagi kabi, bo'linmas bo'shliq bilan) */
export const formatNumber = (value: number) => String(Math.trunc(value)).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);

/** 189000 → «189 000 soʻm» */
export const formatMoney = (value: number) => `${formatNumber(value)}${NBSP}soʻm`;

export const STATUS_LABEL: Record<ProductStatus, string> = {
  PUBLISHED: 'Nashr etilgan',
  DRAFT: 'Qoralama',
  HIDDEN: 'Yashirilgan',
};

/** Telefondagi chiplar (maket: AdminMobileProducts — qisqaroq) */
export const STATUS_CHIP_LABEL: Record<ProductStatus, string> = {
  PUBLISHED: 'Nashr',
  DRAFT: 'Qoralama',
  HIDDEN: 'Yashirilgan',
};

export const STOCK_FILTER_LABEL: Record<StockFilter, string> = {
  in: 'Bor',
  low: 'Kam qolgan',
  out: 'Tugagan',
};

export const SORT_LABEL: Record<ProductSort, string> = {
  updated: 'Oxirgi oʻzgargan',
  new: 'Yangi qoʻshilgan',
  name: 'Nomi (A–Z)',
  price_asc: 'Avval arzonlari',
  price_desc: 'Avval qimmatlari',
  stock: 'Qoldigʻi kam',
  views: 'Koʻp koʻrilgan',
};

export type StockLevel = 'in' | 'low' | 'out' | 'mto';

/**
 * Qoldiq belgisi — saytdagi bilan bir xil (API availability): 0 → «Tugagan», 1–5 → «Kam qoldi».
 * Qoldiq 0, lekin «Buyurtma asosida» belgilangan — saytda ham «Buyurtma asosida».
 */
export function stockLevel(stock: number, isMadeToOrder: boolean): StockLevel {
  if (stock > LOW_STOCK_LABEL_AT) return 'in';
  if (stock > 0) return 'low';
  return isMadeToOrder ? 'mto' : 'out';
}

export const STOCK_NOTE: Record<StockLevel, string | null> = {
  in: null,
  low: 'Kam qoldi',
  out: 'Tugagan',
  mto: 'Buyurtma asosida',
};

/** Telefondagi qator: «Kam qoldi · 4 dona», «12 dona» */
export function stockText(stock: number, isMadeToOrder: boolean): string {
  const level = stockLevel(stock, isMadeToOrder);
  if (level === 'out' || level === 'mto') return STOCK_NOTE[level] ?? '';
  if (level === 'low') return `Kam qoldi · ${formatNumber(stock)} dona`;
  return `${formatNumber(stock)} dona`;
}

/** «Tez tahrirlash»dagi izoh: saytda nima chiqishi */
export const SITE_STOCK_NOTE: Record<StockLevel, string> = {
  in: 'Saytda «Mavjud» deb chiqadi',
  low: 'Saytda «Kam qoldi» deb chiqadi',
  out: 'Saytda «Tugagan» deb chiqadi',
  mto: 'Saytda «Buyurtma asosida» deb chiqadi',
};

/** «5 ta mahsulot» */
export const productsCount = (count: number) => `${formatNumber(count)} ta mahsulot`;
