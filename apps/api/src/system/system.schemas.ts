import { z } from 'zod';

export const createTestJobSchema = z.strictObject({
  message: z.string().trim().min(1).max(200),
  failTimes: z.number().int().min(0).max(2).default(0),
});
export type CreateTestJob = z.infer<typeof createTestJobSchema>;

export const jobIdSchema = z.string().regex(/^[0-9]+$/);
