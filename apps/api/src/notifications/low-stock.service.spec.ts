import { vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { TelegramNotifier } from '../telegram/telegram.queue.js';
import type { TelegramService } from '../telegram/telegram.service.js';
import { LowStockService } from './low-stock.service.js';

type Where = { id: { in: number[] }; lowStockNotifiedAt?: unknown };

function setup(sendImpl: () => Promise<void>) {
  const products = [{ id: 7, nameUz: 'Paxta futbolka', sku: 'NF-1001', stock: 2 }];
  const updateMany = vi.fn((_args: { where: Where; data: { lowStockNotifiedAt: Date | null } }) => Promise.resolve({ count: 1 }));
  const updateManyAndReturn = vi.fn((_args: { where: Where; data: { lowStockNotifiedAt: Date } }) => Promise.resolve(products));
  const prisma = {
    setting: { findUnique: vi.fn(() => Promise.resolve({ key: 'inventory', value: { lowStockThreshold: 3 } })) },
    product: { updateMany, updateManyAndReturn },
  } as unknown as PrismaService;
  const telegram = { settings: () => Promise.resolve({ notifyLowStock: true, chatId: '-100123', tokenSource: 'settings' }) } as unknown as TelegramService;
  const send = vi.fn(sendImpl);
  const notifier = { send } as unknown as TelegramNotifier;
  return { service: new LowStockService(prisma, telegram, notifier), updateMany, updateManyAndReturn, send };
}

describe('LowStockService', () => {
  it('xabar navbatga qo‘yiladi va mahsulot belgilanadi', async () => {
    const { service, updateMany, send } = setup(() => Promise.resolve());
    expect(await service.afterStockChange([7, 7], { notify: true, reason: '#1048 tasdiqlandi' })).toEqual({ notified: [7] });
    expect(send).toHaveBeenCalledTimes(1);
    // Faqat to'ldirilganlarning belgisi tozalanadi (1-chaqiruv), qaytarish yo'q
    expect(updateMany).toHaveBeenCalledTimes(1);
    expect(updateMany.mock.calls[0]![0].data).toEqual({ lowStockNotifiedAt: null });
  });

  it('navbatga qo‘yib bo‘lmasa (Redis uzildi) — belgi qaytariladi: keyingi kamayishda xabar yana yuboriladi', async () => {
    const { service, updateMany, updateManyAndReturn } = setup(() => Promise.reject(new Error('Connection is closed')));
    expect(await service.afterStockChange([7], { notify: true })).toEqual({ notified: [] });
    const markedAt = updateManyAndReturn.mock.calls[0]![0].data.lowStockNotifiedAt;
    expect(updateMany).toHaveBeenCalledTimes(2);
    // Aynan o'zi qo'ygan belgi (boshqa parallel tekshiruvniki emas) tozalanadi
    expect(updateMany.mock.calls[1]![0]).toEqual({ where: { id: { in: [7] }, lowStockNotifiedAt: markedAt }, data: { lowStockNotifiedAt: null } });
  });
});
