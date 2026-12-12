import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetApiStateForTests } from '@/api/client';
import { ADMIN, installFakeApi } from '@/test/fake-api';
import { installFakeSettings, makeAudit } from '@/test/fake-settings';
import { renderApp } from '@/test/render-app';
import { resetViewport, setCoarsePointer, setViewportWidth } from '@/test/viewport';
import { shiftDay, tashkentDay } from './format';

vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 5_000 });

const ENTRIES = [
  makeAudit(1),
  makeAudit(2, {
    actor: { type: 'ADMIN', id: 2, name: 'Menejer Olimova' },
    action: 'product.update',
    actionLabel: 'Mahsulotni oʻzgartirdi',
    section: 'product',
    sectionLabel: 'Mahsulotlar',
    entity: { id: '12', label: 'Paxta futbolka' },
    summary: 'Narx: 239 000 → 189 000',
    changes: { price: { old: 239_000, new: 189_000 }, status: { old: 'DRAFT', new: 'PUBLISHED' } },
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1',
  }),
  makeAudit(3, {
    actor: { type: 'SYSTEM', id: null, name: 'Tizim' },
    action: 'promotion.activate',
    actionLabel: 'Aksiyani yoqdi',
    section: 'product',
    sectionLabel: 'Mahsulotlar',
    entity: { id: '4', label: 'Kuzgi aksiya' },
    summary: 'Sabab: Belgilangan boshlanish vaqti keldi',
    changes: { reason: 'Belgilangan boshlanish vaqti keldi' },
    ip: null,
    userAgent: null,
  }),
  makeAudit(4, {
    actor: { type: 'ADMIN', id: 1, name: 'Administrator' },
    action: 'setting.update',
    entity: { id: 'meta', label: 'Meta' },
    summary: 'Conversions API tokeni almashtirildi',
    changes: { capiToken: { old: '[yashirilgan]', new: '[yashirilgan]' } },
    createdAt: '2026-11-21T13:40:00.000Z',
  }),
];

function setup(audit = ENTRIES) {
  const api = installFakeApi({ me: ADMIN });
  const fake = installFakeSettings(api, { audit });
  return { api, fake };
}

const rows = () => [...document.querySelectorAll<HTMLButtonElement>('.adm-lg-row__button')];
const listCalls = (fake: { calls: string[] }) => fake.calls.filter((call) => call.startsWith('GET /admin/audit-logs?'));
const lastQuery = (fake: { calls: string[] }) =>
  new URL(listCalls(fake).at(-1)!.split(' ')[1]!, 'http://x').searchParams;
const rowFor = (text: string) => {
  const row = rows().find((button) => button.textContent?.includes(text));
  if (!row) throw new Error(`Qator topilmadi: ${text}`);
  return row;
};

async function openLog(path = '/settings/log') {
  const utils = renderApp(path);
  await screen.findByRole('heading', { name: 'Harakatlar jurnali', level: 1 }, { timeout: 8_000 });
  return utils;
}

beforeEach(() => {
  resetApiStateForTests();
  sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetViewport();
});

