/**
 * Sinov ma'lumotlari (dev va staging uchun). Barcha ism, telefon va manzillar o'ylab topilgan.
 */

export interface CategorySeed {
  slug: string;
  uz: string;
  ru: string;
  children?: CategorySeed[];
}

export const CATEGORY_TREE: CategorySeed[] = [
  {
    slug: 'kiyim',
    uz: 'Kiyim',
    ru: 'Одежда',
    children: [
      { slug: 'futbolkalar', uz: 'Futbolkalar', ru: 'Футболки' },
      { slug: 'koylaklar', uz: 'Koʻylaklar', ru: 'Рубашки' },
      { slug: 'shimlar', uz: 'Shimlar', ru: 'Брюки' },
      { slug: 'ustki-kiyim', uz: 'Ustki kiyim', ru: 'Верхняя одежда' },
    ],
  },
  {
    slug: 'poyabzal',
    uz: 'Poyabzal',
    ru: 'Обувь',
    children: [
      { slug: 'krossovkalar', uz: 'Krossovkalar', ru: 'Кроссовки' },
      { slug: 'tuflilar', uz: 'Tuflilar', ru: 'Туфли' },
    ],
  },
  {
    slug: 'aksessuarlar',
    uz: 'Aksessuarlar',
    ru: 'Аксессуары',
    children: [
      { slug: 'sumkalar', uz: 'Sumkalar', ru: 'Сумки' },
      { slug: 'soatlar', uz: 'Soatlar', ru: 'Часы' },
      { slug: 'kozoynaklar', uz: 'Koʻzoynaklar', ru: 'Очки' },
    ],
  },
  {
    slug: 'uy-uchun',
    uz: 'Uy uchun',
    ru: 'Для дома',
    children: [
      { slug: 'oshxona', uz: 'Oshxona', ru: 'Кухня' },
      { slug: 'yotoqxona', uz: 'Yotoqxona', ru: 'Спальня' },
    ],
  },
  {
    slug: 'gozallik',
    uz: 'Goʻzallik',
    ru: 'Красота',
    children: [
      { slug: 'parfyumeriya', uz: 'Parfyumeriya', ru: 'Парфюмерия' },
      { slug: 'teri-parvarishi', uz: 'Teri parvarishi', ru: 'Уход за кожей' },
    ],
  },
];

type Pair = [uz: string, ru: string];
/** [nomi uz, nomi ru, qiymati uz, qiymati ru] */
type Attribute = [string, string, string, string];

export interface ProductBase {
  category: string;
  uz: string;
  ru: string;
  price: number;
  brand: string;
  attributes: Attribute[];
  /** Har bir asosdan ikkita mahsulot: rang yoki tur bo'yicha */
  variants: [Pair, Pair];
  /** Variant xususiyati nomi: odatda «Rang» */
  variantName?: Pair;
}

const WHITE: Pair = ['oq', 'белый'];
const BLACK: Pair = ['qora', 'чёрный'];
const BEIGE: Pair = ['bej', 'бежевый'];
const BLUE: Pair = ['koʻk', 'синий'];
const GREY: Pair = ['kulrang', 'серый'];
const BROWN: Pair = ['jigarrang', 'коричневый'];
const GREEN: Pair = ['yashil', 'зелёный'];

const COTTON: Attribute = ['Material', 'Материал', 'Paxta 100%', 'Хлопок 100%'];
const SIZES_CLOTHES: Attribute = ['Oʻlcham', 'Размер', 'S, M, L, XL', 'S, M, L, XL'];
const SIZES_SHOES: Attribute = ['Oʻlcham', 'Размер', '39–44', '39–44'];
const LEATHER: Attribute = ['Material', 'Материал', 'Tabiiy charm', 'Натуральная кожа'];
const UZBEKISTAN: Attribute = ['Ishlab chiqarilgan', 'Производство', 'Oʻzbekiston', 'Узбекистан'];
const TURKEY: Attribute = ['Ishlab chiqarilgan', 'Производство', 'Turkiya', 'Турция'];

