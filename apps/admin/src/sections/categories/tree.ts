import type { AdminCategory, CategoryBanner } from '@/api/categories';

/**
 * Kategoriyalar daraxti ustidagi amallar (sahifadan alohida — testlanadi). Daraxt 2 darajali:
 * asosiy kategoriyalar va ularning bolalari. Tartib — ro'yxatdagi o'rni.
 */

export interface Located {
  node: AdminCategory;
  parent: AdminCategory | null;
  siblings: AdminCategory[];
  index: number;
}

export function locate(tree: readonly AdminCategory[], id: number): Located | null {
  for (const [index, root] of tree.entries()) {
    if (root.id === id) return { node: root, parent: null, siblings: tree as AdminCategory[], index };
    const childIndex = root.children.findIndex((child) => child.id === id);
    if (childIndex >= 0)
      return { node: root.children[childIndex]!, parent: root, siblings: root.children, index: childIndex };
  }
  return null;
}

export function findCategory(tree: readonly AdminCategory[], id: number): AdminCategory | null {
  return locate(tree, id)?.node ?? null;
}

/** Hamma kategoriyalar tartib bo'yicha (ota, keyin uning bolalari) */
export function flatten(tree: readonly AdminCategory[]): AdminCategory[] {
  return tree.flatMap((root) => [root, ...root.children]);
}

/** Bir ota ichidagi kategoriyalar tartibi (`null` — asosiylar) */
export function siblingIds(tree: readonly AdminCategory[], parentId: number | null): number[] {
  const list = parentId === null ? tree : (tree.find((root) => root.id === parentId)?.children ?? []);
  return list.map((node) => node.id);
}

/** Qayerga qo'yiladi: `parentId` ichida, `beforeId` dan oldin (`null` — oxiriga) */
export interface Placement {
  parentId: number | null;
  beforeId: number | null;
}

/** Sudrab qo'yish joyi: qator tepasi, o'rtasi (ichiga) yoki pasti */
export type DropZone = 'before' | 'into' | 'after';

export type DropCheck = { ok: true; placement: Placement } | { ok: false; reason: string };

export const THIRD_LEVEL_MESSAGE = 'Faqat 2 daraja: ichki kategoriya ichiga kategoriya qoʻyib boʻlmaydi';
export const hasChildrenMessage = (name: string) =>
  `Faqat 2 daraja: «${name}» ichida kategoriyalar bor — uni boshqa kategoriya ichiga qoʻyib boʻlmaydi`;

/**
 * Sudralayotgan kategoriya `overId` qatorining `zone` qismiga tashlansa — qayerga tushadi.
 * `null` — joyi o'zgarmaydi (o'zining ustida). 3-daraja hosil bo'lsa — `ok: false` va sabab.
 * `rootLevel` — guruhning oxirgi bolasi pastida, lekin chap chetda (ichki chekinishdan chapda): ota darajasiga.
 */
export function checkDrop(
  tree: readonly AdminCategory[],
  dragId: number,
  overId: number,
  zone: DropZone,
  rootLevel = false,
): DropCheck | null {
  const drag = locate(tree, dragId);
  const over = locate(tree, overId);
  if (!drag || !over || dragId === overId) return null;
  const nested = drag.node.children.length > 0;
  const finish = (placement: Placement): DropCheck | null =>
    isNoop(tree, dragId, placement) ? null : { ok: true, placement };
  // Bola bo'lib tushadi: ichida bolalari bo'lsa 3-daraja hosil bo'lardi
  const asChild = (placement: Placement): DropCheck | null =>
    nested ? { ok: false, reason: hasChildrenMessage(drag.node.nameUz) } : finish(placement);

  if (over.parent) {
    // Ichki kategoriya qatori
    if (zone === 'into') return { ok: false, reason: THIRD_LEVEL_MESSAGE };
    if (zone === 'before') return asChild({ parentId: over.parent.id, beforeId: over.node.id });
    const last = over.index === over.siblings.length - 1;
    if (last && rootLevel) {
      const parentIndex = tree.findIndex((root) => root.id === over.parent!.id);
      return finish({ parentId: null, beforeId: nextId(tree, parentIndex, dragId) });
    }
    return asChild({ parentId: over.parent.id, beforeId: nextId(over.siblings, over.index, dragId) });
  }

  // Asosiy kategoriya qatori
  if (zone === 'before') return finish({ parentId: null, beforeId: over.node.id });
  if (zone === 'into') return asChild({ parentId: over.node.id, beforeId: null });
  // Pastki qism: bolalari bo'lsa — ular ko'rinib turadi, chiziq birinchi bolaning tepasida
  if (over.node.children.length > 0) {
    const first = over.node.children.find((child) => child.id !== dragId);
    return asChild({ parentId: over.node.id, beforeId: first?.id ?? null });
  }
  return finish({ parentId: null, beforeId: nextId(tree, over.index, dragId) });
}

/** `index` dan keyingi (sudralayotganidan boshqa) element id'si */
function nextId(list: readonly AdminCategory[], index: number, skip: number): number | null {
  for (let i = index + 1; i < list.length; i++) {
    if (list[i]!.id !== skip) return list[i]!.id;
  }
  return null;
}

function isNoop(tree: readonly AdminCategory[], id: number, placement: Placement): boolean {
  const from = locate(tree, id);
  if (!from) return true;
  if ((from.parent?.id ?? null) !== placement.parentId) return false;
  const rest = from.siblings.filter((node) => node.id !== id);
  const target = placement.beforeId === null ? rest.length : rest.findIndex((node) => node.id === placement.beforeId);
  return target === from.index;
}

