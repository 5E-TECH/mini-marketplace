import { Alert, Button, Input } from 'antd';
import { useState } from 'react';
import type { EditorDoc } from '@/api/settings';
import { docToPlainText, isPlainDoc, plainTextToDoc } from './editor-doc';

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

/**
 * «To'lov va yetkazish» umumiy matni maydoni — **ADM-06 muharriri uchun joy**. Qiymat API kutgan hujjat
 * (`{ type: 'doc', content: [...] }`), server saqlashda tozalaydi. ADM-06 shu komponentni kengaytirilgan muharrir bilan
 * almashtiradi: props (value/onChange hujjat bilan) o'zgarmaydi, sahifa kodi tegmaydi.
 *
 * Hozircha oddiy matn: xatboshilar bo'sh qator bilan. Formatlangan matn (qalin, ro'yxat, eslatma…) buzilmasin: u
 * ko'rsatiladi, lekin tahrirlash uchun avval «Oddiy matn sifatida tahrirlash» bosiladi. Tegilmasa — qiymat o'zgarmaydi.
 */
export function RichTextField({
  value,
  onChange,
  id,
  label,
  lang,
  placeholder,
  rows = 6,
  ...aria
}: RichTextFieldProps) {
  const [unlocked, setUnlocked] = useState(false);
  // Oxirgi yozilgan matn: qiymat tashqaridan o'zgarmagan bo'lsa, ortiqcha bo'sh qatorlar kabi farqlar saqlanadi
  const [draft, setDraft] = useState<{ text: string; doc: EditorDoc | null } | null>(null);
  const text = draft && draft.doc === (value ?? null) ? draft.text : docToPlainText(value);

  if (!isPlainDoc(value) && !unlocked) {
    return (
      <div className="adm-st-rich adm-st-rich--formatted" id={id} lang={lang}>
        <Alert
          type="info"
          showIcon
          title="Matnda formatlash bor (qalin matn, roʻyxat yoki boshqa blok)"
          description="Saqlaganda u oʻzgarmaydi. Bu yerda tahrirlasangiz, formatlash olib tashlanadi va oddiy matn qoladi."
          action={
            <Button size="small" onClick={() => setUnlocked(true)}>
              Oddiy matn sifatida tahrirlash
            </Button>
          }
        />
        <div className="adm-st-rich__preview" aria-label={`${label}: joriy matn`}>
          {docToPlainText(value) || '—'}
        </div>
      </div>
    );
  }

  return (
    <Input.TextArea
      id={id}
      lang={lang}
      aria-label={label}
      {...aria}
      className="adm-st-rich"
      variant="borderless"
      autoSize={{ minRows: rows, maxRows: 20 }}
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
