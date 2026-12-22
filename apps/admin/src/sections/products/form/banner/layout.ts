import { BANNER_WIDTH, type BannerLayout, type PhotoFit } from './designs';

/**
 * Banner geometriyasi va matnni joylash — brauzersiz (canvas'siz) hisoblanadi, shuning uchun alohida tekshiriladi.
 * Hamma o'lchov 1200 × 1500 banner koordinatalarida.
 */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Berilgan shrift o'lchamida matn kengligi (canvas `measureText`) */
export type MeasureAt = (text: string, size: number) => number;

export interface Scene {
  /** Sarlavha va yorliq shu oraliqda, o'rtasida */
  header: { top: number; bottom: number };
  photo: Box & { shape: 'rounded' | 'circle'; radius: number };
  /** Afzalliklar: har biriga bitta katak (soniga qarab) */
  features: { direction: 'column' | 'row'; cells: Box[] };
  /** «tarvuzmarket.uz» tugmasining yuqori cheti */
  ctaTop: number;
}

const HEADER = { top: 140, bottom: 440 };
const CTA_TOP = 1366;

/** Afzalliklar katagi: ustun — bo'yiga teng bo'linadi, qator — eniga */
function cells(area: Box, count: number, direction: 'column' | 'row'): Box[] {
  if (count <= 0) return [];
  if (direction === 'column') {
    const h = area.h / count;
    return Array.from({ length: count }, (_, index) => ({ x: area.x, y: area.y + h * index, w: area.w, h }));
  }
  const gap = 24;
  const w = (area.w - gap * (count - 1)) / count;
  return Array.from({ length: count }, (_, index) => ({ x: area.x + (w + gap) * index, y: area.y, w, h: area.h }));
}

export function sceneFor(layout: BannerLayout, featureCount: number): Scene {
  switch (layout) {
    case 'left':
      return {
        header: HEADER,
        photo: { x: 60, y: 470, w: 790, h: 830, shape: 'rounded', radius: 40 },
        features: { direction: 'column', cells: cells({ x: 874, y: 470, w: 290, h: 830 }, featureCount, 'column') },
        ctaTop: CTA_TOP,
      };
    case 'right':
      return {
        header: HEADER,
        photo: { x: 350, y: 470, w: 790, h: 830, shape: 'rounded', radius: 40 },
        features: { direction: 'column', cells: cells({ x: 40, y: 470, w: 290, h: 830 }, featureCount, 'column') },
        ctaTop: CTA_TOP,
      };
    case 'wide':
      return {
        header: HEADER,
        photo: { x: 60, y: 470, w: 1080, h: 690, shape: 'rounded', radius: 40 },
        features: { direction: 'row', cells: cells({ x: 60, y: 1186, w: 1080, h: 150 }, featureCount, 'row') },
        ctaTop: CTA_TOP,
      };
    case 'circle':
      return {
        header: HEADER,
        photo: { x: 250, y: 474, w: 700, h: 700, shape: 'circle', radius: 350 },
        features: { direction: 'row', cells: cells({ x: 60, y: 1200, w: 1080, h: 140 }, featureCount, 'row') },
        ctaTop: CTA_TOP,
      };
  }
}

/** Bezak dog'lari: markazi, radiusi, shaffofligi (qo'lda yasalgan bannerlardagi kabi) */
export const BOKEH = [
  { x: 100, y: 680, r: 260, alpha: 0.55 },
  { x: BANNER_WIDTH - 70, y: 330, r: 210, alpha: 0.55 },
  { x: BANNER_WIDTH - 270, y: 1270, r: 150, alpha: 0.35 },
] as const;

// --- matn -----------------------------------------------------------------------

const words = (text: string) => text.split(/\s+/).filter(Boolean);

/**
 * So'zlarni qatorlarga bo'lish (kenglik `maxWidth` dan oshmasin). Sig'masa (qator ko'p yoki bitta so'z o'zi
 * kengroq) — `null`.
 */
export function wrapWords(
  list: readonly string[],
  measure: (text: string) => number,
  maxWidth: number,
  maxLines: number,
): string[][] | null {
  const lines: string[][] = [];
  let line: string[] = [];
  for (const word of list) {
    if (measure(word) > maxWidth) return null;
    const candidate = [...line, word];
    if (line.length && measure(candidate.join(' ')) > maxWidth) {
      lines.push(line);
      line = [word];
    } else line = candidate;
  }
  if (line.length) lines.push(line);
  return lines.length <= maxLines ? lines : null;
}

export interface TitleFit {
  size: number;
  lines: string[][];
}

/**
 * Sarlavha: eng katta shrift (`maxSize` dan pastga) — `maxLines` qatorga va `maxHeight` balandlikka sig'adigani.
 * Hech biri sig'masa — eng kichik shriftda, ortiqcha so'zlar oxirgi qatorga «…» bilan qisqartiriladi.
 */