/** Bir qadam yuqoriga (-1) yoki pastga (+1) shu ota ichida. Chetda bo'lsa `null`. */
export function stepPlacement(tree: readonly AdminCategory[], id: number, delta: -1 | 1): Placement | null {
  const at = locate(tree, id);
  if (!at) return null;
  const target = at.index + delta;
  if (target < 0 || target >= at.siblings.length) return null;
  const parentId = at.parent?.id ?? null;
  if (delta < 0) return { parentId, beforeId: at.siblings[target]!.id };
  return { parentId, beforeId: at.siblings[target + 1]?.id ?? null };
}

/**
 * Kategoriyani yangi joyga qo'yilgan daraxt (o'zgarmas: yangi massivlar). Ota almashsa, otalardagi mahsulot soni
 * ham suriladi (ota soni — o'zi va bolalari), server javobi kelguncha ro'yxat to'g'ri ko'rinsin.
 */
export function applyPlacement(tree: readonly AdminCategory[], id: number, placement: Placement): AdminCategory[] {
  const from = locate(tree, id);
  if (!from) return [...tree];
  const fromParent = from.parent?.id ?? null;
  const moved: AdminCategory = { ...from.node, parentId: placement.parentId };
  const shift = (node: AdminCategory, sign: 1 | -1): AdminCategory => ({
    ...node,
    productCount: node.productCount + sign * moved.productCount,
    publishedCount: node.publishedCount + sign * moved.publishedCount,
  });
  const insert = (list: AdminCategory[]) => {
    const at = placement.beforeId === null ? -1 : list.findIndex((node) => node.id === placement.beforeId);
    const next = [...list];
    next.splice(at < 0 ? next.length : at, 0, moved);
    return next;
  };

  const parentChanged = fromParent !== placement.parentId;

  // Olib tashlash
  const roots: AdminCategory[] = tree
    .filter((root) => root.id !== id)
    .map((root) =>
      root.id === fromParent
        ? { ...(parentChanged ? shift(root, -1) : root), children: root.children.filter((child) => child.id !== id) }
        : root,
    );

  // Qo'yish
  if (placement.parentId === null) return insert(roots);
  return roots.map((root) =>
    root.id === placement.parentId
      ? { ...(parentChanged ? shift(root, 1) : root), children: insert(root.children) }
      : root,
  );
}

/** Serverga yuboriladigan o'zgarishlar: ota almashsa — `parentId` (API oxiriga qo'yadi), keyin kerak bo'lsa tartib */
export type SaveStep =
  { kind: 'parent'; id: number; parentId: number | null } | { kind: 'order'; parentId: number | null; ids: number[] };

export function saveSteps(before: readonly AdminCategory[], after: readonly AdminCategory[], id: number): SaveStep[] {
  const was = locate(before, id);
  const now = locate(after, id);
  if (!was || !now) return [];
  const parentId = now.parent?.id ?? null;
  const ids = siblingIds(after, parentId);
  if ((was.parent?.id ?? null) === parentId) return [{ kind: 'order', parentId, ids }];
  const steps: SaveStep[] = [{ kind: 'parent', id, parentId }];
  // API ko'chirilganni oxiriga qo'yadi — boshqa joy tanlangan bo'lsa tartib ham yuboriladi
  if (now.index !== now.siblings.length - 1) steps.push({ kind: 'order', parentId, ids });
  return steps;
}

/** Saytda ko'rinadimi: o'zi va (bola bo'lsa) otasi ham ko'rinadi */
export function isShownOnSite(tree: readonly AdminCategory[], node: AdminCategory): boolean {
  if (!node.isVisible) return false;
  if (node.parentId === null) return true;
  return tree.find((root) => root.id === node.parentId)?.isVisible ?? true;
}

/**
 * Saqlansa saytdan yo'qoladigan bosh sahifa bannerlari (a3-rv-R2): kategoriya hozir saytda ko'rinadi, saqlangach — yo'q
 * (o'zi yashirildi yoki yashirin otaga ko'chirildi). O'ziga va ko'rinib turgan bolalariga olib boradigan, saytda
 * chiqadigan (faol, rejalashtirilgan) bannerlar — ikkala turda («Kategoriya» va «Boshqa havola» /catalog/…).
 * Yashirin kategoriya sahifasi 404, shuning uchun API bunday bannerni saytga bermaydi; ko'rsatilsa — qaytadi.
 */
export function bannersLeavingSite(
  tree: readonly AdminCategory[],
  node: AdminCategory,
  next: { isVisible: boolean; parentId: number | null },
): CategoryBanner[] {
  if (!isShownOnSite(tree, node)) return [];
  const parentShown = next.parentId === null || (tree.find((root) => root.id === next.parentId)?.isVisible ?? true);
  if (next.isVisible && parentShown) return [];
  return [node, ...node.children.filter((child) => child.isVisible)]
    .flatMap((item) => item.banners)
    .filter((banner) => banner.state === 'ACTIVE' || banner.state === 'SCHEDULED');
}

/** Havola boshqa kategoriyada (yoki uning eski havolalarida) bormi — bor bo'lsa o'sha kategoriya */
export function slugOwner(tree: readonly AdminCategory[], slug: string, selfId: number | null): AdminCategory | null {
  return (
    flatten(tree).find((node) => node.id !== selfId && (node.slug === slug || node.oldSlugs.includes(slug))) ?? null
  );
}
