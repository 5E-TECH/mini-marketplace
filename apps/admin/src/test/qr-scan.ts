import decodeQR from 'qr/decode.js';

/** Bir katak — shuncha piksel (kamera kadri kabi rasm) */
const SCALE = 6;

/**
 * Ekrandagi QR-kodni «skanerlash»: SVG `path` (har qatordagi qora kataklar `M{x} {y}h{w}v1h-{w}z`) → RGBA rasm →
 * mustaqil dekoder (`qr/decode.js`, kamera uchun yozilgan). Kod chizilishida xato bo'lsa — dekoder o'qiy olmaydi.
 */
export function scanQrSvg(svg: SVGSVGElement): string {
  const size = Number(svg.getAttribute('viewBox')?.split(' ')[2]);
  const d = svg.querySelector('path')?.getAttribute('d') ?? '';
  const width = size * SCALE;
  const data = new Uint8ClampedArray(width * width * 4).fill(255);
  for (const match of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    const [x, y, w] = [Number(match[1]), Number(match[2]), Number(match[3])];
    for (let py = y * SCALE; py < (y + 1) * SCALE; py += 1) {
      for (let px = x * SCALE; px < (x + w) * SCALE; px += 1) {
        const offset = (py * width + px) * 4;
        data[offset] = 0;
        data[offset + 1] = 0;
        data[offset + 2] = 0;
      }
    }
  }
  return decodeQR({ width, height: width, data }, { format: 'RGBA' });
}
