import cyrillicExtItalic from '@fontsource-variable/montserrat/files/montserrat-cyrillic-ext-wght-italic.woff2?url';
import cyrillicExtNormal from '@fontsource-variable/montserrat/files/montserrat-cyrillic-ext-wght-normal.woff2?url';
import cyrillicItalic from '@fontsource-variable/montserrat/files/montserrat-cyrillic-wght-italic.woff2?url';
import cyrillicNormal from '@fontsource-variable/montserrat/files/montserrat-cyrillic-wght-normal.woff2?url';
import latinExtItalic from '@fontsource-variable/montserrat/files/montserrat-latin-ext-wght-italic.woff2?url';
import latinExtNormal from '@fontsource-variable/montserrat/files/montserrat-latin-ext-wght-normal.woff2?url';
import latinItalic from '@fontsource-variable/montserrat/files/montserrat-latin-wght-italic.woff2?url';
import latinNormal from '@fontsource-variable/montserrat/files/montserrat-latin-wght-normal.woff2?url';
import { LOGO_PARTS } from '@/components/Logo';
import { config } from '@/config';
import {
  BANNER_HEIGHT,
  BANNER_ICON_PATHS,
  BANNER_WIDTH,
  CART_ICON_PATHS,
  type BannerDesign,
  type BannerTexts,
  type PhotoFit,
} from './designs';
import {
  BOKEH,
  containTarget,
  coverSource,
  dropLastChar,
  fitParagraph,
  fitTitle,
  resolveFit,
  sceneFor,
  type Box,
  type MeasureAt,
} from './layout';

/**
 * Bannerni brauzerda chizish (canvas): API o'zgarmaydi — tayyor JPEG oddiy rasm kabi `POST /admin/media` ga
 * yuklanadi. Shrift — Montserrat (saytdagi qo'lda yasalgan bannerlar shrifti), faqat banner oynasi ochilganda yuklanadi.
 */

const FAMILY = 'Tarvuz Banner';
const FONT = `"${FAMILY}", "Arial Black", Arial, sans-serif`;
const LOGO_VIEWBOX = { w: 605.1, h: 75.8 };

const RANGES = {
  latin:
    'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
  latinExt:
    'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF',
  cyrillic: 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116',
  // Oʻzbekcha kirill: Қ, Ғ, Ҳ
  cyrillicExt: 'U+0460-052F,U+1C80-1C8A,U+20B4,U+2DE0-2DFF,U+A640-A69F,U+FE2E-FE2F',
};

const FONT_FILES = [
  { url: latinNormal, style: 'normal', range: RANGES.latin },
  { url: latinItalic, style: 'italic', range: RANGES.latin },
  { url: latinExtNormal, style: 'normal', range: RANGES.latinExt },
  { url: latinExtItalic, style: 'italic', range: RANGES.latinExt },
  { url: cyrillicNormal, style: 'normal', range: RANGES.cyrillic },
  { url: cyrillicItalic, style: 'italic', range: RANGES.cyrillic },
  { url: cyrillicExtNormal, style: 'normal', range: RANGES.cyrillicExt },
  { url: cyrillicExtItalic, style: 'italic', range: RANGES.cyrillicExt },
] as const;

/** Qo'shilgan shriftlar; yuklanmagani (internet uzilgan edi) keyingi chizishda qaytadan qo'shiladi */
const faces = new Map<string, FontFace>();

/**
 * Shriftni yuklash: faqat matnda uchragan harflar to'plami (lotin, kirill) tortiladi. Internet bo'lmasa — xato
 * chiqarmaydi, banner zaxira shrift bilan chiziladi.
 */
export async function loadBannerFonts(text: string): Promise<void> {
  if (typeof FontFace === 'undefined' || !document.fonts) return;
  for (const file of FONT_FILES) {
    const current = faces.get(file.url);
    if (current && current.status !== 'error') continue;
    if (current) document.fonts.delete(current);
    const face = new FontFace(FAMILY, `url(${file.url}) format('woff2')`, {
      style: file.style,
      weight: '100 900',
      unicodeRange: file.range,
      display: 'block',
    });
    document.fonts.add(face);
    faces.set(file.url, face);
  }
  const sample = `${text} TARVUZMARKET.UZ tarvuzmarket.uz`;
  try {
    await Promise.all([
      document.fonts.load(`italic 900 100px "${FAMILY}"`, sample.toUpperCase()),
      document.fonts.load(`800 40px "${FAMILY}"`, sample),
    ]);
  } catch {
    // Zaxira shrift bilan chiziladi
  }
}

