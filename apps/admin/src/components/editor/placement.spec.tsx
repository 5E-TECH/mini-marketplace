import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EditorDoc } from './doc';
import { menuPlacement } from './placement';
import { mockFetch, renderEditor } from './test-utils';

/*
 * Telefonda klaviatura ochiq: menyu ko'rinadigan joyga (`visualViewport`) qarab tepaga ochiladi. jsdom'da joylashuv
 * hisoblanmaydi — antd `Dropdown` ga berilgan `placement` tekshiriladi.
 */

const dropdowns = vi.hoisted(() => [] as Array<{ open?: boolean; placement?: string }>);

vi.mock('antd', async (importOriginal) => {
  const antd = await importOriginal<typeof import('antd')>();
  function Dropdown(props: ComponentProps<typeof antd.Dropdown>) {
    dropdowns.push({ open: props.open, placement: props.placement });
    return <antd.Dropdown {...props} />;
  }
  return { ...antd, Dropdown };
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(window, 'visualViewport');
  dropdowns.length = 0;
});

/** Ko'rinadigan joy: tepadan `height` px (pastida klaviatura) */
const keyboard = (height: number) =>
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: { offsetTop: 0, height } });

const lastOpen = () => dropdowns.filter((item) => item.open).at(-1)?.placement;

const doc = (...content: unknown[]) => ({ type: 'doc', content }) as EditorDoc;
const p = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });

describe('menyu joyi (klaviatura ochiq)', () => {
  it('«Matn turi»: klaviatura ustidagi panelda — tepaga, joy yetarli boʻlsa — pastga', async () => {
    mockFetch({});
    const user = userEvent.setup();
    renderEditor({ value: doc(p('Matn')) });
    const trigger = screen.getByRole('button', { name: /^Matn turi/ });

    // Ko'rinadigan joy 400 px, tugma uning eng pastida (sahifa esa 768 px — antd o'zi aylantirmaydi)
    keyboard(400);
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 352, 120, 44));
    await user.click(trigger);
    expect(await screen.findByRole('menu')).toBeInTheDocument();
    expect(lastOpen()).toBe('topLeft');
    await user.click(screen.getByRole('menuitem', { name: 'Sarlavha 2' }));

    // Klaviatura yopiq, tugma tepada — pastga
    keyboard(768);
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 100, 120, 44));
    dropdowns.length = 0;
    await user.click(trigger);
    expect(lastOpen()).toBe('bottomLeft');
  });

  it('eslatma rangi: belgi koʻrinadigan joyning pastida — menyu tepaga', async () => {
    mockFetch({});
    const user = userEvent.setup();
    renderEditor({
      value: doc({ type: 'callout', attrs: { variant: 'info' }, content: [p('Oldindan toʻlov')] }),
    });
    const chip = await screen.findByRole('button', { name: 'Eslatma rangi: Kulrang' });
    keyboard(400);
    vi.spyOn(chip, 'getBoundingClientRect').mockReturnValue(new DOMRect(200, 360, 90, 22));
    await act(async () => {
      await user.click(chip);
    });
    expect(lastOpen()).toBe('topLeft');
  });

  it('yordamchi: pastda joy yetsa — pastga; yetmasa va tepada koʻp boʻlsa — tepaga', () => {
    const at = (top: number) => ({ getBoundingClientRect: () => new DOMRect(0, top, 100, 40) }) as unknown as Element;
    keyboard(500);
    expect(menuPlacement(at(100), 200)).toBe('bottomLeft');
    expect(menuPlacement(at(420), 200)).toBe('topLeft');
    // Tepada ham joy kam — pastga (antd o'zi suradi)
    expect(menuPlacement(at(120), 460)).toBe('bottomLeft');
    expect(menuPlacement(null, 200)).toBe('bottomLeft');
  });
});
