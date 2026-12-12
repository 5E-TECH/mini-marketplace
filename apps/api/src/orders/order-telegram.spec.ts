import { newOrderMessage, utmLabel } from './order-telegram.js';

const order = {
  id: 1048,
  createdAt: new Date('2026-12-03T09:15:00Z'),
  source: 'ORDER_PAGE' as const,
  customerName: 'Aziz <b>Karimov</b>_',
  customerPhone: '+998901234567',
  deliveryMethod: 'COURIER' as const,
  address: 'Toshkent, Chilonzor 9',
  comment: 'Kechqurun qo‘ng‘iroq qiling',
  subtotal: 468_000,
  deliveryFee: 0,
  total: 468_000,
  utmSource: 'instagram',
  utmCampaign: 'kuzgi_aksiya',
  items: [
    { productName: 'Paxta futbolka', sku: 'NF-1001', quantity: 2, lineTotal: 302_000 },
    { productName: 'Polo futbolka', sku: 'NF-1003', quantity: 1, lineTotal: 166_000 },
  ],
};

describe('Telegram xabari', () => {
  it('raqam, manba, mijoz, telefon, mahsulotlar, summa va yetkazish', () => {
    expect(newOrderMessage(order)).toBe(
      [
        '🛍 Yangi buyurtma #1048',
        'Manba: Buyurtma sahifasi · instagram / kuzgi_aksiya',
        'Vaqt: 03.12.2026 14:15',
        '',
        'Mijoz: Aziz <b>Karimov</b>_',
        'Telefon: +998901234567',
        'Yetkazish: Kuryer — Toshkent, Chilonzor 9',
        '',
        '• Paxta futbolka (NF-1001) × 2 — 302 000 soʻm',
        '• Polo futbolka (NF-1003) × 1 — 166 000 soʻm',
        '',
        'Mahsulotlar: 468 000 soʻm',
        'Yetkazish: bepul',
        'Jami: 468 000 soʻm',
        '',
        'Izoh: Kechqurun qo‘ng‘iroq qiling',
      ].join('\n'),
    );
  });

  it('UTMsiz — «To‘g‘ridan-to‘g‘ri»; yetkazish kelishilmagan', () => {
    expect(utmLabel({ utmSource: null, utmCampaign: null })).toBe("To'g'ridan-to'g'ri");
    expect(newOrderMessage({ ...order, deliveryMethod: null, deliveryFee: null, utmSource: null })).toContain('Yetkazish: kelishiladi');
  });
});
