import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { HealthService } from './health.service.js';

@ApiTags('Tizim')
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get()
  @ApiOperation({ summary: 'Baza, Redis va fayl xotirasi holati' })
  @ApiOkResponse({
    description: 'Hammasi ishlayapti',
    example: { status: 'ok', checks: { database: 'ok', redis: 'ok', storage: 'ok' }, uptimeSeconds: 120, timestamp: '2026-11-28T10:00:00.000Z' },
  })
  @ApiServiceUnavailableResponse({
    description: "Kamida bitta xizmat ishlamayapti — qaysi biri ekani ko'rsatiladi",
    example: { status: 'error', checks: { database: 'error', redis: 'ok', storage: 'ok' }, uptimeSeconds: 120, timestamp: '2026-11-28T10:00:00.000Z' },
  })
  async check(@Res({ passthrough: true }) res: Response) {
    const report = await this.health.check();
    if (report.status !== 'ok') res.status(HttpStatus.SERVICE_UNAVAILABLE);
    return report;
  }

  /** Docker healthcheck uchun: jarayon tirikligini bildiradi, tashqi xizmatlarga tegmaydi. */
  @Get('live')
  @ApiOperation({ summary: 'Jarayon tirikmi (tashqi xizmatlarsiz)' })
  @ApiOkResponse({ example: { status: 'ok' } })
  live() {
    return { status: 'ok' };
  }
}
