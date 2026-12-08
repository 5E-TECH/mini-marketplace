import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';

/** Sudrash paytida ekran chetiga shuncha yaqinlashsa — sahifa suriladi */
const EDGE_PX = 72;
const SCROLL_STEP_PX = 14;

export interface SortableMove<K> {
  id: K;
  from: number;
  to: number;
}

export interface SortableOptions<K> {
  ids: readonly K[];
  /** Yangi tartib (bitta element `from` → `to` ga ko'chdi) */
  onReorder(next: K[], move: SortableMove<K>): void;
  /** Ekran o'quvchisi uchun xabarda element nomi */
  labelOf(id: K): string;
  disabled?: boolean;
}

export type SortableStep = 'up' | 'down';

export interface SortableDrag<K> {
  id: K;
  /** Qo'yiladigan joy: shu indeksdagi element oldiga (`ids.length` — oxiriga); `null` — hali surilmagan */
  insert: number | null;
}

/**
 * Ro'yxatni sudrab tartiblash: sichqoncha va barmoq (Pointer Events — telefonda ham ishlaydi, tutqichda
 * `touch-action: none`), klaviatura (tutqich fokusda: ↑ ↓, Home, End). Sudrash paytida elementlar joyida turadi,
 * qo'yiladigan joy chiziq bilan ko'rsatiladi; qo'yilganda `onReorder`. Esc yoki `pointercancel` — bekor.
 * Klaviatura bilan ko'chirilgandan keyin fokus o'sha tutqichda qoladi, natija `announcement` da (aria-live).
 * Sudray olmaydiganlar uchun (WCAG 2.5.7) va ekran o'quvchisi strelkalarni o'zi ushlaganda — har qatorda ↑ ↓ tugmalari
 * (`stepProps`): bir bosishda bir joy; fokus o'sha tugmada qoladi, chetga yetsa — qarama-qarshisiga; sichqoncha yoki
 * barmoq bilan bosilganda sahifa qator bilan birga suriladi (keyingi bosish ham o'sha qatorni suradi).
 */
