import type { EditorDoc } from '@/api/settings';
import { RichEditor, type EditorDoc as RichEditorDoc } from '@/components/editor';

export interface RichTextFieldProps {
  /** Muharrir hujjati (TipTap JSON); bo'sh — null */
  value?: EditorDoc | null;
  onChange?(value: EditorDoc | null): void;
  id?: string;
  /** Maydon nomi (ekran o'quvchi uchun) */
  label: string;
  lang: 'uz' | 'ru';
  placeholder?: string;
  rows?: number;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}

/** API turi (`content` ixtiyoriy) → muharrir turi */
const asEditorDoc = (doc: EditorDoc | null | undefined): RichEditorDoc | null =>
  doc ? ({ ...doc, content: doc.content ?? [] } as RichEditorDoc) : null;

/**
 * «To'lov va yetkazish» umumiy matni maydoni — ADM-06 kengaytirilgan muharriri. `variant="delivery"`: saytdagi
 * «To'lov va yetkazish» bloki (mahsulot sahifasining o'ng ustuni) shrifti va kengligi, «Saytda koʻrish» shu blok
 * ko'rinishida. Umumiy blok (shablon) bu yerda yo'q — u mahsulot matni uchun; oddiy shablonlar matn bo'lib qo'yiladi.
 *
 * Qiymat — API kutgan hujjat (`{ type: 'doc', content: [...] }`), ko'rinadigan narsa qolmasa `null`; server saqlashda
 * tozalaydi (muharrir hujjati tozalagichdan o'zgarishsiz o'tadi). Props avvalgi oddiy maydon bilan bir xil.
 */
export function RichTextField({ value, onChange, rows = 6, ...rest }: RichTextFieldProps) {
  return (
    <RichEditor
      {...rest}
      variant="delivery"
      rows={rows}
      value={asEditorDoc(value)}
      onChange={(doc) => onChange?.(doc)}
    />
  );
}
