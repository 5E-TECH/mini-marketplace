import { buildMenuTree, type TreeCategory } from './category-tree.js';

const child = (id: number, nameUz: string, nameRu: string | null = null) => ({ id, slug: `c${id}`, nameUz, nameRu, iconUrl: null });
const parent = (id: number, nameUz: string, children: TreeCategory['children'], nameRu: string | null = null): TreeCategory => ({
  id,
  slug: `p${id}`,
  nameUz,
  nameRu,
  showOnHome: true,
  iconUrl: null,
  children,
});

const tree = [
  parent(1, 'Kiyim', [child(11, 'Futbolkalar', 'Футболки'), child(12, 'Shimlar'), child(13, 'Bo‘sh bola')], 'Одежда'),
  parent(2, 'Bo‘sh ota', [child(21, 'Bo‘sh')]),
];
// 1-ning o'zida 1 ta, futbolkada 3, shimda 2; qolganlari bo'sh
const published = new Map([
  [1, 1],
  [11, 3],
  [12, 2],
]);

describe('menyu daraxti', () => {
  it('TC3: ota soni = o‘zi + bolalari yig‘indisi', () => {
    const [kiyim] = buildMenuTree(tree, published, 'uz', false);
    expect(kiyim.count).toBe(1 + 3 + 2);
    expect(kiyim.children.map((item) => [item.name, item.count])).toEqual([
      ['Futbolkalar', 3],
      ['Shimlar', 2],
    ]);
  });

  it('bo‘sh kategoriya va hamma bolasi bo‘sh ota menyuda ko‘rinmaydi', () => {
    expect(buildMenuTree(tree, published, 'uz', false).map((item) => item.name)).toEqual(['Kiyim']);
  });

  it('includeEmpty — hammasi, soni 0 bilan; tartib saqlanadi', () => {
    const full = buildMenuTree(tree, published, 'uz', true);
    expect(full.map((item) => [item.name, item.count])).toEqual([
      ['Kiyim', 6],
      ['Bo‘sh ota', 0],
    ]);
    expect(full[0].children.map((item) => item.name)).toEqual(['Futbolkalar', 'Shimlar', 'Bo‘sh bola']);
  });

  it('TC6: ruscha nom, ruschasi yo‘q bo‘lsa o‘zbekcha', () => {
    const [kiyim] = buildMenuTree(tree, published, 'ru', false);
    expect(kiyim.name).toBe('Одежда');
    expect(kiyim.children.map((item) => item.name)).toEqual(['Футболки', 'Shimlar']);
  });
});
