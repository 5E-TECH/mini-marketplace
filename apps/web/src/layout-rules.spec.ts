import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * Gorizontal suriladigan konteyner (`overflow-x-auto`) joylashuvli (`relative` va h.k.) bo'lishi shart.
 * Aks holda ichidagi `sr-only` (position: absolute) matnlar konteynerdan «qochadi»: telefonda sahifa
 * kengayadi (390 px o'rniga 1024 px) va brauzer uni kichraytirib ko'rsatadi.
 */
const SRC = join(process.cwd(), 'src');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx$/.test(name) && !/\.spec\.tsx$/.test(name) ? [path] : [];
  });
}

const SCROLL_X = /(?:^|[\s"'`])(?:overflow-x-(?:auto|scroll)|overflow-(?:auto|scroll))(?=[\s"'`]|$)/;
const POSITIONED = /(?:^|[\s"'`])(?:relative|absolute|fixed|sticky)(?=[\s"'`]|$)/;

describe('suriladigan konteynerlar', () => {
  // Klass satri bitta qatorda yoziladi (Prettier uni bo'lmaydi): `relative` shu qatorda bo'lishi kerak
  it.each(files(SRC).map((path) => [relative(SRC, path), path]))(
    '%s: overflow-x-auto — relative bilan',
    (_name, path) => {
      const offending = readFileSync(path, 'utf8')
        .split('\n')
        .map((line, index) => ({ line: line.trim(), number: index + 1 }))
        .filter(({ line }) => !line.startsWith('//') && !line.startsWith('*'))
        .filter(({ line }) => SCROLL_X.test(line) && !POSITIONED.test(line));
      expect(offending).toEqual([]);
    },
  );
});
