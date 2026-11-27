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
  @ApiOkResponse({ description: 'Hammasi ishlayapti: `status: "ok"`' })
  @ApiServiceUnavailableResponse({ description: 'Kamida bitta xizmat ishlamayapti: `status: "error"`' })
  async check(@Res({ passthrough: true }) res: Response) {
    const report = await this.health.check();
    if (report.status !== 'ok') res.status(HttpStatus.SERVICE_UNAVAILABLE);
    return report;
  }

  /** Docker healthcheck uchun: jarayon tirikligini bildiradi, tashqi xizmatlarga tegmaydi. */
  @Get('live')
  @ApiOperation({ summary: 'Jarayon tirikmi (tashqi xizmatlarsiz)' })
  live() {
    return { status: 'ok' };
  }
}
