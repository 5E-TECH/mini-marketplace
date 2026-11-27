import type { Job } from 'bullmq';
import { SystemProcessor } from './system.processor.js';
import { PingJobData, SystemJob } from './queue.constants.js';

const job = (attemptsMade: number, data: PingJobData, name: string = SystemJob.Ping) =>
  ({ name, attemptsMade, data, opts: { attempts: 3 } }) as unknown as Job<PingJobData>;

describe('SystemProcessor', () => {
  const processor = new SystemProcessor();

  it('ping vazifasini bajaradi', async () => {
    const result = await processor.process(job(0, { message: 'salom', failTimes: 0 }));
    expect(result).toMatchObject({ message: 'salom', attempt: 1 });
  });

  it('failTimes marta yiqiladi, keyingi urinishda bajariladi (TC5)', async () => {
    const data = { message: 'salom', failTimes: 2 };
    await expect(processor.process(job(0, data))).rejects.toThrow('1-urinish');
    await expect(processor.process(job(1, data))).rejects.toThrow('2-urinish');
    await expect(processor.process(job(2, data))).resolves.toMatchObject({ attempt: 3 });
  });

  it("noma'lum vazifani rad etadi", async () => {
    await expect(processor.process(job(0, { message: 'x', failTimes: 0 }, 'boshqa'))).rejects.toThrow("Noma'lum vazifa");
  });
});