/**
 * Bannerga qo'yiladigan surat (o'lchami aniq canvas'ga bir marta chizilgan) va uning chetidagi rang (butunligicha
 * joylashganda bo'sh joy pardasi shu rangda)
 */
export interface BannerPhoto {
  image: HTMLCanvasElement;
  width: number;
  height: number;
  edge: string;
}

/** Suratning eng uzun tomoni: bannerda surat joyi ≤ 1080 px, kattarog'i faqat xotirani band qiladi */
const PHOTO_MAX_SIDE = 1600;

function imageFrom(src: string, crossOrigin: boolean): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    if (crossOrigin) image.crossOrigin = 'anonymous';
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Rasmni ochib boʻlmadi. Uni qayta yuklab koʻring'));
    image.src = src;
  });
}

/** Rasm chetlarining o'rtacha rangi (shaffof joylar — oq) */
function edgeColor(image: CanvasImageSource, width: number, height: number): string {
  const size = 24;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(image, 0, 0, width, height, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);
  let r = 0;
  let g = 0;
  let b = 0;
  let count = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (x !== 0 && y !== 0 && x !== size - 1 && y !== size - 1) continue;
      const at = (y * size + x) * 4;
      r += data[at] ?? 255;
      g += data[at + 1] ?? 255;
      b += data[at + 2] ?? 255;
      count++;
    }
  }
  const hex = (value: number) =>
    Math.round(value / count)
      .toString(16)
      .padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

/**
 * Rasmni o'lchami aniq canvas'ga chizish. SVG: o'lchamsiz (faqat viewBox) faylga brauzer 150 × 150 ga o'xshash
 * shartli o'lcham beradi — 9 argumentli `drawImage` undan faqat burchakni kesib olardi; shuning uchun nisbatini
 * saqlab kattalashtiriladi. Katta surat — kichraytiriladi.
 */
