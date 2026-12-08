/** Testlarda ekran (matchMedia shu qiymatlar bo'yicha javob beradi) */
let viewportWidth = 1440;
let coarsePointer = false;
let reducedMotion = false;

export function setViewportWidth(width: number) {
  viewportWidth = width;
}

/** Sensorli ekran — `(pointer: coarse)` */
export function setCoarsePointer(value: boolean) {
  coarsePointer = value;
}

/** `(prefers-reduced-motion: reduce)` */
export function setReducedMotion(value: boolean) {
  reducedMotion = value;
}

export function resetViewport() {
  viewportWidth = 1440;
  coarsePointer = false;
  reducedMotion = false;
}

export function matchesQuery(query: string): boolean {
  if (query.includes('pointer: coarse')) return coarsePointer;
  if (query.includes('prefers-reduced-motion: reduce')) return reducedMotion;
  const max = /max-width:\s*(\d+)px/.exec(query);
  const min = /min-width:\s*(\d+)px/.exec(query);
  if (max?.[1] && viewportWidth > Number(max[1])) return false;
  if (min?.[1] && viewportWidth < Number(min[1])) return false;
  return Boolean(max || min);
}
