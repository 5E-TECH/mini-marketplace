import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuthAdmin } from '../auth/auth.types.js';
import { CurrentAdmin } from '../auth/decorators.js';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { adminIdSchema, createAdminSchema, setAdminPasswordSchema, updateAdminSchema } from './admins.schemas.js';
import type { CreateAdminBody, SetAdminPasswordBody, UpdateAdminBody } from './admins.schemas.js';
import { AdminErrorCode, AdminsService } from './admins.service.js';

const adminExample = {
  id: 2,
  login: 'menejer',
  fullName: 'Menejer',
  role: 'MANAGER',
  isActive: true,
  telegramChatId: '123456789',
  telegramConnected: true,
  lastLoginAt: '2026-11-28T09:12:00.000Z',
  createdAt: '2026-11-20T10:00:00.000Z',
};
const forbidden = errorExample(HttpStatus.FORBIDDEN, '/admin/admins', undefined, ErrorCode.Forbidden, "Bu bo'lim uchun ruxsat yo'q");
const unauthorized = errorExample(HttpStatus.UNAUTHORIZED, '/admin/admins', undefined, ErrorCode.Unauthorized, 'Avval tizimga kiring');
const lastAdmin = errorExample(
  HttpStatus.CONFLICT,
  '/admin/admins/1',
  undefined,
  AdminErrorCode.LastAdmin,
  "Oxirgi Administratorni o'chirib, bloklab yoki rolini o'zgartirib bo'lmaydi. Avval boshqa Administrator qo'shing",
);
const notFound = errorExample(HttpStatus.NOT_FOUND, '/admin/admins/99', undefined, ErrorCode.NotFound, 'Admin topilmadi');

/** Sozlamalar › Adminlar. `@Roles` yo'q — faqat Administrator (Menejerga 403). */
@ApiTags('Admin · Adminlar')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ example: unauthorized })
@ApiForbiddenResponse({ description: 'Menejer', example: forbidden })
@Controller('admin/admins')
export class AdminsController {
  constructor(private readonly admins: AdminsService) {}

  @Get()
  @ApiOperation({ summary: "Adminlar ro'yxati" })
  @ApiOkResponse({ example: [adminExample] })
  list() {
    return this.admins.list();
  }

  @Post()
  @ApiOperation({ summary: "Admin qo'shish" })
  @ApiCreatedResponse({ example: adminExample })
  @ApiBadRequestResponse({
    example: errorExample(HttpStatus.BAD_REQUEST, '/admin/admins', [{ field: 'password', message: "Kamida 8 belgi bo'lishi kerak" }], ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan"),
  })
  @ApiConflictResponse({
    example: errorExample(HttpStatus.CONFLICT, '/admin/admins', [{ field: 'login', message: 'Bu login band — boshqasini tanlang' }], AdminErrorCode.LoginTaken, 'Bu login band'),
  })
  create(@Body({ schema: createAdminSchema }) body: CreateAdminBody) {
    return this.admins.create(body);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Ism, rol, Telegram yoki bloklash (isActive: false — sessiyalari darhol yopiladi)' })
  @ApiOkResponse({ example: { ...adminExample, isActive: false } })
  @ApiNotFoundResponse({ example: notFound })
  @ApiConflictResponse({ example: lastAdmin })
  update(@Param('id', { schema: adminIdSchema }) id: number, @Body({ schema: updateAdminSchema }) body: UpdateAdminBody) {
    return this.admins.update(id, body);
  }

  @Put(':id/password')
  @ApiOperation({ summary: 'Adminga yangi parol berish (Telegram ulanmagan bo‘lsa). Uning sessiyalari yopiladi' })
  @ApiOkResponse({ example: { closedSessions: 1 } })
  @ApiNotFoundResponse({ example: notFound })
  setPassword(
    @Param('id', { schema: adminIdSchema }) id: number,
    @Body({ schema: setAdminPasswordSchema }) body: SetAdminPasswordBody,
    @CurrentAdmin() current: AuthAdmin,
  ) {
    return this.admins.setPassword(id, body.password, current);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Adminni o'chirish (jurnal yozuvlari saqlanadi)" })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ example: notFound })
  @ApiConflictResponse({ example: lastAdmin })
  async remove(@Param('id', { schema: adminIdSchema }) id: number, @CurrentAdmin() current: AuthAdmin) {
    await this.admins.remove(id, current);
  }
}
