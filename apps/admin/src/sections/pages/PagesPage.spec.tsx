import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetApiStateForTests } from '@/api/client';
import { ADMIN, installFakeApi, MANAGER } from '@/test/fake-api';
import { apiError, installFakePages, minutesAgo, pageDoc, seedPages, siteFooter } from '@/test/fake-pages';
import { renderApp } from '@/test/render-app';
import { setViewportWidth } from '@/test/viewport';
import { updatedLabel } from './format';

/** Birinchi ochilishda sahifa lazy yuklanadi — band mashinada 3 s yetmasligi mumkin */
const FIRST_LOAD = { timeout: 10_000 };
const SITE = 'http://localhost:3000';

function setup(initial: Parameters<typeof installFakePages>[0] = {}, path = '/pages') {
  installFakeApi({ me: ADMIN });
  const fake = installFakePages(initial);
  const user = userEvent.setup({ delay: null });
  const app = renderApp(path);
  return { fake, user, ...app };
}

async function openList() {
  await screen.findByRole('heading', { name: 'Sahifalar', level: 1 }, FIRST_LOAD);
  return screen.findByRole('region', { name: 'Sahifalar roʻyxati' }, FIRST_LOAD);
}

const rowOf = (title: string) => screen.getByRole('link', { name: title }).closest('tr')!;
const footerCard = () => screen.getByRole('region', { name: 'Footerda koʻrsatish' });
const patches = (fake: { calls: string[] }) => fake.calls.filter((call) => call.startsWith('PATCH '));

