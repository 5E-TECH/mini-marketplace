import { useMemo } from 'react';
import type { EditorDoc } from '@/api/settings';
import { RichEditor, type EditorDoc as RichEditorDoc, type EditorPendingInfo } from '@/components/editor';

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
  /** Muharrirda rasm/video yuklanmoqda yoki nusxa tozalanmoqda — soni (sahifa saqlashni kutadi; `cancelled` — muharrir yopildi) */
  onPendingChange?(count: number, info: EditorPendingInfo): void;
}

/** API turi (`content` ixtiyoriy) → muharrir turi. Odatda o'sha obyekt (muharrir uni asl qiymat deb taniydi) */
const asEditorDoc = (doc: EditorDoc | null | undefined): RichEditorDoc | null =>
  doc ? ((Array.isArray(doc.content) ? doc : { ...doc, content: [] }) as RichEditorDoc) : null;

/**
 * «To'lov va yetkazish» umumiy matni maydoni — ADM-06 kengaytirilgan muharriri. `variant="delivery"`: saytdagi
 * «To'lov va yetkazish» bloki (mahsulot sahifasining o'ng ustuni) shrifti va kengligi, «Saytda koʻrish» shu blok
 * ko'rinishida. Umumiy blok (shablon) bu yerda yo'q — u mahsulot matni uchun; oddiy shablonlar matn bo'lib qo'yiladi.
 *
 * Qiymat — API kutgan hujjat (`{ type: 'doc', content: [...] }`), ko'rinadigan narsa qolmasa `null`; server saqlashda
 * tozalaydi (muharrir hujjati tozalagichdan o'zgarishsiz o'tadi). Props avvalgi oddiy maydon bilan bir xil.
 */
export function RichTextField({ value, onChange, rows = 6, ...rest }: RichTextFieldProps) {
  // Qiymat o'zgarmaguncha o'sha obyekt: muharrir har chizishda qayta solishtirmaydi, asl qiymatni taniydi
  const content = useMemo(() => asEditorDoc(value), [value]);
  return <RichEditor {...rest} variant="delivery" rows={rows} value={content} onChange={(doc) => onChange?.(doc)} />;
}
