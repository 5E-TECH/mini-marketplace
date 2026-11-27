/** Tizim navbati: sinov vazifalari va keyinchalik umumiy fon ishlari. */
export const SYSTEM_QUEUE = 'system';

export const SystemJob = {
  Ping: 'ping',
} as const;

export interface PingJobData {
  message: string;
  /** Sinov uchun: vazifa necha marta ataylab yiqilsin (qayta urinishni tekshirish). */
  failTimes: number;
}

export interface PingJobResult {
  message: string;
  attempt: number;
  processedAt: string;
}
