import { Alert, Button, Input } from 'antd';
import { useState } from 'react';
import type { EditorContent, EditorDoc } from '@/api/products';
import { docToPlainText, isPlainDoc, plainTextToDoc } from './editor-doc';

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
  /** Form.Item beradi: maydon xatosi (`…_help`) va holati — ekran o'quvchi xatoni maydon bilan birga aytadi */
  'aria-describedby'?: string;
  'aria-invalid'?: boolean | 'true' | 'false';
  'aria-required'?: boolean | 'true' | 'false';
}

/**
 * To'liq tavsif va «To'lov va yetkazish» matni maydoni. Qiymat — API kutgan muharrir hujjati
 * (docs/editor.md: `{ type: 'doc', content: [...] }`), server saqlashda tozalaydi.
 *
 * Hozircha oddiy matn: xatboshilar bo'sh qator bilan. **ADM-06** shu komponentni kengaytirilgan muharrir bilan
 * almashtiradi — props (value/onChange hujjat bilan) o'zgarmaydi, forma kodi tegmaydi.
 *
 * Formatlangan matn (sarlavha, ro'yxat, rasm…) oddiy maydonda buzilmasin: u ko'rsatiladi, lekin tahrirlash uchun
 * avval «Oddiy matn sifatida tahrirlash» bosiladi (formatlash yo'qolishi aytiladi). Tegilmasa — qiymat o'zgarmaydi.
 */
export function DescriptionField({
  value,
  onChange,
  id,
  label,
  lang,
  placeholder,
  rows = 8,
  ...aria
}: DescriptionFieldProps) {
  const [unlocked, setUnlocked] = useState(false);
  // Oxirgi yozilgan matn: qiymat tashqaridan o'zgarmagan bo'lsa, bo'sh qatorlar kabi kichik farqlar saqlanadi
  const [draft, setDraft] = useState<{ text: string; doc: EditorDoc | null } | null>(null);
  const plain = isPlainDoc(value);
  const text = draft && draft.doc === (value ?? null) ? draft.text : docToPlainText(value);

  if (!plain && !unlocked) {
    return (
      <div
        className="adm-pf-desc adm-pf-desc--rich"
        id={id}
        lang={lang}
        role="group"
        aria-label={label}
        aria-describedby={aria['aria-describedby']}
      >
        <Alert
          type="info"
          showIcon
          title="Matnda formatlash bor (sarlavha, roʻyxat, rasm yoki boshqa blok)"
          description="Saqlaganda u oʻzgarmaydi. Bu yerda tahrirlasangiz, formatlash olib tashlanadi va oddiy matn qoladi."
          action={
            <Button size="small" onClick={() => setUnlocked(true)}>
              Oddiy matn sifatida tahrirlash
            </Button>
          }
        />
        <div className="adm-pf-desc__preview" aria-label={`${label}: joriy matn`}>
          {docToPlainText(value) || '—'}
        </div>
      </div>
    );
  }

  return (
    <Input.TextArea
      {...aria}
      id={id}
      lang={lang}
      aria-label={label}
      className="adm-pf-desc"
      rows={rows}
      autoSize={{ minRows: rows, maxRows: 24 }}
      placeholder={placeholder}
      value={text}
      onChange={(event) => {
        const next = plainTextToDoc(event.target.value);
        setDraft({ text: event.target.value, doc: next });
        onChange?.(next);
      }}
    />
  );
}
