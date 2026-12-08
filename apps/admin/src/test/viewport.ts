/** Testlarda ekran kengligi (matchMedia shu qiymat bo'yicha javob beradi) */
let viewportWidth = 1440;

export function setViewportWidth(width: number) {
  viewportWidth = width;
}

export function resetViewport() {
  viewportWidth = 1440;
}

export function matchesQuery(query: string): boolean {
  const max = /max-width:\s*(\d+)px/.exec(query);
  const min = /min-width:\s*(\d+)px/.exec(query);
  if (max?.[1] && viewportWidth > Number(max[1])) return false;
  if (min?.[1] && viewportWidth < Number(min[1])) return false;
  return Boolean(max || min);
}
