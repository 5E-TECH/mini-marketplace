import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { detectFileKind } from './file-kind.js';

let dir: string;
beforeAll(() => (dir = mkdtempSync(join(tmpdir(), 'file-kind-'))));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

let n = 0;
const file = (content: Buffer | string) => {
  const path = join(dir, `f${++n}`);
  writeFileSync(path, content);
  return path;
};
const pad = (head: Buffer) => Buffer.concat([head, Buffer.alloc(600)]);
const image = (format: 'jpeg' | 'png' | 'webp' | 'avif') =>
  sharp({ create: { width: 16, height: 16, channels: 3, background: '#c0392b' } })[format]().toBuffer();

describe('Fayl turi ichidagi baytlar bo‘yicha', () => {
  it.each([
    ['jpeg', 'image/jpeg', 'jpg'],
    ['png', 'image/png', 'png'],
    ['webp', 'image/webp', 'webp'],
    ['avif', 'image/avif', 'avif'],
  ] as const)('%s → rasm', async (format, mime, ext) => {
    expect(await detectFileKind(file(await image(format)))).toEqual({ kind: 'image', mime, ext });
  });

  it('MP4 va WebM → video', async () => {
    expect(await detectFileKind(file(pad(Buffer.from('000000186674797069736f6d0000020069736f6d69736f32', 'hex'))))).toEqual({ kind: 'video', mime: 'video/mp4', ext: 'mp4' });
    expect(await detectFileKind(file(pad(Buffer.from('1a45dfa39f4286810142f7810142f2810442f381084282847765626d4287810442858102', 'hex'))))).toEqual({
      kind: 'video',
      mime: 'video/webm',
      ext: 'webm',
    });
  });

  it('SVG matn → svg', async () => {
    expect(await detectFileKind(file('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toMatchObject({ kind: 'svg' });
  });

  it('.exe nomi o‘zgartirilgan bo‘lsa ham (ichi MZ…PE) — rad', async () => {
    const exe = pad(Buffer.concat([Buffer.from('MZ'), Buffer.alloc(58), Buffer.from([0x80, 0, 0, 0]), Buffer.alloc(64), Buffer.from('PE\0\0')]));
    expect(await detectFileKind(file(exe))).toEqual({ kind: 'rejected', reason: 'Bu fayl turi qabul qilinmaydi (ichi: EXE)' });
  });

  it('HEIC, GIF — nima qilish kerakligi bilan; matn va bo‘sh fayl — rad', async () => {
    expect(await detectFileKind(file(pad(Buffer.from('0000001866747970686569630000000068656963', 'hex'))))).toMatchObject({ kind: 'rejected', reason: expect.stringContaining('HEIC') });
    expect(await detectFileKind(file(pad(Buffer.from('GIF89a'))))).toMatchObject({ kind: 'rejected', reason: expect.stringContaining('GIF') });
    expect(await detectFileKind(file('oddiy matn'))).toMatchObject({ kind: 'rejected', reason: expect.stringContaining('aniqlanmadi') });
    expect(await detectFileKind(file(''))).toEqual({ kind: 'rejected', reason: "Fayl bo'sh" });
  });
});