export function useSortable<K extends string | number>({
  ids,
  onReorder,
  labelOf,
  disabled = false,
}: SortableOptions<K>) {
  const rows = useRef(new Map<K, HTMLElement>());
  const handles = useRef(new Map<K, HTMLElement>());
  const steps = useRef(new Map<string, HTMLButtonElement>());
  const idsRef = useRef(ids);
  const callbacks = useRef({ onReorder, labelOf });
  /** Ko'chgandan keyin: qaysi element fokusda qolsin; `top` — bosilgan paytdagi qator joyi (sichqoncha, barmoq) */
  const focusAfter = useRef<{ id: K; target: 'handle' | SortableStep; top: number | null } | null>(null);
  const stopDrag = useRef<(() => void) | null>(null);
  const [drag, setDrag] = useState<SortableDrag<K> | null>(null);
  const [announcement, setAnnouncement] = useState('');

  useLayoutEffect(() => {
    idsRef.current = ids;
    callbacks.current = { onReorder, labelOf };
  });

  // Ko'chirilgan element DOM'da joyini almashtirganda brauzer fokusni yo'qotishi mumkin
  useLayoutEffect(() => {
    const pending = focusAfter.current;
    if (!pending) return;
    focusAfter.current = null;
    const { id, target, top } = pending;
    // Sichqoncha yoki barmoq: qator ko'rsatkich ostida qolsin — sahifa qator siljigan masofaga suriladi
    if (top !== null) {
      const row = rows.current.get(id);
      const shift = row ? row.getBoundingClientRect().top - top : 0;
      if (shift) window.scrollBy({ top: shift, behavior: 'instant' });
    }
    let element: HTMLElement | undefined =
      target === 'handle' ? handles.current.get(id) : steps.current.get(`${id}:${target}`);
    // Chetga yetdi — bu tugma endi o'chiq, fokus qarama-qarshisiga
    if (element instanceof HTMLButtonElement && element.disabled) {
      element = steps.current.get(`${id}:${target === 'up' ? 'down' : 'up'}`);
    }
    if (element && document.activeElement !== element) element.focus({ preventScroll: top !== null });
  }, [ids]);

  useEffect(() => () => stopDrag.current?.(), []);
  useEffect(() => {
    if (disabled) stopDrag.current?.();
  }, [disabled]);

  const move = useCallback((id: K, to: number) => {
    const list = idsRef.current;
    const from = list.indexOf(id);
    const target = Math.max(0, Math.min(list.length - 1, to));
    if (from < 0 || target === from) return false;
    const next = list.filter((item) => item !== id);
    next.splice(target, 0, id);
    callbacks.current.onReorder(next, { id, from, to: target });
    setAnnouncement(`«${callbacks.current.labelOf(id)}» — ${target + 1}-oʻrin, jami ${list.length} ta`);
    return true;
  }, []);

  /** Ko'rsatkich qayerda — qaysi element oldiga qo'yiladi (har harakatda o'lchanadi: sahifa surilsa ham to'g'ri) */
  const insertionIndex = useCallback((clientY: number) => {
    const list = idsRef.current;
    for (let index = 0; index < list.length; index += 1) {
      const row = rows.current.get(list[index] as K);
      if (!row) continue;
      const rect = row.getBoundingClientRect();
      if (clientY < rect.top + rect.height / 2) return index;
    }
    return list.length;
  }, []);

  const startDrag = useCallback(
    (id: K, event: ReactPointerEvent<HTMLElement>) => {
      if (disabled || event.button !== 0 || idsRef.current.length < 2) return;
      event.preventDefault();
      stopDrag.current?.();
      const pointerId = event.pointerId;
      let insert: number | null = null;
      setDrag({ id, insert });

      const onMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== pointerId) return;
        if (moveEvent.clientY < EDGE_PX) window.scrollBy(0, -SCROLL_STEP_PX);
        else if (moveEvent.clientY > window.innerHeight - EDGE_PX) window.scrollBy(0, SCROLL_STEP_PX);
        insert = insertionIndex(moveEvent.clientY);
        setDrag({ id, insert });
      };
      const finish = (commit: boolean) => {
        cleanup();
        setDrag(null);
        if (!commit || insert === null) return;
        const from = idsRef.current.indexOf(id);
        move(id, insert > from ? insert - 1 : insert);
      };
      const onUp = (upEvent: PointerEvent) => {
        if (upEvent.pointerId === pointerId) finish(true);
      };
      const onCancel = (cancelEvent: PointerEvent) => {
        if (cancelEvent.pointerId === pointerId) finish(false);
      };
      const onKey = (keyEvent: KeyboardEvent) => {
        if (keyEvent.key !== 'Escape') return;
        keyEvent.preventDefault();
        finish(false);
      };
      function cleanup() {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        window.removeEventListener('keydown', onKey, true);
        stopDrag.current = null;
      }
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      window.addEventListener('keydown', onKey, true);
      stopDrag.current = () => {
        cleanup();
        setDrag(null);
      };
    },
    [disabled, insertionIndex, move],
  );

  const onHandleKeyDown = useCallback(
    (id: K, event: ReactKeyboardEvent<HTMLElement>) => {
      if (disabled) return;
      const list = idsRef.current;
      const index = list.indexOf(id);
      const target =
        event.key === 'ArrowUp'
          ? index - 1
          : event.key === 'ArrowDown'
            ? index + 1
            : event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? list.length - 1
                : null;
      if (target === null) return;
      event.preventDefault();
      focusAfter.current = { id, target: 'handle', top: null };
      if (!move(id, target)) {
        focusAfter.current = null;
        setAnnouncement(
          `«${callbacks.current.labelOf(id)}» — ${index + 1}-oʻrin, ${target < 0 || index === 0 ? 'birinchi' : 'oxirgi'}`,
        );
      }
    },
    [disabled, move],
  );

  const step = useCallback(
    (id: K, direction: SortableStep, pointer: boolean) => {
      if (disabled) return;
      const index = idsRef.current.indexOf(id);
      const row = rows.current.get(id);
      focusAfter.current = { id, target: direction, top: pointer && row ? row.getBoundingClientRect().top : null };
      if (!move(id, index + (direction === 'up' ? -1 : 1))) focusAfter.current = null;
    },
    [disabled, move],
  );

  /** Qatordagi ↑ / ↓ tugmasi uchun (`disabled` — chetda, komponent o'zi beradi) */
  const stepProps = useCallback(
    (id: K, direction: SortableStep) => ({
      ref: (element: HTMLButtonElement | null) => {
        const key = `${id}:${direction}`;
        if (element) steps.current.set(key, element);
        else steps.current.delete(key);
      },
      // `detail` 0 — klaviatura (Enter, Space): sahifa surilmaydi, fokus o'zi ko'rinadi
      onClick: (event: ReactMouseEvent<HTMLElement>) => step(id, direction, event.detail > 0),
    }),
    [step],
  );

  const rowRef = useCallback(
    (id: K) => (element: HTMLElement | null) => {
      if (element) rows.current.set(id, element);
      else rows.current.delete(id);
    },
    [],
  );

  const handleProps = useCallback(
    (id: K) => ({
      ref: (element: HTMLElement | null) => {
        if (element) handles.current.set(id, element);
        else handles.current.delete(id);
      },
      onPointerDown: (event: ReactPointerEvent<HTMLElement>) => startDrag(id, event),
      onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => onHandleKeyDown(id, event),
    }),
    [onHandleKeyDown, startDrag],
  );

  /** Shu indeksdan oldin chiziq ko'rsatilsinmi (joyidan siljimaydigan holatda — yo'q) */
  const showLineBefore = (index: number) => {
    if (!drag || drag.insert === null || drag.insert !== index) return false;
    const from = ids.indexOf(drag.id);
    return index !== from && index !== from + 1;
  };

  return { drag, announcement, rowRef, handleProps, stepProps, showLineBefore };
}
