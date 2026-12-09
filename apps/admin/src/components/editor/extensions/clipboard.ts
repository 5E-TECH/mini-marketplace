import type { Slice } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';
import { isImageFile, isVideoFile } from '../editor-api';
import { cleanText, instagramVideo, isMediaUrl, youtubeVideo } from '../links';

/*
 * Nusxalab qo'yish va sudrab tashlash:
 *   - rasm/video fayl (skrinshot, fayl sudrash) → serverga yuklanadi, o'sha joyga qo'yiladi (TC4);
 *   - boshqa dasturdan HTML (Word, Google Docs, Telegram, sayt) → API tozalaydi (`POST /admin/editor/clean` — saqlashda
 *     ham aynan shu qoidalar), natija o'sha joyga qo'yiladi; internet bo'lmasa — brauzerda tozalanadi (TC10);
 *   - muharrirning o'z nusxasi (`data-pm-slice`) — oddiy qo'yish (bloklar o'zgarmaydi), lekin ProseMirror o'qiydigan
 *     har qanday HTML (shu nusxa, sudrab tashlash) avval `cleanHtmlOffline` dan o'tadi (`transformPastedHTML`);
 *   - boshqa joydan sudralgan HTML ham nusxa kabi serverda tozalanadi;
 *   - bo'sh qatorga yolg'iz YouTube/Instagram havolasi — video bloki.
 */

export interface ClipboardHandlers {
  uploadFiles(files: File[], kind: 'image' | 'video', at: number): void;
  /** Tashqi HTML: tozalab, `at` ga qo'yish */
  pasteHtml(html: string, at: number): void;
  /** Bo'sh qatorga yolg'iz video havolasi */
  insertEmbed(node: { type: 'youtube' | 'instagram'; attrs: Record<string, unknown> }, at: number): void;
}

/** Bufer yoki sudralgan fayllar: rasm va video alohida */
export function mediaFiles(data: DataTransfer | null): { images: File[]; videos: File[] } {
  const files = [...(data?.files ?? [])];
  return { images: files.filter(isImageFile), videos: files.filter(isVideoFile) };
}

/** Word/Excel matn bilan birga uning rasmini ham buferga qo'yadi — matn bo'lsa, rasm emas, matn qo'yiladi */
function htmlIsOnlyImage(html: string): boolean {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return !doc.body.textContent?.trim() && doc.body.querySelectorAll('img').length > 0;
}

const EMOJI = /^\p{Extended_Pictographic}(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u200d|\ufe0f)*$/u;

/**
 * Serverga yuborishdan oldin: Telegram Web emojilari (`<img class="emoji" alt="😀">`) — matnga; buferdagi ortiqcha
 * `<meta>`, `<style>` (Word'ning katta uslublar bloki) — olib tashlanadi (so'rov kichrayadi).
 */
export function prepareHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const img of doc.body.querySelectorAll('img')) {
    const alt = img.getAttribute('alt') ?? '';
    if (!isMediaUrl(img.getAttribute('src'), 'image') && EMOJI.test(alt)) img.replaceWith(doc.createTextNode(alt));
  }
  for (const junk of doc.querySelectorAll('style, meta, link, script, title, xml')) junk.remove();
  return doc.body.innerHTML;
}

/**
 * Internet yo'q paytda brauzerda tozalash (keyin ProseMirror faqat tanigan teglarni oladi): Word ro'yxat belgilari
 * («·», «1.»), yashirin matn, `class`/`lang`/shrift uslublari olib tashlanadi. Rang/fon/qalinlik uslublari qoladi —
 * ularni belgilar o'zi tekshiradi.
 */
export function cleanHtmlOffline(html: string): string {
  const doc = new DOMParser().parseFromString(prepareHtml(html), 'text/html');
  for (const element of doc.body.querySelectorAll<HTMLElement>('*')) {
    const style = element.getAttribute('style') ?? '';
    if (/mso-list:\s*ignore/i.test(style) || element.style.display === 'none' || element.hidden) {
      element.remove();
      continue;
    }
    if (/^o:/i.test(element.tagName)) {
      element.replaceWith(...element.childNodes);
      continue;
    }
    for (const name of [...element.getAttributeNames()]) {
      if (name.startsWith('on') || ['class', 'lang', 'face', 'size', 'id'].includes(name))
        element.removeAttribute(name);
    }
    if (style) {
      const keep = ['color', 'background-color', 'font-weight', 'font-style', 'text-decoration', 'text-align']
        .map((prop) => [prop, element.style.getPropertyValue(prop)] as const)
        .filter(([, value]) => value)
        .map(([prop, value]) => `${prop}: ${value}`)
        .join('; ');
      if (keep) element.setAttribute('style', keep);
      else element.removeAttribute('style');
    }
  }
  return doc.body.innerHTML;
}