beforeEach(() => {
  resetApiStateForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Sahifalar roʻyxati (maket: AdminPages)', { timeout: 30_000 }, () => {
  it('ro‘yxat: nom, manzil, tillar, oxirgi o‘zgarish, holat — saytdagi tartibda', async () => {
    const rows = seedPages();
    rows[4] = { ...rows[4]!, status: 'DRAFT', updatedAt: minutesAgo(5) };
    setup({ rows });
    const list = await openList();
    const titles = within(list)
      .getAllByRole('link')
      .filter((link) => link.classList.contains('adm-pg-name__title'))
      .map((link) => link.textContent);
    expect(titles).toEqual([
      'Biz haqimizda',
      'Yetkazib berish va toʻlov',
      'Aloqa',
      'Ommaviy oferta',
      'Maxfiylik siyosati',
    ]);

    const delivery = rowOf('Yetkazib berish va toʻlov');
    expect(delivery).toHaveTextContent('/page/yetkazib-berish-va-tolov');
    expect(within(delivery).getByText('UZ')).toBeInTheDocument();
    expect(within(delivery).getByText('RU')).toBeInTheDocument();
    expect(within(delivery).getByText('Nashr etilgan')).toBeInTheDocument();
    expect(delivery).toHaveTextContent(updatedLabel(rows[1]!.updatedAt));

    const privacy = rowOf('Maxfiylik siyosati');
    expect(within(privacy).getByText('Qoralama')).toBeInTheDocument();
    // Real soatdan: 5 daqiqa oldin — «Bugun, …» (yarim tundan keyingi 5 daqiqada — «Kecha, …»)
    expect(privacy).toHaveTextContent(updatedLabel(rows[4]!.updatedAt));
    expect(updatedLabel(rows[4]!.updatedAt)).toMatch(/^(Bugun|Kecha), \d\d:\d\d$/);
  });

  it('TC3: ruschasi yo‘q sahifa — «RU yoʻq» belgisi va ogohlantirish', async () => {
    setup();
    await openList();
    const offer = rowOf('Ommaviy oferta');
    expect(within(offer).getByText('RU yoʻq')).toBeInTheDocument();
    expect(within(offer).queryByText('RU')).toBeNull();
    // Boshqalarida — yo'q
    expect(within(rowOf('Aloqa')).queryByText('RU yoʻq')).toBeNull();
    const warning = screen.getByRole('region', { name: 'Ruscha matn yoʻq' });
    expect(warning).toHaveTextContent(
      '«Ommaviy oferta» sahifasining ruscha matni yoʻq — rus tilidagi saytda oʻzbekcha matn chiqadi.',
    );
  });

  it('TC3: ruscha sarlavha bor, matni yo‘q — ham «RU yoʻq»; bir nechta sahifa — ro‘yxat', async () => {
    const rows = seedPages();
    rows[2] = { ...rows[2]!, contentRu: null };
    setup({ rows });
    await openList();
    expect(within(rowOf('Aloqa')).getByText('RU yoʻq')).toBeInTheDocument();
    const items = within(screen.getByRole('region', { name: 'Ruscha matn yoʻq' })).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      '«Aloqa» sahifasining ruscha matni yoʻq — rus tilidagi saytda oʻzbekcha matn chiqadi.',
      '«Ommaviy oferta» sahifasining ruscha matni yoʻq — rus tilidagi saytda oʻzbekcha matn chiqadi.',
    ]);
  });

  it('rus tili sozlamalarda o‘chirilgan — «RU yoʻq» va ogohlantirish chiqmaydi', async () => {
    setup({ ruEnabled: false });
    await openList();
    expect(screen.queryByText('RU yoʻq')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Ruscha matn yoʻq' })).toBeNull();
    // Ruschasi yo'q sahifada «RU» (bor) belgisi ham chiqmaydi — sozlama `/admin/settings` dan
    await waitFor(() => expect(within(rowOf('Ommaviy oferta')).queryByText('RU')).toBeNull());
    expect(within(rowOf('Aloqa')).queryByText('RU')).toBeNull();
    expect(within(rowOf('Aloqa')).getByText('UZ')).toBeInTheDocument();
  });

  it('TC5: «Saytda koʻrish» — saytdagi sahifa yangi oynada; qoralama — tushuntirish', async () => {
    const rows = seedPages();
    rows[4] = { ...rows[4]!, status: 'DRAFT' };
    const { user } = setup({ rows });
    await openList();
    const view = within(rowOf('Aloqa')).getByRole('link', { name: 'Saytda koʻrish: Aloqa' });
    expect(view).toHaveAttribute('href', `${SITE}/uz/page/aloqa`);
    expect(view).toHaveAttribute('target', '_blank');
    expect(view.getAttribute('rel')).toContain('noopener');

    const draft = within(rowOf('Maxfiylik siyosati')).getByRole('button', {
      name: 'Saytda koʻrish: Maxfiylik siyosati',
    });
    await user.click(draft);
    expect(
      await screen.findByText(
        '«Maxfiylik siyosati» qoralamada — saytda koʻrinmaydi. Nashr qilsangiz, havola ochiladi.',
      ),
    ).toBeInTheDocument();

    expect(within(rowOf('Aloqa')).getByRole('link', { name: 'Tahrirlash: Aloqa' })).toHaveAttribute('href', '/pages/3');
  });

  it('TC4: footer belgisi → saytda yo‘qoladi va qaytib chiqadi (versiya bilan, saytga 1 daqiqa)', async () => {
    const { fake, user } = setup();
    await openList();
    expect(siteFooter(fake).map((item) => item.slug)).toContain('aloqa');

    const aloqa = within(footerCard()).getByRole('checkbox', { name: 'Aloqa' });
    expect(aloqa).toBeChecked();
    await user.click(aloqa);
    expect(await screen.findByText('«Aloqa» footerdan olindi. Saytda 1 daqiqa ichida yangilanadi')).toBeInTheDocument();
    expect(patches(fake)).toEqual(['PATCH /admin/pages/3 {"showInFooter":false,"version":1}']);
    expect(siteFooter(fake).map((item) => item.slug)).not.toContain('aloqa');
    expect(aloqa).not.toBeChecked();

    await user.click(aloqa);
    expect(
      await screen.findByText('«Aloqa» footerda koʻrsatiladi. Saytda 1 daqiqa ichida yangilanadi'),
    ).toBeInTheDocument();
    expect(patches(fake).at(-1)).toBe('PATCH /admin/pages/3 {"showInFooter":true,"version":2}');
    expect(siteFooter(fake).map((item) => item.title)).toEqual([
      'Biz haqimizda',
      'Yetkazib berish va toʻlov',
      'Aloqa',
      'Ommaviy oferta',
      'Maxfiylik siyosati',
    ]);
    // Ro'yxatdagi «Oxirgi oʻzgarish» ham yangilandi
    expect(rowOf('Aloqa')).toHaveTextContent(updatedLabel(fake.rows[2]!.updatedAt));
  });

  it('TC4: qoralama sahifa footerga belgilansa — saytda nashr etilgach chiqadi', async () => {
    const rows = seedPages();
    rows[4] = { ...rows[4]!, status: 'DRAFT', showInFooter: false };
    const { fake, user } = setup({ rows });
    await openList();
    expect(within(footerCard()).getByText('qoralama')).toBeInTheDocument();
    await user.click(within(footerCard()).getByRole('checkbox', { name: /^Maxfiylik siyosati/ }));
    expect(
      await screen.findByText('«Maxfiylik siyosati» footerda koʻrsatiladi. Sahifa nashr etilgach koʻrinadi'),
    ).toBeInTheDocument();
    expect(fake.rows[4]!.showInFooter).toBe(true);
    expect(siteFooter(fake).map((item) => item.slug)).not.toContain('maxfiylik-siyosati');
    expect(within(footerCard()).getByRole('checkbox', { name: /nashr etilgach koʻrinadi/ })).toBeChecked();

    // Qoralama footerdan olinsa — «nashr etilgach koʻrinadi» deyilmaydi
    await user.click(within(footerCard()).getByRole('checkbox', { name: /^Maxfiylik siyosati/ }));
    expect(await screen.findByText('«Maxfiylik siyosati» footerdan olindi.')).toBeInTheDocument();
    expect(fake.rows[4]!.showInFooter).toBe(false);
  });

  it('footer: orada boshqa admin saqlasa — bir marta qayta urinadi; xato bo‘lsa belgi qaytadi', async () => {
    const { fake, user } = setup();
    await openList();
    fake.failNext = {
      match: (method, path) => method === 'PATCH' && path === '/admin/pages/1',
      response: () => apiError(409, 'VERSION_CONFLICT', "Bu sahifani boshqa admin o'zgartirdi. Sahifani yangilang"),
    };
    await user.click(within(footerCard()).getByRole('checkbox', { name: 'Biz haqimizda' }));
    await screen.findByText('«Biz haqimizda» footerdan olindi. Saytda 1 daqiqa ichida yangilanadi');
    expect(patches(fake)).toHaveLength(2);
    expect(fake.rows[0]!.showInFooter).toBe(false);

    fake.failNext = {
      match: (method) => method === 'PATCH',
      response: () => apiError(500, 'INTERNAL_ERROR', 'Kutilmagan xato yuz berdi'),
    };
    const aloqa = within(footerCard()).getByRole('checkbox', { name: 'Aloqa' });
    await user.click(aloqa);
    expect(await screen.findByText('«Aloqa» saqlanmadi: Kutilmagan xato yuz berdi')).toBeInTheDocument();
    await waitFor(() => expect(aloqa).toBeChecked());
    expect(fake.rows[2]!.showInFooter).toBe(true);
  });

  it('footer belgisi avtosaqlangan qoralamani o‘chirib yubormaydi', async () => {
    const draft = {
      titleUz: 'Aloqa',
      contentUz: pageDoc('Yozilayotgan matn'),
      _draft: {
        v: 1,
        changed: ['contentUz'],
        meta: { adminId: 1, adminName: 'Administrator', version: 1, savedAt: minutesAgo(3) },
      },
    };
    const rows = seedPages();
    rows[2] = { ...rows[2]!, draft, draftSavedAt: minutesAgo(3) };
    const { fake, user } = setup({ rows });
    await openList();
    await user.click(within(footerCard()).getByRole('checkbox', { name: 'Aloqa' }));
    await screen.findByText('«Aloqa» footerdan olindi. Saytda 1 daqiqa ichida yangilanadi');
    await waitFor(() => expect(fake.rows[2]!.draft).toEqual(draft));
    expect(fake.calls.filter((call) => call.startsWith('PUT '))).toHaveLength(1);
  });

  it('S (390 px): ro‘yxat karta ko‘rinishida — holat, tillar, «Saytda koʻrish», «Tahrirlash» (44 px) → muharrir', async () => {
    setViewportWidth(390);
    const { user, location } = setup();
    const list = await openList();
    expect(within(list).queryByRole('table')).toBeNull();
    const card = within(list).getByRole('article', { name: 'Ommaviy oferta' });
    expect(within(card).getByText('RU yoʻq')).toBeInTheDocument();
    expect(within(card).getByText('Nashr etilgan')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: /Saytda koʻrish/ })).toHaveAttribute(
      'href',
      `${SITE}/uz/page/ommaviy-oferta`,
    );
    const edit = within(card).getByRole('link', { name: /Tahrirlash/ });
    expect(edit).toHaveClass('adm-pg-card__btn');
    await user.click(edit);
    // Marshrut lazy: manzil bo'lak yuklangach o'zgaradi
    await waitFor(() => expect(location()).toBe('/pages/4'), FIRST_LOAD);
    expect(await screen.findByRole('heading', { name: 'Ommaviy oferta', level: 1 }, FIRST_LOAD)).toBeInTheDocument();
    expect(await screen.findByRole('textbox', { name: 'Sahifa matni (oʻzbekcha)' }, FIRST_LOAD)).toBeInTheDocument();
  });

  it('yangi sahifa tugmasi va bo‘sh ro‘yxat', async () => {
    const { user, location } = setup({ rows: [] });
    await openList();
    expect(screen.getByText('Hali sahifa yoʻq — «Sahifa qoʻshish» bilan yarating')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Sahifa qoʻshish' }));
    await waitFor(() => expect(location()).toBe('/pages/new'), FIRST_LOAD);
    expect(await screen.findByRole('heading', { name: 'Yangi sahifa', level: 1 }, FIRST_LOAD)).toBeInTheDocument();
  });

  it('yuklanmasa — «Qayta urinish»', async () => {
    const { fake, user } = setup();
    fake.failNext = {
      match: (method, path) => method === 'GET' && path === '/admin/pages',
      response: () => apiError(500, 'INTERNAL_ERROR', 'Kutilmagan xato yuz berdi'),
    };
    expect(await screen.findByText('Sahifalar yuklanmadi', undefined, FIRST_LOAD)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    await openList();
    expect(rowOf('Aloqa')).toBeInTheDocument();
  });

  it('Menejer: bo‘lim menyuda yo‘q, manzil bilan — «Ruxsat yoʻq»', async () => {
    installFakeApi({ me: MANAGER });
    installFakePages();
    renderApp('/pages');
    expect(await screen.findByRole('heading', { name: 'Ruxsat yoʻq' }, FIRST_LOAD)).toBeInTheDocument();
    expect(
      within(screen.getByRole('navigation', { name: 'Admin menyusi' })).queryByRole('link', { name: 'Sahifalar' }),
    ).toBeNull();
  });
});
