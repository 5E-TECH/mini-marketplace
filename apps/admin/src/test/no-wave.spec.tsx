import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Button } from 'antd';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NoWave } from './no-wave';

/** Tugma bosilgandan keyin bir necha animatsiya kadri o'tsin (Wave effekti kadr bilan chiziladi) */
const frames = () => new Promise((resolve) => setTimeout(resolve, 100));
const waveNodes = () => document.querySelectorAll('[class*="-wave"]');

// Taqqoslash (NoWave'siz) shu yerda yozilmagan: u effektni rostdan chizadi va fayl tugagach ham yangilanib, aynan shu
// tuzatilgan «window is not defined» xatosini qaytaradi. Qo'lda tekshirilgan: NoWave'siz shu testda effekt chiziladi.
describe('NoWave — testlarda antd to‘lqin effekti', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // O'lchami soxtalashtirilgan testlarda (CategoriesPage va boshqalar) antd tugmani «ko'rinadi» deb hisoblaydi
  const fakeSizes = () =>
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 120, 40));

  it('NoWave ichida — effekt yo‘q', async () => {
    fakeSizes();
    const user = userEvent.setup();
    render(
      <NoWave>
        <Button>Saqlash</Button>
      </NoWave>,
    );
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    await frames();
    expect(waveNodes()).toHaveLength(0);
  });
});
