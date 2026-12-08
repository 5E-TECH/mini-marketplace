import { purchaseVisitor, resetMetaSentMemory, trackInitiateCheckout, trackPurchase } from './checkout';

const fetchMock = vi.fn<typeof fetch>();
const purchase = { eventId: 'evt-1048-abcdef', value: 498_000, currency: 'UZS', contentIds: ['1', '2'], numItems: 2 };

beforeEach(() => {
  window.localStorage.clear();
  resetMetaSentMemory();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response(null, { status: 202 }));
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test');
  vi.stubGlobal('fetch', fetchMock);
  window.fbq = vi.fn();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  delete window.fbq;
  document.cookie = '_fbp=; max-age=0';
});

describe('InitiateCheckout va Purchase — bir marta', () => {
  it('InitiateCheckout — urinish kaliti uchun bir marta (Pixel + server, bitta eventId)', () => {
    expect(trackInitiateCheckout('attempt-1', { contentIds: [1, 2], value: 468_000, numItems: 2 })).toBe(true);
    expect(trackInitiateCheckout('attempt-1', { contentIds: [1, 2], value: 468_000, numItems: 2 })).toBe(false);
    expect(window.fbq).toHaveBeenCalledTimes(1);
    const [, event, params, options] = vi.mocked(window.fbq!).mock.calls[0]!;
    expect(event).toBe('InitiateCheckout');
    expect(params).toMatchObject({ value: 468_000, currency: 'UZS', num_items: 2, content_ids: ['1', '2'] });
    const sent = JSON.parse(String(fetchMock.mock.calls[0]![1]?.body)) as { event: string; eventId: string };
    expect(sent).toMatchObject({ event: 'InitiateCheckout', eventId: (options as { eventID: string }).eventID });

    // Yangi urinish (buyurtmadan keyin) — yangi hodisa
    expect(trackInitiateCheckout('attempt-2', {})).toBe(true);
    // Sahifa yangilansa ham (xotira tozalangan, localStorage da belgi bor)
    resetMetaSentMemory();
    expect(trackInitiateCheckout('attempt-1', {})).toBe(false);
  });

  it('Purchase — alreadySent bo‘lsa yo‘q, aks holda buyurtma eventId si bilan bir marta', () => {
    expect(trackPurchase({ ...purchase, alreadySent: true }, 1048)).toBe(false);
    expect(trackPurchase({ ...purchase, alreadySent: false }, 1048)).toBe(true);
    expect(trackPurchase({ ...purchase, alreadySent: false }, 1048)).toBe(false);
    expect(window.fbq).toHaveBeenCalledTimes(1);
    expect(window.fbq).toHaveBeenCalledWith(
      'track',
      'Purchase',
      expect.objectContaining({ value: 498_000, order_id: '1048', content_ids: ['1', '2'] }),
      { eventID: 'evt-1048-abcdef' },
    );
    // Server nusxasini API yuboradi — sayt /track/meta ga Purchase yubormaydi
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('Pixel yo‘q yoki xato bersa — sahifa buzilmaydi', () => {
    window.fbq = vi.fn(() => {
      throw new Error('blocked');
    });
    expect(() => trackPurchase(purchase, 1)).not.toThrow();
    delete window.fbq;
    expect(trackPurchase({ ...purchase, eventId: 'evt-2-abcdefgh' }, 2)).toBe(true);
  });

  it('purchaseVisitor — sahifa manzili va _fbp cookie', () => {
    document.cookie = '_fbp=fb.1.123.456';
    expect(purchaseVisitor()).toEqual({ pageUrl: window.location.href, fbp: 'fb.1.123.456' });
  });
});
