import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cn, THEME_TOKENS } from './cn';

describe('cn', () => {
  it("bo'sh qiymatlarni tashlaydi", () => {
    expect(cn('a', false, null, undefined, '', 'b')).toBe('a b');
  });

  it('tashqaridan berilgan class asosiysini almashtiradi (oxirgisi qoladi)', () => {
    expect(cn('animate-shimmer rounded-md bg-line-soft', 'rounded-card')).toBe(
      'animate-shimmer bg-line-soft rounded-card',
    );
    expect(cn('text-xs font-semibold', 'font-bold')).toBe('text-xs font-bold');
    expect(cn('text-2xl text-ink', 'text-[28px]')).toBe('text-ink text-[28px]');
    expect(cn('h-11 rounded-btn-sm', 'rounded-btn')).toBe('h-11 rounded-btn');
  });

  it("o'z tokenlarimiz: o'lcham rang bilan to'qnashmaydi", () => {
    expect(cn('text-h1 text-ink')).toBe('text-h1 text-ink');
    expect(cn('text-caption text-muted', 'text-body')).toBe('text-muted text-body');
    expect(cn('bg-sale text-white', 'bg-brand')).toBe('text-white bg-brand');
    expect(cn('shadow-toast', 'shadow-none')).toBe('shadow-none');
  });

  it("globals.css dagi barcha matn, radius, soya va animatsiya tokenlari ro'yxatda", () => {
    const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');
    const theme = css.slice(css.indexOf('@theme'), css.indexOf('@utility'));
    const names = (prefix: string) =>
      [...theme.matchAll(new RegExp(`--${prefix}-([a-z0-9-]+?):`, 'g'))]
        .map((m) => m[1])
        .filter((n) => !n?.includes('--'));
    expect(new Set(names('text'))).toEqual(new Set(THEME_TOKENS.text));
    expect(new Set(names('radius'))).toEqual(new Set(THEME_TOKENS.radius));
    expect(new Set(names('shadow'))).toEqual(new Set(THEME_TOKENS.shadow));
    expect(new Set(names('animate'))).toEqual(new Set(THEME_TOKENS.animate));
  });
});
