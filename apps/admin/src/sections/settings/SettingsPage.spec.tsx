import type { Editor } from '@tiptap/core';
import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetApiStateForTests } from '@/api/client';
import { EMIT_DELAY_MS } from '@/components/editor/controller';
import { ADMIN, holdNextRequest, installFakeApi, MANAGER } from '@/test/fake-api';
import {
  defaultSettings,
  FAKE_OWN_PASSWORD,
  installFakeSettings,
  SAVED_BOT_TOKEN_HINT,
  SAVED_CAPI_TOKEN_HINT,
} from '@/test/fake-settings';
import { renderApp } from '@/test/render-app';
import { resetViewport, setCoarsePointer, setViewportWidth } from '@/test/viewport';
import { META_TEST_POLL } from './MetaCard';

// jsdom'da katta Ant Design formasi brauzerdan bir necha baravar sekin
vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 5_000 });

const SAVE = 'Oʻzgarishlarni saqlash';
/** Ikkinchi saqlash: jsdom'da yuklanish belgisining chiqish animatsiyasi tugamaydi — nomi «loading …» bilan qoladi */
const SAVE_AGAIN = /Oʻzgarishlarni saqlash$/;

function setup(me = ADMIN, settings = defaultSettings()) {
  const api = installFakeApi({ me });
  const fake = installFakeSettings(api, { settings });
  return { api, fake };
}

