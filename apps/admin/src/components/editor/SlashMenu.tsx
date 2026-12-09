import { useEffect, useRef, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { SlashStore } from './extensions/slash';
import {
  BulletListIcon,
  ButtonIcon,
  CalloutIcon,
  DetailsIcon,
  ImageIcon,
  OrderedListIcon,
  QuoteIcon,
  RuleIcon,
  TableIcon,
  TemplatesIcon,
  VideoIcon,
} from './icons';

const ICONS: Record<string, ReactNode> = {
  table: <TableIcon size={18} />,
  image: <ImageIcon size={18} />,
  video: <VideoIcon size={18} />,
  button: <ButtonIcon size={18} />,
  bulletList: <BulletListIcon size={18} />,
  orderedList: <OrderedListIcon size={18} />,
  callout: <CalloutIcon size={18} />,
  details: <DetailsIcon size={18} />,
  quote: <QuoteIcon size={18} />,
  rule: <RuleIcon size={18} />,
  templates: <TemplatesIcon size={18} />,
  paragraph: <span className="adm-re-slash__glyph">¶</span>,
};

const WIDTH = 320;
const GAP = 6;

/** Kursor ostida (joy kam bo'lsa — tepasida), ekrandan chiqmaydi. `position: fixed` — ekran koordinatalarida */
export function slashMenuPosition(rect: DOMRect): CSSProperties {
  const viewport = window.visualViewport;
  const width = viewport?.width ?? window.innerWidth;
  const height = viewport?.height ?? window.innerHeight;
  const offsetTop = viewport?.offsetTop ?? 0;
  const below = height + offsetTop - rect.bottom - GAP * 2;
  const above = rect.top - offsetTop - GAP * 2;
  const placeBelow = below >= 220 || below >= above;
  const maxHeight = Math.max(140, Math.min(360, placeBelow ? below : above));
  const left = Math.max(8, Math.min(rect.left, width - Math.min(WIDTH, width - 16) - 8));
  return placeBelow
    ? { left, top: rect.bottom + GAP, maxHeight }
    : { left, bottom: window.innerHeight - rect.top + GAP, maxHeight };
}

/**
 * «/» ro'yxati. Klaviatura muharrirda qoladi (strelkalar, Enter, Esc — `extensions/slash.ts`), ro'yxat faqat
 * ko'rsatadi; sichqoncha/barmoq bilan ham tanlanadi.
 */
export function SlashMenu({ store, editorId }: { store: SlashStore; editorId: string }) {
  const state = useSyncExternalStore(store.subscribe, store.get);
  const listRef = useRef<HTMLDivElement>(null);

  // Tanlangan band ko'rinib tursin (strelkalar bilan pastga tushganda)
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [state.active]);

  if (!state.open || !state.rect) return null;

  return createPortal(
    <div
      ref={listRef}
      className="adm-re-slash"
      role="listbox"
      tabIndex={-1}
      id={`${editorId}-slash`}
      aria-label="Blok qoʻshish"
      style={slashMenuPosition(state.rect)}
      // Bosilganda muharrir fokusni yo'qotmasin
      onMouseDown={(event) => event.preventDefault()}
    >
      <div className="adm-re-slash__title">Blok qoʻshish</div>
      {state.items.length === 0 ? (
        <div className="adm-re-slash__empty">«/{state.query}» boʻyicha hech narsa topilmadi</div>
      ) : (
        state.items.map((item, index) => (
          // oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- klaviatura muharrirda: strelka va Enter
          <div
            key={item.id}
            id={`${editorId}-slash-${item.id}`}
            role="option"
            tabIndex={-1}
            aria-selected={index === state.active}
            className={`adm-re-slash__item${index === state.active ? ' is-active' : ''}`}
            onMouseEnter={() => store.set({ active: index })}
            onClick={() => state.select(index)}
          >
            <span className="adm-re-slash__icon" aria-hidden="true">
              {ICONS[item.icon] ?? <span className="adm-re-slash__glyph">{item.icon}</span>}
            </span>
            <span className="adm-re-slash__text">
              <strong>{item.title}</strong>
              <span>{item.hint}</span>
            </span>
          </div>
        ))
      )}
    </div>,
    document.body,
  );
}
