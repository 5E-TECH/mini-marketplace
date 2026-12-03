import { allowedTransitions, canTransition } from './order-status.js';

describe('buyurtma holatlari', () => {
  it('TC5: Yangi → Tasdiqlandi → Yuborildi → Yetkazildi', () => {
    expect(canTransition('NEW', 'CONFIRMED')).toBe(true);
    expect(canTransition('CONFIRMED', 'SHIPPED')).toBe(true);
    expect(canTransition('SHIPPED', 'DELIVERED')).toBe(true);
  });

  it('TC5: Yetkazildi → Yangi va boshqa orqaga yoki sakrab o‘tishlar → rad', () => {
    expect(canTransition('DELIVERED', 'NEW')).toBe(false);
    expect(canTransition('NEW', 'SHIPPED')).toBe(false);
    expect(canTransition('CONFIRMED', 'NEW')).toBe(false);
    expect(canTransition('CANCELLED', 'NEW')).toBe(false);
    expect(allowedTransitions('DELIVERED')).toEqual([]);
  });

  it('tugamagan buyurtmani bekor qilish mumkin', () => {
    for (const from of ['NEW', 'CONFIRMED', 'SHIPPED'] as const) expect(canTransition(from, 'CANCELLED')).toBe(true);
  });
});
