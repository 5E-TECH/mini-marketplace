import { execFileSync } from 'node:child_process';
import { Redis } from 'ioredis';
import pg from 'pg';
import { toTestDatabaseUrl, toTestRedisUrl } from './support/test-database.js';

/**
 * Test bazasini noldan yaratadi, barcha migratsiyalarni qo'llaydi va test Redis bazasini tozalaydi.
 * Shu bilan har ishga tushishda migratsiyalar bo'sh bazaga xatosiz tushishi ham tekshiriladi.
 */
export default async function setup() {
  const testUrl = toTestDatabaseUrl(process.env.DATABASE_URL);
  const databaseName = new URL(testUrl).pathname.slice(1);

  const maintenanceUrl = new URL(testUrl);
  maintenanceUrl.pathname = '/postgres';
  const client = new pg.Client({ connectionString: maintenanceUrl.toString() });
  await client.connect();
  try {
    await client.query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
    await client.query(`CREATE DATABASE "${databaseName}"`);
  } finally {
    await client.end();
  }

  // Test Redis bazasi (/1) bo'shatiladi: bloklar, kodlar va navbatlar oldingi ishga tushirishdan qolmaydi
  const redis = new Redis(toTestRedisUrl(process.env.REDIS_URL), { lazyConnect: true, maxRetriesPerRequest: 1 });
  await redis.connect();
  await redis.flushdb();
  await redis.quit();

  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: testUrl },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
}
