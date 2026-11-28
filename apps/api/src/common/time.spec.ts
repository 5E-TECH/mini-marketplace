import { formatTashkent, fromTashkentTime, toTashkentInput } from './time.js';

describe('Toshkent vaqti', () => {
  it('23:59 Toshkent → 18:59 UTC (aksiya tugash vaqti)', () => {
    expect(fromTashkentTime('2026-12-31T23:59').toISOString()).toBe('2026-12-31T18:59:00.000Z');
  });

  it('yarim tun 00:00 Toshkent → oldingi kun 19:00 UTC', () => {
    expect(fromTashkentTime('2027-01-01 00:00').toISOString()).toBe('2026-12-31T19:00:00.000Z');
  });

  it("soniyali ko'rinishni ham qabul qiladi", () => {
    expect(fromTashkentTime('2026-06-15T12:30:45').toISOString()).toBe('2026-06-15T07:30:45.000Z');
  });

  it("yozda ham siljish +5 (yozgi vaqt yo'q)", () => {
    expect(fromTashkentTime('2026-07-01T10:00').toISOString()).toBe('2026-07-01T05:00:00.000Z');
  });

  it("UTC → Toshkent ko'rinishi: sana chegarasidan o'tadi", () => {
    const date = new Date('2026-12-31T19:30:00.000Z');
    expect(formatTashkent(date)).toBe('01.01.2027 00:30');
    expect(formatTashkent(date, { time: false })).toBe('01.01.2027');
    expect(toTashkentInput(date)).toBe('2027-01-01T00:30');
  });

  it('forma qiymati → UTC → forma qiymati: aylanib bir xil qaytadi', () => {
    expect(toTashkentInput(fromTashkentTime('2026-11-30T23:59'))).toBe('2026-11-30T23:59');
  });

  it.each(['2026-02-30T10:00', '2026-13-01T10:00', '2026-12-31T24:00', '31.12.2026 23:59', ''])(
    "noto'g'ri qiymat rad etiladi: %s",
    (value) => {
      expect(() => fromTashkentTime(value)).toThrow(RangeError);
    },
  );
});
