export interface LowStockItem {
  name: string;
  sku: string;
  stock: number;
}

/** «Qoldiq 3 tadan kam» sozlamasi bo'lmasa */
export const DEFAULT_LOW_STOCK_THRESHOLD = 3;

/**
 * Guruhga «qoldiq kam» xabari: bir vaqtda kamaygan hamma mahsulot bitta xabarda.
 * Oddiy matn — nomdagi `<b>` yoki `_` belgilari xabarni buzmaydi.
 */
export function lowStockMessage(items: LowStockItem[], threshold: number, reason?: string): string {
  return [
    items.length === 1 ? '⚠️ Qoldiq kam qoldi' : `⚠️ Qoldiq kam qoldi: ${items.length} ta mahsulot`,
    '',
    ...items.map((item) => `• ${item.name} (${item.sku}) — ${item.stock <= 0 ? 'tugadi' : `${item.stock} dona`}`),
    '',
    `Chegara: ${threshold} tadan kam${reason ? ` · ${reason}` : ''}`,
  ].join('\n');
}
