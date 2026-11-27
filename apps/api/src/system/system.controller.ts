import { InjectQueue } from '@nestjs/bullmq';
import { Body, Controller, Get, HttpStatus, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBadRequestResponse, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Queue } from 'bullmq';
import { AppException, ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import { PingJobData, SYSTEM_QUEUE, SystemJob } from '../queue/queue.constants.js';
import { DevOnlyGuard } from './dev-only.guard.js';
import { createTestJobSchema, jobIdSchema } from './system.schemas.js';
import type { CreateTestJob } from './system.schemas.js';

/** Faqat ishlab chiqish va staging uchun: navbat ishlashini tekshirish. Productionda 404. */
@ApiTags('Tizim')
@UseGuards(DevOnlyGuard)
@Controller('system/test-jobs')
export class SystemController {
  constructor(@InjectQueue(SYSTEM_QUEUE) private readonly queue: Queue<PingJobData>) {}

  @Post()
  @ApiOperation({ summary: "Sinov vazifasini navbatga qo'yish (failTimes — necha marta ataylab yiqilsin)" })
  @ApiCreatedResponse({ example: { id: '1' } })
  @ApiBadRequestResponse({
    description: "Ma'lumot noto'g'ri — har bir maydon alohida",
    example: errorExample(HttpStatus.BAD_REQUEST, '/system/test-jobs', [
      { field: 'message', message: "Juda kichik: kutilgan string >=1 belgi bo'lishi kerak" },
      { field: 'extra', message: "Bunday maydon yo'q" },
    ], ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan"),
  })
  async create(@Body({ schema: createTestJobSchema }) body: CreateTestJob) {
    const job = await this.queue.add(SystemJob.Ping, body, {
      attempts: 3,
      backoff: { type: 'fixed', delay: 300 },
    });
    return { id: job.id };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Sinov vazifasi holati' })
  @ApiOkResponse({
    example: {
      id: '1',
      state: 'completed',
      attemptsMade: 3,
      result: { message: 'salom', attempt: 3, processedAt: '2026-11-28T10:00:00.000Z' },
      lastError: 'Sinov xatosi (2-urinish)',
    },
  })
  @ApiNotFoundResponse({ example: errorExample(HttpStatus.NOT_FOUND, '/system/test-jobs/99', undefined, ErrorCode.NotFound, 'Vazifa topilmadi') })
  async get(@Param('id', { schema: jobIdSchema }) id: string) {
    const job = await this.queue.getJob(id);
    if (!job) throw new AppException(HttpStatus.NOT_FOUND, ErrorCode.NotFound, 'Vazifa topilmadi');
    return {
      id: job.id,
      state: await job.getState(),
      attemptsMade: job.attemptsMade,
      result: job.returnvalue ?? null,
      /** Oxirgi yiqilish sababi (keyin bajarilgan bo'lsa ham saqlanadi). */
      lastError: job.failedReason ?? null,
    };
  }
}
