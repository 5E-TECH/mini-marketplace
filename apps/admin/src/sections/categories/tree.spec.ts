import { describe, expect, it } from 'vitest';
import { makeCategories, treeOf } from '@/test/fake-categories';
import { normalizeSlugInput, slugify, slugProblem } from './slug';
import type { CategoryBanner } from '@/api/categories';
import {
  applyPlacement,
  bannersLeavingSite,
  checkDrop,
  hasChildrenMessage,
  isShownOnSite,
  saveSteps,
  siblingIds,
  slugOwner,
  stepPlacement,
  THIRD_LEVEL_MESSAGE,
} from './tree';

const tree = () => treeOf(makeCategories()).items;
const order = (items: ReturnType<typeof tree>) =>
  items.map((root) => `${root.id}[${root.children.map((child) => child.id).join(',')}]`).join(' ');

describe('checkDrop — sudrab qo‘yish joyi', () => {
  it('bir ota ichida: bola qatorining tepasi/pasti — oldiga/keyiniga', () => {
    expect(checkDrop(tree(), 8, 6, 'before')).toEqual({ ok: true, placement: { parentId: 1, beforeId: 6 } });
    expect(checkDrop(tree(), 6, 8, 'after')).toEqual({ ok: true, placement: { parentId: 1, beforeId: 9 } });
    // Joyi o'zgarmaydi
    expect(checkDrop(tree(), 6, 7, 'before')).toBeNull();
    expect(checkDrop(tree(), 6, 6, 'into')).toBeNull();
  });

  it('boshqa otaga: ota qatorining o‘rtasi — oxiriga, pasti — birinchi bola oldiga', () => {
    expect(checkDrop(tree(), 6, 2, 'into')).toEqual({ ok: true, placement: { parentId: 2, beforeId: null } });
    expect(checkDrop(tree(), 6, 2, 'after')).toEqual({ ok: true, placement: { parentId: 2, beforeId: 12 } });
    expect(checkDrop(tree(), 6, 13, 'after')).toEqual({ ok: true, placement: { parentId: 2, beforeId: null } });
    // Bolasiz ota ichiga
    expect(checkDrop(tree(), 6, 5, 'into')).toEqual({ ok: true, placement: { parentId: 5, beforeId: null } });
  });

  it('3-daraja — ruxsat yo‘q: bola ichiga yoki bolalari bor otani boshqa ichiga', () => {
    expect(checkDrop(tree(), 12, 6, 'into')).toEqual({ ok: false, reason: THIRD_LEVEL_MESSAGE });
    expect(checkDrop(tree(), 1, 2, 'into')).toEqual({ ok: false, reason: hasChildrenMessage('Kiyim') });
    expect(checkDrop(tree(), 1, 12, 'before')).toEqual({ ok: false, reason: hasChildrenMessage('Kiyim') });
    // O'z bolasi ustiga
    expect(checkDrop(tree(), 1, 6, 'after')).toEqual({ ok: false, reason: hasChildrenMessage('Kiyim') });
  });

  it('bolasiz asosiy kategoriya boshqasining ichiga tushishi mumkin; bola — asosiylar orasiga', () => {
    expect(checkDrop(tree(), 5, 1, 'into')).toEqual({ ok: true, placement: { parentId: 1, beforeId: null } });
    expect(checkDrop(tree(), 6, 3, 'before')).toEqual({ ok: true, placement: { parentId: null, beforeId: 3 } });
    // Guruhning oxirgi bolasi pastida, chap chetda — ota darajasiga (keyingi ota oldiga)
    expect(checkDrop(tree(), 6, 11, 'after', true)).toEqual({ ok: true, placement: { parentId: null, beforeId: 2 } });
    expect(checkDrop(tree(), 3, 13, 'after', true)).toBeNull();
  });

  it('asosiylar tartibi: tepasi va pasti', () => {
    expect(checkDrop(tree(), 5, 1, 'before')).toEqual({ ok: true, placement: { parentId: null, beforeId: 1 } });
    expect(checkDrop(tree(), 3, 4, 'after')).toEqual({ ok: true, placement: { parentId: 4, beforeId: 14 } });
    expect(checkDrop(tree(), 1, 5, 'after')).toEqual({ ok: true, placement: { parentId: null, beforeId: null } });
  });
});