export const PRODUCT_BASES: ProductBase[] = [
  { category: 'futbolkalar', uz: 'Paxta futbolka, oversize', ru: 'Хлопковая футболка оверсайз', price: 189_000, brand: 'Tarvuz market', attributes: [COTTON, SIZES_CLOTHES, UZBEKISTAN], variants: [WHITE, BLACK] },
  { category: 'futbolkalar', uz: 'Polo futbolka', ru: 'Футболка поло', price: 229_000, brand: 'Tarvuz market', attributes: [COTTON, SIZES_CLOTHES, UZBEKISTAN], variants: [BLUE, WHITE] },
  { category: 'koylaklar', uz: 'Klassik koʻylak', ru: 'Классическая рубашка', price: 289_000, brand: 'Tarvuz market', attributes: [COTTON, SIZES_CLOTHES, TURKEY], variants: [WHITE, BLUE] },
  { category: 'koylaklar', uz: 'Zigʻir koʻylak', ru: 'Льняная рубашка', price: 349_000, brand: 'Tarvuz market', attributes: [['Material', 'Материал', 'Zigʻir', 'Лён'], SIZES_CLOTHES, TURKEY], variants: [BEIGE, GREEN] },
  { category: 'shimlar', uz: 'Jinsi shim, toʻgʻri bichim', ru: 'Джинсы прямого кроя', price: 359_000, brand: 'Denim Co', attributes: [['Material', 'Материал', 'Jinsi', 'Деним'], ['Oʻlcham', 'Размер', '28–36', '28–36'], TURKEY], variants: [BLUE, BLACK] },
  { category: 'shimlar', uz: 'Sport shim', ru: 'Спортивные брюки', price: 249_000, brand: 'Tarvuz market', attributes: [COTTON, SIZES_CLOTHES, UZBEKISTAN], variants: [GREY, BLACK] },
  { category: 'ustki-kiyim', uz: 'Kuzgi kurtka', ru: 'Осенняя куртка', price: 689_000, brand: 'Tarvuz market', attributes: [['Material', 'Материал', 'Neylon, ichi flis', 'Нейлон, подкладка флис'], SIZES_CLOTHES, TURKEY], variants: [BLACK, GREEN] },
  { category: 'ustki-kiyim', uz: 'Jun sviter', ru: 'Шерстяной свитер', price: 419_000, brand: 'Tarvuz market', attributes: [['Material', 'Материал', 'Jun 70%, akril 30%', 'Шерсть 70%, акрил 30%'], SIZES_CLOTHES, TURKEY], variants: [BEIGE, GREY] },
  { category: 'krossovkalar', uz: 'Klassik krossovka', ru: 'Классические кроссовки', price: 459_000, brand: 'Stride', attributes: [LEATHER, SIZES_SHOES], variants: [WHITE, BLACK] },
  { category: 'krossovkalar', uz: 'Yugurish krossovkasi', ru: 'Беговые кроссовки', price: 529_000, brand: 'Stride', attributes: [['Material', 'Материал', 'Toʻr mato', 'Сетка'], SIZES_SHOES], variants: [GREY, BLUE] },
  { category: 'krossovkalar', uz: 'Yengil krossovka', ru: 'Лёгкие кроссовки', price: 399_000, brand: 'Stride', attributes: [['Material', 'Материал', 'Tekstil', 'Текстиль'], SIZES_SHOES], variants: [WHITE, GREEN] },
  { category: 'tuflilar', uz: 'Charm tufli', ru: 'Кожаные туфли', price: 649_000, brand: 'Stride', attributes: [LEATHER, SIZES_SHOES, TURKEY], variants: [BROWN, BLACK] },
  { category: 'tuflilar', uz: 'Lofer', ru: 'Лоферы', price: 579_000, brand: 'Stride', attributes: [LEATHER, SIZES_SHOES, TURKEY], variants: [BLACK, BROWN] },
  { category: 'sumkalar', uz: 'Charm sumka', ru: 'Кожаная сумка', price: 559_000, brand: 'Tarvuz market', attributes: [LEATHER, ['Oʻlchami', 'Размеры', '30 × 22 × 10 sm', '30 × 22 × 10 см']], variants: [BLACK, BROWN] },
  { category: 'sumkalar', uz: 'Shahar ryukzagi', ru: 'Городской рюкзак', price: 399_000, brand: 'Tarvuz market', attributes: [['Hajmi', 'Объём', '20 litr', '20 литров'], ['Noutbuk uchun joy', 'Отделение для ноутбука', '15,6 dyuymgacha', 'до 15,6 дюйма']], variants: [GREY, BLACK] },
  { category: 'soatlar', uz: 'Klassik soat', ru: 'Классические часы', price: 899_000, brand: 'Tempo', attributes: [['Korpus', 'Корпус', 'Zanglamas poʻlat', 'Нержавеющая сталь'], ['Suvdan himoya', 'Водозащита', '5 ATM', '5 ATM']], variants: [['kumush', 'серебристые'], ['tilla rang', 'золотистые']], variantName: ['Rang', 'Цвет'] },
  { category: 'soatlar', uz: 'Sport soat', ru: 'Спортивные часы', price: 459_000, brand: 'Tempo', attributes: [['Batareya', 'Батарея', '14 kungacha', 'до 14 дней'], ['Suvdan himoya', 'Водозащита', '5 ATM', '5 ATM']], variants: [BLACK, BLUE] },
  { category: 'kozoynaklar', uz: 'Quyosh koʻzoynagi', ru: 'Солнцезащитные очки', price: 259_000, brand: 'Tempo', attributes: [['Himoya', 'Защита', 'UV400', 'UV400']], variants: [BLACK, BROWN] },
  { category: 'oshxona', uz: 'Choynak toʻplami, 6 kishilik', ru: 'Чайный набор на 6 персон', price: 329_000, brand: 'Uy-Joy', attributes: [['Material', 'Материал', 'Chinni', 'Фарфор'], UZBEKISTAN], variants: [WHITE, BLUE] },
  { category: 'oshxona', uz: 'Kastryul toʻplami', ru: 'Набор кастрюль', price: 749_000, brand: 'Uy-Joy', attributes: [['Material', 'Материал', 'Zanglamas poʻlat', 'Нержавеющая сталь'], ['Toʻplamda', 'В наборе', '5 dona', '5 предметов']], variants: [['kumush', 'серебристый'], BLACK] },
  { category: 'yotoqxona', uz: 'Paxta choyshab toʻplami', ru: 'Комплект постельного белья из хлопка', price: 459_000, brand: 'Uy-Joy', attributes: [COTTON, ['Oʻlcham', 'Размер', '2 kishilik', 'Двуспальный'], UZBEKISTAN], variants: [WHITE, BEIGE] },
  { category: 'yotoqxona', uz: 'Ortopedik yostiq', ru: 'Ортопедическая подушка', price: 289_000, brand: 'Uy-Joy', attributes: [['Toʻldirgich', 'Наполнитель', 'Xotira koʻpigi', 'Пена с памятью'], ['Oʻlchami', 'Размеры', '60 × 40 sm', '60 × 40 см']], variants: [WHITE, GREY] },
  { category: 'parfyumeriya', uz: 'Atir, 50 ml', ru: 'Парфюм, 50 мл', price: 389_000, brand: 'Aroma', attributes: [['Hajmi', 'Объём', '50 ml', '50 мл']], variants: [['ayollar uchun', 'женский'], ['erkaklar uchun', 'мужской']], variantName: ['Turi', 'Тип'] },
  { category: 'teri-parvarishi', uz: 'Namlovchi yuz kremi', ru: 'Увлажняющий крем для лица', price: 149_000, brand: 'Aroma', attributes: [['Hajmi', 'Объём', '50 ml', '50 мл']], variants: [['kunduzgi', 'дневной'], ['tungi', 'ночной']], variantName: ['Turi', 'Тип'] },
  { category: 'teri-parvarishi', uz: 'Qoʻl kremi', ru: 'Крем для рук', price: 79_000, brand: 'Aroma', attributes: [['Hajmi', 'Объём', '75 ml', '75 мл']], variants: [['limonli', 'лимон'], ['lavandali', 'лаванда']], variantName: ['Turi', 'Тип'] },
];

