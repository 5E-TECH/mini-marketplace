import { Controller, Get, HttpStatus, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiCookieAuth, ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { z } from 'zod';
import { Roles } from '../auth/decorators.js';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { AdminRole } from '../generated/prisma/enums.js';
import { DashboardService } from './dashboard.service.js';
import { PERIODS, type PeriodKey } from './period.js';

const PATH = '/admin/dashboard';

export const dashboardQuerySchema = z.strictObject({
  period: z.enum(Object.keys(PERIODS) as [PeriodKey, ...PeriodKey[]], { error: 'Davr: today, 7d yoki 30d' }).default('7d'),
});
export type DashboardQuery = z.infer<typeof dashboardQuerySchema>;

const example = {
  period: { key: '7d', days: 7, from: '2026-12-01', to: '2026-12-07', previousFrom: '2026-11-24', previousTo: '2026-11-30', timeZone: 'Asia/Tashkent' },
  today: { orders: 14, yesterday: 17 },
  orders: { count: 85, cancelled: 2, previous: 79 },
  revenue: { amount: 8_420_000, previous: 7_950_000 },
  awaiting: { count: 3 },
  views: { count: 2310, previous: 2104 },
  conversion: { rate: 3.7, previous: 3.8 },
  chart: {
    unit: 'day',
    items: [
      { key: '2026-12-01', label: 'Se', date: '2026-12-01', isToday: false, orders: 8, revenue: 790_000 },
      { key: '2026-12-07', label: 'Du', date: '2026-12-07', isToday: true, orders: 14, revenue: 1_380_000 },
    ],
    peak: { key: '2026-12-06', label: 'Ya', orders: 17 },
  },
  sources: {
    items: [
      { key: 'instagram|kuzgi_aksiya', source: 'instagram', campaign: 'kuzgi_aksiya', label: 'instagram / kuzgi_aksiya', orders: 41, revenue: 4_080_000, share: 48.2, utmSourceFilter: 'instagram' },
      { key: 'direct', source: null, campaign: null, label: "To'g'ridan-to'g'ri", orders: 12, revenue: 1_160_000, share: 14.1, utmSourceFilter: 'direct' },
    ],
    total: { orders: 85, revenue: 8_420_000 },
  },
  topProducts: [{ id: 12, name: 'Paxta futbolka, oversize', slug: 'paxta-futbolka-oversize', status: 'PUBLISHED', thumbnailUrl: 'http://localhost:9100/nafis-media/media/2026/12/…/w400.webp', views: 640, orders: 24 }],
  latestOrders: [{ id: 1048, number: 1048, createdAt: '2026-12-07T07:04:00.000Z', customerName: 'Dilnoza Rahimova', total: 468_000, status: 'NEW', statusLabel: 'Yangi', sourceLabel: 'Buyurtma sahifasi', utm: 'instagram / kuzgi_aksiya' }],
  generatedAt: '2026-12-07T07:10:00.000Z',
};

/** Dashboard: Administrator va Menejer (Menejer buyurtmalar bilan ishlaydi — «Javob kutayotgan» unga kerak) */
@ApiTags('Admin · Dashboard')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ example: errorExample(HttpStatus.UNAUTHORIZED, PATH, undefined, ErrorCode.Unauthorized, 'Avval tizimga kiring') })
@ApiForbiddenResponse({ description: 'Begona saytdan so‘rov (CSRF)' })
@Roles(AdminRole.ADMIN, AdminRole.MANAGER)
@Controller('admin/dashboard')
export class AdminDashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  @ApiOperation({
    summary: 'Dashboard raqamlari',
    description:
      "`period`: today | 7d | 30d (Toshkent kunlari, bugun ham ichida). Buyurtmalar soni — davrdagi hamma buyurtmalar (ro'yxatning `from/to` filtri bilan bir xil, " +
      "bekor qilinganlar ham; `orders.cancelled` — ulardan nechtasi). Tushum — bekor qilinmaganlar yig'indisi (ro'yxatdagi `revenue` bilan bir xil). " +
      "Konversiya — buyurtmalar / mahsulot ko'rishlari, %. Ko'rish yo'q — null. Manbalar yig'indisi = davr jami. " +
      "`awaiting` — «Yangi» holatdagi hamma buyurtmalar (`/admin/orders?status=NEW`). Grafik: today — soatlar, 7d/30d — kunlar.",
  })
  @ApiOkResponse({ example })
  @ApiBadRequestResponse({ example: errorExample(HttpStatus.BAD_REQUEST, PATH, [{ field: 'period', message: 'Davr: today, 7d yoki 30d' }], ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan") })
  summary(@Query({ schema: dashboardQuerySchema }) query: DashboardQuery) {
    return this.dashboard.summary(query.period);
  }
}