/**
 * Oddiy matn nusxasi (Notepad, .tsv): API `cleanText` qoidasi — boshqaruv belgilari olib tashlanadi, tab → probel.
 * Qator ko'chishi qoladi: ProseMirror uni paragraflarga bo'ladi (`\u2028`/`\u2029` ham yangi qator).
 */
export function cleanPastedText(text: string): string {
  return (
    text
      // eslint-disable-next-line no-control-regex -- boshqaruv belgilari
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
      .replace(/\t/g, ' ')
      .replace(/[\u2028\u2029]/g, '\n')
  );
}

/** Tanlangan joy: bo'sh paragraf ichidami (video havolasi blok bo'lib qo'yiladi) */
const inEmptyParagraph = (view: EditorView) => {
  const { $from, empty } = view.state.selection;
  return empty && $from.parent.type.name === 'paragraph' && $from.parent.content.size === 0;
};

export function createPasteHandler(handlers: ClipboardHandlers) {
  return (view: EditorView, event: ClipboardEvent, _slice: Slice): boolean => {
    const data = event.clipboardData;
    if (!data) return false;
    const html = data.getData('text/html');
    const text = data.getData('text/plain');
    const { images, videos } = mediaFiles(data);

    // Savol-javob sarlavhasi — faqat matn
    if (view.state.selection.$from.parent.type.name === 'detailsSummary') {
      event.preventDefault();
      const plain = cleanText(text || '').trim();
      if (plain) view.dispatch(view.state.tr.insertText(plain));
      return true;
    }

    if ((images.length || videos.length) && (!html || htmlIsOnlyImage(html))) {
      event.preventDefault();
      const at = view.state.selection.from;
      if (images.length) handlers.uploadFiles(images, 'image', at);
      if (videos.length) handlers.uploadFiles(videos, 'video', at);
      return true;
    }

    if (!html && text && inEmptyParagraph(view)) {
      const youtube = youtubeVideo(text.trim());
      const instagram = youtube ? null : instagramVideo(text.trim());
      if (youtube || instagram) {
        event.preventDefault();
        handlers.insertEmbed(
          youtube
            ? { type: 'youtube', attrs: { src: youtube.src, start: youtube.start ?? 0 } }
            : { type: 'instagram', attrs: { src: instagram!.src } },
          view.state.selection.from,
        );
        return true;
      }
    }

    // Muharrirning o'z nusxasi — o'zgarishsiz
    if (!html || /data-pm-slice/.test(html)) return false;

    event.preventDefault();
    const { state } = view;
    const tr = state.tr;
    if (!state.selection.empty) tr.deleteSelection();
    view.dispatch(tr);
    handlers.pasteHtml(html, view.state.selection.from);
    return true;
  };
}

export function createDropHandler(handlers: ClipboardHandlers) {
  return (view: EditorView, event: DragEvent, _slice: Slice, moved: boolean): boolean => {
    if (moved) return false;
    const { images, videos } = mediaFiles(event.dataTransfer);
    const html = event.dataTransfer?.getData('text/html') ?? '';
    // Boshqa oynadan (sayt, Word) sudralgan matn — nusxa kabi tozalanadi
    const foreignHtml = !images.length && !videos.length && html && !/data-pm-slice/.test(html);
    if (!images.length && !videos.length && !foreignHtml) return false;
    event.preventDefault();
    const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? view.state.selection.from;
    if (foreignHtml) {
      handlers.pasteHtml(html, at);
      return true;
    }
    if (images.length) handlers.uploadFiles(images, 'image', at);
    if (videos.length) handlers.uploadFiles(videos, 'video', at);
    return true;
  };
}
