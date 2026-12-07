import type { JobsOptions } from 'bullmq';
import type { BrowserEventName } from './meta-event.js';

export const META_CAPI_QUEUE = 'meta-capi';
export const MetaJob = { Purchase: 'purchase', Browser: 'browser-event' } as const;

/** 1 + 5 marta qayta urinish (TZ: Meta 500 yoki timeout → 5 marta qayta, keyin xato ro'yxatida) */
export const META_ATTEMPTS = 6;

/** Meta 7 kundan eski hodisani qabul qilmaydi — bundan eskisi yuborilmaydi (qayta yuborishda ham) */
export const META_MAX_EVENT_AGE_MS = 7 * 24 * 3600_000 - 3600_000;

/** Conversions API holati (admin ogohlantirishi) — Redis'da */
export const META_CAPI_STATUS_KEY = 'meta:capi:status';

export interface MetaCapiStatus {
  state: 'OK' | 'FAILING';
  kind: 'TOKEN' | 'TEMPORARY' | 'REQUEST' | null;
  message: string | null;
  since: string | null;
  lastSuccessAt: string | null;
}

/** Brauzerdagi `_fbp` / `_fbc` va buyurtma berilgan sahifa — Purchase uchun (shaxsiy ma'lumot emas) */
export interface PurchaseJob {
  orderId: number;
  fbp?: string;
  fbc?: string;
  pageUrl?: string;
}

export interface BrowserJob {
  name: BrowserEventName;
  eventId: string;
  time: number;
  sourceUrl: string;
  ip: string | null;
  userAgent: string | null;
  fbp?: string;
  fbc?: string;
  contentIds?: string[];
  value?: number;
  numItems?: number;
}

export type MetaJobData = PurchaseJob | BrowserJob;

/**
 * Qayta urinish: oraliq `delay` dan boshlab ikki barobar (standart 30 s → 1, 2, 4, 8 daqiqa), jami 5 marta.
 * Yiqilgani 7 kun xato ro'yxatida turadi (admin qayta yuborishi mumkin).
 */
export function metaJobOptions(jobId: string, delay: number): JobsOptions {
  return {
    jobId,
    attempts: META_ATTEMPTS,
    backoff: { type: 'exponential', delay },
    removeOnComplete: { age: 24 * 3600, count: 1_000 },
    removeOnFail: { age: 7 * 24 * 3600 },
  };
}
