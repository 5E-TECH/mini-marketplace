import type { ReactNode } from 'react';

/** Tarjimadagi joy: `t('search.sku', { sku: SLOT })` — keyin `withSlot` shu joyga element qo'yadi (so'z tartibi tilga qarab) */
export const SLOT = '\u0000';

/** «Artikul: {sku}» → «Artikul: » + `<Highlight …/>`; ruscha «По запросу «{query}» …» ham to'g'ri tartibda */
export function withSlot(text: string, node: ReactNode): ReactNode {
  const index = text.indexOf(SLOT);
  if (index === -1) return text;
  return (
    <>
      {text.slice(0, index)}
      {node}
      {text.slice(index + SLOT.length)}
    </>
  );
}
