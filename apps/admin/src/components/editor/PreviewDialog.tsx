import { Modal, Segmented } from 'antd';
import { useLayoutEffect, useRef, useState } from 'react';
import type { EditorDoc, EditorLang } from './doc';
import { DesktopIcon, PhoneFrameIcon } from './icons';
import { SiteRichText, type PreviewMode } from './preview/SiteRichText';
import type { EditorVariant } from './types';

/**
 * Saytdagi ustun kengligi (1280 px sahifa, `md:px-8`, ustunlar `1fr / 0.8fr`, oraliq 40 px): mahsulot tavsifi
 * (1216 − 40) / 1.8 ≈ 653, «To'lov va yetkazish» (o'ng ustun) 522, sahifa 760, telefon 390
 */
export const FRAME_WIDTH: Record<EditorVariant, number> = { product: 653, delivery: 522, page: 760 };
export const PHONE_WIDTH = 390;

interface PreviewDialogProps {
  doc: EditorDoc | null;
  lang: EditorLang;
  variant: EditorVariant;
  mode: PreviewMode;
  onModeChange(mode: PreviewMode): void;
  onClose(): void;
}

/**
 * Saytdagidek ko'rinish (TC12): saytning o'z chizish qoidalari (FE-12 RichText nusxasi) bilan, aynan o'sha
 * kenglikda. Oyna tor bo'lsa — kichraytirib ko'rsatiladi (qatorlar saytdagidek bo'linadi).
 */
export function PreviewDialog({ doc, lang, variant, mode, onModeChange, onClose }: PreviewDialogProps) {
  const width = mode === 'mobile' ? PHONE_WIDTH : FRAME_WIDTH[variant];
  const boxRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const update = () => setScale(Math.min(1, (box.clientWidth - 2) / width) || 1);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(box);
    return () => observer.disconnect();
  }, [width]);

  return (
    <Modal
      open
      onCancel={onClose}
      footer={null}
      width={Math.max(width + 64, 480)}
      destroyOnHidden
      className="adm-re-preview"
      title={
        <div className="adm-re-preview__head">
          <span>Saytda shunday koʻrinadi</span>
          <Segmented
            value={mode}
            onChange={(value) => onModeChange(value as PreviewMode)}
            options={[
              {
                value: 'desktop',
                label: (
                  <span className="adm-re-preview__opt">
                    <DesktopIcon size={16} /> Kompyuter
                  </span>
                ),
              },
              {
                value: 'mobile',
                label: (
                  <span className="adm-re-preview__opt">
                    <PhoneFrameIcon size={16} /> Telefon
                  </span>
                ),
              },
            ]}
          />
        </div>
      }
    >
      <div ref={boxRef} className="adm-re-preview__box">
        <div
          className={`adm-re-preview__frame adm-re-preview__frame--${mode}`}
          style={{ width, zoom: scale < 1 ? scale : undefined }}
          data-testid="site-preview"
        >
          <SiteRichText doc={doc} lang={lang} mode={mode} variant={variant} />
          {!doc && <p className="adm-re-muted">Matn boʻsh — saytda bu boʻlim chiqmaydi.</p>}
        </div>
      </div>
    </Modal>
  );
}
