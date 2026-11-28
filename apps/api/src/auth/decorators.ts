import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { AdminRole } from '../generated/prisma/enums.js';
import type { AdminRequest, AuthAdmin } from './auth.types.js';

export const IS_PUBLIC = 'auth:public';
export const ROLES = 'auth:roles';

/** /admin ostidagi ochiq yo'l (kirish, parolni tiklash). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/**
 * Qaysi rollarga ochiq. Belgilanmagan /admin yo'llari — faqat Administrator uchun,
 * shuning uchun Menejerga ochiladigan bo'limlar buni aniq yozadi:
 *
 * @example @Roles(AdminRole.ADMIN, AdminRole.MANAGER) // mahsulot, aksiya, buyurtma
 */
export const Roles = (...roles: AdminRole[]) => SetMetadata(ROLES, roles);

/** Kirgan admin (guard biriktiradi). */
export const CurrentAdmin = createParamDecorator((_data: unknown, context: ExecutionContext): AuthAdmin => {
  const admin = context.switchToHttp().getRequest<AdminRequest>().admin;
  if (!admin) throw new Error('CurrentAdmin faqat himoyalangan /admin yo‘llarida ishlaydi');
  return admin;
});
