/**
 * Fokus chizig'i element ichida chiziladi: galereya slaydlari scroll-konteyner (overflow) ichida — odatdagi tashqi
 * chiziq (`outline-offset: 2px`) kesilib, ko'rinmay qoladi (WCAG 2.4.7). Brend rangidagi 3 px chiziq va uning ichida
 * oq halqa — oq rasmda ham, to'q video muqovasida ham ko'rinadi. Element `relative` bo'lishi kerak (oq halqa — `after`).
 */
export const insetFocusRing =
  "focus-visible:outline-[3px] focus-visible:outline-offset-[-3px] focus-visible:after:pointer-events-none focus-visible:after:absolute focus-visible:after:inset-[3px] focus-visible:after:border-2 focus-visible:after:border-white focus-visible:after:content-['']";
