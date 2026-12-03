import { vi } from 'vitest';
import type { Locale } from '../common/locale.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { CatalogService, OrderPageLookup } from '../products/catalog.service.js';
import { OrderPageService } from './order-page.service.js';

const SETTINGS = [
  {
    key: 'shop',
    value: {
      phone: '+998712000000',
      telegram: '@nafis_shop',
      instagram: 'nafis.uz',
      address: { uz: 'Toshkent, Chilonzor', ru: 'Ташкент, Чиланзар' },
      workingHours: { uz: 'Har kuni 9:00–20:00' },
    },
  },
  {
    key: 'orderPage',
    value: {
      benefits: [{ titleUz: 'Tez yetkazish', textUz: '1 kunda', titleRu: 'Быстрая доставка', textRu: '' }],
      faq: [{ questionUz: 'Qachon keladi?', answerUz: '1–3 kunda', questionRu: 'Когда доставят?', answerRu: 'За 1–3 дня' }],
    },
  },
];

const product = (canOrder: boolean) =>
  ({
    slug: 'paxta-futbolka',
    availability: { canOrder },
    seo: { title: 'Paxta futbolka — nafis', description: 'Yumshoq paxta' },
  }) as unknown as Extract<OrderPageLookup, { product: unknown }>['product'];

function setup(lookup: OrderPageLookup, options: { settings?: unknown[]; published?: string[] } = {}) {
  const suggestions = vi.fn((_excludeId: number, _categoryId: number | null, _locale: Locale) => Promise.resolve([{ slug: 'polo' }]));
  const catalog = { orderPage: vi.fn(() => Promise.resolve(lookup)), suggestions } as unknown as CatalogService;
  const published = options.published ?? ['ommaviy-oferta', 'maxfiylik-siyosati', 'yetkazib-berish-va-tolov'];
  const prisma = {
    setting: { findMany: vi.fn(() => Promise.resolve(options.settings ?? SETTINGS)) },
    page: { findMany: vi.fn(() => Promise.resolve(published.map((slug) => ({ slug })))) },
  } as unknown as PrismaService;
  return { service: new OrderPageService(prisma, catalog), suggestions };
}

describe('Buyurtma sahifasi: holat', () => {
  it('sotuvda — AVAILABLE, belgi yo‘q, taklif so‘ralmaydi', async () => {
    const { service, suggestions } = setup({ product: product(true), productId: 5, categoryId: 2 });
    const page = await service.get('paxta-futbolka', 'uz');
    expect(page).toMatchObject({ status: 'AVAILABLE', statusLabel: null, suggestions: [] });
    expect(suggestions).not.toHaveBeenCalled();
  });

  it('TC6: tugagan — SOLD_OUT, «Tugadi» va shu kategoriyadan taklif (o‘zi chiqarib tashlanadi)', async () => {
    const { service, suggestions } = setup({ product: product(false), productId: 5, categoryId: 2 });
    const page = await service.get('paxta-futbolka', 'uz');
    expect(page).toMatchObject({ status: 'SOLD_OUT', statusLabel: 'Tugadi', suggestions: [{ slug: 'polo' }] });
    expect(suggestions).toHaveBeenCalledWith(5, 2, 'uz');
    expect(await service.get('paxta-futbolka', 'ru')).toMatchObject({ statusLabel: 'Закончился' });
  });

  it('C: sotuvdan olingan — UNAVAILABLE, faqat nomi va slug', async () => {
    const { service } = setup({ unavailable: { slug: 'eski-kurtka', name: 'Eski kurtka' }, productId: 9, categoryId: null });
    const page = await service.get('eski-kurtka', 'uz');
    expect(page).toMatchObject({ status: 'UNAVAILABLE', statusLabel: "Sotuvda yo'q", product: { slug: 'eski-kurtka', name: 'Eski kurtka' } });
    expect(Object.keys((page as { product: object }).product).sort()).toEqual(['name', 'slug']);
    expect(page).toMatchObject({ seo: { title: 'Eski kurtka', description: null } });
    expect(await service.get('eski-kurtka', 'ru')).toMatchObject({ statusLabel: 'Нет в продаже' });
  });

  it('eski slug — yo‘naltirish o‘zgarmay qaytadi (sozlamalar o‘qilmaydi)', async () => {
    const { service } = setup({ movedTo: 'yangi-slug' });
    expect(await service.get('eski-slug', 'uz')).toEqual({ movedTo: 'yangi-slug' });
  });
});

describe('Buyurtma sahifasi: umumiy qism', () => {
  it('afzalliklar, savol-javob va aloqa tanlangan tilda; ruscha bo‘sh bo‘lsa — o‘zbekcha', async () => {
    const { service } = setup({ product: product(true), productId: 5, categoryId: 2 });
    expect(await service.get('paxta-futbolka', 'ru')).toMatchObject({
      benefits: [{ title: 'Быстрая доставка', text: '1 kunda' }],
      faq: [{ question: 'Когда доставят?', answer: 'За 1–3 дня' }],
      contacts: { phone: '+998712000000', telegram: '@nafis_shop', instagram: 'nafis.uz', address: 'Ташкент, Чиланзар', workingHours: 'Har kuni 9:00–20:00' },
    });
  });

  it('SEO: o‘z manzili va kanonik — mahsulot sahifasi', async () => {
    const { service } = setup({ product: product(true), productId: 5, categoryId: 2 });
    expect(await service.get('paxta-futbolka', 'ru')).toMatchObject({
      seo: { title: 'Paxta futbolka — nafis', description: 'Yumshoq paxta', path: '/ru/order/paxta-futbolka', canonicalPath: '/ru/product/paxta-futbolka' },
    });
  });

  it('nashr etilmagan huquqiy sahifa — null (o‘lik havola chiqmaydi)', async () => {
    const { service } = setup({ product: product(true), productId: 5, categoryId: 2 }, { published: ['ommaviy-oferta'] });
    expect(await service.get('paxta-futbolka', 'uz')).toMatchObject({ legalPages: { offer: 'ommaviy-oferta', privacy: null, delivery: null } });
  });

  it('sozlamalar hali yo‘q — bo‘sh ro‘yxat va null, xato emas', async () => {
    const { service } = setup({ product: product(true), productId: 5, categoryId: 2 }, { settings: [], published: [] });
    expect(await service.get('paxta-futbolka', 'uz')).toMatchObject({
      benefits: [],
      faq: [],
      contacts: { phone: null, telegram: null, instagram: null, address: null, workingHours: null },
      legalPages: { offer: null, privacy: null, delivery: null },
    });
  });
});