function rasterize(image: HTMLImageElement, svg: boolean) {
  const naturalWidth = image.naturalWidth || 1000;
  const naturalHeight = image.naturalHeight || 1000;
  const longest = Math.max(naturalWidth, naturalHeight);
  const scale = svg ? PHOTO_MAX_SIDE / longest : Math.min(1, PHOTO_MAX_SIDE / longest);
  const width = Math.max(1, Math.round(naturalWidth * scale));
  const height = Math.max(1, Math.round(naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Brauzer rasm chiza olmayapti');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, width, height);
  return { canvas, width, height };
}

/**
 * Suratni ochish: yangi yuklangan fayl — to'g'ridan-to'g'ri (internetsiz), avval yuklangani — havoladan (media
 * serveri CORS bilan beradi; aks holda canvas «iflos» bo'lib, banner saqlanmasdi).
 */
export async function loadBannerPhoto(source: Blob | string): Promise<BannerPhoto> {
  const local = typeof source !== 'string';
  const src = local ? URL.createObjectURL(source) : source;
  const svg = local ? source.type === 'image/svg+xml' : /\.svg(?:[?#]|$)/i.test(source);
  try {
    const image = await imageFrom(src, !local);
    const { canvas, width, height } = rasterize(image, svg);
    return { image: canvas, width, height, edge: edgeColor(canvas, width, height) };
  } finally {
    if (local) URL.revokeObjectURL(src);
  }
}

// --- chizish --------------------------------------------------------------------

/** Saytning qisqa manzili: «tarvuzmarket.uz» */
export function siteLabel(url: string = config.siteUrl): string {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return 'tarvuzmarket.uz';
  }
}

function roundedRect(ctx: CanvasRenderingContext2D, box: Box, radius: number) {
  const r = Math.min(radius, box.w / 2, box.h / 2);
  ctx.beginPath();
  ctx.moveTo(box.x + r, box.y);
  ctx.arcTo(box.x + box.w, box.y, box.x + box.w, box.y + box.h, r);
  ctx.arcTo(box.x + box.w, box.y + box.h, box.x, box.y + box.h, r);
  ctx.arcTo(box.x, box.y + box.h, box.x, box.y, r);
  ctx.arcTo(box.x, box.y, box.x + box.w, box.y, r);
  ctx.closePath();
}

function shapePath(ctx: CanvasRenderingContext2D, box: Box, shape: 'rounded' | 'circle', radius: number, grow = 0) {
  const grown = { x: box.x - grow, y: box.y - grow, w: box.w + grow * 2, h: box.h + grow * 2 };
  if (shape === 'circle') {
    ctx.beginPath();
    ctx.arc(box.x + box.w / 2, box.y + box.h / 2, box.w / 2 + grow, 0, Math.PI * 2);
    ctx.closePath();
  } else roundedRect(ctx, grown, radius + grow);
}

function verticalGradient(ctx: CanvasRenderingContext2D, top: number, bottom: number, stops: readonly string[]) {
  const gradient = ctx.createLinearGradient(0, top, 0, bottom);
  stops.forEach((color, index) => gradient.addColorStop(stops.length === 1 ? 0 : index / (stops.length - 1), color));
  return gradient;
}

/** 24 × 24 chiziqli belgi: markazi (cx, cy), o'lchami `size` */
function drawIcon(
  ctx: CanvasRenderingContext2D,
  paths: readonly string[],
  cx: number,
  cy: number,
  size: number,
  color: string,
  width: number,
) {
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const d of paths) ctx.stroke(new Path2D(d));
  ctx.restore();
}

/**
 * Bannerni chizish. `ctx` ning o'lchovi 1200 × 1500 koordinatalarga moslangan bo'lishi kerak (`scale` — haqiqiy
 * piksel / banner birligi: soya xiralashuvi transformatsiyaga bo'ysunmaydi, shuning uchun alohida beriladi).
 */
export function drawBanner(
  ctx: CanvasRenderingContext2D,
  design: BannerDesign,
  photo: BannerPhoto,
  texts: BannerTexts,
  fit: PhotoFit,
  scale = 1,
) {
  const features = texts.features.filter((feature) => feature.text.trim());
  const scene = sceneFor(design.layout, features.length);
  const shadow = (color: string, blur: number, offsetY = 0) => {
    ctx.shadowColor = color;
    ctx.shadowBlur = blur * scale;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = offsetY * scale;
  };
  const noShadow = () => shadow('rgba(0, 0, 0, 0)', 0);
  const measureAt =
    (font: (size: number) => string): MeasureAt =>
    (text, size) => {
      ctx.font = font(size);
      return ctx.measureText(text).width;
    };
  const textShadow = design.dark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(22, 59, 34, 0.14)';

  // Fon: yuqori markazdan tarqaladigan ellips
  ctx.save();
  ctx.translate(BANNER_WIDTH / 2, 0);
  ctx.scale(1.2, 1);
  const background = ctx.createRadialGradient(0, 0, 0, 0, 0, BANNER_HEIGHT * 0.8);
  background.addColorStop(0, design.background[0]);
  background.addColorStop(0.7, design.background[1]);
  background.addColorStop(1, design.background[1]);
  ctx.fillStyle = background;
  ctx.fillRect(-BANNER_WIDTH, 0, BANNER_WIDTH * 2, BANNER_HEIGHT);
  ctx.restore();

  for (const spot of BOKEH) {
    const glow = ctx.createRadialGradient(spot.x, spot.y, 0, spot.x, spot.y, spot.r);
    glow.addColorStop(0, design.glow);
    glow.addColorStop(0.7, 'rgba(0, 0, 0, 0)');
    ctx.save();
    ctx.globalAlpha = spot.alpha;
    ctx.fillStyle = glow;
    ctx.fillRect(spot.x - spot.r, spot.y - spot.r, spot.r * 2, spot.r * 2);
    ctx.restore();
  }

  // Logotip va ikki yonidagi chiziqlar
  const logoWidth = 320;
  const logoHeight = (logoWidth * LOGO_VIEWBOX.h) / LOGO_VIEWBOX.w;
  const logoTop = 58;
  const ruleY = logoTop + logoHeight / 2;
  const [accentTop, accentBottom] = design.accent;
  for (const [from, to] of [
    [110, 410],
    [1090, 790],
  ] as const) {
    const rule = ctx.createLinearGradient(from, 0, to, 0);
    rule.addColorStop(0, 'rgba(0, 0, 0, 0)');
    rule.addColorStop(1, accentTop);
    ctx.fillStyle = rule;
    ctx.fillRect(Math.min(from, to), ruleY - 1, Math.abs(to - from), 2);
  }
  ctx.save();
  ctx.translate(BANNER_WIDTH / 2 - logoWidth / 2, logoTop);
  ctx.scale(logoWidth / LOGO_VIEWBOX.w, logoWidth / LOGO_VIEWBOX.w);
  if (design.dark) shadow('rgba(0, 0, 0, 0.5)', 14, 4);
  for (const part of LOGO_PARTS) {
    ctx.fillStyle = design.dark ? part.dark : part.light;
    ctx.fill(new Path2D(part.d));
  }
  ctx.restore();
  noShadow();

  // Sarlavha (katta harflar, oxirgi so'zi — urg'u rangida) va yorliq
  const titleFont = (size: number) => `italic 900 ${size}px ${FONT}`;
  const tagFont = (size: number) => `800 ${size}px ${FONT}`;
  const title = texts.title.trim().toUpperCase();
  const tag = texts.tag.trim();
  const headerHeight = scene.header.bottom - scene.header.top;
  let tagSize = 38;
  let tagText = tag;
  if (tag) {
    const tagMeasure = measureAt(tagFont);
    while (tagSize > 26 && tagMeasure(tag, tagSize) > 1000) tagSize -= 1;
    // Eng kichik shriftda ham sig'masa — oxiri «…» bilan (harf bo'yicha: emoji yarmi qolmasin)
    if (tagMeasure(tag, tagSize) > 1000) {
      while ([...tagText].length > 1 && tagMeasure(`${tagText}…`, tagSize) > 1000) tagText = dropLastChar(tagText);
      tagText = `${tagText}…`;
    }
  }
  const tagHeight = tag ? tagSize + 28 : 0;
  const tagGap = tag ? 28 : 0;
  const lineHeight = 0.95;
  const fitted = fitTitle(title, measureAt(titleFont), {
    maxWidth: 1080,
    maxHeight: headerHeight - tagHeight - tagGap,
    maxLines: 3,
    maxSize: 118,
    minSize: 48,
    lineHeight,
  });
  const titleHeight = fitted.lines.length * fitted.size * lineHeight;
  const blockHeight = titleHeight + (fitted.lines.length ? tagGap : 0) + tagHeight;
  let cursor = scene.header.top + (headerHeight - blockHeight) / 2;
  const allWords = fitted.lines.flat();
  const accentFrom = allWords.length > 1 ? allWords.length - 1 : 0;
  let wordIndex = 0;
  ctx.font = titleFont(fitted.size);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  const space = ctx.measureText(' ').width;
  for (const line of fitted.lines) {
    const lineTop = cursor;
    const baseline = lineTop + ((lineHeight + 0.7) / 2) * fitted.size;
    const widths = line.map((word) => ctx.measureText(word).width);
    const lineWidth = widths.reduce((sum, width) => sum + width, 0) + space * (line.length - 1);
    let x = BANNER_WIDTH / 2 - lineWidth / 2;
    line.forEach((word, index) => {
      const accent = wordIndex >= accentFrom;
      shadow(textShadow, 24, 6);
      ctx.fillStyle = accent
        ? verticalGradient(
            ctx,
            lineTop,
            lineTop + fitted.size * lineHeight,
            design.dark ? ['#ffffff', accentTop, accentBottom] : [accentTop, accentBottom],
          )
        : design.ink;
      ctx.fillText(word, x, baseline);
      x += (widths[index] ?? 0) + space;
      wordIndex++;
    });
    cursor += fitted.size * lineHeight;
  }
  noShadow();
  if (tag) {
    cursor += fitted.lines.length ? tagGap : 0;
    ctx.font = tagFont(tagSize);
    const width = ctx.measureText(tagText).width + 76;
    const pill = { x: BANNER_WIDTH / 2 - width / 2, y: cursor, w: width, h: tagHeight };
    shadow(design.glow, 30, 10);
    ctx.fillStyle = verticalGradient(ctx, pill.y, pill.y + pill.h, design.accent);
    roundedRect(ctx, pill, pill.h / 2);
    ctx.fill();
    noShadow();
    ctx.fillStyle = design.tagInk;
    ctx.textAlign = 'center';
    ctx.fillText(tagText, BANNER_WIDTH / 2, pill.y + (pill.h + 0.7 * tagSize) / 2);
    ctx.textAlign = 'left';
  }

  // Surat: soya, nur, ichida — surat, chetida — urg'u halqasi
  const { photo: place } = scene;
  ctx.save();
  shapePath(ctx, place, place.shape, place.radius);
  ctx.fillStyle = photo.edge;
  shadow(design.dark ? 'rgba(0, 0, 0, 0.6)' : 'rgba(22, 59, 34, 0.22)', 60, 30);
  ctx.fill();
  shadow(design.glow, 70);
  ctx.fill();
  noShadow();
  ctx.clip();
  const mode = resolveFit(fit, photo.width / photo.height, place.w / place.h);
  if (mode === 'cover') {
    const source = coverSource(photo.width, photo.height, place);
    ctx.drawImage(photo.image, source.x, source.y, source.w, source.h, place.x, place.y, place.w, place.h);
  } else {
    drawBackdrop(ctx, photo, place, scale);
    const target = containTarget(photo.width, photo.height, place);
    shadow('rgba(0, 0, 0, 0.18)', 30, 8);
    ctx.drawImage(photo.image, 0, 0, photo.width, photo.height, target.x, target.y, target.w, target.h);
    noShadow();
  }
  ctx.restore();
  shapePath(ctx, place, place.shape, place.radius, 2);
  ctx.strokeStyle = accentTop;
  ctx.lineWidth = 4;
  ctx.stroke();

  // Afzalliklar: belgi doirasi va matn
  const row = scene.features.direction === 'row';
  const iconSize = row ? 72 : 86;
  const gap = row ? 14 : 16;
  const featureFont = (size: number) => `700 ${size}px ${FONT}`;
  scene.features.cells.forEach((cell, index) => {
    const feature = features[index];
    if (!feature) return;
    const textWidth = cell.w - iconSize - gap;
    const paragraph = fitParagraph(feature.text.trim(), measureAt(featureFont), {
      maxWidth: textWidth,
      maxLines: row ? 3 : 4,
      maxSize: row ? 26 : 28,
      minSize: row ? 18 : 20,
    });
    ctx.font = featureFont(paragraph.size);
    const usedWidth = Math.max(0, ...paragraph.lines.map((line) => ctx.measureText(line).width));
    const left = row ? cell.x + (cell.w - (iconSize + gap + usedWidth)) / 2 : cell.x;
    const cy = cell.y + cell.h / 2;
    const cx = left + iconSize / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, iconSize / 2 - 1.5, 0, Math.PI * 2);
    shadow(design.glow, 24);
    ctx.fillStyle = design.chip;
    ctx.fill();
    noShadow();
    ctx.strokeStyle = accentTop;
    ctx.lineWidth = 3;
    ctx.stroke();
    drawIcon(ctx, iconPaths(feature.icon), cx, cy, iconSize * 0.51, design.dark ? accentTop : accentBottom, 2.2);
    const lineStep = paragraph.size * 1.15;
    let baseline = cy - (lineStep * paragraph.lines.length) / 2 + (lineStep + 0.7 * paragraph.size) / 2;
    ctx.fillStyle = design.ink;
    if (design.dark) shadow('rgba(0, 0, 0, 0.45)', 10, 2);
    for (const line of paragraph.lines) {
      ctx.fillText(line, left + iconSize + gap, baseline);
      baseline += lineStep;
    }
    noShadow();
  });

  // «tarvuzmarket.uz»
  const label = siteLabel();
  ctx.font = `900 42px ${FONT}`;
  const labelWidth = ctx.measureText(label).width;
  const ctaWidth = 46 + 44 + 16 + labelWidth + 46;
  const cta = { x: BANNER_WIDTH / 2 - ctaWidth / 2, y: scene.ctaTop, w: ctaWidth, h: 82 };
  shadow(design.glow, 36, 12);
  ctx.fillStyle = verticalGradient(ctx, cta.y, cta.y + cta.h, design.cta);
  roundedRect(ctx, cta, 22);
  ctx.fill();
  noShadow();
  drawIcon(ctx, CART_ICON_PATHS, cta.x + 46 + 22, cta.y + cta.h / 2, 44, design.ctaInk, 2.6);
  ctx.fillStyle = design.ctaInk;
  ctx.fillText(label, cta.x + 46 + 44 + 16, cta.y + (cta.h + 0.7 * 42) / 2);
}

/**
 * Surat butunligicha joylashganda bo'sh joy — o'sha suratning xira, kattalashtirilgan nusxasi va chetidagi rangdagi
 * parda (kulrang tekis maydon o'rniga). Brauzer `ctx.filter` ni bilmasa (eski Safari) — kichraytirib cho'zish bilan xira.
 */
function drawBackdrop(ctx: CanvasRenderingContext2D, photo: BannerPhoto, place: Box, scale: number) {
  const margin = 80;
  const box = { x: place.x - margin, y: place.y - margin, w: place.w + margin * 2, h: place.h + margin * 2 };
  const source = coverSource(photo.width, photo.height, box);
  ctx.save();
  if (typeof ctx.filter === 'string') {
    ctx.filter = `blur(${Math.max(1, Math.round(36 * scale))}px)`;
    ctx.drawImage(photo.image, source.x, source.y, source.w, source.h, box.x, box.y, box.w, box.h);
  } else {
    // Ikki bosqich (24 → 96 → asl o'lcham): bir bosqichdagidan silliqroq
    const tiny = document.createElement('canvas');
    tiny.width = 24;
    tiny.height = Math.max(1, Math.round((24 * box.h) / box.w));
    const small = document.createElement('canvas');
    small.width = 96;
    small.height = Math.max(1, Math.round((96 * box.h) / box.w));
    const tinyCtx = tiny.getContext('2d');
    const smallCtx = small.getContext('2d');
    if (tinyCtx && smallCtx) {
      tinyCtx.drawImage(photo.image, source.x, source.y, source.w, source.h, 0, 0, tiny.width, tiny.height);
      smallCtx.imageSmoothingQuality = 'high';
      smallCtx.drawImage(tiny, 0, 0, small.width, small.height);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(small, box.x, box.y, box.w, box.h);
    }
  }
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = photo.edge;
  ctx.fillRect(place.x, place.y, place.w, place.h);
  ctx.restore();
}

const iconPaths = (icon: keyof typeof BANNER_ICON_PATHS) => BANNER_ICON_PATHS[icon] ?? BANNER_ICON_PATHS.spark;

/** Bannerni `scale` o'lchamda chizilgan canvas (1 — 1200 × 1500, oldindan ko'rishga — kichikroq) */
export function renderBanner(
  design: BannerDesign,
  photo: BannerPhoto,
  texts: BannerTexts,
  fit: PhotoFit,
  scale = 1,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(BANNER_WIDTH * scale);
  canvas.height = Math.round(BANNER_HEIGHT * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Brauzer rasm chiza olmayapti');
  ctx.scale(canvas.width / BANNER_WIDTH, canvas.height / BANNER_HEIGHT);
  ctx.imageSmoothingQuality = 'high';
  drawBanner(ctx, design, photo, texts, fit, scale);
  return canvas;
}

/** Oldindan ko'rish (kichik JPEG, `data:` manzil) */
export function bannerPreview(design: BannerDesign, photo: BannerPhoto, texts: BannerTexts, fit: PhotoFit): string {
  return renderBanner(design, photo, texts, fit, 0.4).toDataURL('image/jpeg', 0.86);
}

/** Yuklanadigan banner: 1200 × 1500 JPEG */
export function bannerFile(
  design: BannerDesign,
  photo: BannerPhoto,
  texts: BannerTexts,
  fit: PhotoFit,
  name: string,
): Promise<File> {
  const canvas = renderBanner(design, photo, texts, fit, 1);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Bannerni saqlab boʻlmadi'));
          return;
        }
        resolve(new File([blob], name, { type: 'image/jpeg' }));
      },
      'image/jpeg',
      0.92,
    );
  });
}
