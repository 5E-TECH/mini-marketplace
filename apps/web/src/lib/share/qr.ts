import encodeQR from 'qr';

/**
 * Mahsulot havolasining QR-kodi (FE-09 TC6): telefon kamerasi bilan skanerlansa mahsulot sahifasi ochiladi.
 *
 * Kodlovchi — `qr` (paulmillr, bog'liqliksiz). Bu modul faqat desktop «Ulashish» oynasida dinamik yuklanadi —
 * mahsulot sahifasining JS'iga qo'shilmaydi.
 *
 * Xatoni tuzatish darajasi `medium` (15%): flayer bukilsa yoki dog' tushsa ham o'qiladi, kod esa zich emas
 * (mahsulot havolasi uchun 33–37 katak). Atrofida 4 katak oq hoshiya — standart talab (ISO/IEC 18004, «quiet zone»):
 * hoshiyasiz kodni ko'p kameralar o'qimaydi.
 */

export const QR_QUIET_ZONE = 4;

/** `true` — qora katak. Kvadrat matritsa, oq hoshiyasi (`QR_QUIET_ZONE` katak) bilan birga */
export type QrModules = boolean[][];

export function qrModules(text: string): QrModules {
  // Kutubxona hoshiyasiz matritsa bermaydi (`border: 0` — RangeError): hoshiya shu yerning o'zida qo'shiladi
  return encodeQR(text, 'raw', { ecc: 'medium', border: QR_QUIET_ZONE });
}

/**
 * SVG `path` — bitta element: har qatordagi ketma-ket qora kataklar bitta to'rtburchak (`M x y h n v1 h -n z`).
 * Koordinatalar matritsaniki (hoshiya ichida), `viewBox` — `qrViewBoxSize`.
 */
export function qrPath(modules: QrModules): string {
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

export function qrViewBoxSize(modules: QrModules): number {
  return modules.length;
}

/** Yuklab olinadigan rasmning eng kichik tomoni: chop etishda (flayer, vitrina) xira bo'lmasin */
const PNG_MIN_SIZE = 1024;

/**
 * Yuklab olish uchun PNG (`data:` manzil): oq fon, qora kataklar, aniq chegaralar (silliqlashsiz). Canvas yo'q
 * bo'lsa (juda eski brauzer, testlar) — `null`, oyna SVG faylini beradi.
 */
export function qrPngDataUrl(modules: QrModules): string | null {
  const size = qrViewBoxSize(modules);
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
  context.fillStyle = 'white';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = 'black';
  modules.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (dark) context.fillRect(x * scale, y * scale, scale, scale);
    });
  });
  try {
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

/** Zaxira fayl — SVG (`data:` manzil), PNG yasab bo'lmasa */
export function qrSvgDataUrl(modules: QrModules): string {
  const size = qrViewBoxSize(modules);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size * 16}" height="${size * 16}" ` +
    `shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="white"/>` +
    `<path d="${qrPath(modules)}" fill="black"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
