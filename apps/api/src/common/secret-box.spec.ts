import { SecretBox } from './secret-box.js';

const SECRET = 'test-secret-at-least-32-characters-long!!';

describe('SecretBox', () => {
  it('shifrlaydi va ochadi; shifrda asl qiymat ko‘rinmaydi', () => {
    const box = new SecretBox(SECRET);
    const sealed = box.seal('123456:ABC-def_ghi');
    expect(sealed).toMatch(/^v1\.[\w-]+\.[\w-]+\.[\w-]+$/);
    expect(sealed).not.toContain('ABC-def');
    expect(box.open(sealed)).toBe('123456:ABC-def_ghi');
  });

  it('har safar boshqa shifr (tasodifiy IV)', () => {
    const box = new SecretBox(SECRET);
    expect(box.seal('x')).not.toBe(box.seal('x'));
  });

  it('boshqa kalit, buzilgan yoki bo‘sh qiymat — null', () => {
    const sealed = new SecretBox(SECRET).seal('maxfiy');
    expect(new SecretBox(`${SECRET}-boshqa`).open(sealed)).toBeNull();
    expect(new SecretBox(SECRET, 'boshqa-maqsad').open(sealed)).toBeNull();
    const parts = sealed.split('.');
    expect(new SecretBox(SECRET).open([parts[0], parts[1], parts[2], `${parts[3]}AA`].join('.'))).toBeNull();
    expect(new SecretBox(SECRET).open('ochiq-matn')).toBeNull();
    expect(new SecretBox(SECRET).open(null)).toBeNull();
  });
});