export const CUSTOMERS: { name: string; locale: 'uz' | 'ru' }[] = [
  { name: 'Aziz Karimov', locale: 'uz' },
  { name: 'Dilnoza Rahimova', locale: 'uz' },
  { name: 'Анна Ким', locale: 'ru' },
  { name: 'Bekzod Qodirov', locale: 'uz' },
  { name: 'Kamola Nazarova', locale: 'uz' },
  { name: 'Otabek Murodov', locale: 'uz' },
  { name: 'Дмитрий Пак', locale: 'ru' },
  { name: 'Gulnoza Xolmatova', locale: 'uz' },
  { name: 'Rustam Islomov', locale: 'uz' },
  { name: 'Shahzoda Tursunova', locale: 'uz' },
];

export const ADDRESSES = [
  'Toshkent, Chilonzor tumani, 9-kvartal, 12-uy, 45-xonadon',
  'Toshkent, Yunusobod tumani, 4-mavze, 7-uy',
  'Toshkent, Mirzo Ulugʻbek tumani, Buyuk Ipak yoʻli 15',
  'Toshkent viloyati, Chirchiq, Amir Temur koʻchasi 21',
  'Samarqand, Registon koʻchasi 3',
];

export interface UtmSeed {
  source: string;
  medium: string;
  campaign: string;
  content?: string;
  fbclid?: string;
}

