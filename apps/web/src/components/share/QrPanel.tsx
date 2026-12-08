'use client';

import { useMemo } from 'react';
import { DownloadIcon } from '@/components/icons';
import { buttonClass } from '@/components/ui/Button';
import { useT } from '@/i18n/provider';
import { qrFileName } from '@/lib/share/links';
import { qrModules, qrPath, qrPngDataUrl, qrSvgDataUrl, qrViewBoxSize } from '@/lib/share/qr';

interface QrPanelProps {
  url: string;
  slug: string;
}

/**
 * Desktop «Ulashish» oynasidagi QR-kod (FE-09 TC6, maket DesktopShare): kod, izoh va «QR-kodni yuklab olish».
 * Kod — SVG (har o'lchamda aniq), yuklab olinadigan fayl — PNG (≥ 1024 px, oq hoshiya bilan), canvas bo'lmasa SVG.
 * Bu komponent dinamik yuklanadi (`ShareDialog`) — QR kodlovchisi mahsulot sahifasining JS'iga qo'shilmaydi.
 */
export default function QrPanel({ url, slug }: QrPanelProps) {
  const t = useT();
  const qr = useMemo(() => {
    const modules = qrModules(url);
    const png = qrPngDataUrl(modules);
    return {
      size: qrViewBoxSize(modules),
      path: qrPath(modules),
      href: png ?? qrSvgDataUrl(modules),
      file: qrFileName(slug, png ? 'png' : 'svg'),
    };
  }, [url, slug]);

  return (
    <>
      <div className="rounded-btn-sm border border-line bg-white p-2 leading-none">
        <svg
          role="img"
          aria-label={t('share.qrAlt')}
          data-qr-url={url}
          viewBox={`0 0 ${qr.size} ${qr.size}`}
          width={168}
          height={168}
          shapeRendering="crispEdges"
          className="block text-ink"
        >
          <rect width={qr.size} height={qr.size} className="fill-white" />
          <path d={qr.path} fill="currentColor" />
        </svg>
      </div>
      <p className="text-caption leading-[19px] text-muted">{t('share.qrHint')}</p>
      <a
        data-toast-avoid
        href={qr.href}
        download={qr.file}
        className={buttonClass(
          { variant: 'outline', size: 'md', block: true },
          // Ustun maketdagidek 236 px: yon chekinish kichik — yozuv bir qatorga sig'adi
          'h-auto min-h-11 px-2 py-2 text-center whitespace-normal hover:text-brand',
        )}
      >
        <DownloadIcon size={16} className="shrink-0" />
        {t('share.qrDownload')}
      </a>
    </>
  );
}