const apiError = (status: number, body: object) =>
  new Response(JSON.stringify({ statusCode: status, ...body }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

async function openSettings() {
  const utils = renderApp('/settings');
  await screen.findByRole('textbox', { name: 'Telefon' }, { timeout: 8_000 });
  return utils;
}

const field = (name: string) => screen.getByRole('textbox', { name });
const money = (name: string) => screen.getByRole('spinbutton', { name });
const card = (title: string) => screen.getByRole('region', { name: title });
const patches = (fake: { calls: string[] }) => fake.calls.filter((call) => call.startsWith('PATCH '));

async function replaceText(user: ReturnType<typeof userEvent.setup>, input: HTMLElement, value: string) {
  await user.clear(input);
  if (value) await user.type(input, value);
}

beforeEach(() => {
  resetApiStateForTests();
  sessionStorage.clear();
  META_TEST_POLL.intervalMs = 5;
  META_TEST_POLL.timeoutMs = 2_000;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetViewport();
});

describe('Sozlamalar (ADM-13)', () => {
  it('TC1: telefon va manzil saqlanadi — faqat oʻzgargan maydonlar yuboriladi', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    await openSettings();

    expect(field('Telefon')).toHaveValue('+998 71 200 00 00');
    expect(field('Manzil')).toHaveValue('Toshkent, Chilonzor 9');

    await replaceText(user, field('Telefon'), '+998 90 123 45 67');
    await replaceText(user, field('Manzil'), 'Toshkent, Yunusobod 4');
    await user.click(screen.getByRole('button', { name: SAVE }));

    await screen.findByText('Saqlandi. Saytda 1 daqiqa ichida yangilanadi');
    expect(patches(fake)).toEqual([
      'PATCH /admin/settings/shop {"phone":"+998 90 123 45 67","address":{"uz":"Toshkent, Yunusobod 4","ru":null}}',
    ]);
    expect(fake.settings.shop.phone).toBe('+998901234567');
    // Server qaytargan ko'rinishda
    await waitFor(() => expect(field('Telefon')).toHaveValue('+998 90 123 45 67'));

    // Ikkinchi bosish — hech narsa yuborilmaydi
    await user.click(screen.getByRole('button', { name: SAVE }));
    await screen.findByText('Oʻzgarish yoʻq — hammasi saqlangan');
    expect(patches(fake)).toHaveLength(1);
  });

  it('TC1: notoʻgʻri telefon — aniq xabar, soʻrov ketmaydi', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    await openSettings();

    await replaceText(user, field('Telefon'), '12345');
    await user.click(screen.getByRole('button', { name: SAVE }));
    expect(await screen.findByText('Telefon raqam notoʻgʻri. Masalan: +998 71 200 00 00')).toBeInTheDocument();
    expect(patches(fake)).toEqual([]);
  });

  it('Instagram va Telegram: misol nomlar yangi brenddan (@tarvuz.market, @tarvuz_market), xato xabarida ham', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    await openSettings();

    expect(field('Instagram')).toHaveAttribute('placeholder', '@tarvuz.market');
    expect(field('Telegram')).toHaveAttribute('placeholder', '@tarvuz_market');
    // Maydon har bosishda chetdagi bo'shliqni olib tashlaydi — noto'g'ri belgi bilan tekshiriladi
    await replaceText(user, field('Instagram'), 'tarvuz!');
    await replaceText(user, field('Telegram'), 'ab');
    await user.click(screen.getByRole('button', { name: SAVE }));
    expect(await screen.findByText('Instagram nomi, masalan tarvuz.market')).toBeInTheDocument();
    expect(screen.getByText('Telegram nomi: 5–32 belgi, masalan tarvuz_market')).toBeInTheDocument();
    expect(patches(fake)).toEqual([]);
  });

  it('TC2: umumiy toʻlov matni (RU) saqlanadi — muharrir hujjati koʻrinishida', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    await openSettings();

    const terms = card('Toʻlov va yetkazish shartlari · umumiy matn');
    // ADM-06 muharriri (alohida bo'lak) yuklanadi
    expect(
      await within(terms).findByRole('textbox', { name: 'Toʻlov va yetkazish matni (oʻzbekcha)' }),
    ).toHaveTextContent('Toʻlov qabul qilinganda');
    await user.click(within(terms).getByText('RU'));
    const ru = await within(terms).findByRole('textbox', { name: 'Toʻlov va yetkazish matni (ruscha)' });
    act(() => {
      (ru as HTMLElement & { editor: Editor }).editor.chain().focus().insertContent('Оплата при получении').run();
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, EMIT_DELAY_MS + 50));
    });
    await user.click(screen.getByRole('button', { name: SAVE }));

    await screen.findByText('Saqlandi. Saytda 1 daqiqa ichida yangilanadi');
    expect(fake.settings.deliveryTerms.ru).toEqual({
      type: 'doc',
      content: [
        { type: 'paragraph', attrs: { textAlign: null }, content: [{ type: 'text', text: 'Оплата при получении' }] },
      ],
    });
    // UZ matni o'zgarmagan — yuborilmaydi
    expect(patches(fake)[0]).not.toContain('"uz"');
  });

  it('TC3: yetkazish narxi boʻshatilsa — null («Menejer bilan kelishiladi»)', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    await openSettings();

    expect(money('Toshkent viloyati, soʻm')).toHaveValue('35 000');
    expect(money('Boshqa viloyatlar, soʻm')).toHaveAttribute('placeholder', 'Menejer bilan kelishiladi');

    await user.clear(money('Toshkent viloyati, soʻm'));
    await replaceText(user, money('Toshkent shahri, soʻm'), '30000');
    await user.click(screen.getByRole('button', { name: SAVE }));

    await screen.findByText('Saqlandi. Saytda 1 daqiqa ichida yangilanadi');
    expect(patches(fake)).toEqual(['PATCH /admin/settings/delivery {"tashkentCity":30000,"tashkentRegion":null}']);
    expect(money('Toshkent shahri, soʻm')).toHaveValue('30 000');
  });

  it('bosh sahifa: Googleʼdagi koʻrinishi — saqlangan matn ochiladi, faqat oʻzgargani yuboriladi, boʻshatilgani — null', async () => {
    const user = userEvent.setup();
    const settings = defaultSettings();
    settings.seo = {
      seoTitleUz: 'Tarvuz market — atirlar va kosmetika',
      seoTitleRu: null,
      seoDescriptionUz: 'Eski tavsif',
      seoDescriptionRu: null,
    };
    const { fake } = setup(ADMIN, settings);
    await openSettings();

    const seo = card('Bosh sahifa: Googleʼdagi koʻrinishi');
    const titleUz = within(seo).getByRole('textbox', { name: 'Sarlavha (UZ)' });
    expect(titleUz).toHaveValue('Tarvuz market — atirlar va kosmetika');
    expect(titleUz).toHaveAttribute('maxlength', '200');
    expect(within(seo).getByRole('textbox', { name: 'Sarlavha (RU)' })).toHaveValue('');
    expect(within(seo).getByRole('textbox', { name: 'Tavsif (UZ)' })).toHaveValue('Eski tavsif');
    expect(within(seo).getByRole('textbox', { name: 'Tavsif (RU)' })).toHaveAttribute('maxlength', '500');
    expect(within(seo).getByText('Boʻsh boʻlsa — «Tarvuz market — onlayn doʻkon»')).toBeInTheDocument();
    expect(within(seo).getByText('Boʻsh boʻlsa — standart tavsif')).toBeInTheDocument();
    expect(
      within(seo).getByText('Boʻsh boʻlsa — oʻzbekchasi, u ham boʻsh boʻlsa — standart sarlavha'),
    ).toBeInTheDocument();
    expect(
      within(seo).getByText('Boʻsh boʻlsa — oʻzbekchasi, u ham boʻsh boʻlsa — standart tavsif'),
    ).toBeInTheDocument();

    await replaceText(user, within(seo).getByRole('textbox', { name: 'Sarlavha (RU)' }), ' Тарвуз маркет ');
    await user.clear(within(seo).getByRole('textbox', { name: 'Tavsif (UZ)' }));
    await user.click(screen.getByRole('button', { name: SAVE }));

    await screen.findByText('Saqlandi. Saytda 1 daqiqa ichida yangilanadi');
    expect(patches(fake)).toEqual(['PATCH /admin/settings/seo {"seoTitleRu":"Тарвуз маркет","seoDescriptionUz":null}']);
    expect(fake.settings.seo).toEqual({
      seoTitleUz: 'Tarvuz market — atirlar va kosmetika',
      seoTitleRu: 'Тарвуз маркет',
      seoDescriptionUz: null,
      seoDescriptionRu: null,
    });
    // Server ko'rinishida (chetki bo'shliqsiz); qayta bosish — hech narsa yuborilmaydi
    await waitFor(() =>
      expect(within(seo).getByRole('textbox', { name: 'Sarlavha (RU)' })).toHaveValue('Тарвуз маркет'),
    );
    await user.click(screen.getByRole('button', { name: SAVE_AGAIN }));
    await screen.findByText('Oʻzgarish yoʻq — hammasi saqlangan');
    expect(patches(fake)).toHaveLength(1);
  });

  it('bosh sahifa SEO: server maydon xatosi — maydon ostida, xabarda boʻlim nomi', async () => {
    const user = userEvent.setup();
    setup();
    const settingsFetch = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit = {}) => {
      if (String(input).endsWith('/admin/settings/seo') && init.method === 'PATCH') {
        return apiError(400, {
          code: 'VALIDATION_ERROR',
          message: 'Maʼlumotlar notoʻgʻri',
          fields: [{ field: 'seoDescriptionRu', message: 'Koʻpi bilan 500 belgi' }],
        });
      }
      return settingsFetch(input, init);
    });
    await openSettings();

    const seo = card('Bosh sahifa: Googleʼdagi koʻrinishi');
    await user.type(within(seo).getByRole('textbox', { name: 'Tavsif (RU)' }), 'Интернет-магазин');
    await user.click(screen.getByRole('button', { name: SAVE }));

    expect(await within(seo).findByText('Koʻpi bilan 500 belgi')).toBeInTheDocument();
    expect(within(seo).getByRole('textbox', { name: 'Tavsif (RU)' })).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Bosh sahifa: Googleʼdagi koʻrinishi: maydondagi xatoni tuzating')).toBeInTheDocument();
  });

  it('bir boʻlim saqlanmasa — qaysi biri aytiladi, qolganlari saqlanadi', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    fake.failSections.add('delivery');
    await openSettings();

    await replaceText(user, field('Doʻkon nomi'), 'Tarvuz Home');
    await replaceText(user, money('Toshkent shahri, soʻm'), '30000');
    await user.click(screen.getByRole('button', { name: SAVE }));

    expect(await screen.findByText('Baʼzi oʻzgarishlar saqlanmadi, qolganlari saqlandi')).toBeInTheDocument();
    expect(screen.getByText(/Yetkazib berish narxlari: /)).toBeInTheDocument();
    expect(fake.settings.shop.name).toBe('Tarvuz Home');
    expect(fake.settings.delivery.tashkentCity).toBe(25_000);

    // Qayta saqlash — faqat saqlanmagani yuboriladi
    fake.failSections.clear();
    await user.click(screen.getByRole('button', { name: SAVE }));
    await screen.findByText('Saqlandi. Saytda 1 daqiqa ichida yangilanadi');
    expect(patches(fake).at(-1)).toBe('PATCH /admin/settings/delivery {"tashkentCity":30000}');
  });

  it('C: saqlanmagan oʻzgarish bilan chiqishda ogohlantirish', async () => {
    const user = userEvent.setup();
    setup();
    const { location } = await openSettings();

    await replaceText(user, field('Doʻkon nomi'), 'Tarvuz Home');
    await user.click(
      within(screen.getByRole('navigation', { name: 'Admin menyusi' })).getByRole('link', { name: 'Dashboard' }),
    );

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Saqlanmagan oʻzgarishlar bor');
    await user.click(within(dialog).getByRole('button', { name: 'Qolish' }));
    expect(location()).toBe('/settings');
    expect(field('Doʻkon nomi')).toHaveValue('Tarvuz Home');
  });

  it('C: tokenlar koʻrinmaydi va nusxalanmaydi — faqat almashtiriladi', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    await openSettings();

    const meta = card('Meta · Instagram va Facebook');
    expect(within(meta).getByText(`Saqlangan, oxirgi 4 belgisi ${SAVED_CAPI_TOKEN_HINT.slice(1)}`)).toBeInTheDocument();
    expect(
      within(card('Telegram bildirishnomalar')).getByText(
        `Saqlangan, oxirgi 4 belgisi ${SAVED_BOT_TOKEN_HINT.slice(1)}`,
      ),
    ).toBeInTheDocument();
    // Saqlangan token uchun matn maydoni yo'q (nusxalab bo'lmaydi)
    expect(meta.querySelector('input[type="password"]')).toBeNull();

    await user.click(within(meta).getByRole('button', { name: 'Conversions API tokenini almashtirish' }));
    const input = within(meta).getByLabelText('Conversions API tokeni');
    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveValue('');
    await user.type(input, 'EAAGnewtokenvalue1234567890');
    await user.click(screen.getByRole('button', { name: SAVE }));

    await screen.findByText('Saqlandi. Saytda 1 daqiqa ichida yangilanadi');
    expect(patches(fake)).toEqual(['PATCH /admin/settings/meta {"capiToken":"EAAGnewtokenvalue1234567890"}']);
    // Yangi tokenning ham faqat oxirgi 4 belgisi
    expect(await within(meta).findByText('Saqlangan, oxirgi 4 belgisi 7890')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('EAAGnewtokenvalue');
    expect(meta.querySelector('input[type="password"]')).toBeNull();
  });

  it('C: notoʻgʻri Pixel ID — aniq xabar, eski qiymat saqlanib qoladi', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    await openSettings();

    await replaceText(user, field('Pixel ID'), '12ab');
    await user.click(screen.getByRole('button', { name: SAVE }));
    expect(await screen.findByText('Pixel ID — 10–20 ta raqam (Events Managerʼdan)')).toBeInTheDocument();
    expect(patches(fake)).toEqual([]);
    expect(within(card('Meta · Instagram va Facebook')).getByText(/Saqlangan: 123456789012345/)).toBeInTheDocument();
  });

  it('C: server tokenni rad etsa — xabar token maydoni ostida, eski token ishlayveradi', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    const settingsFetch = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit = {}) => {
      if (String(input).endsWith('/admin/settings/meta') && init.method === 'PATCH') {
        return new Response(
          JSON.stringify({
            statusCode: 400,
            code: 'VALIDATION_ERROR',
            message: 'Maʼlumotlar notoʻgʻri',
            fields: [{ field: 'capiToken', message: 'Meta bu tokenni qabul qilmadi' }],
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return settingsFetch(input, init);
    });
    await openSettings();

    const meta = card('Meta · Instagram va Facebook');
    await user.click(within(meta).getByRole('button', { name: 'Conversions API tokenini almashtirish' }));
    await user.type(within(meta).getByLabelText('Conversions API tokeni'), 'EAAGbadtokenvalue1234567890');
    await user.click(screen.getByRole('button', { name: SAVE }));

    expect(await within(meta).findByText('Meta bu tokenni qabul qilmadi')).toBeInTheDocument();
    expect(fake.settings.meta.capiToken.hint).toBe(SAVED_CAPI_TOKEN_HINT);
    expect(screen.getByText('Oʻzgarishlar saqlanmadi')).toBeInTheDocument();
  });

  describe('TC4: adminlar', () => {
    it('Menejer qoʻshiladi, bloklanadi', async () => {
      const user = userEvent.setup();
      const { fake } = setup();
      await openSettings();
      const admins = card('Adminlar');
      await within(admins).findByText('Menejer Olimova');

      await user.click(within(admins).getByRole('button', { name: 'Admin qoʻshish' }));
      const dialog = await screen.findByRole('dialog', { name: 'Admin qoʻshish' });
      expect(within(dialog).getByRole('radio', { name: /Menejer/ })).toBeChecked();
      await user.type(within(dialog).getByRole('textbox', { name: 'Ism' }), 'Sinov Menejer');
      await user.type(within(dialog).getByRole('textbox', { name: 'Login' }), 'adm13-test');
      await user.type(within(dialog).getByLabelText('Parol'), 'sinov-parol-7');
      await user.click(within(dialog).getByRole('button', { name: 'Qoʻshish' }));

      expect(await within(admins).findByText('Sinov Menejer')).toBeInTheDocument();
      const created = fake.calls.find((call) => call.startsWith('POST /admin/admins'));
      expect(created && JSON.parse(created.slice(created.indexOf('{')))).toMatchObject({
        login: 'adm13-test',
        fullName: 'Sinov Menejer',
        role: 'MANAGER',
      });
      expect(fake.admins.at(-1)?.role).toBe('MANAGER');

      await user.click(within(admins).getByRole('button', { name: 'Amallar: Sinov Menejer' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Bloklash' }));
      const confirm = await screen.findByRole('dialog', { name: /Sinov Menejer \(adm13-test\) bloklansinmi\?/ });
      await user.click(within(confirm).getByRole('button', { name: 'Bloklash' }));

      await screen.findByText('Sinov Menejer bloklandi — u endi kira olmaydi');
      expect(fake.admins.at(-1)?.isActive).toBe(false);
      const row = within(admins).getByText('Sinov Menejer').closest('li')!;
      expect(within(row).getByText('Bloklangan')).toBeInTheDocument();
    });

    it('oxirgi Administrator (oʻzi) — bloklash va oʻchirish yopiq', async () => {
      const user = userEvent.setup();
      setup();
      await openSettings();
      const admins = card('Adminlar');
      await within(admins).findByText('Menejer Olimova');

      await user.click(within(admins).getByRole('button', { name: 'Amallar: Administrator' }));
      const block = await screen.findByRole('menuitem', { name: /^Bloklash — / });
      expect(block).toHaveAttribute('aria-disabled', 'true');
      expect(screen.getByRole('menuitem', { name: /^Oʻchirish — / })).toHaveAttribute('aria-disabled', 'true');
    });

    it('server LAST_ADMIN qaytarsa — xabar va roʻyxat yangilanadi', async () => {
      const user = userEvent.setup();
      const { fake } = setup();
      // Ikkinchi Administrator — boshqa oynada bloklangan, bu sahifa buni bilmaydi
      fake.admins.push({ ...fake.admins[0]!, id: 3, login: 'boss', fullName: 'Ikkinchi Admin' });
      await openSettings();
      const admins = card('Adminlar');
      await within(admins).findByText('Ikkinchi Admin');
      fake.admins[0]!.isActive = false;

      await user.click(within(admins).getByRole('button', { name: 'Amallar: Ikkinchi Admin' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Bloklash' }));
      const confirm = await screen.findByRole('dialog', { name: /Ikkinchi Admin \(boss\) bloklansinmi\?/ });
      await user.click(within(confirm).getByRole('button', { name: 'Bloklash' }));

      expect(
        await screen.findByText('Oxirgi Administratorni bloklab yoki rolini oʻzgartirib boʻlmaydi'),
      ).toBeInTheDocument();
      expect(fake.admins.find((admin) => admin.id === 3)?.isActive).toBe(true);
      await waitFor(() => expect(fake.calls.filter((call) => call === 'GET /admin/admins')).toHaveLength(2));
    });
  });

  describe('TC5: Meta «Test hodisa»', () => {
    it('saqlangan sozlama bilan PageView yuboriladi, Meta qabul qilgani koʻrinadi', async () => {
      const user = userEvent.setup();
      const { fake } = setup();
      await openSettings();
      const meta = card('Meta · Instagram va Facebook');

      await user.click(within(meta).getByRole('button', { name: 'Test hodisa yuborish' }));
      expect(await within(meta).findByText('Meta hodisani qabul qildi')).toBeInTheDocument();
      expect(within(meta).getByText(/Test kodi: TEST12345/)).toBeInTheDocument();
      expect(fake.tracked).toHaveLength(1);
      expect(fake.tracked[0]).toMatchObject({ event: 'PageView' });
      expect(String((fake.tracked[0] as { eventId: string }).eventId)).toMatch(/^admin-test-/);
    });

    it('Meta rad etsa — sababi bilan xato', async () => {
      const user = userEvent.setup();
      const { fake } = setup();
      fake.metaTest = 'fail';
      await openSettings();
      const meta = card('Meta · Instagram va Facebook');

      await user.click(within(meta).getByRole('button', { name: 'Test hodisa yuborish' }));
      expect(await within(meta).findAllByText('Invalid OAuth access token')).not.toHaveLength(0);
      expect(within(meta).queryByText('Meta hodisani qabul qildi')).not.toBeInTheDocument();
    });

    it('m2-06: rad etilgan test — token xatosi bir marta (holat xabari natija bilan takrorlanmaydi), belgi «Xato»', async () => {
      const user = userEvent.setup();
      const { fake } = setup();
      fake.metaTest = 'fail';
      await openSettings();
      const meta = card('Meta · Instagram va Facebook');
      expect(within(meta).queryAllByRole('alert')).toHaveLength(0);

      await user.click(within(meta).getByRole('button', { name: 'Test hodisa yuborish' }));
      await within(meta).findByText('Invalid OAuth access token');
      const failure = 'Conversions API tokeni notoʻgʻri yoki muddati oʻtgan — yangi token kiriting';
      expect(within(meta).getAllByText(failure)).toHaveLength(1);
      expect(within(meta).getAllByText('Invalid OAuth access token')).toHaveLength(1);
      expect(within(meta).getAllByRole('alert')).toHaveLength(1);
      expect(within(meta).getByText('Xato')).toBeInTheDocument();
    });

    it('holat avvaldan xato bo‘lsa — kartada bir marta; test ham o‘sha xato bilan tugasa — yana bir marta (natija joyida)', async () => {
      const user = userEvent.setup();
      const { fake } = setup();
      fake.capi.status = {
        state: 'FAILING',
        kind: 'TEMPORARY',
        message: 'Meta 503',
        since: '2026-12-10T09:00:00.000Z',
        lastSuccessAt: null,
      };
      fake.metaTest = 'silent';
      await openSettings();
      const meta = card('Meta · Instagram va Facebook');
      // Holat alohida so'rov bilan keladi (forma tayyor bo'lgach)
      expect(await within(meta).findAllByText('Meta 503')).toHaveLength(1);

      // Javob kelmadi — holat o'sha (Meta javob bermayapti): natija joyida bir marta, yuqoridagisi yashirinadi
      await user.click(within(meta).getByRole('button', { name: 'Test hodisa yuborish' }));
      await waitFor(() => expect(meta.querySelector('.adm-st-result .ant-alert')).not.toBeNull(), { timeout: 5_000 });
      expect(meta.querySelector('.adm-st-result')).toHaveTextContent('Meta 503');
      expect(within(meta).getAllByText('Meta 503')).toHaveLength(1);
    });

    it('saqlanmagan oʻzgarish boʻlsa — avval saqlash soʻraladi, hodisa ketmaydi', async () => {
      const user = userEvent.setup();
      const { fake } = setup();
      await openSettings();
      const meta = card('Meta · Instagram va Facebook');

      await replaceText(user, field('Test Events kodi'), 'TEST999');
      await user.click(within(meta).getByRole('button', { name: 'Test hodisa yuborish' }));
      expect(await within(meta).findByText('Avval oʻzgarishlarni saqlang')).toBeInTheDocument();
      expect(fake.tracked).toEqual([]);
    });
  });

  describe('Meta katalog feed (META-04)', () => {
    const excluded = [
      {
        id: 17,
        sku: 'NF-1017',
        name: 'Charm kamar',
        reasons: [{ code: 'NO_IMAGE', message: 'Rasm yoʻq — Meta rasmsiz mahsulotni qabul qilmaydi' }],
      },
      {
        id: 74,
        sku: 'NF-1074',
        name: 'Yashirin kategoriyadagi sumka',
        reasons: [
          { code: 'CATEGORY_HIDDEN', message: 'Kategoriya yashirilgan — saytdagi roʻyxatlarda ham yoʻq' },
          { code: 'NO_IMAGE', message: 'Rasm yoʻq — Meta rasmsiz mahsulotni qabul qilmaydi' },
        ],
      },
    ];

    it('m3-02: «N tasi tushmadi» — roʻyxat: nomi (mahsulotga havola), artikul va sababi oʻzbekcha', async () => {
      const user = userEvent.setup();
      const { fake } = setup();
      fake.feed = { ...fake.feed, published: 48, items: 46, excludedCount: 2, excluded };
      const { location } = await openSettings();
      const meta = card('Meta · Instagram va Facebook');
      await waitFor(() => expect(meta).toHaveTextContent('46 ta'));

      const excludedButton = within(meta).getByRole('button', { name: '2 tasi tushmadi' });
      // m13-r1: tagi chizilgan havola koʻrinishi shu qoidadan (settings.css.spec.ts) — tugma oʻsha joyda turibdi
      expect(excludedButton).toHaveClass('ant-btn-link');
      expect(excludedButton.closest('.adm-st-facts dd')).not.toBeNull();
      await user.click(excludedButton);
      const dialog = await screen.findByRole('dialog', { name: 'Feedga tushmagan mahsulotlar · 2' });
      expect(dialog).toHaveTextContent('Rasm yoʻq — 2 ta · Kategoriya yashirilgan — 1 ta');
      const items = within(dialog).getAllByRole('listitem');
      expect(items).toHaveLength(2);
      expect(within(items[0]!).getByRole('link', { name: 'Charm kamar' })).toHaveAttribute('href', '/products/17');
      expect(items[0]).toHaveTextContent('NF-1017');
      expect(within(items[0]!).getByText('Rasm yoʻq')).toHaveAttribute(
        'title',
        'Rasm yoʻq — Meta rasmsiz mahsulotni qabul qilmaydi',
      );
      expect(items[1]).toHaveTextContent('Kategoriya yashirilgan');
      expect(items[1]).toHaveTextContent('Rasm yoʻq');

      await user.click(within(items[1]!).getByRole('link', { name: 'Yashirin kategoriyadagi sumka' }));
      await waitFor(() => expect(location()).toBe('/products/74'));
    });

    it('m3-03: feed yasalmasa — kartada ogohlantirish (eski nusxa berilmoqda, xato va qachondan beri)', async () => {
      const { fake } = setup();
      fake.feed = {
        ...fake.feed,
        stale: true,
        error: { message: 'connection terminated', since: '2026-12-10T09:00:00.000Z' },
      };
      await openSettings();
      const meta = card('Meta · Instagram va Facebook');
      const warning = await within(meta).findByText('Katalog (feed) yangilanmayapti');
      const alert = warning.closest('.ant-alert')!;
      expect(alert).toHaveTextContent('Meta oxirgi tayyor nusxani olmoqda (08.12.2026, 10:00 holati)');
      expect(alert).toHaveTextContent('Xato: connection terminated (10.12.2026, 14:00 dan beri)');
    });

    it('xato bor, lekin bu nusxa yangi (stale: false — xato ruscha feeddan) — «oxirgi tayyor nusxa» deyilmaydi', async () => {
      const { fake } = setup();
      fake.feed = {
        ...fake.feed,
        stale: false,
        error: { message: 'connection terminated', since: '2026-12-10T09:00:00.000Z', stale: false },
      };
      await openSettings();
      const meta = card('Meta · Instagram va Facebook');
      const warning = await within(meta).findByText('Katalog (feed) yangilanmayapti');
      const alert = warning.closest('.ant-alert')!;
      expect(alert).toHaveTextContent('Xato: connection terminated (10.12.2026, 14:00 dan beri).');
      expect(alert).not.toHaveTextContent('oxirgi tayyor nusxa');
      expect(alert).not.toHaveTextContent('holati');
    });

    it('m3-03: feed hali hech yasalmagan (503) — sababi kartada, sahifa ishlayveradi', async () => {
      const { fake } = setup();
      fake.feedUnavailable = true;
      await openSettings();
      const meta = card('Meta · Instagram va Facebook');
      expect(await within(meta).findByText('Katalog feed holati yuklanmadi')).toBeInTheDocument();
      expect(meta).toHaveTextContent('Katalog vaqtincha tayyorlanmadi');
    });
  });

  describe('tepadagi ogohlantirishdan kelish (/settings#…)', () => {
    afterEach(() => {
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    });

    it.each([
      ['settings-meta', 'Meta · Instagram va Facebook'],
      ['settings-telegram', 'Telegram bildirishnomalar'],
    ])('#%s → «%s» kartasiga suriladi', async (anchor, title) => {
      const scrolled: Element[] = [];
      Object.defineProperty(Element.prototype, 'scrollIntoView', {
        configurable: true,
        writable: true,
        value(this: Element) {
          scrolled.push(this);
        },
      });
      setup();
      renderApp(`/settings#${anchor}`);
      await screen.findByRole('textbox', { name: 'Telefon' }, { timeout: 8_000 });
      await waitFor(() => expect(scrolled).toContain(card(title)));
      expect(card(title)).toHaveAttribute('id', anchor);
    });

    it.each(['%', '%E0%A4', 'boshqa-joy'])(
      'noto‘g‘ri yoki begona manzil (#%s) — sahifa yiqilmaydi, hech qayerga surilmaydi',
      async (anchor) => {
        const scrolled: Element[] = [];
        Object.defineProperty(Element.prototype, 'scrollIntoView', {
          configurable: true,
          writable: true,
          value(this: Element) {
            scrolled.push(this);
          },
        });
        setup();
        renderApp(`/settings#${anchor}`);
        await screen.findByRole('textbox', { name: 'Telefon' }, { timeout: 8_000 });
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 50));
        });
        expect(screen.queryByText('Sahifada xato yuz berdi')).not.toBeInTheDocument();
        expect(field('Telefon')).toBeInTheDocument();
        expect(scrolled).toHaveLength(0);
      },
    );
  });

  describe('TC6: Telegram «Test xabar»', () => {
    it('m4-rv-01: Telegram cheklagan (429) — kartada server matni (tepadagi ogohlantirish bilan bir xil): eskirgan «3 soniya» va «tuzatilgach» yoʻq', async () => {
      const { fake } = setup();
      fake.telegram.status = {
        state: 'FAILING',
        lastSuccessAt: '2026-12-16T05:58:00.000Z',
        error: {
          kind: 'RATE_LIMITED',
          message: 'Telegram guruhga yuborishni vaqtincha cheklayapti (juda koʻp soʻrov)',
          since: '2026-12-16T06:00:00.000Z',
          note: 'Buyurtmalar saqlanmoqda, guruhga yetmagan 1 ta xabar Telegram yana qabul qila boshlagach oʻzi yuboriladi (24 soatdan eskilari yuborilmaydi)',
        },
      };
      await openSettings();
      const telegram = card('Telegram bildirishnomalar');

      const alert = within(telegram).getByRole('alert');
      expect(alert).toHaveTextContent(
        'Telegram guruhga yuborishni vaqtincha cheklayapti (juda koʻp soʻrov) (16.12.2026, 11:00 dan beri). Buyurtmalar saqlanmoqda, guruhga yetmagan 1 ta xabar Telegram yana qabul qila boshlagach oʻzi yuboriladi (24 soatdan eskilari yuborilmaydi).',
      );
      expect(alert).not.toHaveTextContent('tuzatilgach');
      expect(alert).not.toHaveTextContent('soniya');
    });

    it('saqlangan bot va guruhga yuboriladi', async () => {
      const user = userEvent.setup();
      const { fake } = setup();
      await openSettings();
      const telegram = card('Telegram bildirishnomalar');

      await user.click(within(telegram).getByRole('button', { name: 'Test xabar yuborish' }));
      expect(
        await within(telegram).findByText('Test xabar «Tarvuz market buyurtmalar» guruhiga yuborildi (@nafis_bot)'),
      ).toBeInTheDocument();
      expect(fake.calls).toContain('POST /admin/settings/telegram/test {}');
    });

    it('yangi chat ID saqlamasdan sinaladi, Telegram rad etsa — xato maydon ostida', async () => {
      const user = userEvent.setup();
      const { fake } = setup();
      fake.telegramTest = 'bad-chat';
      await openSettings();
      const telegram = card('Telegram bildirishnomalar');

      await replaceText(user, within(telegram).getByRole('textbox', { name: 'Guruh (chat ID)' }), '-100999');
      await user.click(within(telegram).getByRole('button', { name: 'Test xabar yuborish' }));

      expect(await within(telegram).findByText('Telegram rad etdi')).toBeInTheDocument();
      expect(
        await within(telegram).findByText('Bot bu guruhga qoʻshilmagan yoki chat ID notoʻgʻri'),
      ).toBeInTheDocument();
      expect(fake.calls).toContain('POST /admin/settings/telegram/test {"chatId":"-100999"}');
      expect(fake.telegram.chatId).toBe('-1001234567890');
    });

    it('Telegram javob bermasa (502) — «Server bilan aloqa yoʻq» chiqmaydi', async () => {
      const user = userEvent.setup();
      const { fake } = setup();
      fake.telegramTest = 'unavailable';
      await openSettings();
      const telegram = card('Telegram bildirishnomalar');

      await user.click(within(telegram).getByRole('button', { name: 'Test xabar yuborish' }));
      expect(await within(telegram).findByText('Telegram javob bermadi')).toBeInTheDocument();
      expect(screen.queryByText('Server bilan aloqa yoʻq')).not.toBeInTheDocument();
    });
  });

  it('TC8: Menejer — «Ruxsat yoʻq», sozlamalar soʻralmaydi', async () => {
    const { fake } = setup(MANAGER);
    renderApp('/settings');
    expect(await screen.findByRole('heading', { name: 'Ruxsat yoʻq' })).toBeInTheDocument();
    expect(fake.calls).toEqual([]);
  });

  it('S: 390 px — saqlash tugmasi pastda doim koʻrinadi, holati bilan', async () => {
    const user = userEvent.setup();
    setViewportWidth(390);
    const { fake } = setup();
    await openSettings();

    const bar = document.querySelector<HTMLElement>('.adm-st-savebar')!;
    expect(bar).not.toBeNull();
    expect(within(bar).getByText('Hammasi saqlangan')).toBeInTheDocument();
    // Sarlavhada ikkinchi tugma yo'q
    expect(screen.getAllByRole('button', { name: SAVE })).toHaveLength(1);

    await replaceText(user, field('Ish vaqti'), 'Har kuni 10:00–20:00');
    expect(within(bar).getByText('Saqlanmagan oʻzgarishlar bor')).toBeInTheDocument();
    await user.click(within(bar).getByRole('button', { name: SAVE }));
    await waitFor(() => expect(within(bar).getByText('Hammasi saqlangan')).toBeInTheDocument());
    expect(patches(fake)).toHaveLength(1);
  });

  it('yuklanmasa — xabar va «Qayta yuklash»', async () => {
    const user = userEvent.setup();
    const { fake } = setup();
    const settingsFetch = globalThis.fetch;
    let fail = true;
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
      fail && String(input).endsWith('/admin/settings')
        ? Promise.resolve(
            new Response(JSON.stringify({ statusCode: 500, code: 'INTERNAL', message: 'Serverda xato' }), {
              status: 500,
              headers: { 'Content-Type': 'application/json' },
            }),
          )
        : settingsFetch(input, init),
    );
    renderApp('/settings');
    expect(await screen.findByText('Sozlamalar yuklanmadi', {}, { timeout: 8_000 })).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Qayta yuklash' }));
    expect(await screen.findByRole('textbox', { name: 'Telefon' })).toBeInTheDocument();
    expect(fake.calls.filter((call) => call === 'GET /admin/settings')).toHaveLength(1);
  });

  it('jurnalga havola bor', async () => {
    setup();
    await openSettings();
    const link = within(card('Adminlar')).getByRole('link', { name: 'Harakatlar jurnali' });
    expect(link).toHaveAccessibleDescription('kim nimani oʻzgartirdi');
    expect(link).toHaveAttribute('href', '/settings/log');
  });
  describe('chekka holatlar', () => {
    it('telefon hali kiritilmagan (yangi baza) — boshqa boʻlimlar saqlanadi', async () => {
      const user = userEvent.setup();
      const settings = defaultSettings();
      settings.shop.phone = null;
      const { fake } = setup(ADMIN, settings);
      await openSettings();

      expect(field('Telefon')).toHaveValue('');
      await replaceText(user, money('Toshkent shahri, soʻm'), '30000');
      await user.click(screen.getByRole('button', { name: SAVE }));
      await screen.findByText('Saqlandi. Saytda 1 daqiqa ichida yangilanadi');
      expect(patches(fake)).toEqual(['PATCH /admin/settings/delivery {"tashkentCity":30000}']);
    });

    it('nusxalangan qiymatdagi chetki boʻsh joy xato bermaydi', async () => {
      const user = userEvent.setup();
      const { fake } = setup();
      await openSettings();

      await user.clear(field('Pixel ID'));
      await user.paste(' 987654321098765 ');
      await user.click(screen.getByRole('button', { name: SAVE }));
      await screen.findByText('Saqlandi. Saytda 1 daqiqa ichida yangilanadi');
      expect(patches(fake)).toEqual(['PATCH /admin/settings/meta {"pixelId":"987654321098765"}']);
    });

    it('saqlash davomida boshqa maydon oʻzgarsa — saqlangan token qayta yuborilmaydi', async () => {
      const user = userEvent.setup();
      const { fake } = setup();
      await openSettings();
      const meta = card('Meta · Instagram va Facebook');

      await user.click(within(meta).getByRole('button', { name: 'Conversions API tokenini almashtirish' }));
      await user.type(within(meta).getByLabelText('Conversions API tokeni'), 'EAAGnewtokenvalue1234567890');
      const held = holdNextRequest((url) => url.pathname === '/admin/settings/meta');
      await user.click(screen.getByRole('button', { name: SAVE }));
      await waitFor(() => expect(held.isHeld()).toBe(true));
      await replaceText(user, field('Test Events kodi'), 'TEST777');
      await act(() => held.release());

      expect(await within(meta).findByText('Saqlangan, oxirgi 4 belgisi 7890')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: SAVE_AGAIN }));
      await waitFor(() => expect(patches(fake)).toHaveLength(2));
      expect(patches(fake)[1]).toBe('PATCH /admin/settings/meta {"testEventCode":"TEST777"}');
    });

    it('saqlash davomida token oʻzgartirilsa — yangisi oʻchib ketmaydi', async () => {
      const user = userEvent.setup();
      const { fake } = setup();
      await openSettings();
      const meta = card('Meta · Instagram va Facebook');

      await user.click(within(meta).getByRole('button', { name: 'Conversions API tokenini almashtirish' }));
      const input = within(meta).getByLabelText('Conversions API tokeni');
      await user.type(input, 'EAAGnewtokenvalue1234567890');
      const held = holdNextRequest((url) => url.pathname === '/admin/settings/meta');
      await user.click(screen.getByRole('button', { name: SAVE }));
      await waitFor(() => expect(held.isHeld()).toBe(true));
      await user.type(input, 'X');
      await act(() => held.release());

      await screen.findByText('Saqlandi. Saytda 1 daqiqa ichida yangilanadi');
      expect(within(meta).getByLabelText('Conversions API tokeni')).toHaveValue('EAAGnewtokenvalue1234567890X');
      await user.click(screen.getByRole('button', { name: SAVE_AGAIN }));
      await waitFor(() => expect(patches(fake)).toHaveLength(2));
      expect(patches(fake)[1]).toBe('PATCH /admin/settings/meta {"capiToken":"EAAGnewtokenvalue1234567890X"}');
    });

    it('Telegram saqlangan sozlamani rad etsa — karta holati serverdan yangilanadi', async () => {
      const user = userEvent.setup();
      const { fake } = setup();
      fake.telegramTest = 'bad-chat';
      await openSettings();
      const telegram = card('Telegram bildirishnomalar');

      await user.click(within(telegram).getByRole('button', { name: 'Test xabar yuborish' }));
      await within(telegram).findByText('Telegram rad etdi');
      await waitFor(() => expect(fake.calls.filter((call) => call === 'GET /admin/settings/telegram')).toHaveLength(2));
    });

    it('Meta: hodisa qabul qilingach holatni oʻqib boʻlmasa — «yuborilmadi» emas', async () => {
      const user = userEvent.setup();
      const { fake } = setup();
      await openSettings();
      const meta = card('Meta · Instagram va Facebook');
      const settingsFetch = globalThis.fetch;
      vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
        fake.tracked.length && String(input).endsWith('/admin/meta/capi')
          ? Promise.resolve(apiError(502, {}))
          : settingsFetch(input, init),
      );

      await user.click(within(meta).getByRole('button', { name: 'Test hodisa yuborish' }));
      expect(await within(meta).findByText('Hodisa yuborildi, natijasini tekshirib boʻlmadi')).toBeInTheDocument();
      expect(within(meta).queryByText('Test hodisa yuborilmadi')).not.toBeInTheDocument();
    });

    it('oʻz ismini oʻzgartirsa — menyudagi ism ham yangilanadi (sessiya qayta oʻqiladi)', async () => {
      const user = userEvent.setup();
      const { api, fake } = setup();
      await openSettings();
      const admins = card('Adminlar');
      await within(admins).findByText('Menejer Olimova');
      const meChecks = () => api.calls.filter((call) => call === 'GET /admin/auth/me').length;
      const before = meChecks();

      await user.click(within(admins).getByRole('button', { name: 'Amallar: Administrator' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Tahrirlash' }));
      const dialog = await screen.findByRole('dialog', { name: 'Administrator (admin)' });
      await replaceText(user, within(dialog).getByRole('textbox', { name: 'Ism' }), 'Dilshod Urozov');
      await user.click(within(dialog).getByRole('button', { name: 'Saqlash' }));

      expect(await within(admins).findByText('Dilshod Urozov')).toBeInTheDocument();
      expect(fake.admins[0]!.fullName).toBe('Dilshod Urozov');
      await waitFor(() => expect(meChecks()).toBeGreaterThan(before));
    });

    it('admin boshqa oynada oʻchirilgan (404) — oyna yopiladi, roʻyxat yangilanadi', async () => {
      const user = userEvent.setup();
      const { fake } = setup();
      await openSettings();
      const admins = card('Adminlar');
      await within(admins).findByText('Menejer Olimova');
      fake.admins = fake.admins.filter((admin) => admin.id !== 2);

      await user.click(within(admins).getByRole('button', { name: 'Amallar: Menejer Olimova' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Yangi parol berish' }));
      const dialog = await screen.findByRole('dialog', { name: /Yangi parol: Menejer Olimova/ });
      await user.type(within(dialog).getByLabelText('Yangi parol'), 'sinov-parol-9');
      await user.click(within(dialog).getByRole('button', { name: 'Parolni saqlash' }));

      expect(await screen.findByText('Admin topilmadi')).toBeInTheDocument();
      await waitFor(() => expect(within(admins).queryByText('Menejer Olimova')).not.toBeInTheDocument());
    });

    it('sozlamalar yuklanmasa ham jurnalga havola bor', async () => {
      installFakeApi({ me: ADMIN });
      renderApp('/settings');
      expect(await screen.findByText('Sozlamalar yuklanmadi', {}, { timeout: 8_000 })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Harakatlar jurnali' })).toHaveAttribute('href', '/settings/log');
    });
  });
  describe('mustaqil review (PR)', () => {
    it('oʻz paroli — joriy parol bilan almashtiriladi («Yangi parol berish» emas); fokus tugmaga qaytadi', async () => {
      const user = userEvent.setup();
      const { fake } = setup();
      await openSettings();
      const admins = card('Adminlar');
      await within(admins).findByText('Menejer Olimova');
      const own = within(admins).getByRole('button', { name: 'Amallar: Administrator' });

      await user.click(own);
      expect(await screen.findByRole('menuitem', { name: 'Parolni almashtirish' })).toBeInTheDocument();
      expect(screen.queryByRole('menuitem', { name: 'Yangi parol berish' })).not.toBeInTheDocument();
      await user.click(screen.getByRole('menuitem', { name: 'Parolni almashtirish' }));
      const dialog = await screen.findByRole('dialog', { name: 'Parolni almashtirish' });
      expect(dialog).toHaveTextContent('bu qurilmada qolasiz');

      await user.type(within(dialog).getByLabelText('Joriy parol'), 'xato-parol-1');
      await user.type(within(dialog).getByLabelText('Yangi parol'), 'yangi-parol-77');
      await user.click(within(dialog).getByRole('button', { name: 'Parolni saqlash' }));
      expect(await within(dialog).findByText('Joriy parol notoʻgʻri')).toBeInTheDocument();

      await user.clear(within(dialog).getByLabelText('Joriy parol'));
      await user.type(within(dialog).getByLabelText('Joriy parol'), FAKE_OWN_PASSWORD);
      await user.click(within(dialog).getByRole('button', { name: 'Parolni saqlash' }));
      expect(
        await screen.findByText('Parol almashtirildi. Boshqa qurilmalardagi 2 ta kirish yopildi'),
      ).toBeInTheDocument();
      expect(fake.calls.filter((call) => call === 'POST /admin/auth/change-password')).toHaveLength(2);
      expect(fake.calls.some((call) => call.startsWith('PUT /admin/admins/1/password'))).toBe(false);
      await waitFor(() => expect(own).toHaveFocus());

      // Boshqa admin uchun — avvalgidek «Yangi parol berish»
      await user.click(within(admins).getByRole('button', { name: 'Amallar: Menejer Olimova' }));
      expect(await screen.findByRole('menuitem', { name: 'Yangi parol berish' })).toBeInTheDocument();
    });

    it('«Admin qoʻshish» oynasi yopilsa fokus tugmaga qaytadi', async () => {
      const user = userEvent.setup();
      setup();
      await openSettings();
      const add = within(card('Adminlar')).getByRole('button', { name: 'Admin qoʻshish' });

      await user.click(add);
      const dialog = await screen.findByRole('dialog', { name: 'Admin qoʻshish' });
      await user.click(within(dialog).getByRole('button', { name: 'Bekor qilish' }));
      await waitFor(() => expect(add).toHaveFocus());
    });

    it('oʻchirish tasdigʻida fokus «Bekor qilish» da', async () => {
      const user = userEvent.setup();
      setup();
      await openSettings();
      const admins = card('Adminlar');
      await within(admins).findByText('Menejer Olimova');

      await user.click(within(admins).getByRole('button', { name: 'Amallar: Menejer Olimova' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Oʻchirish' }));
      const confirm = await screen.findByRole('dialog', { name: /oʻchirilsinmi\?/ });
      await waitFor(() => expect(within(confirm).getByRole('button', { name: 'Bekor qilish' })).toHaveFocus());
    });

    it('bloklash tasdigʻida fokus «Bekor qilish» da', async () => {
      const user = userEvent.setup();
      setup();
      await openSettings();
      const admins = card('Adminlar');
      await within(admins).findByText('Menejer Olimova');

      await user.click(within(admins).getByRole('button', { name: 'Amallar: Menejer Olimova' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Bloklash' }));
      const block = await screen.findByRole('dialog', { name: /bloklansinmi\?/ });
      await waitFor(() => expect(within(block).getByRole('button', { name: 'Bekor qilish' })).toHaveFocus());
    });

    it('token maydoni: parol menejeriga parol emas, nusxalanmaydi; «Almashtirish» dan keyin fokus maydonda', async () => {
      const user = userEvent.setup();
      // Brauzer `-webkit-text-security` ni biladi (jsdom'da CSS.supports yo'q)
      vi.stubGlobal('CSS', { supports: (property: string) => property === '-webkit-text-security' });
      setup();
      await openSettings();
      const meta = card('Meta · Instagram va Facebook');

      within(meta).getByRole('button', { name: 'Conversions API tokenini almashtirish' }).focus();
      await user.keyboard('{Enter}');
      const input = within(meta).getByLabelText('Conversions API tokeni');
      await waitFor(() => expect(input).toHaveFocus());
      expect(input).toHaveAttribute('type', 'text');
      expect(input).toHaveClass('adm-st-secret__field');
      expect(input).toHaveAttribute('autocomplete', 'off');
      expect(input).toHaveAttribute('data-1p-ignore', 'true');
      expect(input).toHaveAttribute('data-lpignore', 'true');
      await user.type(input, 'EAAGnewtokenvalue1234567890');
      expect(fireEvent.copy(input)).toBe(false);
      expect(fireEvent.cut(input)).toBe(false);
    });

    it('Instagram va Telegram — chetki boʻsh joy bilan nusxalangan qiymat qabul qilinadi', async () => {
      const user = userEvent.setup();
      const { fake } = setup();
      await openSettings();

      await user.clear(field('Instagram'));
      await user.paste(' @nafis.shop ');
      await user.clear(field('Telegram'));
      await user.paste(' nafis_shop ');
      await user.click(screen.getByRole('button', { name: SAVE }));
      await screen.findByText('Saqlandi. Saytda 1 daqiqa ichida yangilanadi');
      const shop = patches(fake).find((call) => call.startsWith('PATCH /admin/settings/shop'));
      expect(JSON.parse(shop!.slice('PATCH /admin/settings/shop '.length))).toMatchObject({
        instagram: expect.stringMatching(/^@?nafis\.shop$/),
        telegram: expect.stringMatching(/^@?nafis_shop$/),
      });
    });

    it('formatlangan matn muharrirda formatlash bilan ochiladi (oddiy matnga aylanmaydi), tegilmasa yuborilmaydi; sensorli ekranda ham', async () => {
      const user = userEvent.setup();
      setCoarsePointer(true);
      const settings = defaultSettings();
      settings.deliveryTerms.uz = {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Qalin', marks: [{ type: 'bold' }] }] }],
      };
      const { fake } = setup(ADMIN, settings);
      await openSettings();

      const uz = await screen.findByRole('textbox', { name: 'Toʻlov va yetkazish matni (oʻzbekcha)' });
      expect(uz.closest('.adm-st-form--touch')).not.toBeNull();
      expect(uz.querySelector('strong')).toHaveTextContent('Qalin');
      await user.click(screen.getByRole('button', { name: SAVE }));
      await screen.findByText('Oʻzgarish yoʻq — hammasi saqlangan');
      expect(patches(fake)).toEqual([]);
    });
  });
});
