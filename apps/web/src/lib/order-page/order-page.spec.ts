import { getThankYouFor } from '@/lib/api/orders';
import { attributionFromUrl, captureAttribution } from './attribution';
import { clearDraft, loadAttempt, loadDraft, saveAttempt, saveDraft } from './draft';
import {
  buildOrderBody,
  firstInvalidField,
  mapServerFieldErrors,
  orderSignature,
  validateOrderForm,
  type OrderFormValues,
} from './form';
import { ORDER_TOKEN, orderPath, orderSuccessPath, orderUrl } from './paths';

const values = (overrides: Partial<OrderFormValues> = {}): OrderFormValues => ({
  name: 'FE08 Test',
  phone: '900000801',
  address: '',
  quantity: 1,
  ...overrides,
});

beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState(null, '', '/uz/order/paxta-futbolka');
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://nafis.uz');
});
afterEach(() => vi.unstubAllEnvs());

describe('Forma tekshiruvi', () => {
  it('TC3/TC4: ism va telefon majburiy, chala telefon — «to‘liq kiriting», manzil ixtiyoriy', () => {
    expect(validateOrderForm({ name: '', phone: '' })).toEqual({ name: 'nameRequired', phone: 'phoneRequired' });
    expect(validateOrderForm({ name: ' A ', phone: '90123456' })).toEqual({
      name: 'nameRequired',
      phone: 'phoneIncomplete',
    });
    expect(validateOrderForm({ name: 'Ali', phone: '901234567' })).toEqual({});
    expect(firstInvalidField({ phone: 'phoneRequired', name: 'nameRequired' })).toBe('name');
    expect(firstInvalidField({})).toBeNull();
  });

  it('server maydon xatolari formadagi maydonlarga; formada yo‘q maydon — umumiy xato', () => {
    expect(mapServerFieldErrors({ customerName: 'x', phone: 'y' })).toEqual({
      errors: { name: 'nameRequired', phone: 'phoneInvalid' },
      other: false,
    });
    expect(mapServerFieldErrors({ items: 'x' })).toEqual({ errors: {}, other: true });
  });
});

describe('Buyurtma body va kalit', () => {
  it('manba ORDER_PAGE, telefon +998 bilan, bo‘sh manzil va bo‘sh meta yuborilmaydi, narx o‘zgarsa — so‘raladi', () => {
    const body = buildOrderBody({
      values: values({ name: '  FE08 Test  ', address: '   ', quantity: 3 }),
      productId: 7,
      price: 189_000,
      locale: 'ru',
      attribution: { landingPath: '/ru/order/x' },
      meta: {},
    });
    expect(body).toEqual({
      source: 'ORDER_PAGE',
      lang: 'ru',
      customerName: 'FE08 Test',
      phone: '+998900000801',
      items: [{ productId: 7, quantity: 3, price: 189_000 }],
      landingPath: '/ru/order/x',
      onPriceChange: 'ask',
    });
  });

  it('bir xil ma’lumot — bir xil kalit; ism yoki miqdor o‘zgarsa — boshqa; narx va tasdiq belgisi kalitni o‘zgartirmaydi', () => {
    const base = { productId: 7, price: 189_000, locale: 'uz' as const };
    const a = orderSignature(buildOrderBody({ ...base, values: values() }));
    expect(orderSignature(buildOrderBody({ ...base, values: values(), confirmDuplicate: true }))).toBe(a);
    expect(orderSignature(buildOrderBody({ ...base, values: values({ name: 'Boshqa' }) }))).not.toBe(a);
    expect(orderSignature(buildOrderBody({ ...base, values: values({ quantity: 2 }) }))).not.toBe(a);
    // Narx kirmaydi: javob yo'qolib, aksiya tugagach yangi narx bilan qayta yuborish — o'sha buyurtma (API replay)
    expect(orderSignature(buildOrderBody({ ...base, price: 151_000, values: values() }))).toBe(a);
  });
});

