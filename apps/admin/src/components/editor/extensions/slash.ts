import { Extension, type Editor, type Range } from '@tiptap/core';
import { PluginKey } from '@tiptap/pm/state';
import { Suggestion, type SuggestionKeyDownProps, type SuggestionProps } from '@tiptap/suggestion';

/*
 * «/» buyrug'i: qator boshida yoki bo'sh joydan keyin «/» yozilsa — blok qo'shish ro'yxati. «/jad» — jadval birinchi,
 * Enter — qo'shiladi, Esc — yopiladi. Ro'yxatni React komponenti (`SlashMenu`) chizadi: holat shu yerdagi
 * kichik do'konda (TipTap plaginidan React'ga).
 */

export interface SlashItem {
  id: string;
  title: string;
  hint: string;
  /** Qidiruv uchun qo'shimcha so'zlar (lotin/kirill, inglizcha) */
  keywords: string[];
  icon: string;
  run(editor: Editor, range: Range): void;
}

export interface SlashState {
  open: boolean;
  items: SlashItem[];
  active: number;
  query: string;
  rect: DOMRect | null;
  select(index: number): void;
}

const CLOSED: SlashState = { open: false, items: [], active: 0, query: '', rect: null, select: () => {} };

/** Yozuvdagi turli apostroflar va katta-kichik harf farqi qidiruvga xalaqit bermasin */
export const normalizeQuery = (value: string) =>
  value
    .toLowerCase()
    .replace(/[ʻʼ'’‘`]/g, '')
    .trim();

export function filterSlashItems(items: SlashItem[], query: string): SlashItem[] {
  const q = normalizeQuery(query);
  if (!q) return items;
  const scored = items
    .map((item) => {
      const title = normalizeQuery(item.title);
      const words = [title, ...item.keywords.map(normalizeQuery)];
      const score = title.startsWith(q)
        ? 0
        : words.some((word) => word.startsWith(q))
          ? 1
          : words.some((word) => word.includes(q))
            ? 2
            : 3;
      return { item, score };
    })
    .filter((entry) => entry.score < 3);
  return scored.sort((a, b) => a.score - b.score).map((entry) => entry.item);
}

export function createSlashStore() {
  let state: SlashState = CLOSED;
  const listeners = new Set<() => void>();
  const set = (next: Partial<SlashState>) => {
    state = { ...state, ...next };
    for (const listener of listeners) listener();
  };
  return {
    get: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set,
    close: () => set(CLOSED),
  };
}

export type SlashStore = ReturnType<typeof createSlashStore>;

export const slashPluginKey = new PluginKey('admSlash');

/**
 * `subscribeItems` — ro'yxat manbasi o'zgarganda (shablonlar serverdan keyin keldi) ochiq menyu qayta hisoblanadi:
 * aks holda «/kaf» tez yozilsa, shablon keyingi harfgacha ko'rinmay qoladi.
 */
export function createSlashCommand(
  store: SlashStore,
  getItems: () => SlashItem[],
  subscribeItems?: (listener: () => void) => () => void,
) {
  return Extension.create({
    name: 'slashCommand',
    addProseMirrorPlugins() {
      return [
        Suggestion<SlashItem, SlashItem>({
          editor: this.editor,
          pluginKey: slashPluginKey,
          char: '/',
          allowSpaces: false,
          startOfLine: false,
          allowedPrefixes: [' ', ' '],
          // Savol-javob sarlavhasida bloklar bo'lmaydi
          allow: ({ state, range }) => state.doc.resolve(range.from).parent.type.name !== 'detailsSummary',
          items: ({ query }) => filterSlashItems(getItems(), query),
          command: ({ editor, range, props }) => props.run(editor, range),
          render: () => {
            let current: SuggestionProps<SlashItem, SlashItem> | null = null;
            let unsubscribe: (() => void) | null = null;
            const refresh = () => {
              if (!current) return;
              const items = filterSlashItems(getItems(), current.query);
              current = { ...current, items };
              const { active } = store.get();
              store.set({ items, active: Math.min(active, Math.max(0, items.length - 1)) });
            };
            const update = (props: SuggestionProps<SlashItem, SlashItem>) => {
              current = props;
              const previous = store.get();
              store.set({
                open: true,
                items: props.items,
                query: props.query,
                active: previous.open && previous.query === props.query ? previous.active : 0,
                rect: props.clientRect?.() ?? null,
                select: (index) => {
                  const item = current?.items[index];
                  if (item) current?.command(item);
                },
              });
            };
            return {
              onStart: (props) => {
                update(props);
                unsubscribe ??= subscribeItems?.(refresh) ?? null;
              },
              onUpdate: update,
              onExit: () => {
                current = null;
                unsubscribe?.();
                unsubscribe = null;
                store.close();
              },
              onKeyDown: ({ event }: SuggestionKeyDownProps) => {
                const state = store.get();
                if (!state.open) return false;
                if (event.key === 'Escape') {
                  store.close();
                  return true;
                }
                if (!state.items.length) return false;
                if (event.key === 'ArrowDown') {
                  store.set({ active: (state.active + 1) % state.items.length });
                  return true;
                }
                if (event.key === 'ArrowUp') {
                  store.set({ active: (state.active - 1 + state.items.length) % state.items.length });
                  return true;
                }
                if (event.key === 'Enter' || event.key === 'Tab') {
                  state.select(state.active);
                  return true;
                }
                return false;
              },
            };
          },
        }),
      ];
    },
  });
}
