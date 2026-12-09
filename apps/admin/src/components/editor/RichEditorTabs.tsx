import { Segmented } from 'antd';
import { useLayoutEffect, useRef, useState } from 'react';
import { LANG_LABEL, type EditorContent, type EditorDoc, type EditorLang } from './doc';
import { RichEditor } from './RichEditor';
import type { RichEditorProps } from './types';

export interface RichEditorTabsValue {
  uz?: EditorContent | null;
  ru?: EditorContent | null;
}

export interface RichEditorTabsProps extends Omit<
  RichEditorProps,
  'value' | 'onChange' | 'lang' | 'copyFrom' | 'extra' | 'id' | 'label'
> {
  value?: RichEditorTabsValue | null;
  /**
   * Tahrirlangan til — hujjat; ikkinchisi o'zgarishsiz qaytadi (eski HTML bo'lsa — HTML: API uni ham qabul qiladi,
   * null qilib yuborilsa, o'sha til matni o'chib ketardi)
   */
  onChange?(value: { uz: EditorContent | null; ru: EditorContent | null }): void;
  /** Maydon nomi; tilga qarab «…, oʻzbekcha» / «…, ruscha» qo'shiladi */
  label: string;
  defaultLang?: EditorLang;
  id?: string;
}

const LANG_SUFFIX: Record<EditorLang, string> = { uz: 'oʻzbekcha', ru: 'ruscha' };

/**
 * Ikki tilli muharrir: tepada «Oʻzbekcha / Русский», har birida «boshqa tildan nusxa». Ikkala muharrir ham ochiq
 * turadi (yashirilgani ham) — har tilning «bekor qilish» tarixi va kursori saqlanadi.
 */
export function RichEditorTabs({ value, onChange, label, defaultLang = 'uz', id, ...rest }: RichEditorTabsProps) {
  const [lang, setLang] = useState<EditorLang>(defaultLang);
  // Ikkinchi til o'zgarishi birinchisini eski qiymat bilan yozib yubormasin
  const latest = useRef<{ uz: EditorContent | null; ru: EditorContent | null }>({
    uz: value?.uz ?? null,
    ru: value?.ru ?? null,
  });
  useLayoutEffect(() => {
    latest.current = { uz: value?.uz ?? null, ru: value?.ru ?? null };
  }, [value?.uz, value?.ru]);

  const emit = (which: EditorLang, doc: EditorDoc | null) => {
    const next = { ...latest.current, [which]: doc };
    latest.current = next;
    onChange?.(next);
  };

  const tabs = (
    <Segmented
      size="small"
      value={lang}
      onChange={(next) => setLang(next as EditorLang)}
      options={(['uz', 'ru'] as const).map((item) => ({ value: item, label: LANG_LABEL[item] }))}
    />
  );

  return (
    <div className="adm-re-tabs">
      {(['uz', 'ru'] as const).map((item) => {
        const other: EditorLang = item === 'uz' ? 'ru' : 'uz';
        return (
          <div key={item} hidden={lang !== item}>
            <RichEditor
              {...rest}
              id={id ? `${id}-${item}` : undefined}
              label={`${label}, ${LANG_SUFFIX[item]}`}
              lang={item}
              value={value?.[item] ?? null}
              onChange={(doc) => emit(item, doc)}
              copyFrom={{ lang: other, get: () => latest.current[other] }}
              extra={tabs}
            />
          </div>
        );
      })}
    </div>
  );
}
