import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';

/*
 * Kutilayotgan qo'shish (rasm/video yuklanmoqda, nusxalangan matn serverda tozalanmoqda): hujjatdagi joyi belgilab
 * qo'yiladi va admin yozishda davom etsa ham to'g'ri siljiydi (`tr.mapping`). Tayyor bo'lgach natija o'sha joyga
 * qo'yiladi. Joyida «Yuklanmoqda… 45%» yozuvi ko'rinadi.
 */

interface Pending {
  id: string;
  pos: number;
  label: string;
  progress: number | null;
}

type Meta = { add: Pending } | { remove: string } | { progress: { id: string; value: number } };

const key = new PluginKey<Pending[]>('admPending');

function widget(item: Pending) {
  const dom = document.createElement('span');
  dom.className = 'adm-re-pending';
  dom.contentEditable = 'false';
  dom.setAttribute('role', 'status');
  const spinner = document.createElement('span');
  spinner.className = 'adm-re-pending__spin';
  spinner.setAttribute('aria-hidden', 'true');
  dom.append(spinner, `${item.label}${item.progress !== null ? ` ${Math.round(item.progress * 100)}%` : ''}`);
  return dom;
}

export const PendingInserts = Extension.create({
  name: 'pendingInserts',
  addProseMirrorPlugins() {
    return [
      new Plugin<Pending[]>({
        key,
        state: {
          init: () => [],
          apply(tr, value) {
            // Chapga bog'lanadi (-1): belgi joyida yozilgan matn belgidan keyin qoladi, qo'yiladigan narsa — undan oldin
            let next = tr.docChanged ? value.map((item) => ({ ...item, pos: tr.mapping.map(item.pos, -1) })) : value;
            const meta = tr.getMeta(key) as Meta | undefined;
            if (meta && 'add' in meta) next = [...next, meta.add];
            if (meta && 'remove' in meta) next = next.filter((item) => item.id !== meta.remove);
            if (meta && 'progress' in meta) {
              next = next.map((item) =>
                item.id === meta.progress.id ? { ...item, progress: meta.progress.value } : item,
              );
            }
            return next;
          },
        },
        props: {
          decorations(state) {
            const items = key.getState(state) ?? [];
            if (!items.length) return DecorationSet.empty;
            return DecorationSet.create(
              state.doc,
              items.map((item) =>
                Decoration.widget(item.pos, () => widget(item), {
                  key: `${item.id}:${item.progress === null ? '' : Math.round(item.progress * 100)}`,
                  side: -1,
                }),
              ),
            );
          },
        },
      }),
    ];
  },
});

let counter = 0;

export function addPending(view: EditorView, pos: number, label: string): string {
  const id = `p${++counter}`;
  view.dispatch(view.state.tr.setMeta(key, { add: { id, pos, label, progress: null } } satisfies Meta));
  return id;
}

export function setPendingProgress(view: EditorView, id: string, value: number) {
  if (view.isDestroyed) return;
  view.dispatch(view.state.tr.setMeta(key, { progress: { id, value } } satisfies Meta));
}

/** Belgini olib tashlaydi va uning hozirgi joyini qaytaradi (muharrir yopilgan bo'lsa — null) */
export function takePending(view: EditorView, id: string): number | null {
  if (view.isDestroyed) return null;
  const item = (key.getState(view.state) ?? []).find((entry) => entry.id === id);
  view.dispatch(view.state.tr.setMeta(key, { remove: id } satisfies Meta));
  return item ? Math.min(item.pos, view.state.doc.content.size) : null;
}

export const hasPending = (state: EditorState) => (key.getState(state) ?? []).length > 0;