export const UTM_SETS: (UtmSeed | null)[] = [
  { source: 'instagram', medium: 'paid_social', campaign: 'kuzgi_aksiya', content: 'Kurtka video 1', fbclid: 'IwAR0seedInstagram1' },
  { source: 'facebook', medium: 'paid_social', campaign: 'kuzgi_aksiya', content: 'Karusel 2', fbclid: 'IwAR0seedFacebook2' },
  null,
  { source: 'telegram', medium: 'social', campaign: 'kanal_post' },
  { source: 'instagram', medium: 'paid_social', campaign: 'krossovka_haftaligi', content: 'Stories 3', fbclid: 'IwAR0seedInstagram3' },
];

/** TipTap hujjati: oddiy paragraflar */
export function doc(...paragraphs: string[]) {
  return {
    type: 'doc',
    content: paragraphs.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
  };
}

export const SETTINGS: Record<string, unknown> = {
  shop: {
    name: 'Tarvuz market',
    phone: '+998901234567',
    // Namuna nomlar (haqiqiy akkauntlarni egasi Sozlamalar › Doʻkon da kiritadi)
    telegram: 'tarvuz_market',
    instagram: 'tarvuz.market',
    address: {
      uz: 'Toshkent, Chilonzor tumani, Bunyodkor koʻchasi 1',
      ru: 'Ташкент, Чиланзарский район, ул. Бунёдкор, 1',
    },
    workingHours: { uz: 'Har kuni 9:00–21:00', ru: 'Ежедневно 9:00–21:00' },
  },
  delivery: {
    /** so'm; null — «Menejer bilan kelishiladi» */
    tashkentCity: 30_000,
    tashkentRegion: 45_000,
    otherRegions: null,
    freeFrom: 500_000,
    pickupAddress: {
      uz: 'Toshkent, Chilonzor tumani, Bunyodkor koʻchasi 1',
      ru: 'Ташкент, Чиланзарский район, ул. Бунёдкор, 1',
    },
  },
  deliveryTerms: {
    uz: doc(
      'Toʻlov: naqd yoki karta orqali, mahsulotni qabul qilganda.',
      'Yetkazib berish: Toshkent boʻylab 1 kun, viloyatlarga 2–4 kun.',
      'Almashtirish: 14 kun ichida, yorligʻi saqlangan boʻlsa.',
    ),
    ru: doc(
      'Оплата: наличными или картой при получении.',
      'Доставка: по Ташкенту 1 день, в регионы 2–4 дня.',
      'Обмен: в течение 14 дней при сохранённой бирке.',
    ),
  },
  announcement: {
    enabled: true,
    textUz: 'Kuzgi aksiya: tanlangan kiyimlarga −20%',
    textRu: 'Осенняя акция: −20% на выбранную одежду',
    path: '/promotions',
  },
  /** CAPI tokeni — admin › Sozlamalar › Meta (bazada shifrlangan, BE-12) */
  meta: { pixelId: null, domainVerification: null, testEventCode: null },
  languages: { ruEnabled: true },
  /** Bot tokeni va guruh — admin › Sozlamalar › Telegram (token bazada shifrlangan, BE-11) */
  telegram: { chatId: null, notifyNewOrder: true, notifyLowStock: true },
  inventory: { lowStockThreshold: 3 },
  /** Reklama buyurtma sahifasidagi afzalliklar va savol-javob (BE-10; tahrirlash — BE-12) */
  orderPage: {
    benefits: [
      { titleUz: 'Koʻrib, keyin toʻlaysiz', textUz: 'Toʻlov mahsulot qoʻlingizga yetganda', titleRu: 'Оплата после осмотра', textRu: 'Платите, когда товар у вас в руках' },
      { titleUz: 'Toshkent boʻylab 1 kun', textUz: 'Viloyatlarga 2–4 kun', titleRu: 'По Ташкенту за 1 день', textRu: 'В регионы 2–4 дня' },
      { titleUz: '14 kun ichida almashtirish', textUz: 'Yorligʻi saqlangan boʻlsa', titleRu: 'Обмен в течение 14 дней', textRu: 'При сохранённой бирке' },
    ],
    faq: [
      {
        questionUz: 'Oldindan toʻlov kerakmi?',
        answerUz: 'Yoʻq. Mahsulotni koʻrib, yoqsa toʻlaysiz.',
        questionRu: 'Нужна ли предоплата?',
        answerRu: 'Нет. Оплачиваете после осмотра товара.',
      },
      {
        questionUz: 'Oʻlcham toʻgʻri kelmasa-chi?',
        answerUz: '14 kun ichida almashtirib beramiz.',
        questionRu: 'Если не подойдёт размер?',
        answerRu: 'Обменяем в течение 14 дней.',
      },
      {
        questionUz: 'Qachon yetkazasiz?',
        answerUz: 'Toshkent boʻylab 1 kunda, viloyatlarga 2–4 kunda.',
        questionRu: 'Когда доставите?',
        answerRu: 'По Ташкенту за 1 день, в регионы за 2–4 дня.',
      },
    ],
  },
};

