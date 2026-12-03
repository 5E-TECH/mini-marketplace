import { lowStockMessage } from './low-stock.js';

describe('«Qoldiq kam» xabari', () => {
  it('bitta mahsulot', () => {
    expect(lowStockMessage([{ name: 'Paxta futbolka', sku: 'NF-1001', stock: 2 }], 3, '#1048 tasdiqlandi')).toBe(
      ['⚠️ Qoldiq kam qoldi', '', '• Paxta futbolka (NF-1001) — 2 dona', '', 'Chegara: 3 tadan kam · #1048 tasdiqlandi'].join('\n'),
    );
  });

  it('bir nechta mahsulot bitta xabarda; 0 — «tugadi»; nomdagi <b> va _ o‘zgarmaydi', () => {
    const text = lowStockMessage(
      [
        { name: 'Kurtka <b>qora</b>_', sku: 'NF-2001', stock: 1 },
        { name: 'Polo', sku: 'NF-1003', stock: 0 },
      ],
      3,
    );
    expect(text.split('\n')[0]).toBe('⚠️ Qoldiq kam qoldi: 2 ta mahsulot');
    expect(text).toContain('• Kurtka <b>qora</b>_ (NF-2001) — 1 dona');
    expect(text).toContain('• Polo (NF-1003) — tugadi');
    expect(text.endsWith('Chegara: 3 tadan kam')).toBe(true);
  });
});
