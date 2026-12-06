import { buttonHref, contentLink, cssColor, instagramVideo, mediaSrc, youtubeVideo } from './editor-links.js';
import { docHasContent } from './editor-doc.js';
import {
  BUTTON_DEFAULT_TEXT,
  BUTTON_KINDS,
  type ButtonKind,
  CALLOUT_VARIANTS,
  DANGEROUS_NODES,
  EDITOR_LIMITS,
  type EditorDoc,
  EditorContentError,
  type EditorMark,
  type EditorNode,
  IMAGE_ALIGNS,
  INLINE_NODES,
  LINK_RELS,
  ORDERED_LIST_TYPES,
  RemovedLog,
  type RemovedItem,
  TEXT_ALIGNS,
} from './editor.schema.js';

export interface SanitizeOptions {
  /** O'z xotiramizning ochiq manzili, `/` bilan tugaydi (`StorageService.publicUrl('')`) */
  mediaBase: string;
  /** Saytga chiqarishda: boshqa (eski) ochiq manzildagi media ham joriy manzilga o'giriladi */
  anyMediaHost?: boolean;
  /** Umumiy blok (`sharedBlock`) saqlanadimi — faqat mahsulot matnida; boshqa joyda oddiy blokka aylanadi */
  sharedBlocks?: boolean;
}

export interface SanitizeResult {
  /** Toza hujjat; ko'rinadigan narsa qolmasa — null */
  doc: EditorDoc | null;
  removed: RemovedItem[];
}

type Raw = Record<string, unknown>;
type Attrs = Record<string, unknown>;

const isObject = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value);
const attrsOf = (raw: Raw): Raw => (isObject(raw.attrs) ? raw.attrs : {});
const has = (attrs: Raw, key: string) => Object.prototype.hasOwnProperty.call(attrs, key);
const oneOf = <T extends string>(list: readonly T[], value: unknown): value is T => typeof value === 'string' && (list as readonly string[]).includes(value);
const withAttrs = (attrs: Attrs) => (Object.keys(attrs).length ? { attrs } : {});

function int(value: unknown, min: number, max: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null;
}

/** Boshqaruv belgilari olib tashlanadi; qator ko'chirish — bo'sh joy (matn ichida yangi qator — hardBreak) */
export function cleanText(value: string): string {
  // eslint-disable-next-line no-control-regex -- boshqaruv belgilari
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/[\t\n\r\u2028\u2029]/g, ' ');
}

function shortText(value: unknown): string | null {
  return typeof value === 'string' ? cleanText(value).slice(0, EDITOR_LIMITS.maxTextAttr) : null;
}

/** Rasm o'lchami: px (son) yoki «50%» / «300px» */
function dimension(value: unknown): number | string | null {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 && value <= 10_000 ? value : null;
  if (typeof value === 'string' && /^\d{1,4}(\.\d{1,2})?(px|%)?$/.test(value)) return value;
  return null;
}

function colwidth(value: unknown, colspan: number): number[] | null {
  if (!Array.isArray(value) || value.length !== colspan) return null;
  return value.every((width) => int(width, 1, 5000) !== null) ? (value as number[]) : null;
}

const isInline = (node: EditorNode) => INLINE_NODES.has(node.type);
const visible = (run: EditorNode[]) => run.some((node) => node.type === 'hardBreak' || (node.text ?? '').trim() !== '');
const sameMarks = (a?: EditorMark[], b?: EditorMark[]) => JSON.stringify(a ?? []) === JSON.stringify(b ?? []);

/** Yonma-yon bir xil belgili matnlar birlashadi (ProseMirror qoidasi) */
function mergeText(nodes: EditorNode[]): EditorNode[] {
  const out: EditorNode[] = [];
  for (const node of nodes) {
    const last = out.at(-1);
    if (node.type === 'text' && last?.type === 'text' && sameMarks(last.marks, node.marks)) {
      out[out.length - 1] = { ...last, text: `${last.text}${node.text}` };
    } else {
      out.push(node);
    }
  }
  return out;
}

