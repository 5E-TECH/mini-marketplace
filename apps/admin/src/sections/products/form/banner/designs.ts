/**
 * Mahsulot banneri (asosiy rasm): yuklangan surat do'kon uslubidagi fon ustiga qo'yiladi — logotip, sarlavha, yorliq,
 * 3 ta afzallik va «tarvuzmarket.uz». O'lchami saytdagi qo'lda yasalgan bannerlar bilan bir xil: 1200 × 1500 (4:5).
 */
export const BANNER_WIDTH = 1200;
export const BANNER_HEIGHT = 1500;

/**
 * Surat joyi: `left` — surat chapda, afzalliklar o'ngda (bir ustun); `right` — aksincha; `wide` — surat butun
 * kenglikda, afzalliklar tagida qatorda; `circle` — surat doira ichida, afzalliklar tagida.
 */
export type BannerLayout = 'left' | 'right' | 'wide' | 'circle';

export const BANNER_ICONS = ['eye', 'truck', 'box', 'gift', 'heart', 'shield', 'spark', 'drop'] as const;
export type BannerIcon = (typeof BANNER_ICONS)[number];

/** Afzallik belgilarining nomi (tanlov ro'yxatida va ekran o'quvchida) */
export const BANNER_ICON_LABELS: Record<BannerIcon, string> = {
  eye: 'Koʻz',
  truck: 'Yuk mashinasi',
  box: 'Quti',
  gift: 'Sovgʻa',
  heart: 'Yurak',
  shield: 'Qalqon',
  spark: 'Yulduzcha',
  drop: 'Tomchi',
};

/** 24 × 24 chiziqli belgilar (saytdagi bannerlar bilan bir xil) */
export const BANNER_ICON_PATHS: Record<BannerIcon, readonly string[]> = {
  eye: ['M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z', 'M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z'],
  truck: [
    'M1.5 6.5h12v9h-12z',
    'M13.5 9.5h4.2l3.3 3.3v2.7h-7.5',
    'M7.8 17.5a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0z',
    'M18.8 17.5a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0z',
  ],
  box: ['M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z', 'M3.5 7.5 12 12l8.5-4.5M12 12v9'],
  gift: [
    'M3.5 8.5h17v4h-17zM5 12.5h14v8H5zM12 8.5v12',
    'M12 8.5S9.8 3.5 7.6 4.8 9 8.5 12 8.5zm0 0s2.2-5 4.4-3.7S15 8.5 12 8.5z',
  ],
  heart: ['M12 20.5s-8-4.9-8-10.6A4.4 4.4 0 0 1 12 7.3a4.4 4.4 0 0 1 8 2.6c0 5.7-8 10.6-8 10.6z'],
  shield: ['M12 2.8 4.5 5.6v6c0 4.6 3.2 8.2 7.5 9.6 4.3-1.4 7.5-5 7.5-9.6v-6z', 'm8.6 12 2.4 2.4 4.4-4.6'],
  spark: ['M12 2.5l2.2 6.3 6.3 2.2-6.3 2.2L12 19.5l-2.2-6.3L3.5 11l6.3-2.2z'],
  drop: ['M12 2.5s6.5 7.2 6.5 11.8a6.5 6.5 0 0 1-13 0C5.5 9.7 12 2.5 12 2.5z'],
};

/** Savat belgisi — «tarvuzmarket.uz» tugmasida */
export const CART_ICON_PATHS = [
  'M10.4 20a1.4 1.4 0 1 1-2.8 0 1.4 1.4 0 0 1 2.8 0z',
  'M19.4 20a1.4 1.4 0 1 1-2.8 0 1.4 1.4 0 0 1 2.8 0z',
  'M2.5 3.5h3l2.4 11.2a1.6 1.6 0 0 0 1.6 1.3h8.3a1.6 1.6 0 0 0 1.6-1.2L21.5 8H6.3',
] as const;

export interface BannerDesign {
  id: string;
  /** Tanlovdagi nomi: «Oltin» */
  name: string;
  layout: BannerLayout;
  /** Fon: yuqori markazdagi rang → chetlardagi rang */
  background: readonly [string, string];
  /** To'q fon: logotip och harflar bilan, matn soyasi kuchliroq */
  dark: boolean;
  /** Asosiy matn */
  ink: string;
  /** Urg'u: sarlavhaning oxirgi so'zi, yorliq, surat va belgi halqalari */
  accent: readonly [string, string];
  /** Nur va dog'lar (rgba) */
  glow: string;
  /** Yorliq matni (urg'u fonida) */
  tagInk: string;
  /** Belgi doirasining ichi */
  chip: string;
  /** «tarvuzmarket.uz» tugmasi */
  cta: readonly [string, string];
  ctaInk: string;
}

