import { useLayoutEffect, useRef, useState, type DragEvent } from 'react';
import type { AdminCategory } from '@/api/categories';
import { CategoryThumb } from './CategoryThumb';
import { ArrowDownIcon, ArrowUpIcon, GripIcon } from './icons';
import { checkDrop, isShownOnSite, stepPlacement, type DropCheck, type DropZone, type Placement } from './tree';

export type MoveVia = 'drag' | 'step';

interface CategoryTreeProps {
  tree: AdminCategory[];
  selectedId: number | null;
  /** Sichqoncha bilan sudrash (kompyuter); telefonda — faqat tugmalar */
  draggable: boolean;
  onSelect(id: number): void;
  onMove(id: number, placement: Placement, via: MoveVia): void;
  /** 3-daraja hosil qiladigan joyga tashlandi */
  onForbidden(reason: string): void;
}

interface Over {
  id: number;
  zone: DropZone;
  rootLevel: boolean;
  check: DropCheck | null;
}

/** Oxirgi ichki kategoriya pastida shu chegaradan chapda — ota darajasiga (maketda bola 72 px chekinishda) */
const ROOT_LEVEL_X = 60;

function zoneOf(event: DragEvent<HTMLElement>, child: boolean): { zone: DropZone; rootLevel: boolean } {
  const rect = event.currentTarget.getBoundingClientRect();
  const y = rect.height > 0 ? (event.clientY - rect.top) / rect.height : 0.5;
  // Ota qatori: tepasi — oldiga, o'rtasi — ichiga, pasti — keyiniga. Bola qatorida o'rtasi — 3-daraja (ruxsat yo'q)
  const edge = child ? 0.35 : 0.3;
  const zone: DropZone = y < edge ? 'before' : y > 1 - edge ? 'after' : 'into';
  return { zone, rootLevel: child && event.clientX - rect.left < ROOT_LEVEL_X };
}

const sameOver = (a: Over | null, b: Over | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.id === b.id &&
    a.zone === b.zone &&
    a.rootLevel === b.rootLevel &&
    JSON.stringify(a.check) === JSON.stringify(b.check));

/**
 * Kategoriyalar daraxti (maket: AdminCategories): ota va ichidagi bolalar, mahsulotlar soni, saytda ko'rinishi.
 * Tartib: dastani sudrash (bir ota ichida yoki boshqa otaga, 3-daraja — ruxsat yo'q) yoki ↑/↓ tugmalari
 * (klaviatura va telefon). Kategoriya nomi bosilsa — tahrirlash paneli.
 */