/** Matn ichidagi tugunlar ketma-ketligi paragrafga o'raladi (faqat bo'sh joydan iborat bo'lsa — tashlanadi) */
function blockify(nodes: EditorNode[], onWrap?: () => void): EditorNode[] {
  const out: EditorNode[] = [];
  let run: EditorNode[] = [];
  const flush = () => {
    if (visible(run)) {
      out.push({ type: 'paragraph', content: mergeText(run) });
      onWrap?.();
    }
    run = [];
  };
  for (const node of nodes) {
    if (isInline(node)) run.push(node);
    else {
      flush();
      out.push(node);
    }
  }
  flush();
  return out;
}

/** Faqat matn (masalan, savol-javob sarlavhasi): ichidagi bloklarning matni olinadi */
function flattenText(node: EditorNode): EditorNode[] {
  if (node.type === 'text') return [node];
  if (node.type === 'hardBreak') return [{ type: 'text', text: ' ' }];
  return (node.content ?? []).flatMap(flattenText);
}

function inferKind(href: unknown): ButtonKind {
  const value = typeof href === 'string' ? href.trim() : '';
  if (/^(?:https?:\/\/)?(?:t\.me|telegram\.me)\//.test(value) || value.startsWith('@')) return 'telegram';
  if (value.startsWith('tel:')) return 'phone';
  if (/^(?:https?:\/\/)?(?:wa\.me|api\.whatsapp\.com)\//.test(value)) return 'whatsapp';
  return 'link';
}

class Sanitizer {
  private nodes = 0;

  constructor(
    private readonly options: SanitizeOptions,
    readonly log: RemovedLog,
  ) {}

  doc(input: unknown): EditorDoc | null {
    if (!isObject(input) || input.type !== 'doc') throw new EditorContentError('Muharrir hujjati kutilgan ({ type: "doc", content: [...] })');
    const doc: EditorDoc = { type: 'doc', content: this.blocks(input, 0, true) };
    return docHasContent(doc) ? doc : null;
  }

  // ───────────── Umumiy ─────────────

  private enter(depth: number) {
    if (depth > EDITOR_LIMITS.maxDepth) {
      throw new EditorContentError(`Matn juda chuqur joylashgan: ichma-ich ${EDITOR_LIMITS.maxDepth} qavatdan ko'p`);
    }
    if (++this.nodes > EDITOR_LIMITS.maxNodes) {
      throw new EditorContentError(`Matn juda katta: ko'pi bilan ${EDITOR_LIMITS.maxNodes.toLocaleString('ru-RU')} ta element`);
    }
  }

  private children(raw: Raw): unknown[] {
    return Array.isArray(raw.content) ? raw.content : [];
  }

  /** Bitta tugun → 0, 1 yoki bir nechta toza tugun (blok yoki matn ichidagi) */
  private node(raw: unknown, depth: number, top = false): EditorNode[] {
    if (!isObject(raw) || typeof raw.type !== 'string') {
      this.log.add('STRUCTURE');
      return [];
    }
    this.enter(depth);
    switch (raw.type) {
      case 'text':
        return this.text(raw);
      case 'hardBreak':
        return [{ type: 'hardBreak' }];
      case 'paragraph':
        return this.textblock(raw, depth, 'paragraph', this.align(attrsOf(raw)));
      case 'heading':
        return this.textblock(raw, depth, 'heading', this.headingAttrs(attrsOf(raw)));
      case 'bulletList':
      case 'orderedList':
        return this.list(raw, depth);
      case 'blockquote':
        return this.container(raw, depth, 'blockquote', {});
      case 'callout':
        return this.container(raw, depth, 'callout', this.calloutAttrs(attrsOf(raw)));
      case 'horizontalRule':
        return [{ type: 'horizontalRule' }];
      case 'details':
        return this.details(raw, depth);
      case 'table':
        return this.table(raw, depth);
      case 'image':
        return this.image(raw);
      case 'gallery':
        return this.gallery(raw, depth);
      case 'youtube':
        return this.youtube(raw);
      case 'instagram':
        return this.instagram(raw);
      case 'video':
        return this.video(raw);
      case 'button':
        return this.button(raw);
      case 'sharedBlock':
        return this.sharedBlock(raw, depth, top);
      // Joyidan tashqaridagi qismlar — ichidagi matn saqlanadi
      case 'listItem':
      case 'detailsContent':
      case 'tableRow':
      case 'tableCell':
      case 'tableHeader':
        this.log.add('STRUCTURE');
        return this.blocks(raw, depth);
      case 'detailsSummary':
        this.log.add('STRUCTURE');
        return this.textblock(raw, depth, 'paragraph', {});
      default:
        if (DANGEROUS_NODES.has(raw.type)) {
          this.log.add('SCRIPT');
          return [];
        }
        this.log.add('UNKNOWN_NODE');
        return this.children(raw).flatMap((child) => this.node(child, depth + 1));
    }
  }

  /** Blok ichi (hujjat, iqtibos, ro'yxat bandi, katak…): matn ketma-ketligi paragrafga o'raladi */
  private blocks(raw: Raw, depth: number, top = false): EditorNode[] {
    const nodes = this.children(raw).flatMap((child) => this.node(child, depth + 1, top));
    return blockify(nodes, () => this.log.add('STRUCTURE'));
  }

  // ───────────── Matn ─────────────

  private text(raw: Raw): EditorNode[] {
    if (typeof raw.text !== 'string') return [];
    const text = cleanText(raw.text);
    if (!text) return [];
    const marks = this.marks(raw.marks);
    return [marks ? { type: 'text', text, marks } : { type: 'text', text }];
  }

  private marks(raw: unknown): EditorMark[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    const out: EditorMark[] = [];
    for (const item of raw) {
      if (!isObject(item) || typeof item.type !== 'string') continue;
      const mark = this.mark(item);
      if (mark && !out.some((existing) => existing.type === mark.type)) out.push(mark);
    }
    return out.length ? out : undefined;
  }

  private mark(raw: Raw): EditorMark | null {
    const attrs = attrsOf(raw);
    switch (raw.type) {
      case 'bold':
      case 'italic':
      case 'underline':
      case 'strike':
        return { type: raw.type };
      case 'link': {
        const href = contentLink(attrs.href);
        if (!href) {
          this.log.add('UNSAFE_LINK');
          return null;
        }
        const out: Attrs = { href };
        if (has(attrs, 'target')) out.target = attrs.target === '_blank' ? '_blank' : null;
        if (has(attrs, 'rel')) {
          const rel = typeof attrs.rel === 'string' ? attrs.rel.split(/\s+/).filter((token) => LINK_RELS.has(token)) : [];
          out.rel = rel.length ? rel.join(' ') : null;
        }
        if (has(attrs, 'class')) out.class = null;
        return { type: 'link', attrs: out };
      }
      case 'textStyle': {
        if (Object.entries(attrs).some(([key, value]) => key !== 'color' && value !== null && value !== undefined)) this.log.add('FORMAT');
        const color = cssColor(attrs.color);
        return color ? { type: 'textStyle', attrs: { color } } : null;
      }
      case 'highlight': {
        if (!has(attrs, 'color') || attrs.color === null) return { type: 'highlight', ...withAttrs(has(attrs, 'color') ? { color: null } : {}) };
        const color = cssColor(attrs.color);
        if (!color) {
          this.log.add('FORMAT');
          return null;
        }
        return { type: 'highlight', attrs: { color } };
      }
      default:
        // code, subscript, fontFamily, fontSize… — muharrirda yo'q formatlash
        this.log.add('FORMAT');
        return null;
    }
  }

  /** Paragraf/sarlavha: ichida blok (rasm, ro'yxat…) bo'lsa — bo'linadi, blok yonma-yon chiqadi */
  private textblock(raw: Raw, depth: number, type: 'paragraph' | 'heading', attrs: Attrs): EditorNode[] {
    const make = (content: EditorNode[]): EditorNode => ({ type, ...withAttrs(attrs), ...(content.length ? { content: mergeText(content) } : {}) });
    const out: EditorNode[] = [];
    let run: EditorNode[] = [];
    let split = false;
    for (const child of this.children(raw)) {
      for (const item of this.node(child, depth + 1)) {
        if (isInline(item)) {
          run.push(item);
          continue;
        }
        split = true;
        if (visible(run)) out.push(make(run));
        run = [];
        out.push(item);
      }
    }
    if (!split) return [make(run)];
    if (visible(run)) out.push(make(run));
    this.log.add('STRUCTURE');
    return out;
  }

  private align(attrs: Raw): Attrs {
    if (!has(attrs, 'textAlign')) return {};
    if (attrs.textAlign !== null && !oneOf(TEXT_ALIGNS, attrs.textAlign)) this.log.add('FORMAT');
    return { textAlign: oneOf(TEXT_ALIGNS, attrs.textAlign) ? attrs.textAlign : null };
  }

  private headingAttrs(attrs: Raw): Attrs {
    // H2–H4 (TZ 6.1): H1 — sahifa sarlavhasi, H5/H6 — H4
    const level = typeof attrs.level === 'number' && Number.isInteger(attrs.level) ? Math.min(4, Math.max(2, attrs.level)) : 2;
    if (level !== attrs.level) this.log.add('FORMAT');
    return { level, ...this.align(attrs) };
  }

  // ───────────── Bloklar ─────────────

  private container(raw: Raw, depth: number, type: string, attrs: Attrs): EditorNode[] {
    const content = this.blocks(raw, depth);
    return [{ type, ...withAttrs(attrs), content: content.length ? content : [{ type: 'paragraph' }] }];
  }

  private calloutAttrs(attrs: Raw): Attrs {
    if (!has(attrs, 'variant')) return {};
    if (!oneOf(CALLOUT_VARIANTS, attrs.variant)) this.log.add('FORMAT');
    return { variant: oneOf(CALLOUT_VARIANTS, attrs.variant) ? attrs.variant : 'info' };
  }

  private list(raw: Raw, depth: number): EditorNode[] {
    const items: EditorNode[] = [];
    for (const child of this.children(raw)) {
      if (isObject(child) && child.type === 'listItem') {
        this.enter(depth + 1);
        items.push(this.listItem(this.blocks(child, depth + 1)));
        continue;
      }
      const nodes = this.node(child, depth + 1);
      if (!nodes.length) continue;
      this.log.add('STRUCTURE');
      // <ul><li>a</li><ul>…</ul></ul> — ichki ro'yxat oldingi bandga qo'shiladi
      const last = items.at(-1);
      if (last && nodes.every((node) => node.type === 'bulletList' || node.type === 'orderedList')) last.content!.push(...nodes);
      else items.push(this.listItem(blockify(nodes)));
    }
    if (!items.length) return [];
    const attrs: Attrs = {};
    if (raw.type === 'orderedList') {
      const given = attrsOf(raw);
      if (has(given, 'start')) attrs.start = int(given.start, 0, 1_000_000) ?? 1;
      if (has(given, 'type')) attrs.type = oneOf(ORDERED_LIST_TYPES, given.type) ? given.type : null;
    }
    return [{ type: raw.type as string, ...withAttrs(attrs), content: items }];
  }

  /** Ro'yxat bandi paragrafdan boshlanadi (TipTap: `paragraph block*`) */
  private listItem(blocks: EditorNode[]): EditorNode {
    const content = [...blocks];
    if (!content.length) content.push({ type: 'paragraph' });
    else if (content[0].type !== 'paragraph') {
      this.log.add('STRUCTURE');
      if (content[0].type === 'heading') content[0] = { type: 'paragraph', ...(content[0].content ? { content: content[0].content } : {}) };
      else content.unshift({ type: 'paragraph' });
    }
    return { type: 'listItem', content };
  }

  /** Savol-javob: sarlavha (faqat matn) + ochiladigan qism */
  private details(raw: Raw, depth: number): EditorNode[] {
    let summary: EditorNode[] | null = null;
    const body: EditorNode[] = [];
    for (const child of this.children(raw)) {
      if (isObject(child) && child.type === 'detailsSummary' && summary === null) {
        this.enter(depth + 1);
        summary = this.children(child)
          .flatMap((item) => this.node(item, depth + 2))
          .flatMap(flattenText);
      } else if (isObject(child) && child.type === 'detailsContent') {
        this.enter(depth + 1);
        body.push(...this.blocks(child, depth + 1));
      } else {
        const nodes = this.node(child, depth + 1);
        if (nodes.length) this.log.add('STRUCTURE');
        body.push(...blockify(nodes));
      }
    }
    if (summary === null) this.log.add('STRUCTURE');
    const text = mergeText(summary ?? []);
    const given = attrsOf(raw);
    return [
      {
        type: 'details',
        ...withAttrs(has(given, 'open') ? { open: given.open === true } : {}),
        content: [
          { type: 'detailsSummary', ...(text.length ? { content: text } : {}) },
          { type: 'detailsContent', content: body.length ? body : [{ type: 'paragraph' }] },
        ],
      },
    ];
  }

  private table(raw: Raw, depth: number): EditorNode[] {
    const rows: EditorNode[][] = [];
    let loose: EditorNode[] | null = null;
    for (const child of this.children(raw)) {
      if (isObject(child) && child.type === 'tableRow') {
        this.enter(depth + 1);
        loose = null;
        const cells = this.row(child, depth + 1);
        if (cells.length) rows.push(cells);
        else this.log.add('STRUCTURE');
      } else if (isObject(child) && (child.type === 'tableCell' || child.type === 'tableHeader')) {
        this.log.add('STRUCTURE');
        if (!loose) rows.push((loose = []));
        loose.push(this.cell(child, depth + 1));
      } else {
        this.log.add(isObject(child) && typeof child.type === 'string' && DANGEROUS_NODES.has(child.type) ? 'SCRIPT' : 'STRUCTURE');
      }
    }
    if (!rows.length) return [];
    this.fixGrid(rows);
    return [{ type: 'table', content: rows.map((cells) => ({ type: 'tableRow', content: cells })) }];
  }

  private row(raw: Raw, depth: number): EditorNode[] {
    const cells: EditorNode[] = [];
    for (const child of this.children(raw)) {
      if (isObject(child) && (child.type === 'tableCell' || child.type === 'tableHeader')) {
        cells.push(this.cell(child, depth + 1));
        continue;
      }
      const nodes = this.node(child, depth + 1);
      if (!nodes.length) continue;
      this.log.add('STRUCTURE');
      cells.push({ type: 'tableCell', content: blockify(nodes) });
    }
    return cells;
  }

  private cell(raw: Raw, depth: number): EditorNode {
    this.enter(depth);
    const given = attrsOf(raw);
    const attrs: Attrs = {};
    if (has(given, 'colspan')) attrs.colspan = int(given.colspan, 1, EDITOR_LIMITS.maxColspan) ?? 1;
    if (has(given, 'rowspan')) attrs.rowspan = int(given.rowspan, 1, EDITOR_LIMITS.maxRowspan) ?? 1;
    if (has(given, 'colwidth')) attrs.colwidth = colwidth(given.colwidth, (attrs.colspan as number | undefined) ?? 1);
    const content = this.blocks(raw, depth);
    if (!content.length && this.children(raw).length) this.log.add('STRUCTURE');
    return { type: raw.type as string, ...withAttrs(attrs), content: content.length ? content : [{ type: 'paragraph' }] };
  }

  /**
   * Birlashgan kataklar hisobga olinib, har qatorda ustunlar soni teng bo'ladi:
   * yetishmagan joy bo'sh katak bilan to'ldiriladi, jadvaldan chiqib ketgan `rowspan` qisqartiriladi.
   */
  private fixGrid(rows: EditorNode[][]) {
    const carried = rows.map(() => 0);
    const widths = rows.map((cells, index) => {
      let width = carried[index];
      for (const cell of cells) {
        const colspan = (cell.attrs?.colspan as number | undefined) ?? 1;
        const rowspan = (cell.attrs?.rowspan as number | undefined) ?? 1;
        const fitted = Math.min(rowspan, rows.length - index);
        if (fitted !== rowspan) {
          cell.attrs = { ...cell.attrs, rowspan: fitted };
          this.log.add('STRUCTURE');
        }
        for (let below = 1; below < fitted; below++) carried[index + below] += colspan;
        width += colspan;
      }
      return width;
    });
    const max = Math.max(...widths);
    rows.forEach((cells, index) => {
      if (widths[index] >= max) return;
      this.log.add('STRUCTURE');
      for (let missing = widths[index]; missing < max; missing++) {
        cells.push({ type: 'tableCell', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [{ type: 'paragraph' }] });
      }
    });
  }

  // ───────────── Rasm, video, tugma ─────────────

  private get media() {
    return { base: this.options.mediaBase, anyHost: this.options.anyMediaHost };
  }

  private image(raw: Raw): EditorNode[] {
    const given = attrsOf(raw);
    const src = mediaSrc(given.src, 'image', this.media);
    if (!src) {
      this.log.add('EXTERNAL_IMAGE');
      return [];
    }
    const attrs: Attrs = { src };
    for (const key of ['alt', 'title', 'caption'] as const) if (has(given, key)) attrs[key] = shortText(given[key]);
    for (const key of ['width', 'height'] as const) if (has(given, key)) attrs[key] = dimension(given[key]);
    if (has(given, 'align')) attrs.align = oneOf(IMAGE_ALIGNS, given.align) ? given.align : null;
    if (has(given, 'mediaId')) attrs.mediaId = int(given.mediaId, 1, 2_147_483_647);
    return [{ type: 'image', attrs }];
  }

  /** 2–4 rasm. Bitta qolsa — oddiy rasm; ko'p bo'lsa — 4 tadan bo'linadi */
  private gallery(raw: Raw, depth: number): EditorNode[] {
    const images: EditorNode[] = [];
    for (const child of this.children(raw)) {
      for (const item of this.node(child, depth + 1)) {
        if (item.type === 'image') images.push(item);
        else if (visible(flattenText(item))) this.log.add('STRUCTURE');
      }
    }
    if (images.length < 2 || images.length > EDITOR_LIMITS.galleryMax) this.log.add('STRUCTURE');
    const out: EditorNode[] = [];
    for (let index = 0; index < images.length; index += EDITOR_LIMITS.galleryMax) {
      const chunk = images.slice(index, index + EDITOR_LIMITS.galleryMax);
      out.push(chunk.length === 1 ? chunk[0] : { type: 'gallery', content: chunk });
    }
    return out;
  }

  private youtube(raw: Raw): EditorNode[] {
    const given = attrsOf(raw);
    const video = youtubeVideo(given.src);
    if (!video) {
      this.log.add('EMBED');
      return [];
    }
    const attrs: Attrs = { src: video.src };
    const start = has(given, 'start') ? (int(given.start, 0, 86_400) ?? 0) : video.start;
    if (start !== null) attrs.start = start;
    for (const key of ['width', 'height'] as const) if (has(given, key)) attrs[key] = dimension(given[key]);
    return [{ type: 'youtube', attrs }];
  }

  private instagram(raw: Raw): EditorNode[] {
    const video = instagramVideo(attrsOf(raw).src);
    if (!video) {
      this.log.add('EMBED');
      return [];
    }
    return [{ type: 'instagram', attrs: { src: video.src } }];
  }

  private video(raw: Raw): EditorNode[] {
    const given = attrsOf(raw);
    const src = mediaSrc(given.src, 'video', this.media);
    if (!src) {
      this.log.add('EXTERNAL_VIDEO');
      return [];
    }
    const attrs: Attrs = { src };
    if (has(given, 'poster')) attrs.poster = mediaSrc(given.poster, 'image', this.media);
    return [{ type: 'video', attrs }];
  }

  private button(raw: Raw): EditorNode[] {
    const given = attrsOf(raw);
    const kind: ButtonKind = oneOf(BUTTON_KINDS, given.kind) ? given.kind : inferKind(given.href);
    const href = buttonHref(kind, given.href);
    if (!href) {
      this.log.add('BUTTON');
      return [];
    }
    const text = typeof given.text === 'string' ? cleanText(given.text).trim().slice(0, EDITOR_LIMITS.maxButtonText) : '';
    const attrs: Attrs = { kind, text: text || BUTTON_DEFAULT_TEXT[kind], href };
    if (has(given, 'align')) attrs.align = oneOf(IMAGE_ALIGNS, given.align) ? given.align : null;
    return [{ type: 'button', attrs }];
  }

  /** Umumiy blok faqat mahsulot matnining yuqori qavatida; boshqa joyda — ichidagi bloklar oddiy matn bo'lib qoladi */
  private sharedBlock(raw: Raw, depth: number, top: boolean): EditorNode[] {
    const templateId = int(attrsOf(raw).templateId, 1, 2_147_483_647);
    const content = this.blocks(raw, depth);
    if (this.options.sharedBlocks && top && templateId) {
      return [{ type: 'sharedBlock', attrs: { templateId }, content: content.length ? content : [{ type: 'paragraph' }] }];
    }
    return content;
  }
}

/** Muharrir hujjatini (TipTap JSON) tozalaydi. Hujjat umuman yaroqsiz bo'lsa — `EditorContentError` */
export function sanitizeDoc(input: unknown, options: SanitizeOptions, log = new RemovedLog()): SanitizeResult {
  const doc = new Sanitizer(options, log).doc(input);
  return { doc, removed: log.list() };
}
