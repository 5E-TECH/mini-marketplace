import { Alert, Button } from 'antd';
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import {
  BANNER_IMAGE_ACCEPT,
  BANNER_IMAGE_SIZES,
  bannerFileProblem,
  uploadBannerImage,
  type BannerImage,
  type BannerImageKind,
} from '@/api/banners';
import { errorMessage, isAbortError } from '@/api/client';
import { checkImageSize, coverCrop, SITE_IMAGE_BOX, type CropRect } from './crop';

const KIND_LABEL: Record<BannerImageKind, string> = { desktop: 'Desktop', mobile: 'Mobil' };

export interface BannerImageFieldProps {
  kind: BannerImageKind;
  value?: BannerImage | null;
  onChange?(value: BannerImage | null): void;
  /** Yuklash davom etyapti — forma «Saqlash» ni kutadi */
  onBusyChange?(busy: boolean): void;
  id?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  disabled?: boolean;
}

/**
 * Banner rasmi: tanlangan fayl darhol yuklanadi (`POST /admin/media`), keyin forma uning ID sini saqlaydi.
 * Rasm ustida saytda ko'rinadigan qism belgilanadi (qolgani xiralashgan). O'lchami tavsiyaga mos bo'lmasa —
 * ogohlantirish (saqlashga to'sqinlik qilmaydi: API ham qabul qiladi).
 */
