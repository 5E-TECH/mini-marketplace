import { type DefaultTreeAdapterTypes, parseFragment } from 'parse5';
import { cssColor } from './editor-links.js';
import { type EditorDoc, type EditorMark, type EditorNode, INLINE_NODES, type RemovedLog } from './editor.schema.js';

type Element = DefaultTreeAdapterTypes.Element;
type ChildNode = DefaultTreeAdapterTypes.ChildNode;

/** Ichidagi matn bilan birga tashlanadi: kod va shakllar */
const DROP_DANGEROUS = new Set(['script', 'noscript', 'object', 'embed', 'applet', 'frame', 'frameset', 'noframes', 'form', 'input', 'textarea', 'select', 'option', 'button', 'dialog', 'portal']);
/** Ichidagi matn bilan birga tashlanadi: sahifa xizmat qismlari (Word/Google Docs nusxasida ko'p) */
const DROP_SILENT = new Set(['style', 'head', 'title', 'meta', 'link', 'base', 'template', 'xml', 'param', 'track', 'map', 'area', 'colgroup', 'col', 'datalist']);
/** Muharrirda yo'q media — tashlanadi */
const DROP_UNSUPPORTED = new Set(['svg', 'math', 'canvas', 'audio']);
/** Blok o'rami: ichidagi matn alohida paragraf(lar) bo'ladi */
const BLOCK_WRAPPERS = new Set(['div', 'section', 'article', 'main', 'header', 'footer', 'nav', 'aside', 'center', 'body', 'html', 'address', 'dl', 'dd', 'dt', 'fieldset', 'legend', 'hgroup', 'search', 'figcaption', 'li', 'tbody', 'thead', 'tfoot']);
/** Formatlashsiz matn elementlari (shunchaki ichidagi matn olinadi) */
const PLAIN_INLINE = new Set(['span', 'font', 'small', 'big', 'abbr', 'cite', 'q', 'time', 'var', 'kbd', 'samp', 'code', 'tt', 'bdi', 'bdo', 'data', 'dfn', 'label', 'nobr', 'acronym', 'o:p', 'sub', 'sup']);

/** Muharrir ishlatadigan uslublar; qolgani (shrift, o'lcham, mso-*, chegaralar…) — ortiqcha */
const KNOWN_STYLES = new Set(['color', 'background-color', 'background', 'font-weight', 'font-style', 'text-decoration', 'text-decoration-line', 'text-align']);
const ALIGNS = new Set(['left', 'center', 'right', 'justify']);

const attr = (element: Element, name: string) => element.attrs.find((item) => item.name === name)?.value;
const isElement = (node: ChildNode): node is Element => 'tagName' in node;

function parseStyle(value: string | undefined): Map<string, string> {
  const style = new Map<string, string>();
  for (const part of (value ?? '').split(';')) {
    const colon = part.indexOf(':');
    if (colon < 0) continue;
    const key = part.slice(0, colon).trim().toLowerCase();
    const val = part
      .slice(colon + 1)
      .trim()
      .toLowerCase()
      .replace(/\s*!important$/, '');
    if (key) style.set(key, val);
  }
  return style;
}

function intAttr(value: string | undefined): number | undefined {
  if (!value || !/^\d{1,6}$/.test(value.trim())) return undefined;
  return Number(value.trim());
}

const isInline = (node: EditorNode) => INLINE_NODES.has(node.type);
const visible = (nodes: EditorNode[]) => nodes.some((node) => node.type === 'hardBreak' || (node.text ?? '').trim() !== '');

/** HTML'dagi bo'sh joylar: qator boshida/oxirida va qator ko'chirishdan oldin/keyin ko'rinmaydi */
function trimEdges(nodes: EditorNode[]): EditorNode[] {
  const out = nodes.map((node) => ({ ...node }));
  out.forEach((node, index) => {
    if (node.type !== 'text') return;
    const prev = out[index - 1];
    const next = out[index + 1];
    // Qator chegarasi: boshi/oxiri, qator ko'chishi yoki blok (rasm, video — paragrafdan tashqariga chiqadi)
    if (!prev || prev.type === 'hardBreak' || !isInline(prev)) node.text = node.text!.replace(/^ +/, '');
    if (!next || next.type === 'hardBreak' || !isInline(next)) node.text = node.text!.replace(/ +$/, '');
  });
  // Ikki matn orasidagi ikki bo'sh joy bittaga
  out.forEach((node, index) => {
    const prev = out[index - 1];
    if (node.type === 'text' && prev?.type === 'text' && prev.text!.endsWith(' ')) node.text = node.text!.replace(/^ +/, '');
  });
  return out.filter((node) => node.type !== 'text' || node.text !== '');
}

class HtmlConverter {
  constructor(private readonly log: RemovedLog) {}

