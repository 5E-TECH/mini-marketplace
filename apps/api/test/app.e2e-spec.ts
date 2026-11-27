/**
 * Haqiqiy PostgreSQL, Redis va MinIO bilan e2e testlar.
 * Oldin: repo ildizida `docker compose up -d postgres redis minio`, apps/api da `.env` (.env.example dan).
 * Ishga tushirish: npm run test:e2e
 */
import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';

describe('API (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    try {
      process.loadEnvFile();
    } catch {
      // muhitdan olinadi
    }
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/app.setup.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: ['error'] });
    configureApp(app as NestExpressApplication);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('GET /health → 200, baza/Redis/xotira ok (TC2)', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body).toMatchObject({ status: 'ok', checks: { database: 'ok', redis: 'ok', storage: 'ok' } });
  });

  it("mavjud bo'lmagan yo'l → 404 umumiy formatda (TC4)", async () => {
    const res = await request(app.getHttpServer()).get('/yoq-sahifa').expect(404);
    expect(res.body).toMatchObject({ statusCode: 404, code: 'NOT_FOUND', path: '/yoq-sahifa' });
    expect(res.body.requestId).toBe(res.headers['x-request-id']);
  });

  it("noto'g'ri body → 400 maydon nomi bilan (TC4)", async () => {
    const res = await request(app.getHttpServer())
      .post('/system/test-jobs')
      .send({ message: '', failTimes: 9, extra: true })
      .expect(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(res.body.fields.map((f: { field: string }) => f.field).sort()).toEqual(['extra', 'failTimes', 'message']);
  });

  it("noto'g'ri JSON → 400", async () => {
    const res = await request(app.getHttpServer())
      .post('/system/test-jobs')
      .set('content-type', 'application/json')
      .send('{"message":')
      .expect(400);
    expect(res.body).toMatchObject({ code: 'BAD_REQUEST', message: "So'rov tanasi to'g'ri JSON emas" });
  });

  it('BullMQ vazifasi yiqilsa qayta urinadi va bajariladi (TC5)', async () => {
    const created = await request(app.getHttpServer())
      .post('/system/test-jobs')
      .send({ message: 'salom', failTimes: 2 })
      .expect(201);

    let job: { state: string; attemptsMade: number; result: { attempt: number } | null } | undefined;
    for (let i = 0; i < 40; i++) {
      job = (await request(app.getHttpServer()).get(`/system/test-jobs/${created.body.id}`).expect(200)).body;
      if (job?.state === 'completed' || job?.state === 'failed') break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    expect(job).toMatchObject({ state: 'completed', attemptsMade: 3, result: { attempt: 3 } });
  });

  it('Swagger ochiladi', async () => {
    const res = await request(app.getHttpServer()).get('/docs-json').expect(200);
    expect(Object.keys(res.body.paths)).toContain('/health');
  });
});