export function fitTitle(
  text: string,
  measureAt: MeasureAt,
  options: {
    maxWidth: number;
    maxHeight: number;
    maxLines: number;
    maxSize: number;
    minSize: number;
    lineHeight: number;
  },
): TitleFit {
  const list = words(text);
  if (!list.length) return { size: options.maxSize, lines: [] };
  for (let size = options.maxSize; size >= options.minSize; size -= 2) {
    const linesAllowed = Math.min(options.maxLines, Math.floor(options.maxHeight / (size * options.lineHeight)));
    if (linesAllowed < 1) continue;
    const lines = wrapWords(list, (part) => measureAt(part, size), options.maxWidth, linesAllowed);
    if (lines) return { size, lines };
  }
  const size = options.minSize;
  const linesAllowed = Math.max(
    1,
    Math.min(options.maxLines, Math.floor(options.maxHeight / (size * options.lineHeight))),
  );
  const lines = clampLines(list, (part) => measureAt(part, size), options.maxWidth, linesAllowed);
  return { size, lines: lines.map((line) => line.split(' ')) };
}

/** Juda uzun so'zni harflari bo'yicha bo'lish (kenglikka sig'guncha) */
function splitLongWord(word: string, measure: (text: string) => number, maxWidth: number): string[] {
  const parts: string[] = [];
  let part = '';
  for (const char of word) {
    if (part && measure(part + char) > maxWidth) {
      parts.push(part);
      part = char;
    } else part += char;
  }
  if (part) parts.push(part);
  return parts;
}

/** Oxirgi harfni olib tashlash (emoji kabi ikki qismli belgi butunligicha) va oxiridagi bo'shliqni */
export const dropLastChar = (text: string) => [...text].slice(0, -1).join('').trimEnd();

/** Qatorlarga bo'lish, ko'pi bilan `maxLines`; sig'maganining oxiri «…» bilan */
export function clampLines(
  list: readonly string[],
  measure: (text: string) => number,
  maxWidth: number,
  maxLines: number,
): string[] {
  const pieces = list.flatMap((word) => (measure(word) > maxWidth ? splitLongWord(word, measure, maxWidth) : [word]));
  const lines: string[] = [];
  let line = '';
  let index = 0;
  for (; index < pieces.length; index++) {
    const piece = pieces[index] ?? '';
    const candidate = line ? `${line} ${piece}` : piece;
    if (line && measure(candidate) > maxWidth) {
      lines.push(line);
      line = piece;
      if (lines.length === maxLines) break;
    } else line = candidate;
  }
  if (lines.length < maxLines) {
    if (line) lines.push(line);
    return lines;
  }
  // Sig'madi: oxirgi qatorga «…»
  let last = lines[maxLines - 1] ?? '';
  while (last && measure(`${last}…`) > maxWidth) last = dropLastChar(last);
  lines[maxLines - 1] = `${last}…`;
  return lines;
}

export interface ParagraphFit {
  size: number;
  lines: string[];
}

/** Afzallik matni: eng katta shrift — so'z bo'linmasdan `maxLines` ga sig'adigani; bo'lmasa eng kichigida qisqartirib */
export function fitParagraph(
  text: string,
  measureAt: MeasureAt,
  options: { maxWidth: number; maxLines: number; maxSize: number; minSize: number },
): ParagraphFit {
  const list = words(text);
  if (!list.length) return { size: options.maxSize, lines: [] };
  for (let size = options.maxSize; size >= options.minSize; size -= 1) {
    const lines = wrapWords(list, (part) => measureAt(part, size), options.maxWidth, options.maxLines);
    if (lines) return { size, lines: lines.map((line) => line.join(' ')) };
  }
  const size = options.minSize;
  return { size, lines: clampLines(list, (part) => measureAt(part, size), options.maxWidth, options.maxLines) };
}

// --- surat ----------------------------------------------------------------------

/**
 * `auto`: surat nisbati joynikiga yaqin bo'lsa — to'ldiradi (ozgina kesiladi), uzoq bo'lsa — butunligicha (mahsulot
 * kesilib qolmasin), bo'sh joy suratning chetidagi rang bilan to'ldiriladi.
 */
export function resolveFit(fit: PhotoFit, photoAspect: number, boxAspect: number): 'cover' | 'contain' {
  if (fit !== 'auto') return fit;
  if (!Number.isFinite(photoAspect) || photoAspect <= 0) return 'contain';
  const ratio = photoAspect / boxAspect;
  return ratio > 1.3 || ratio < 1 / 1.3 ? 'contain' : 'cover';
}

/** `cover`: suratning qaysi qismi olinadi (o'rtasidan) */
export function coverSource(width: number, height: number, box: Box): Box {
  const scale = Math.max(box.w / width, box.h / height);
  const w = box.w / scale;
  const h = box.h / scale;
  return { x: (width - w) / 2, y: (height - h) / 2, w, h };
}

/** `contain`: surat joyning qayeriga chiziladi (o'rtada, butunligicha) */
export function containTarget(width: number, height: number, box: Box): Box {
  const scale = Math.min(box.w / width, box.h / height);
  const w = width * scale;
  const h = height * scale;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}