export function CategoryTree({ tree, selectedId, draggable, onSelect, onMove, onForbidden }: CategoryTreeProps) {
  const [dragId, setDragId] = useState<number | null>(null);
  const [over, setOver] = useState<Over | null>(null);
  const overRef = useRef<Over | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  // ↑/↓ bosilgandan keyin fokus shu kategoriyaning shu tugmasiga qaytadi (qator joyi o'zgaradi)
  const focusAfterMove = useRef<{ id: number; dir: 'up' | 'down' } | null>(null);

  useLayoutEffect(() => {
    const target = focusAfterMove.current;
    if (!target) return;
    focusAfterMove.current = null;
    const list = listRef.current;
    const find = (dir: 'up' | 'down') =>
      list?.querySelector<HTMLButtonElement>(`[data-step="${target.id}:${dir}"]:not(:disabled)`);
    // Chetga yetgan bo'lsa (tugma o'chdi) — qarama-qarshi tugma, u ham bo'lmasa — nom
    const button =
      find(target.dir) ??
      find(target.dir === 'up' ? 'down' : 'up') ??
      list?.querySelector<HTMLButtonElement>(`[data-pick="${target.id}"]`);
    button?.focus();
  }, [tree]);

  const setOverState = (next: Over | null) => {
    if (sameOver(overRef.current, next)) return;
    overRef.current = next;
    setOver(next);
  };

  const endDrag = () => {
    const last = overRef.current;
    setDragId(null);
    setOverState(null);
    if (last?.check && !last.check.ok) onForbidden(last.check.reason);
  };

  const step = (node: AdminCategory, dir: 'up' | 'down') => {
    const placement = stepPlacement(tree, node.id, dir === 'up' ? -1 : 1);
    if (!placement) return;
    focusAfterMove.current = { id: node.id, dir };
    onMove(node.id, placement, 'step');
  };

  const row = (node: AdminCategory, siblings: AdminCategory[], index: number, child: boolean) => {
    const selected = node.id === selectedId;
    const shown = isShownOnSite(tree, node);
    const mine = over?.id === node.id ? over : null;
    const classes = ['adm-cat-row', child ? 'adm-cat-row--child' : 'adm-cat-row--parent'];
    if (!child && node.children.length > 0) classes.push('adm-cat-row--open');
    if (selected) classes.push('is-selected');
    if (dragId === node.id) classes.push('is-dragging');
    if (mine?.check) {
      classes.push(`is-drop-${mine.zone}`);
      if (mine.rootLevel) classes.push('is-drop-root');
      if (!mine.check.ok) classes.push('is-drop-denied');
    }
    const statusTitle = !node.isVisible
      ? 'Saytda koʻrinmaydi'
      : shown
        ? 'Saytda koʻrinadi (mahsuloti boʻlsa menyuda ham)'
        : 'Ota kategoriya yashirin — saytda koʻrinmaydi';

    return (
      <div
        className={classes.join(' ')}
        data-id={node.id}
        onDragOver={(event) => {
          if (dragId === null) return;
          const zoneAt = zoneOf(event, child);
          const { zone } = zoneAt;
          // Ota darajasiga faqat guruhning oxirgi bolasi pastidan tushiladi — chiziq ham faqat shu yerda chapga cho'ziladi
          const rootLevel = zoneAt.rootLevel && zone === 'after' && index === siblings.length - 1;
          const check = checkDrop(tree, dragId, node.id, zone, rootLevel);
          if (!check || check.ok) {
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
          } else {
            event.dataTransfer.dropEffect = 'none';
          }
          setOverState({ id: node.id, zone, rootLevel, check });
        }}
        onDrop={(event) => {
          event.preventDefault();
          const last = overRef.current;
          const id = dragId;
          setDragId(null);
          setOverState(null);
          if (id === null || !last?.check) return;
          if (last.check.ok) onMove(id, last.check.placement, 'drag');
          else onForbidden(last.check.reason);
        }}
      >
        {draggable ? (
          <span
            className="adm-cat-grip"
            draggable
            aria-hidden="true"
            title="Sudrab tartibini oʻzgartiring"
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('text/plain', String(node.id));
              const rowElement = event.currentTarget.closest<HTMLElement>('.adm-cat-row');
              if (rowElement && typeof event.dataTransfer.setDragImage === 'function') {
                const rect = rowElement.getBoundingClientRect();
                event.dataTransfer.setDragImage(rowElement, event.clientX - rect.left, event.clientY - rect.top);
              }
              setDragId(node.id);
            }}
            onDragEnd={endDrag}
          >
            <GripIcon />
          </span>
        ) : null}
        {child ? null : <CategoryThumb icon={node.icon} />}
        <button
          type="button"
          className="adm-cat-pick"
          aria-pressed={selected}
          data-pick={node.id}
          onClick={() => onSelect(node.id)}
        >
          <span className="adm-cat-name">{node.nameUz}</span>
          <span className="adm-cat-meta">
            <span className="adm-cat-count">{node.productCount} ta</span>
            <span className={`adm-cat-status ${shown ? 'is-shown' : 'is-hidden'}`} title={statusTitle}>
              {shown ? 'Koʻrinadi' : 'Yashirin'}
            </span>
          </span>
        </button>
        <span className="adm-cat-steps">
          <button
            type="button"
            className="adm-cat-step"
            data-step={`${node.id}:up`}
            aria-label={`Yuqoriga: ${node.nameUz}`}
            title="Yuqoriga"
            disabled={index === 0}
            onClick={() => step(node, 'up')}
          >
            <ArrowUpIcon />
          </button>
          <button
            type="button"
            className="adm-cat-step"
            data-step={`${node.id}:down`}
            aria-label={`Pastga: ${node.nameUz}`}
            title="Pastga"
            disabled={index === siblings.length - 1}
            onClick={() => step(node, 'down')}
          >
            <ArrowDownIcon />
          </button>
        </span>
        {mine?.check && !mine.check.ok ? (
          <span className="adm-cat-drop-tip" aria-hidden="true">
            Faqat 2 daraja
          </span>
        ) : null}
      </div>
    );
  };

  return (
    <div
      className="adm-cat-dropzone"
      onDragOver={(event) => {
        // Qatorlar orasidan tashqarida — joy ko'rsatilmaydi
        if (dragId !== null && !(event.target as Element).closest?.('.adm-cat-row')) setOverState(null);
      }}
    >
      <ul ref={listRef} className={`adm-cat-list${dragId === null ? '' : ' is-dragging'}`}>
        {tree.map((root, index) => (
          <li key={root.id} className="adm-cat-group">
            {row(root, tree, index, false)}
            {root.children.length ? (
              <ul className="adm-cat-children" aria-label={`${root.nameUz} ichidagi kategoriyalar`}>
                {root.children.map((child, childIndex) => (
                  <li key={child.id}>{row(child, root.children, childIndex, true)}</li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