export function BannerImageField({
  kind,
  value = null,
  onChange,
  onBusyChange,
  id,
  disabled,
  ...aria
}: BannerImageFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const controller = useRef<AbortController | null>(null);
  /** Bosilgan tugma yo'qoladi (yuklash, bekor qilish, olib tashlash) — fokus qolgan tugmaga o'tadi */
  const pendingFocus = useRef<'main' | 'cancel' | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** Ekran o'quvchisi uchun doimiy holat satri (o'chib-yonadigan element e'lon qilinmaydi) */
  const [announce, setAnnounce] = useState('');
  const hintId = useId();
  const expected = BANNER_IMAGE_SIZES[kind];
  const label = KIND_LABEL[kind];

  useEffect(() => () => controller.current?.abort(), []);

  useEffect(() => {
    const next = pendingFocus.current;
    if (!next) return;
    pendingFocus.current = null;
    // Foydalanuvchi bu orada boshqa maydonga o'tgan bo'lsa, fokus tortib olinmaydi
    const active = document.activeElement;
    if (active && active !== document.body && !rootRef.current?.contains(active)) return;
    (next === 'cancel' ? cancelRef : mainRef).current?.focus();
  });

  const pick = () => inputRef.current?.click();

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    const local = bannerFileProblem(file);
    if (local) {
      setProblem(local);
      return;
    }
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setProblem(null);
    setUploading(file.name);
    setAnnounce(`«${file.name}» yuklanmoqda…`);
    pendingFocus.current = 'cancel';
    onBusyChange?.(true);
    try {
      const image = await uploadBannerImage(file, current.signal);
      // Bekor qilingan yoki boshqa fayl tanlangan — kech kelgan javob formaga yozilmaydi
      if (controller.current !== current) return;
      onChange?.(image);
      setAnnounce(`${label} rasm yuklandi`);
    } catch (error) {
      if (!isAbortError(error)) {
        setProblem(errorMessage(error));
        // Xato o'zi `role="alert"` bilan aytiladi
        if (controller.current === current) setAnnounce('');
      }
    } finally {
      if (controller.current === current) {
        controller.current = null;
        setUploading(null);
        pendingFocus.current = 'main';
        onBusyChange?.(false);
      }
    }
  };

  const cancel = () => {
    controller.current?.abort();
    controller.current = null;
    setUploading(null);
    setAnnounce('Yuklash bekor qilindi');
    pendingFocus.current = 'main';
    onBusyChange?.(false);
  };

  const remove = () => {
    onChange?.(null);
    setAnnounce(`${label} rasm olib tashlandi`);
    pendingFocus.current = 'main';
  };

  const size = value ? checkImageSize(kind, value) : null;
  const describedBy = [aria['aria-describedby'], hintId].filter(Boolean).join(' ');

  return (
    <div className="adm-bnr-image" ref={rootRef}>
      <input
        ref={inputRef}
        type="file"
        accept={BANNER_IMAGE_ACCEPT}
        hidden
        tabIndex={-1}
        aria-hidden="true"
        data-testid={`${kind}-file`}
        onChange={(event) => {
          void onFile(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      {value ? (
        <>
          <CropView kind={kind} image={value} alt={`${label} rasm`} />
          <div className="adm-bnr-image__meta" id={hintId}>
            <span>
              {label} · {value.width && value.height ? `${value.width}×${value.height}` : 'oʻlchami nomaʼlum'}
            </span>
            <span className="adm-bnr-image__legend">
              Ramka ichi — saytda koʻrinadigan qism, uzuq chiziq ichi — eng tor ekranda ham
            </span>
          </div>
          <div className="adm-bnr-image__actions">
            <Button
              ref={mainRef}
              id={id}
              // Form.Item yorlig'i («Desktop») tugma nomini almashtirmasin — ko'rinadigan matn nomda (WCAG 2.5.3)
              aria-label={`${label} rasmni almashtirish`}
              onClick={pick}
              disabled={disabled || uploading !== null}
              aria-describedby={describedBy}
            >
              {label} rasmni almashtirish
            </Button>
            {kind === 'mobile' ? (
              <Button onClick={remove} disabled={disabled || uploading !== null}>
                Olib tashlash
              </Button>
            ) : null}
          </div>
        </>
      ) : (
        <button
          ref={mainRef}
          type="button"
          id={id}
          aria-label={`${label} rasm yuklash`}
          className={`adm-bnr-image__drop${aria['aria-invalid'] ? ' adm-bnr-image__drop--invalid' : ''}`}
          onClick={pick}
          disabled={disabled || uploading !== null}
          aria-describedby={describedBy}
        >
          <span className="adm-bnr-image__drop-title">{label} rasm yuklash</span>
          <span className="adm-bnr-image__drop-size" id={hintId}>
            {expected.width} × {expected.height}
          </span>
        </button>
      )}
      {uploading ? (
        <div className="adm-bnr-image__uploading">
          <span>«{uploading}» yuklanmoqda…</span>
          <Button ref={cancelRef} size="small" type="link" onClick={cancel}>
            Bekor qilish
          </Button>
        </div>
      ) : null}
      <p className="sr-only" role="status">
        {announce}
      </p>
      {size?.message ? (
        <Alert type="warning" showIcon className="adm-bnr-alert" role="status" title={size.message} />
      ) : null}
      {problem ? <Alert type="error" showIcon className="adm-bnr-alert" role="alert" title={problem} /> : null}
    </div>
  );
}

const frameStyle = (crop: CropRect) =>
  ({
    left: `${crop.x * 100}%`,
    top: `${crop.y * 100}%`,
    width: `${crop.width * 100}%`,
    height: `${crop.height * 100}%`,
  }) satisfies CSSProperties;

/**
 * Rasm va saytda ko'rinadigan qism (markazdan `object-cover`): ramka — eng keng kartochkada, uzuq chiziq — eng tor
 * kartochkada (shu qism har qanday ekranda ko'rinadi; matnni shu ichida joylashtirish kerak).
 */
function CropView({ kind, image, alt }: { kind: BannerImageKind; image: BannerImage; alt: string }) {
  const width = image.width ?? BANNER_IMAGE_SIZES[kind].width;
  const height = image.height ?? BANNER_IMAGE_SIZES[kind].height;
  const box = SITE_IMAGE_BOX[kind];
  return (
    <div className={`adm-bnr-crop adm-bnr-crop--${kind}`} style={{ aspectRatio: `${width} / ${height}` }}>
      <img src={image.thumbnailUrl || image.url} alt={alt} decoding="async" />
      <span
        className="adm-bnr-crop__frame"
        style={frameStyle(coverCrop({ width, height }, box.wide))}
        data-testid={`${kind}-crop`}
        aria-hidden="true"
      />
      <span
        className="adm-bnr-crop__safe"
        style={frameStyle(coverCrop({ width, height }, box.narrow))}
        data-testid={`${kind}-crop-safe`}
        aria-hidden="true"
      />
    </div>
  );
}
