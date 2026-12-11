import { act, render } from '@testing-library/react';
import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import LocaleLayout from '@/app/[locale]/layout';
import { resetSiteHistory, siteBack } from '@/lib/navigation/site-history';
import { SiteHistory } from './SiteHistory';

const nav = vi.hoisted(() => ({ pathname: '/uz' }));
vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

// next/font faqat Next build'ida ishlaydi
vi.mock('@/app/fonts', () => ({ inter: { variable: 'font-inter' }, manrope: { variable: 'font-manrope' } }));

/** Next klient o'tishi: yangi yozuv Next holati bilan (bizning belgisiz), keyin `usePathname` yangi yo'lni beradi */
function navigate(path: string, rerender: (ui: ReactNode) => void) {
  window.history.pushState({ __NA: true }, '', path);
  nav.pathname = path;
  rerender(<SiteHistory />);
}

/** Telefonning «Orqaga» si: `popstate`, keyin Next sahifani qayta chizadi */
async function phoneBack(rerender: (ui: ReactNode) => void) {
  await act(async () => {
    await new Promise<void>((resolve) => {
      window.addEventListener('popstate', () => resolve(), { once: true });
      window.history.back();
    });
  });
  nav.pathname = window.location.pathname;
  rerender(<SiteHistory />);
}

beforeEach(() => {
  resetSiteHistory();
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('SiteHistory (QA s3-02: savatning «←» i)', () => {
  it('sahifa ochilganda va har ichki o‘tishda (yo‘l o‘zgarganda) yozuvni belgilaydi', () => {
    window.history.replaceState({ __NA: true }, '', '/uz/product/paxta-futbolka');
    nav.pathname = '/uz/product/paxta-futbolka';
    const { rerender } = render(<SiteHistory />);
    expect(window.history.state).toMatchObject({ __NA: true, nafisBack: { prev: null, back: null } });
    expect(siteBack('uz')).toBeNull();

    navigate('/uz/cart', rerender);
    expect(window.history.state).toMatchObject({
      __NA: true,
      nafisBack: { prev: '/uz/product/paxta-futbolka', back: '/uz/product/paxta-futbolka' },
    });
    expect(siteBack('uz')).toEqual({ kind: 'history' });
  });

  it('«Orqaga» bilan qaytilgan, belgisi o‘chgan yozuv — `popstate` tinglanadi, yangi o‘tish deb olinmaydi', async () => {
    // Savat reklamadan to'g'ridan-to'g'ri ochildi
    window.history.replaceState({ __NA: true }, '', '/uz/cart');
    nav.pathname = '/uz/cart';
    const { rerender } = render(<SiteHistory />);
    // Sarlavhadagi savat belgisi bosildi: Next yozuvni o'z holati bilan almashtiradi (belgi o'chadi)
    window.history.replaceState({ __NA: true }, '', '/uz/cart');
    navigate('/uz/product/paxta-futbolka', rerender);
    await phoneBack(rerender);
    expect(window.location.pathname).toBe('/uz/cart');
    expect(siteBack('uz')).toBeNull();
  });

  it('o‘chirilganda `popstate` tinglanmaydi', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const { unmount } = render(<SiteHistory />);
    const listener = add.mock.calls.find(([type]) => type === 'popstate')?.[1];
    expect(listener).toBeTypeOf('function');
    unmount();
    expect(remove).toHaveBeenCalledWith('popstate', listener);
    vi.restoreAllMocks();
  });

  it('`[locale]` layoutida turadi — har sahifada (do‘kon va `/order/<slug>`)', async () => {
    type El = ReactElement<{ children?: ReactNode }>;
    const html = (await LocaleLayout({ children: <p>sahifa</p>, params: Promise.resolve({ locale: 'uz' }) })) as El;
    const body = html.props.children as El;
    expect(body.type).toBe('body');
    const found = (nodes: ReactNode): boolean =>
      Children.toArray(nodes).some(
        (node) =>
          isValidElement<{ children?: ReactNode }>(node) && (node.type === SiteHistory || found(node.props.children)),
      );
    expect(found(body.props.children)).toBe(true);
  });
});
