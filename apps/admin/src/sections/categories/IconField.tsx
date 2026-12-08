import { Button } from 'antd';
import { useId, useRef, useState, type ChangeEvent } from 'react';
import { errorMessage } from '@/api/client';
import { ICON_ACCEPT, ICON_MAX_BYTES, SVG_MAX_BYTES, uploadCategoryIcon } from '@/api/categories';
import { CategoryThumb } from './CategoryThumb';

export type IconValue = { id: number; url: string } | null;

interface IconFieldProps {
  value?: IconValue;
  onChange?(value: IconValue): void;
  /** Kategoriya nomi (rasm tavsifi uchun) */
  name: string;
  onUploadingChange(uploading: boolean): void;
  id?: string;
}

const ACCEPTED = new Set(ICON_ACCEPT.split(','));

/** Tanlangan fayl API qabul qiladigan rasmmi (aniq tekshiruv — serverda, ichidagi baytlar bo'yicha) */
export function iconFileProblem(file: File): string | null {
  if (file.type && !ACCEPTED.has(file.type)) return 'Faqat rasm: JPG, PNG, WebP, AVIF yoki SVG';
  if (file.type === 'image/svg+xml' && file.size > SVG_MAX_BYTES) return 'SVG koʻpi bilan 1 MB boʻlishi mumkin';
  if (file.size > ICON_MAX_BYTES) return 'Rasm koʻpi bilan 15 MB boʻlishi mumkin';
  return null;
}

/**
 * Rasm yoki ikonka (maket: 64 px kvadrat va «Almashtirish»). Fayl tanlanishi bilan yuklanadi (`/admin/media`),
 * kategoriyaga «Saqlash» bilan biriktiriladi. Yo'q bo'lsa — standart ikonka (saytda ham).
 */
export function IconField({ value = null, onChange, name, onUploadingChange, id }: IconFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setBusy = (busy: boolean) => {
    setUploading(busy);
    onUploadingChange(busy);
  };

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const problem = iconFileProblem(file);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const media = await uploadCategoryIcon(file);
      onChange?.({ id: media.id, url: media.url });
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  // Forma yorlig'i (`for={id}`) tugmaga emas, guruhga: tugma nomi — ko'rinib turgan matni («Rasm yuklash»)
  return (
    <div className="adm-cat-iconfield" id={id} role="group" aria-label="Rasm yoki ikonka" tabIndex={-1}>
      <CategoryThumb
        icon={value}
        size={64}
        label={value ? `${name || 'Kategoriya'} rasmi` : 'Standart ikonka (rasm yuklanmagan)'}
      />
      <div className="adm-cat-iconfield__body">
        <div className="adm-cat-iconfield__buttons">
          <Button
            onClick={() => input.current?.click()}
            loading={uploading}
            aria-describedby={hintId}
            className="adm-cat-iconfield__pick"
          >
            {uploading ? 'Yuklanmoqda…' : value ? 'Almashtirish' : 'Rasm yuklash'}
          </Button>
          {value && !uploading ? (
            <Button type="text" onClick={() => onChange?.(null)} className="adm-cat-iconfield__clear">
              Olib tashlash
            </Button>
          ) : null}
        </div>
        <span id={hintId} className="adm-cat-hint">
          {value
            ? 'JPG, PNG, WebP, AVIF yoki SVG'
            : 'Rasm yoʻq — standart ikonka chiqadi. JPG, PNG, WebP, AVIF yoki SVG'}
        </span>
        {error ? (
          <span role="alert" className="adm-cat-error">
            {error}
          </span>
        ) : null}
      </div>
      <input
        ref={input}
        type="file"
        accept={ICON_ACCEPT}
        // antd forma uslubi `input[type=file]` ni ko'rsatadi — inline bilan yashiriladi
        style={{ display: 'none' }}
        tabIndex={-1}
        onChange={onFile}
        data-testid="category-icon-input"
        aria-label="Rasm faylini tanlash"
      />
    </div>
  );
}