describe('Reklama manbasi', () => {
  it('utm, fbclid, tushgan sahifa; o‘z saytimiz referrer emas; uzun qiymat kesiladi', () => {
    const long = 'x'.repeat(300);
    expect(
      attributionFromUrl(
        `https://nafis.uz/uz/order/a?utm_source=%20ig%20&utm_medium=cpc&utm_term=${long}&fbclid=abc&utm_x=1`,
        'https://l.instagram.com/',
      ),
    ).toEqual({
      utm: { source: 'ig', medium: 'cpc', term: 'x'.repeat(255) },
      fbclid: 'abc',
      landingPath: '/uz/order/a',
      referrer: 'https://l.instagram.com/',
    });
    expect(attributionFromUrl('https://nafis.uz/uz/order/a', 'https://nafis.uz/uz')).toEqual({
      landingPath: '/uz/order/a',
    });
    expect(attributionFromUrl('buzuq')).toEqual({});
  });

  it('sessiyada saqlanadi; yangi reklama havolasi eskisining ustidan yoziladi', () => {
    window.history.replaceState(null, '', '/uz/order/a?utm_source=ig&fbclid=f1');
    expect(captureAttribution()).toMatchObject({ utm: { source: 'ig' }, fbclid: 'f1' });
    window.history.replaceState(null, '', '/ru/order/a');
    expect(captureAttribution()).toMatchObject({ utm: { source: 'ig' }, fbclid: 'f1', landingPath: '/uz/order/a' });
    window.history.replaceState(null, '', '/uz/order/a?utm_source=tiktok');
    expect(captureAttribution()).toEqual({ utm: { source: 'tiktok' }, landingPath: '/uz/order/a' });
  });
});

describe('Qoralama', () => {
  it('saqlanadi, tiklanadi va tozalanadi; bo‘sh forma yozilmaydi; buzuq qiymat e’tiborsiz', () => {
    saveDraft(7, values({ quantity: 2 }));
    expect(loadDraft(7)).toEqual(values({ quantity: 2 }));
    expect(loadDraft(8)).toBeNull();
    saveDraft(7, { name: '', phone: '', address: '', quantity: 1 });
    expect(loadDraft(7)).toBeNull();
    sessionStorage.setItem('nafis:order-draft:v1:7', JSON.stringify({ name: 1, phone: 'abc', quantity: -1 }));
    expect(loadDraft(7)).toEqual({});
    sessionStorage.setItem('nafis:order-draft:v1:7', '{buzuq');
    expect(loadDraft(7)).toBeNull();
    saveDraft(7, values());
    clearDraft(7);
    expect(loadDraft(7)).toBeNull();
  });

  it('urinish (InitiateCheckout belgisi va Idempotency-Key) saqlanadi, buyurtmadan keyin qoralama bilan o‘chadi', () => {
    expect(loadAttempt(7)).toBeNull();
    saveAttempt(7, { id: 'a1', idempotency: { signature: 's', key: 'k1' } });
    expect(loadAttempt(7)).toEqual({ id: 'a1', idempotency: { signature: 's', key: 'k1' } });
    expect(loadAttempt(8)).toBeNull();
    sessionStorage.setItem('nafis:order-attempt:v1:7', JSON.stringify({ id: 'a2', idempotency: { key: 5 } }));
    expect(loadAttempt(7)).toEqual({ id: 'a2' });
    sessionStorage.setItem('nafis:order-attempt:v1:7', JSON.stringify({ id: '' }));
    expect(loadAttempt(7)).toBeNull();
    sessionStorage.setItem('nafis:order-attempt:v1:7', '{buzuq');
    expect(loadAttempt(7)).toBeNull();
    saveDraft(7, values());
    saveAttempt(7, { id: 'a3' });
    clearDraft(7);
    expect(loadDraft(7)).toBeNull();
    expect(loadAttempt(7)).toBeNull();
  });
});

describe('Rahmat sahifasi so‘rovi (serverda)', () => {
  it('mijoz IP si bilan; token UUID bo‘lmasa API ga bormaydi (404)', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response('{"number":1}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test');
    const token = '6f1c2d3e-4b5a-4c6d-8e9f-0a1b2c3d4e5f';
    await expect(getThankYouFor(token, { 'X-Forwarded-For': '203.0.113.9' })).resolves.toEqual({ number: 1 });
    const [input, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(input)).toBe(`http://api.test/orders/thank-you/${token}`);
    expect(init?.headers).toMatchObject({ 'X-Forwarded-For': '203.0.113.9' });
    expect(init?.cache).toBe('no-store');
    await expect(getThankYouFor('../admin', undefined)).rejects.toMatchObject({ status: 404 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});

describe('Manzillar', () => {
  it('buyurtma va rahmat sahifasi', () => {
    expect(orderPath('uz', 'a')).toBe('/uz/order/a');
    expect(orderUrl('ru', 'a')).toBe('https://nafis.uz/ru/order/a');
    expect(orderSuccessPath('uz', 'a', '6f1c2d3e-4b5a-4c6d-8e9f-0a1b2c3d4e5f')).toBe(
      '/uz/order/a/success?t=6f1c2d3e-4b5a-4c6d-8e9f-0a1b2c3d4e5f',
    );
    expect(ORDER_TOKEN.test('6f1c2d3e-4b5a-4c6d-8e9f-0a1b2c3d4e5f')).toBe(true);
    expect(ORDER_TOKEN.test('1042')).toBe(false);
  });
});
