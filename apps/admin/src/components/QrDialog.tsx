import { Button, Modal } from 'antd';
import encodeQR from 'qr';
import { useMemo } from 'react';
import './qr-dialog.css';

/** Standart talab (ISO/IEC 18004): atrofida 4 katak oq hoshiya — hoshiyasiz kodni ko'p kameralar o'qimaydi */
const QUIET_ZONE = 4;
/** Yuklab olinadigan PNG ning eng kichik tomoni (flayer, vitrina uchun xira bo'lmasin) */
const PNG_MIN_SIZE = 1024;

/** SVG `path`: har qatordagi ketma-ket qora kataklar — bitta to'rtburchak */
function qrPath(modules: boolean[][]): string {
  const parts: string[] = [];
  modules.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (!row[x]) {
        x += 1;
        continue;
      }
      const start = x;
      while (x < row.length && row[x]) x += 1;
      parts.push(`M${start} ${y}h${x - start}v1h-${x - start}z`);
    }
  });
  return parts.join('');
}

function pngDataUrl(modules: boolean[][]): string | null {
  const size = modules.length;
  const scale = Math.ceil(PNG_MIN_SIZE / size);
  const canvas = document.createElement('canvas');
  canvas.width = size * scale;
  canvas.height = size * scale;
  let context: CanvasRenderingContext2D | null = null;
  try {
    context = canvas.getContext('2d');
  } catch {
    return null;
  }
  if (!context) return null;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#000000';
  modules.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) context.fillRect(x * scale, y * scale, scale, scale);
    }),
  );
  try {
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

function svgDataUrl(modules: boolean[][]): string {
  const size = modules.length;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size * 16}" height="${size * 16}" ` +
    `shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="white"/>` +
    `<path d="${qrPath(modules)}" fill="black"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

interface QrDialogProps {
  open: boolean;
  url: string;
  /** Fayl nomi (kengaytmasiz): `qr-paxta-futbolka-instagram` */
  fileName: string;
  onClose(): void;
}

/**
 * Havolaning QR-kodi (TZ 7.4: flayer, vitrina, qadoq): ko'rish va PNG (yoki SVG) yuklab olish.
 * Mahsulot formasidagi «Reklama havolasi» (ADM-05) va «Reklama havolalari» sahifasi (ADM-12).
 */
export function QrDialog({ open, url, fileName, onClose }: QrDialogProps) {
  const modules = useMemo(
    () => (open ? encodeQR(url, 'raw', { ecc: 'medium', border: QUIET_ZONE }) : null),
    [open, url],
  );
  const download = useMemo(() => {
    if (!modules) return null;
    const png = pngDataUrl(modules);
    return png ? { href: png, name: `${fileName}.png` } : { href: svgDataUrl(modules), name: `${fileName}.svg` };
  }, [modules, fileName]);

  return (
    <Modal
      open={open}
      onCancel={onClose}
      title="Havolaning QR-kodi"
      width={420}
      destroyOnHidden
      footer={[
        <Button key="close" onClick={onClose}>
          Yopish
        </Button>,
        download ? (
          <Button key="download" type="primary" href={download.href} download={download.name}>
            {download.name.endsWith('.png') ? 'PNG yuklab olish' : 'SVG yuklab olish'}
          </Button>
        ) : null,
      ]}
    >
      {modules ? (
        <div className="adm-qr">
          <svg
            className="adm-qr__code"
            viewBox={`0 0 ${modules.length} ${modules.length}`}
            shapeRendering="crispEdges"
            role="img"
            aria-label={`QR-kod: ${url}`}
          >
            <rect width={modules.length} height={modules.length} fill="#ffffff" />
            <path d={qrPath(modules)} fill="#000000" />
          </svg>
          <p className="adm-qr__url">{url}</p>
          <p className="adm-qr__hint">Telefon kamerasi bilan skanerlansa, shu havola ochiladi (UTM belgilari bilan).</p>
        </div>
      ) : null}
    </Modal>
  );
}