describe('applyPlacement va saveSteps', () => {
  it('bir ota ichida — faqat tartib', () => {
    const before = tree();
    const after = applyPlacement(before, 8, { parentId: 1, beforeId: 6 });
    expect(siblingIds(after, 1)).toEqual([8, 6, 7, 9, 10, 11]);
    expect(saveSteps(before, after, 8)).toEqual([{ kind: 'order', parentId: 1, ids: [8, 6, 7, 9, 10, 11] }]);
    expect(after.find((root) => root.id === 1)!.productCount).toBe(28);
  });

  it('boshqa otaga — otasi va tartibi, otalardagi son suriladi', () => {
    const before = tree();
    const after = applyPlacement(before, 6, { parentId: 2, beforeId: 12 });
    expect(order(after)).toBe('1[7,8,9,10,11] 2[6,12,13] 3[] 4[14,15] 5[]');
    expect(after.find((root) => root.id === 1)!.productCount).toBe(20);
    expect(after.find((root) => root.id === 2)!.productCount).toBe(14);
    expect(after.find((root) => root.id === 2)!.children[0]!.parentId).toBe(2);
    expect(saveSteps(before, after, 6)).toEqual([
      { kind: 'parent', id: 6, parentId: 2 },
      { kind: 'order', parentId: 2, ids: [6, 12, 13] },
    ]);
    // Oxiriga — API o'zi oxiriga qo'yadi, tartib yuborilmaydi
    const last = applyPlacement(before, 6, { parentId: 2, beforeId: null });
    expect(saveSteps(before, last, 6)).toEqual([{ kind: 'parent', id: 6, parentId: 2 }]);
  });

  it('bola asosiy bo‘ladi va aksincha', () => {
    const before = tree();
    const up = applyPlacement(before, 6, { parentId: null, beforeId: 3 });
    expect(order(up)).toBe('1[7,8,9,10,11] 2[12,13] 6[] 3[] 4[14,15] 5[]');
    expect(up.find((root) => root.id === 1)!.productCount).toBe(20);
    const down = applyPlacement(before, 3, { parentId: 1, beforeId: null });
    expect(order(down)).toBe('1[6,7,8,9,10,11,3] 2[12,13] 4[14,15] 5[]');
    expect(down.find((root) => root.id === 1)!.productCount).toBe(33);
  });

  it('stepPlacement — ↑/↓ bir ota ichida, chetda null', () => {
    const items = tree();
    expect(stepPlacement(items, 6, -1)).toBeNull();
    expect(stepPlacement(items, 11, 1)).toBeNull();
    expect(stepPlacement(items, 7, -1)).toEqual({ parentId: 1, beforeId: 6 });
    expect(stepPlacement(items, 7, 1)).toEqual({ parentId: 1, beforeId: 9 });
    expect(stepPlacement(items, 10, 1)).toEqual({ parentId: 1, beforeId: null });
    expect(stepPlacement(items, 2, -1)).toEqual({ parentId: null, beforeId: 1 });
  });
});