  doc(html: string): EditorDoc {
    return { type: 'doc', content: this.blockify(this.nodes(parseFragment(html).childNodes, [])) };
  }

  private nodes(list: ChildNode[], marks: EditorMark[], pre = false): EditorNode[] {
    return list.flatMap((child) => this.child(child, marks, pre));
  }

  private child(node: ChildNode, marks: EditorMark[], pre: boolean): EditorNode[] {
    if (node.nodeName === '#text') return this.text((node as DefaultTreeAdapterTypes.TextNode).value, marks, pre);
    if (!isElement(node)) return []; // izoh (shu jumladan Word'ning <!--[if gte mso 9]>…), doctype
    return this.element(node, marks, pre);
  }

  private text(value: string, marks: EditorMark[], pre: boolean): EditorNode[] {
    const withMarks = (text: string): EditorNode => ({ type: 'text', text, ...(marks.length ? { marks } : {}) });
    if (pre) {
      return value.split(/\r?\n/).flatMap((line, index) => [...(index ? [{ type: 'hardBreak' }] : []), ...(line ? [withMarks(line)] : [])]);
    }
    const text = value.replace(/[\t\n\r\f ]+/g, ' ');
    return text ? [withMarks(text)] : [];
  }

  /** Paragraf, katak, ro'yxat bandi ichi: matn ketma-ketligi paragrafga, bloklar o'z holicha */
  private blockify(nodes: EditorNode[]): EditorNode[] {
    const out: EditorNode[] = [];
    let run: EditorNode[] = [];
    const flush = () => {
      const content = trimEdges(run);
      if (visible(content)) out.push({ type: 'paragraph', content });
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

  private element(element: Element, marks: EditorMark[], pre: boolean): EditorNode[] {
    const tag = element.tagName.toLowerCase();
    const style = parseStyle(attr(element, 'style'));
    if (element.attrs.some((item) => item.name.startsWith('on'))) this.log.add('SCRIPT');
    if (element.attrs.some((item) => ['class', 'lang', 'face', 'size'].includes(item.name)) || [...style.keys()].some((key) => !KNOWN_STYLES.has(key))) {
      this.log.add('FORMAT');
    }

    if (DROP_DANGEROUS.has(tag)) {
      this.log.add('SCRIPT');
      return [];
    }
    if (DROP_SILENT.has(tag) || /^[vwm]:/.test(tag)) return [];
    if (DROP_UNSUPPORTED.has(tag)) {
      this.log.add('UNKNOWN_NODE');
      return [];
    }
    // Word ro'yxat belgisi («·», «1.») va yashirin matn
    if (style.get('mso-list') === 'ignore' || style.get('display') === 'none' || attr(element, 'hidden') !== undefined) return [];

    const children = () => this.nodes(element.childNodes, marks, pre);
    const blocks = () => this.blockify(children());
    const align = this.align(element, style);

    switch (tag) {
      case 'p':
        return [{ type: 'paragraph', ...(align ? { attrs: { textAlign: align } } : {}), content: trimEdges(children()) }];
      case 'h1':
      case 'h2':
      case 'h3':
      case 'h4':
      case 'h5':
      case 'h6':
        return [{ type: 'heading', attrs: { level: Number(tag[1]), ...(align ? { textAlign: align } : {}) }, content: trimEdges(children()) }];
      case 'pre':
        return [{ type: 'paragraph', content: this.nodes(element.childNodes, marks, true) }];
      case 'br':
        return [{ type: 'hardBreak' }];
      case 'hr':
        return [{ type: 'horizontalRule' }];
      case 'blockquote':
        return [{ type: 'blockquote', content: blocks() }];
      case 'ul':
      case 'ol':
        return [this.list(element, tag, marks)];
      case 'table':
        return this.table(element, marks);
      case 'img':
        return [this.image(element)];
      case 'picture': {
        const image = this.find(element, 'img');
        return image ? [this.image(image)] : [];
      }
      case 'figure':
        return this.figure(element, marks);
      case 'iframe':
        return [this.iframe(element)];
      case 'video':
        return [this.video(element)];
      case 'details':
        return [this.details(element, marks)];
      case 'summary':
        return [{ type: 'paragraph', content: trimEdges(children()) }];
      case 'a':
        return this.anchor(element, marks, pre);
      case 'tr':
      case 'td':
      case 'th':
      case 'caption':
        // Jadvaldan tashqarida — ichidagi matn
        return blocks();
    }

    if (BLOCK_WRAPPERS.has(tag)) return this.wrapper(element, marks, pre, align);

    // Matn ichidagi element: formatlash belgisi va ichidagi matn
    if (!PLAIN_INLINE.has(tag) && !['b', 'strong', 'i', 'em', 'u', 'ins', 's', 'strike', 'del', 'mark'].includes(tag)) this.log.add('UNKNOWN_NODE');
    if (tag === 'sub' || tag === 'sup') this.log.add('FORMAT');
    return this.nodes(element.childNodes, this.marks(tag, element, style, marks), pre);
  }

  private align(element: Element, style: Map<string, string>): string | null {
    const value = style.get('text-align') ?? attr(element, 'align')?.toLowerCase();
    return value && ALIGNS.has(value) ? value : null;
  }

  /** div va boshqa o'ramlar; TipTap'ning o'z HTML'i (`data-type`) ham tushuniladi */
  private wrapper(element: Element, marks: EditorMark[], pre: boolean, align: string | null): EditorNode[] {
    const type = attr(element, 'data-type');
    const blocks = () => this.blockify(this.nodes(element.childNodes, marks, pre));
    switch (type) {
      case 'callout':
        return [{ type: 'callout', attrs: { variant: attr(element, 'data-variant') ?? 'info' }, content: blocks() }];
      case 'gallery':
        return [{ type: 'gallery', content: this.nodes(element.childNodes, marks) }];
      case 'instagram':
        return [{ type: 'instagram', attrs: { src: attr(element, 'data-src') ?? attr(element, 'src') } }];
      case 'shared-block':
      case 'sharedBlock':
        return [{ type: 'sharedBlock', attrs: { templateId: intAttr(attr(element, 'data-template-id')) }, content: blocks() }];
    }
    const content = blocks();
    // <div style="text-align:center">matn</div> — tekislash paragrafga o'tadi
    if (align) for (const node of content) if (node.type === 'paragraph' && !node.attrs) node.attrs = { textAlign: align };
    return content;
  }

  private marks(tag: string, element: Element, style: Map<string, string>, marks: EditorMark[]): EditorMark[] {
    let next = marks;
    const add = (mark: EditorMark) => {
      next = [...next.filter((existing) => existing.type !== mark.type), mark];
    };
    const remove = (type: string) => {
      next = next.filter((existing) => existing.type !== type);
    };
    if (tag === 'b' || tag === 'strong') add({ type: 'bold' });
    if (tag === 'i' || tag === 'em') add({ type: 'italic' });
    if (tag === 'u' || tag === 'ins') add({ type: 'underline' });
    if (tag === 's' || tag === 'strike' || tag === 'del') add({ type: 'strike' });
    if (tag === 'mark') add({ type: 'highlight' });

    // Google Docs butun matnni <b style="font-weight:normal"> ga o'raydi — u qalin emas
    const weight = style.get('font-weight');
    if (weight && /^(bold|bolder|[6-9]00)$/.test(weight)) add({ type: 'bold' });
    else if (weight && /^(normal|lighter|[1-5]00)$/.test(weight)) remove('bold');
    const fontStyle = style.get('font-style');
    if (fontStyle === 'italic' || fontStyle === 'oblique') add({ type: 'italic' });
    else if (fontStyle === 'normal') remove('italic');
    const decoration = style.get('text-decoration-line') ?? style.get('text-decoration');
    if (decoration?.includes('underline')) add({ type: 'underline' });
    if (decoration?.includes('line-through')) add({ type: 'strike' });

    const color = cssColor(style.get('color') ?? (tag === 'font' ? attr(element, 'color') : undefined));
    // Qora (#000000) — Word va Google Docs'ning standart rangi, alohida rang emas
    if (color && color !== '#000000') add({ type: 'textStyle', attrs: { color } });
    const background = cssColor(style.get('background-color') ?? style.get('background'));
    if (background && background !== '#ffffff') add({ type: 'highlight', attrs: { color: background } });
    return next;
  }

  private anchor(element: Element, marks: EditorMark[], pre: boolean): EditorNode[] {
    const href = attr(element, 'href');
    if (attr(element, 'data-type') === 'button') {
      const text = this.textOf(element);
      return [{ type: 'button', attrs: { kind: attr(element, 'data-kind'), href, text } }];
    }
    if (href === undefined) return this.nodes(element.childNodes, marks, pre);
    const target = attr(element, 'target') === '_blank' ? '_blank' : null;
    return this.nodes(element.childNodes, [...marks.filter((mark) => mark.type !== 'link'), { type: 'link', attrs: { href, target } }], pre);
  }

  private list(element: Element, tag: 'ul' | 'ol', marks: EditorMark[]): EditorNode {
    const items: EditorNode[] = [];
    for (const child of element.childNodes) {
      if (isElement(child) && child.tagName === 'li') {
        items.push({ type: 'listItem', content: this.blockify(this.nodes(child.childNodes, marks)) });
      } else {
        // <ul> ichidagi <ul> (noto'g'ri, lekin keng tarqalgan) — tozalashda oldingi bandga qo'shiladi
        items.push(...this.child(child, marks, false).filter((node) => !isInline(node) || visible([node])));
      }
    }
    const start = tag === 'ol' ? intAttr(attr(element, 'start')) : undefined;
    return { type: tag === 'ul' ? 'bulletList' : 'orderedList', ...(start !== undefined ? { attrs: { start } } : {}), content: items };
  }

  private table(element: Element, marks: EditorMark[]): EditorNode[] {
    const before: EditorNode[] = [];
    const rows: EditorNode[] = [];
    const visit = (node: Element) => {
      for (const child of node.childNodes) {
        if (!isElement(child)) continue;
        if (['thead', 'tbody', 'tfoot'].includes(child.tagName)) visit(child);
        else if (child.tagName === 'tr') rows.push(this.row(child, marks));
        // Jadval nomi — jadvaldan oldin paragraf
        else if (child.tagName === 'caption') before.push(...this.blockify(this.nodes(child.childNodes, marks)));
      }
    };
    visit(element);
    return [...before, { type: 'table', content: rows }];
  }

  private row(element: Element, marks: EditorMark[]): EditorNode {
    const cells: EditorNode[] = [];
    for (const child of element.childNodes) {
      if (!isElement(child) || (child.tagName !== 'td' && child.tagName !== 'th')) continue;
      const colspan = intAttr(attr(child, 'colspan'));
      const rowspan = intAttr(attr(child, 'rowspan'));
      cells.push({
        type: child.tagName === 'th' ? 'tableHeader' : 'tableCell',
        attrs: { colspan: colspan && colspan > 0 ? colspan : 1, rowspan: rowspan && rowspan > 0 ? rowspan : 1, colwidth: null },
        content: this.blockify(this.nodes(child.childNodes, marks)),
      });
    }
    return { type: 'tableRow', content: cells };
  }

  private image(element: Element): EditorNode {
    const width = intAttr(attr(element, 'width'));
    return {
      type: 'image',
      attrs: { src: attr(element, 'src'), alt: attr(element, 'alt') ?? null, ...(attr(element, 'title') ? { title: attr(element, 'title') } : {}), ...(width ? { width } : {}) },
    };
  }

  /** <figure><img><figcaption> — izohli rasm */
  private figure(element: Element, marks: EditorMark[]): EditorNode[] {
    const image = this.find(element, 'img');
    if (image) {
      const node = this.image(image);
      const caption = this.find(element, 'figcaption');
      const text = caption ? this.textOf(caption) : '';
      if (text) node.attrs!.caption = text;
      return [node];
    }
    return this.blockify(this.nodes(element.childNodes, marks));
  }

  /** iframe — faqat YouTube va Instagram (tozalashda tekshiriladi); boshqasi o'chiriladi */
  private iframe(element: Element): EditorNode {
    const src = attr(element, 'src') ?? '';
    return { type: /instagram\.com/i.test(src) ? 'instagram' : 'youtube', attrs: { src } };
  }

  private video(element: Element): EditorNode {
    const source = this.find(element, 'source');
    return { type: 'video', attrs: { src: attr(element, 'src') ?? (source && attr(source, 'src')), poster: attr(element, 'poster') ?? null } };
  }

  /** <details><summary>Savol</summary>Javob</details> */
  private details(element: Element, marks: EditorMark[]): EditorNode {
    const summary = element.childNodes.find((child): child is Element => isElement(child) && child.tagName === 'summary');
    const rest = element.childNodes.filter((child) => child !== summary);
    return {
      type: 'details',
      content: [
        { type: 'detailsSummary', content: summary ? trimEdges(this.nodes(summary.childNodes, marks)) : [] },
        { type: 'detailsContent', content: this.blockify(this.nodes(rest, marks)) },
      ],
    };
  }

  private find(element: Element, tag: string): Element | undefined {
    for (const child of element.childNodes) {
      if (!isElement(child)) continue;
      if (child.tagName === tag) return child;
      const found = this.find(child, tag);
      if (found) return found;
    }
    return undefined;
  }

  private textOf(element: Element): string {
    return element.childNodes
      .map((child) => (child.nodeName === '#text' ? (child as DefaultTreeAdapterTypes.TextNode).value : isElement(child) ? this.textOf(child) : ''))
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
  }
}

/**
 * HTML (Word, Google Docs, Telegram nusxasi yoki boshqa tizim) → muharrir hujjati.
 * Brauzer kabi tuzatib o'qiladi (yopilmagan teglar, noto'g'ri joylashuv). Faqat tanilgan elementlar o'tadi;
 * natija keyin `sanitizeDoc` bilan tekshiriladi (havolalar, rasm va video manbalari).
 */
export function htmlToDoc(html: string, log: RemovedLog): EditorDoc {
  return new HtmlConverter(log).doc(html);
}
