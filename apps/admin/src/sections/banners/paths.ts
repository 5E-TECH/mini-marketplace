import type { BlockerFunction } from 'react-router';

/**
 * Bannerlar sahifasi bitta manzilda, tahrirlash paneli — `?` parametrida (ro'yxat joyida qoladi):
 * `/banners?id=3` — tahrirlash, `/banners?new=1` — yangi banner, `/banners?promotion=5` — shu aksiyaga olib
 * boradigan yangi banner (ADM-08: aksiya formasidagi «Bosh sahifaga banner qoʻshish»).
 */
export const BANNERS_PATH = '/banners';
export const NEW_BANNER_PATH = `${BANNERS_PATH}?new=1`;
export const bannerEditPath = (id: number) => `${BANNERS_PATH}?id=${id}`;

export type EditorTarget = { mode: 'edit'; id: number } | { mode: 'new'; promotionId: number | null };

const positiveId = (raw: string | null) => (raw && /^\d{1,9}$/.test(raw) && Number(raw) > 0 ? Number(raw) : null);

export function parseEditor(params: URLSearchParams): EditorTarget | null {
  const id = positiveId(params.get('id'));
  if (id) return { mode: 'edit', id };
  const promotionId = positiveId(params.get('promotion'));
  if (promotionId) return { mode: 'new', promotionId };
  if (params.has('new')) return { mode: 'new', promotionId: null };
  return null;
}

/** Qaysi panel ochiq: «edit:3», «new:5», «new:» yoki «» */
export function editorKey(search: string): string {
  const target = parseEditor(new URLSearchParams(search));
  if (!target) return '';
  return target.mode === 'edit' ? `edit:${target.id}` : `new:${target.promotionId ?? ''}`;
}

/** Saqlanmagan banner formasi: boshqa sahifaga yoki boshqa bannerga o'tish (yoki panelni yopish) to'xtatiladi */
export const leavesEditor: BlockerFunction = ({ currentLocation, nextLocation }) =>
  currentLocation.pathname !== nextLocation.pathname ||
  editorKey(currentLocation.search) !== editorKey(nextLocation.search);