export const PAGES = [
  {
    slug: 'biz-haqimizda',
    uz: 'Biz haqimizda',
    ru: 'О нас',
    contentUz: doc('Tarvuz market — sifatli kiyim, poyabzal va uy buyumlari doʻkoni.'),
    contentRu: doc('Tarvuz market — магазин качественной одежды, обуви и товаров для дома.'),
  },
  {
    slug: 'yetkazib-berish-va-tolov',
    uz: 'Yetkazib berish va toʻlov',
    ru: 'Доставка и оплата',
    contentUz: doc('Toshkent boʻylab 1 kunda, viloyatlarga 2–4 kunda yetkazamiz. Toʻlov — qabul qilganda.'),
    contentRu: doc('Доставка по Ташкенту за 1 день, в регионы за 2–4 дня. Оплата при получении.'),
  },
  {
    slug: 'aloqa',
    uz: 'Aloqa',
    ru: 'Контакты',
    contentUz: doc('Telefon: +998 90 123 45 67. Har kuni 9:00–21:00.'),
    contentRu: doc('Телефон: +998 90 123 45 67. Ежедневно 9:00–21:00.'),
  },
  {
    // Ruscha matni ataylab yo'q: rus saytida o'zbekcha matn chiqishini tekshirish uchun
    slug: 'ommaviy-oferta',
    uz: 'Ommaviy oferta',
    ru: null,
    contentUz: doc('Ushbu ommaviy oferta doʻkon va xaridor oʻrtasidagi shartlarni belgilaydi.'),
    contentRu: null,
  },
  {
    slug: 'maxfiylik-siyosati',
    uz: 'Maxfiylik siyosati',
    ru: 'Политика конфиденциальности',
    contentUz: doc('Mijozning ismi, telefoni va manzili faqat buyurtmani bajarish uchun ishlatiladi.'),
    contentRu: doc('Имя, телефон и адрес клиента используются только для выполнения заказа.'),
  },
];

export const HOME_BLOCKS = [
  { type: 'BANNERS', uz: null, ru: null },
  { type: 'PROMOTIONS', uz: 'Aksiyalar', ru: 'Акции' },
  { type: 'CATEGORIES', uz: 'Kategoriyalar', ru: 'Категории' },
  { type: 'NEW_PRODUCTS', uz: 'Yangi', ru: 'Новинки' },
  { type: 'HIT_PRODUCTS', uz: 'Xit', ru: 'Хиты продаж' },
] as const;

const cell = (type: 'tableHeader' | 'tableCell', text: string) => ({
  type,
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});
const row = (type: 'tableHeader' | 'tableCell', ...cells: string[]) => ({
  type: 'tableRow',
  content: cells.map((text) => cell(type, text)),
});

export const EDITOR_TEMPLATES = [
  {
    name: 'Toʻlov va yetkazish',
    isShared: true,
    contentUz: doc('Oldindan toʻlov yoʻq: mahsulotni koʻrib, yoqsa toʻlaysiz.'),
    contentRu: doc('Без предоплаты: оплачиваете после осмотра товара.'),
  },
  {
    name: 'Oʻlchamlar jadvali (kiyim)',
    isShared: false,
    contentUz: {
      type: 'doc',
      content: [
        {
          type: 'table',
          content: [
            row('tableHeader', 'Oʻlcham', 'Koʻkrak, sm', 'Boʻy, sm'),
            row('tableCell', 'S', '88–92', '164–170'),
            row('tableCell', 'M', '96–100', '170–176'),
            row('tableCell', 'L', '104–108', '176–182'),
          ],
        },
      ],
    },
    contentRu: {
      type: 'doc',
      content: [
        {
          type: 'table',
          content: [
            row('tableHeader', 'Размер', 'Грудь, см', 'Рост, см'),
            row('tableCell', 'S', '88–92', '164–170'),
            row('tableCell', 'M', '96–100', '170–176'),
            row('tableCell', 'L', '104–108', '176–182'),
          ],
        },
      ],
    },
  },
];