describe('ko‘rinish va havola', () => {
  it('ota yashirin bo‘lsa bola ham saytda ko‘rinmaydi', () => {
    const items = tree();
    items[0] = { ...items[0]!, isVisible: false };
    expect(isShownOnSite(items, items[0]!.children[0]!)).toBe(false);
    expect(isShownOnSite(items, items[1]!.children[0]!)).toBe(true);
  });

  it('a3-rv-R2: yashirilsa saytdan yo‘qoladigan bannerlar — o‘zi va ko‘rinadigan bolalari, faol va rejalashtirilgan', () => {
    const banner = (id: number, extra: Partial<CategoryBanner> = {}): CategoryBanner => ({
      id,
      title: `Banner ${id}`,
      targetType: 'CATEGORY',
      url: null,
      state: 'ACTIVE',
      stateLabel: 'Faol',
      ...extra,
    });
    const items = tree();
    const kiyim = items[0]!;
    kiyim.banners = [banner(1), banner(2, { targetType: 'URL', url: '/catalog/kiyim', state: 'DISABLED' })];
    kiyim.children[0]!.banners = [banner(3, { state: 'SCHEDULED', stateLabel: 'Rejalashtirilgan' })];
    // «Hudilar» allaqachon yashirin — uning banneri saytda yo'q
    kiyim.children.find((child) => child.nameUz === 'Hudilar')!.banners = [banner(4)];
    const ids = (list: CategoryBanner[]) => list.map((item) => item.id);

    expect(ids(bannersLeavingSite(items, kiyim, { isVisible: false, parentId: null }))).toEqual([1, 3]);
    expect(ids(bannersLeavingSite(items, kiyim, { isVisible: true, parentId: null }))).toEqual([]);
    // Bola: o'zi yashirilsa yoki yashirin otaga ko'chirilsa
    const futbolka = kiyim.children[0]!;
    expect(ids(bannersLeavingSite(items, futbolka, { isVisible: false, parentId: 1 }))).toEqual([3]);
    items[1] = { ...items[1]!, isVisible: false };
    expect(ids(bannersLeavingSite(items, futbolka, { isVisible: true, parentId: items[1]!.id }))).toEqual([3]);
    expect(ids(bannersLeavingSite(items, futbolka, { isVisible: true, parentId: null }))).toEqual([]);
    // Allaqachon saytda yo'q (otasi yashirin) — hech narsa o'zgarmaydi
    expect(bannersLeavingSite(items, items[1]!.children[0]!, { isVisible: false, parentId: items[1]!.id })).toEqual([]);
  });

  it('band havola: boshqa kategoriyaning havolasi yoki eski havolasi; o‘ziniki — band emas', () => {
    const items = tree();
    items[1] = { ...items[1]!, oldSlugs: ['oyoq-kiyim'] };
    expect(slugOwner(items, 'futbolkalar', null)?.id).toBe(6);
    expect(slugOwner(items, 'futbolkalar', 6)).toBeNull();
    expect(slugOwner(items, 'oyoq-kiyim', 6)?.id).toBe(2);
    expect(slugOwner(items, 'yangi', null)).toBeNull();
  });

  it('slugify — API bilan bir xil', () => {
    expect(slugify('Koʻylaklar')).toBe('koylaklar');
    expect(slugify('Uy uchun')).toBe('uy-uchun');
    expect(slugify('Платья и юбки')).toBe('platya-i-yubki');
    expect(slugify('  Café — 2026! ')).toBe('cafe-2026');
    expect(slugify('!!!')).toBe('');
    expect(slugify(`${'a'.repeat(100)} ${'b'.repeat(30)}`)).toBe('a'.repeat(100));
  });

  it('havola qoidasi', () => {
    expect(normalizeSlugInput('Yozgi Kiyim')).toBe('yozgi-kiyim');
    expect(slugProblem('')).toBe('Havolani kiriting');
    expect(slugProblem('yozgi-kiyim')).toBeNull();
    expect(slugProblem('yozgi--kiyim')).toMatch(/Faqat kichik lotin/);
    expect(slugProblem('-kiyim')).toMatch(/Faqat kichik lotin/);
    expect(slugProblem('kiyim_2')).toMatch(/Faqat kichik lotin/);
    expect(slugProblem('a'.repeat(121))).toBe('Koʻpi bilan 120 belgi');
  });
});
