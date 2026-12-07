import { newEventId, trackContact, trackMetaEvent } from './track';

describe('Meta hodisalari', () => {
  const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 202 })));

  beforeEach(() => {
    fetchMock.mockClear();
    vi.stubGlobal('fetch', fetchMock);
    window.fbq = vi.fn();
    document.cookie = '_fbp=fb.1.1700000000000.123456789';
    window.history.replaceState(null, '', '/uz?fbclid=abc123');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete window.fbq;
    document.cookie = '_fbp=; max-age=0';
  });

  it('eventId API talabiga mos (8–100 belgi, lotin, raqam, - _)', () => {
    for (let i = 0; i < 5; i++) expect(newEventId()).toMatch(/^[A-Za-z0-9_-]{8,100}$/);
    expect(newEventId()).not.toBe(newEventId());
  });

  it('Contact: Pixel va server nusxasi bir xil eventId bilan', () => {
    const eventId = trackContact();
    expect(eventId).toBeTruthy();

    expect(window.fbq).toHaveBeenCalledWith('track', 'Contact', {}, { eventID: eventId });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/track\/meta$/);
    expect(init).toMatchObject({ method: 'POST', keepalive: true });
    expect(JSON.parse(init.body as string)).toEqual({
      event: 'Contact',
      eventId,
      sourceUrl: 'http://localhost:3000/uz?fbclid=abc123',
      fbp: 'fb.1.1700000000000.123456789',
      fbclid: 'abc123',
    });
  });

  it("mahsulot ma'lumoti Pixel parametrlari va API maydonlariga o'tadi", () => {
    trackMetaEvent('AddToCart', { contentIds: [42], value: 150000, numItems: 2 });
    expect(window.fbq).toHaveBeenCalledWith(
      'track',
      'AddToCart',
      { content_ids: ['42'], content_type: 'product', value: 150000, currency: 'UZS', num_items: 2 },
      expect.objectContaining({ eventID: expect.any(String) }),
    );
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body).toMatchObject({ event: 'AddToCart', contentIds: ['42'], value: 150000, numItems: 2 });
  });

  it('Pixel yoki tarmoq xatosi sahifani buzmaydi', () => {
    window.fbq = vi.fn(() => {
      throw new Error('fbq');
    });
    fetchMock.mockImplementationOnce(() => Promise.reject(new Error('offline')));
    expect(() => trackContact()).not.toThrow();
  });
});
