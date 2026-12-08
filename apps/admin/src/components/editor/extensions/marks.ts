import { Mark, mergeAttributes } from '@tiptap/core';
import { Link } from '@tiptap/extension-link';
import { contentLink, cssColor } from '../links';

/*
 * Matn belgilari — API qabul qiladigan atributlar bilan (docs/editor.md): `textStyle` faqat `color`, `highlight`
 * `color` (yoki yo'q), `link` — `href`, `target`, `rel`, `class`. Rang har doim `#rrggbb` (API shu ko'rinishda
 * saqlaydi — saqlab qayta ochganda o'zgarmaydi).
 */

/**
 * Nusxalangan matndagi rang: Word va Google Docs har bir so'zga qora (#000000) yoki oq fon yozadi — bu alohida
 * rang emas (API ham olib tashlaydi). Shaffof, `var(…)` va nomli ranglar ham o'tmaydi.
 */
export function pastedColor(value: string | null | undefined, kind: 'text' | 'background'): string | null {
  const color = cssColor(value);
  if (!color) return null;
  if (kind === 'text' && color === '#000000') return null;
  if (kind === 'background' && color === '#ffffff') return null;
  return color;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    textColor: {
      setTextColor: (color: string) => ReturnType;
      unsetTextColor: () => ReturnType;
    };
    highlightColor: {
      setHighlight: (color: string | null) => ReturnType;
      unsetHighlight: () => ReturnType;
    };
  }
}

/** Matn rangi: `textStyle` belgisi faqat `color` bilan (shrift, o'lcham yo'q) */
export const TextColor = Mark.create({
  name: 'textStyle',
  priority: 101,

  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (element) => pastedColor(element.style.color, 'text'),
        renderHTML: (attrs) => (attrs.color ? { style: `color: ${attrs.color as string}` } : {}),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'span',
        consuming: false,
        // Rangsiz <span style="font-family:…"> — belgi bo'lmaydi (bo'sh `textStyle` API'da tashlanadi)
        getAttrs: (element) => (pastedColor((element as HTMLElement).style.color, 'text') ? {} : false),
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', HTMLAttributes, 0];
  },

  addCommands() {
    return {
      setTextColor:
        (color) =>
        ({ commands }) => {
          const value = cssColor(color);
          return value ? commands.setMark(this.name, { color: value }) : false;
        },
      unsetTextColor:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name, { extendEmptyMarkRange: true }),
    };
  },
});

/** Fon rangi (`highlight`): rangsiz — saytda standart sariq fon */
export const HighlightColor = Mark.create({
  name: 'highlight',

  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (element) =>
          pastedColor(element.getAttribute('data-color') ?? element.style.backgroundColor, 'background'),
        renderHTML: (attrs) =>
          attrs.color
            ? { 'data-color': attrs.color as string, style: `background-color: ${attrs.color as string}` }
            : {},
      },
    };
  },

  parseHTML() {
    return [
      { tag: 'mark' },
      {
        // Google Docs fon rangini <span style="background-color:…"> bilan beradi
        tag: 'span',
        consuming: false,
        getAttrs: (element) => (pastedColor((element as HTMLElement).style.backgroundColor, 'background') ? {} : false),
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return ['mark', mergeAttributes(HTMLAttributes), 0];
  },

  addCommands() {
    return {
      setHighlight:
        (color) =>
        ({ commands }) =>
          commands.setMark(this.name, { color: color === null ? null : cssColor(color) }),
      unsetHighlight:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name, { extendEmptyMarkRange: true }),
    };
  },
});

/**
 * Havola: faqat API ruxsat bergan manzillar (`https://`, `http://`, `/yo'l`, `tel:`, `mailto:`). `title` atributi
 * API sxemasida yo'q — olib tashlangan. Bosilganda ochilmaydi (tahrirlash uchun tanlanadi).
 */
export const EditorLink = Link.extend({
  inclusive: false,
  addAttributes() {
    const { title: _title, ...rest } = (this.parent?.() ?? {}) as Record<string, unknown>;
    // Nusxadan kelgan `class`/`target`/`rel` olinmaydi (masalan, `class="ant-modal-wrap"` admin ichida butun ekranni
    // yopardi); API ham ularni tashlaydi yoki o'zi qo'yadi
    const ignored = { default: null, parseHTML: () => null };
    return { ...rest, target: ignored, rel: ignored, class: ignored } as ReturnType<NonNullable<typeof this.parent>>;
  },
}).configure({
  openOnClick: false,
  enableClickSelection: true,
  autolink: true,
  linkOnPaste: true,
  defaultProtocol: 'https',
  // `protocols` yo'q: ikki muharrir (uz/ru) birga ochilganda linkify ogohlantiradi; tel:/mailto: havolani baribir
  // `isAllowedUri` (API qoidasi) qabul qiladi
  HTMLAttributes: { target: null, rel: null, class: null },
  isAllowedUri: (url) => contentLink(url) !== null,
  shouldAutoLink: (url) => contentLink(/^[a-z]+:/i.test(url) ? url : `https://${url}`) !== null,
});
