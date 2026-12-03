import type { Prisma } from '../generated/prisma/client.js';

/**
 * Saytda ko'rinadigan kategoriya: o'zi ko'rinadi va (bola bo'lsa) otasi ham ko'rinadi.
 * Yashirilgan kategoriyaning mahsulotlari katalog ro'yxatida chiqmaydi,
 * lekin to'g'ridan-to'g'ri havola bilan ochiladi.
 */
export const visibleCategoryWhere: Prisma.CategoryWhereInput = {
  isVisible: true,
  OR: [{ parentId: null }, { parent: { isVisible: true } }],
};