describe('Harakatlar jurnali (ADM-13, TC7)', () => {
  it('yozuvlar: kim, harakat, obyekt, tafsilot; soni', async () => {
    const { fake } = setup();
    await openLog();

    expect(await screen.findByText('4 ta yozuv')).toBeInTheDocument();
    const product = rowFor('Paxta futbolka');
    expect(product).toHaveTextContent('Menejer Olimova');
    expect(product).toHaveTextContent('Mahsulotni oʻzgartirdi');
    // O'zbekcha nomlar (API summary emas): «Holat: Qoralama → Nashr etilgan»
    expect(product).toHaveTextContent('Narx: 239 000 → 189 000; Holat: Qoralama → Nashr etilgan');
    expect(rowFor('Kuzgi aksiya')).toHaveTextContent('Sabab: Belgilangan boshlanish vaqti keldi');
    expect(rowFor('Kuzgi aksiya')).toHaveTextContent('Tizim');
    expect(lastQuery(fake).get('pageSize')).toBe('50');
    const crumbs = screen.getByRole('navigation', { name: 'Joylashuv' });
    expect(within(crumbs).getByRole('link', { name: 'Sozlamalar' })).toHaveAttribute('href', '/settings');
    expect(rows()).toHaveLength(4);
  });

  it('qator bosilsa — eski va yangi qiymat, IP va qurilma', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    await openLog();
    await screen.findByText('4 ta yozuv');

    await user.click(rowFor('Paxta futbolka'));
    const row = rowFor('Paxta futbolka');
    expect(row).toHaveAttribute('aria-expanded', 'true');
    const panel = document.getElementById(row.getAttribute('aria-controls')!)!;
    expect(within(panel).getByText('Narx')).toBeInTheDocument();
    const price = within(panel).getByText('Narx').closest('div')!;
    expect(price).toHaveTextContent('Oldin239 000');
    expect(price).toHaveTextContent('Keyin189 000');
    expect(within(panel).getByText('Holat').closest('div')).toHaveTextContent('OldinQoralama');
    expect(within(panel).getByText('Holat').closest('div')).toHaveTextContent('KeyinNashr etilgan');
    expect(await within(panel).findByText('Safari, iPhone')).toBeInTheDocument();
    expect(within(panel).getByText('127.0.0.1')).toBeInTheDocument();
    expect(fake.calls).toContain('GET /admin/audit-logs/2');

    // Maxfiy qiymat — «yashirilgan»
    await user.click(rowFor('Conversions API tokeni: almashtirildi'));
    expect(rowFor('Paxta futbolka')).toHaveAttribute('aria-expanded', 'false');
    const secret = document.getElementById(rowFor('Conversions API tokeni').getAttribute('aria-controls')!)!;
    expect(within(secret).getByText('Conversions API tokeni').closest('div')).toHaveTextContent(
      'OldinyashirilganKeyinyashirilgan',
    );

    // Qayta bosish — yopiladi
    await user.click(rowFor('Conversions API tokeni: almashtirildi'));
    expect(rowFor('Conversions API tokeni: almashtirildi')).toHaveAttribute('aria-expanded', 'false');
  });

  it('a1-03: sahifa va banner yozuvlari — texnik kalit, enum, matn belgisi va rasm nusxasi chiqmaydi', async () => {
    const user = userEvent.setup();
    setup([
      makeAudit(11, {
        action: 'page.update',
        actionLabel: 'Sahifa oʻzgardi',
        section: 'page',
        sectionLabel: 'Sahifalar',
        entity: { id: '6', label: 'Yetkazib berish' },
        summary: 'titleUz: Eski → Yangi',
        changes: {
          titleUz: { old: 'Eski', new: 'Yangi' },
          showInFooter: { old: true, new: false },
          contentUz: { old: 'matn #5af1d89e', new: 'matn #b9d12e60' },
        },
      }),
      makeAudit(12, {
        action: 'page.create',
        actionLabel: 'Sahifa qoʻshildi',
        section: 'page',
        sectionLabel: 'Sahifalar',
        entity: { id: '7', label: 'Kafolat' },
        summary: 'slug: kafolat; status: DRAFT',
        changes: { slug: 'kafolat', status: 'DRAFT' },
      }),
      makeAudit(13, {
        action: 'banner.update',
        actionLabel: 'Banner oʻzgardi',
        section: 'banner',
        sectionLabel: 'Bannerlar',
        entity: { id: '3', label: 'Qishki chegirma' },
        summary: 'desktopImage › id: — → 55',
        changes: {
          desktopImageId: { old: 54, new: 55 },
          'desktopImage.id': { old: null, new: 55 },
          'desktopImage.storageKey': { old: null, new: 'banners/55/asl.png' },
          'mobileImage.mimeType': { old: null, new: 'image/png' },
          targetType: { old: 'CATEGORY', new: 'URL' },
        },
      }),
    ]);
    await openLog();
    await screen.findByText('3 ta yozuv');

    expect(rowFor('Yetkazib berish')).toHaveTextContent(
      'Sarlavha (uz): Eski → Yangi; Footerda: ha → yoʻq; Matn (uz): oʻzgartirildi',
    );
    expect(rowFor('Kafolat')).toHaveTextContent('Havola: kafolat; Holat: Qoralama');
    expect(rowFor('Qishki chegirma')).toHaveTextContent(
      'Rasm (kompyuter): 54 → 55; Qayerga olib boradi: Kategoriya → Boshqa havola',
    );

    await user.click(rowFor('Qishki chegirma'));
    const panel = document.getElementById(rowFor('Qishki chegirma').getAttribute('aria-controls')!)!;
    expect(within(panel).getByText('Rasm (kompyuter)').closest('div')).toHaveTextContent('Oldin54Keyin55');
    expect(panel).not.toHaveTextContent(/desktopImage|mobileImage|storageKey|image\/png/);
    expect(document.body).not.toHaveTextContent(/titleUz|showInFooter|contentUz|DRAFT|matn #/);
  });

  it('filtr: kim — soʻrov va manzilda', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    const { location } = await openLog();
    await screen.findByText('4 ta yozuv');

    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Kim' }));
    await user.click(await screen.findByTitle('Menejer Olimova (menejer)'));

    await screen.findByText('1 ta yozuv');
    expect(location()).toBe('/settings/log?who=admin%3A2');
    expect(lastQuery(fake).get('actorId')).toBe('2');
    expect(rows()).toHaveLength(1);

    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Kim' }));
    await user.click(await screen.findByTitle('Tizim (avtomatik)'));
    await waitFor(() => expect(lastQuery(fake).get('actorType')).toBe('SYSTEM'));
    await waitFor(() => expect(rowFor('Kuzgi aksiya')).toBeDefined());
    expect(rows()).toHaveLength(1);
  });

  it('filtr: boʻlim va sana (manzildan) — soʻrovda; tozalash', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    const { location } = await openLog('/settings/log?section=setting&from=2026-11-20&to=2026-11-22');

    await screen.findByText('1 ta yozuv');
    const query = lastQuery(fake);
    expect(query.get('section')).toBe('setting');
    expect(query.get('from')).toBe('2026-11-20');
    expect(query.get('to')).toBe('2026-11-22');
    expect(rowFor('Conversions API tokeni')).toBeDefined();

    await user.click(screen.getByRole('button', { name: 'Filtrni tozalash' }));
    await screen.findByText('4 ta yozuv');
    expect(location()).toBe('/settings/log');
  });

  it('filtr: boʻlim va sana — UI orqali (roʻyxat va tayyor oraliq)', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    const { location } = await openLog();
    await screen.findByText('4 ta yozuv');

    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Boʻlim' }));
    await user.click(await screen.findByTitle('Sozlamalar'));
    await waitFor(() => expect(location()).toBe('/settings/log?section=setting'));
    await waitFor(() => expect(lastQuery(fake).get('section')).toBe('setting'));

    const today = tashkentDay(new Date());
    await user.click(screen.getByPlaceholderText('Dan'));
    await user.click(await screen.findByText('Oxirgi 7 kun'));
    const from = shiftDay(today, -6);
    await waitFor(() => expect(location()).toBe(`/settings/log?section=setting&from=${from}&to=${today}`));
    await waitFor(() => expect(lastQuery(fake).get('from')).toBe(from));
    expect(lastQuery(fake).get('to')).toBe(today);
    expect(lastQuery(fake).get('section')).toBe('setting');
  });

  it('filtr boʻyicha yozuv yoʻq — xabar', async () => {
    setup();
    await openLog('/settings/log?section=auth');
    expect(await screen.findByText('Bu filtr boʻyicha yozuv yoʻq')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Excel'ga eksport/ })).toBeDisabled();
  });

  it('eksport — joriy filtr bilan; juda koʻp boʻlsa aniq xabar', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    // jsdom'da yo'q — fayl saqlash uchun
    URL.createObjectURL = vi.fn(() => 'blob:jurnal');
    URL.revokeObjectURL = () => undefined;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    await openLog('/settings/log?who=admin%3A1');
    await screen.findByText('2 ta yozuv');

    await user.click(screen.getByRole('button', { name: /Excel'ga eksport/ }));
    await screen.findByText('Excel fayl tayyor: 2 ta yozuv');
    expect(fake.exports).toHaveLength(1);
    expect(fake.exports[0]!.get('actorId')).toBe('1');
    expect(fake.exports[0]!.has('page')).toBe(false);
    expect(click).toHaveBeenCalledTimes(1);
    const link = click.mock.contexts[0] as HTMLAnchorElement;
    expect(link.download).toMatch(/^jurnal-\d{4}-\d{2}-\d{2}\.xlsx$/);

    fake.exportTooLarge = true;
    await user.click(screen.getByRole('button', { name: /Excel'ga eksport/ }));
    expect(await screen.findByText('Yozuvlar juda koʻp (60 000). Sana oraligʻini qisqartiring')).toBeInTheDocument();
  });

  it('sahifalash — 50 tadan, sahifa manzilda', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 60 }, (_, index) => makeAudit(index + 1));
    const { fake } = setup(many);
    const { location } = await openLog();
    await screen.findByText('60 ta yozuv');
    expect(rows()).toHaveLength(50);

    await user.click(screen.getByRole('button', { name: 'Sahifa 2' }));
    await waitFor(() => expect(rows()).toHaveLength(10));
    expect(location()).toBe('/settings/log?page=2');
    expect(lastQuery(fake).get('page')).toBe('2');
  });

  it('yuklanmasa — xato va «Qayta yuklash»', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    const base = globalThis.fetch;
    let fail = true;
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
      fail && String(input).includes('/admin/audit-logs?')
        ? Promise.resolve(
            new Response(JSON.stringify({ statusCode: 500, code: 'INTERNAL', message: 'Serverda xato' }), {
              status: 500,
              headers: { 'Content-Type': 'application/json' },
            }),
          )
        : base(input, init),
    );
    await openLog();
    expect(await screen.findByText('Jurnal yuklanmadi')).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Qayta yuklash' }));
    expect(await screen.findByText('4 ta yozuv')).toBeInTheDocument();
    expect(screen.queryByText('Jurnal yuklanmadi')).not.toBeInTheDocument();
    expect(listCalls(fake)).toHaveLength(1);
  });

  it('filtr roʻyxatlari yuklanmasa — xabar, qayta urinish', async () => {
    const user = userEvent.setup();
    setup();
    const base = globalThis.fetch;
    let fail = true;
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
      fail && String(input).endsWith('/admin/audit-logs/meta')
        ? Promise.reject(new TypeError('Failed to fetch'))
        : base(input, init),
    );
    await openLog();
    expect(await screen.findByText(/Adminlar va boʻlimlar roʻyxati yuklanmadi/)).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    await waitFor(() => expect(screen.queryByText(/roʻyxati yuklanmadi/)).not.toBeInTheDocument());
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Kim' }));
    expect(await screen.findByTitle('Menejer Olimova (menejer)')).toBeInTheDocument();
  });

  it('390 px: sahifa raqami matn maydoni emas (iOS kattalashtirmaydi)', async () => {
    setViewportWidth(390);
    setup(Array.from({ length: 60 }, (_, index) => makeAudit(index + 1)));
    await openLog();
    await screen.findByText('60 ta yozuv');
    expect(document.querySelector('.adm-lg-pagination.ant-pagination-simple')).not.toBeNull();
    expect(document.querySelector('.adm-lg-pagination input:not([readonly])')).toBeNull();
  });

  it('sensorli ekran (planshet ham): kichik tugmalar 44 px', async () => {
    setCoarsePointer(true);
    setup();
    const base = globalThis.fetch;
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).includes('/admin/audit-logs')
        ? Promise.reject(new TypeError('Failed to fetch'))
        : base(input, init),
    );
    await openLog();
    const retry = await screen.findByRole('button', { name: 'Qayta yuklash' });
    expect(retry).not.toHaveClass('ant-btn-sm');
    expect(screen.getByRole('button', { name: 'Qayta urinish' })).not.toHaveClass('ant-btn-sm');
  });

  it('S: 390 px — kartochkalar, sana uchun oddiy maydonlar', async () => {
    const user = userEvent.setup();
    setViewportWidth(390);
    const { fake } = setup();
    const { location } = await openLog();
    await screen.findByText('4 ta yozuv');

    expect(document.querySelector('.adm-lg-head')).toBeNull();
    // iOS bo'sh sana maydonida hech narsa yozmaydi — qaysi biri boshi, qaysi oxiri ko'rinib turadi
    const dates = screen.getByRole('group', { name: 'Sana' });
    expect(within(dates).getByText('Dan')).toBeVisible();
    expect(within(dates).getByText('Gacha')).toBeVisible();
    const from = screen.getByLabelText('Sanadan');
    expect(from).toHaveAttribute('type', 'date');
    fireEvent.change(from, { target: { value: '2026-11-21' } });
    await waitFor(() => expect(location()).toBe('/settings/log?from=2026-11-21'));
    await waitFor(() => expect(lastQuery(fake).get('from')).toBe('2026-11-21'));

    await user.click(rowFor('Paxta futbolka'));
    expect(rowFor('Paxta futbolka')).toHaveAttribute('aria-expanded', 'true');
  });
});
