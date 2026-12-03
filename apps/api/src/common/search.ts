/** Qidiruv matni bazadagi `products.search_text` bilan bir xil ko'rinishda (trigger bilan mos) */
export const normalizeSearch = (value: string) => value.toLowerCase().replace(/[ʻʼ‘’`´]/g, "'").trim();

/**
 * LIKE uchun: `%`, `_` va `\` oddiy belgi sifatida qidiriladi.
 * Prisma `contains` ularni o'zi qochirmaydi — aks holda «%» hamma qatorni topadi.
 */
export const escapeLike = (value: string) => value.replace(/[\\%_]/g, (char) => `\\${char}`);