/** 6 ta dizayn: rang va joylashuv har xil. Birinchi ikkitasi — saytdagi qo'lda yasalgan bannerlar uslubi */
export const BANNER_DESIGNS: readonly BannerDesign[] = [
  {
    id: 'gold',
    name: 'Oltin',
    layout: 'left',
    background: ['#2a1407', '#0b0604'],
    dark: true,
    ink: '#ffffff',
    accent: ['#f7c76b', '#d9902b'],
    glow: 'rgba(247, 199, 107, 0.45)',
    tagInk: '#1b0f06',
    chip: 'rgba(255, 255, 255, 0.06)',
    cta: ['#ffe08a', '#f2a93b'],
    ctaInk: '#1b0f06',
  },
  {
    id: 'violet',
    name: 'Binafsha',
    layout: 'left',
    background: ['#2b0b3d', '#08030d'],
    dark: true,
    ink: '#ffffff',
    accent: ['#ff5fd2', '#a43cff'],
    glow: 'rgba(214, 72, 255, 0.5)',
    tagInk: '#ffffff',
    chip: 'rgba(255, 255, 255, 0.06)',
    cta: ['#ffe08a', '#f2a93b'],
    ctaInk: '#1b0f06',
  },
  {
    id: 'watermelon',
    name: 'Tarvuz',
    layout: 'right',
    background: ['#1c4a2a', '#06140b'],
    dark: true,
    ink: '#fbf7ee',
    accent: ['#ff8a97', '#ef4056'],
    glow: 'rgba(239, 64, 86, 0.42)',
    tagInk: '#ffffff',
    chip: 'rgba(221, 242, 184, 0.08)',
    cta: ['#ff8a97', '#ef4056'],
    ctaInk: '#ffffff',
  },
  {
    id: 'cream',
    name: 'Och',
    layout: 'wide',
    background: ['#fffdf7', '#efe3c8'],
    dark: false,
    ink: '#163b22',
    accent: ['#ef4056', '#c42a42'],
    glow: 'rgba(239, 64, 86, 0.22)',
    tagInk: '#ffffff',
    chip: '#ffffff',
    cta: ['#2e8b47', '#1f7a3a'],
    ctaInk: '#ffffff',
  },
  {
    id: 'rose',
    name: 'Pushti',
    layout: 'circle',
    background: ['#fff3f7', '#ffc9da'],
    dark: false,
    ink: '#4a1035',
    accent: ['#f0568c', '#a3195b'],
    glow: 'rgba(240, 86, 140, 0.3)',
    tagInk: '#ffffff',
    chip: '#ffffff',
    cta: ['#f0568c', '#a3195b'],
    ctaInk: '#ffffff',
  },
  {
    id: 'night',
    name: 'Tun',
    layout: 'wide',
    background: ['#16295a', '#050a18'],
    dark: true,
    ink: '#ffffff',
    accent: ['#6ff0f5', '#2b8cff'],
    glow: 'rgba(64, 170, 255, 0.45)',
    tagInk: '#04122b',
    chip: 'rgba(255, 255, 255, 0.06)',
    cta: ['#8af7ff', '#38a8ff'],
    ctaInk: '#04122b',
  },
];

export interface BannerFeature {
  icon: BannerIcon;
  text: string;
}

export interface BannerTexts {
  title: string;
  /** Sarlavha tagidagi yorliq («Ayollar uchun»); bo'sh — chizilmaydi */
  tag: string;
  /** Bo'sh matnlisi chizilmaydi */
  features: BannerFeature[];
}

/** Surat qanday joylashadi: `cover` — joyni to'ldiradi (chetlari kesilishi mumkin), `contain` — butunligicha */
export type PhotoFit = 'auto' | 'cover' | 'contain';

export const BANNER_LIMITS = { title: 60, tag: 40, feature: 48, features: 3 } as const;

/** Do'konning hamma mahsulotiga to'g'ri keladigan afzalliklar (sog'liq haqida da'vosiz) */
export const DEFAULT_FEATURES: readonly BannerFeature[] = [
  { icon: 'box', text: '' },
  { icon: 'eye', text: 'Koʻrib, keyin toʻlaysiz' },
  { icon: 'truck', text: 'Toshkent va viloyatlarga yetkazamiz' },
];

const capitalize = (text: string) => (text ? text.charAt(0).toLocaleUpperCase('uz') + text.slice(1) : text);

/** Matn chetidagi bo'shliq, tire va vergul */
const trimSeparators = (text: string) => text.replace(/^[\s—–,-]+|[\s—–,-]+$/g, '');

/** Uzun sarlavha — so'z o'rtasidan emas, oxirgi to'liq so'zdan keyin «…» */
function cutAtWord(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${trimSeparators(space > 0 ? cut.slice(0, space) : cut)}…`;
}

/**
 * Mahsulot nomidan sarlavha va yorliq: «Spanish Gold Fly — ayollar uchun tomchilar» → «Spanish Gold Fly» va
 * «Ayollar uchun tomchilar»; «Atir, 50 ml, ayollar uchun» → «Atir» va «50 ml, ayollar uchun». Qavs ichidagisi
 * avval tashlanadi (undagi vergul yoki tire nomni bo'lmasin). Admin oynada o'zgartiradi.
 */
export function textsFromName(name: string): Pick<BannerTexts, 'title' | 'tag'> {
  const original = name.replace(/\s+/g, ' ').trim();
  const clean =
    original
      .replace(/\s*\([^)]*\)\s*/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || original.replace(/[()]/g, '').trim();
  const dash = /\s[—–-]\s/.exec(clean);
  const comma = clean.indexOf(', ');
  let title = clean;
  let tag = '';
  if (dash) {
    title = clean.slice(0, dash.index);
    tag = clean.slice(dash.index + dash[0].length);
  } else if (comma > 0) {
    title = clean.slice(0, comma);
    tag = clean.slice(comma + 2);
  }
  title = trimSeparators(title) || trimSeparators(clean);
  tag = capitalize(trimSeparators(tag));
  if (tag.length > 32) tag = '';
  return { title: cutAtWord(title, BANNER_LIMITS.title), tag };
}

/** Yuklanadigan fayl nomi: «banner-spanish-gold-fly-gold.jpg» */
export function bannerFileName(title: string, design: BannerDesign): string {
  const slug = title
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[ʻʼ'‘’`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return `banner-${slug ? `${slug}-` : ''}${design.id}.jpg`;
}
