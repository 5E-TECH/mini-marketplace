import { useMemo } from 'react';
import type { EditorContent, EditorDoc } from '@/api/products';
import { RichEditor, type EditorContent as RichEditorContent, type EditorPendingInfo } from '@/components/editor';

export interface DescriptionFieldProps {
  /** Muharrir hujjati (TipTap JSON) yoki HTML; bo'sh — null */
  value?: EditorContent | null;
  onChange?(value: EditorDoc | null): void;
  id?: string;
  /** Maydon nomi (ekran o'quvchi uchun) */
  label: string;
  lang: 'uz' | 'ru';
  placeholder?: string;
  rows?: number;
  /** Saytdagi qaysi blok: to'liq tavsif yoki «To'lov va yetkazish» — muharrir kengligi va «Saytda koʻrish» shunga */
  variant?: 'product' | 'delivery';
  /** Form.Item beradi: maydon xatosi (`…_help`) va holati — ekran o'quvchi xatoni maydon bilan birga aytadi */
  'aria-describedby'?: string;
  'aria-invalid'?: boolean | 'true' | 'false';
  'aria-required'?: boolean | 'true' | 'false';
  /** Muharrirda rasm/video yuklanmoqda yoki nusxa tozalanmoqda — soni (forma saqlashni kutadi; `cancelled` — muharrir yopildi) */
  onPendingChange?(count: number, info: EditorPendingInfo): void;
}

/** API turi (`content` ixtiyoriy) → muharrir turi. Odatda o'sha obyekt qaytadi — muharrir qiymatni qayta solishtirmaydi */
function editorValue(value: EditorContent | null | undefined): RichEditorContent | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' || Array.isArray(value.content)) return value as RichEditorContent;
  return { ...value, content: [] };
}

/**
 * To'liq tavsif va «To'lov va yetkazish» matni maydoni — kengaytirilgan muharrir (ADM-06). Qiymat — API kutgan
 * muharrir hujjati (docs/editor.md: `{ type: 'doc', content: [...] }`), server saqlashda tozalaydi.
 *
 * Avvalgi oddiy matnli tavsiflar (xatboshi va `hardBreak`) va eski HTML matn o'zgarishsiz ochiladi; tegilmasa —
 * qiymat formaga qaytmaydi (forma «oʻzgardi» bo'lmaydi). Muharrir har harfda emas, yozish to'xtaganda, fokus
 * ketganda va sahifa yopilganda formaga beradi. Umumiy bloklar (shablon) — ikkala matnda ham (API qabul qiladi).
 */
export function DescriptionField({ value, onChange, rows = 8, variant = 'product', ...rest }: DescriptionFieldProps) {
  const content = useMemo(() => editorValue(value), [value]);
  return <RichEditor {...rest} variant={variant} sharedBlocks rows={rows} value={content} onChange={onChange} />;
}
