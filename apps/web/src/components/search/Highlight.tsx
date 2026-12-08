import { Fragment } from 'react';
import { highlightRanges } from '@/lib/search/key';

/**
 * Matndagi so'rovga mos qism qalin (TC1: «fut» → «**Fut**bolkalar»). Lotin/kirill va apostrof farq qilmaydi.
 * Matn React orqali chiqadi — `<script>` va boshqa belgilar oddiy matn bo'lib qoladi (C).
 */
export function Highlight({ text, query }: { text: string; query: string }) {
  const ranges = highlightRanges(text, query);
  if (!ranges.length) return text;
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  ranges.forEach(([start, end], index) => {
    if (start > cursor) parts.push(<Fragment key={`t${index}`}>{text.slice(cursor, start)}</Fragment>);
    parts.push(
      <mark key={`m${index}`} className="bg-transparent font-bold text-inherit">
        {text.slice(start, end)}
      </mark>,
    );
    cursor = end;
  });
  if (cursor < text.length) parts.push(<Fragment key="rest">{text.slice(cursor)}</Fragment>);
  return parts;
}
