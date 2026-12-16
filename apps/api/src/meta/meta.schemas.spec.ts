import { NUL } from '../common/nul-byte.js';
import { orderMetaSchema, trackMetaSchema } from './meta.schemas.js';

/**
 * Ixtiyoriy Meta qiymatlari (`_fbp`, `_fbc`, fbclid, sahifa manzili) hech qachon buyurtmani yoki hodisani to'xtatmaydi.
 * NUL li qiymat sxemaning o'zida tashlanadi — aks holda global pipe (`nulFields`) butun so'rovni 400 qilardi.
 */
describe('Meta sxemalari: NUL li ixtiyoriy qiymat tashlanadi', () => {
  it('buyurtma bilan keladigan meta: NUL li fbc va pageUrl tashlanadi, fbp qoladi', () => {
    const meta = orderMetaSchema.parse({ fbp: 'fb.1.1764000000000.1111111111', fbc: `fb.1.1764000000000.a${NUL}`, pageUrl: `http://localhost:3000/uz${NUL}` });
    expect(meta).toEqual({ fbp: 'fb.1.1764000000000.1111111111' });
  });

  it('/track/meta: NUL li fbclid, fbp va fbc tashlanadi, hodisa qabul qilinadi', () => {
    const body = trackMetaSchema.parse({
      event: 'PageView',
      eventId: 'nulbyte-track-1',
      sourceUrl: 'http://localhost:3000/uz',
      fbp: `fb.1.1764000000000.1${NUL}`,
      fbc: `fb.1.1764000000000.a${NUL}`,
      fbclid: `IwAR${NUL}x`,
    });
    expect(body).toEqual({ event: 'PageView', eventId: 'nulbyte-track-1', sourceUrl: 'http://localhost:3000/uz' });
  });

  it('NUL siz qiymatlar avvalgidek o‘tadi', () => {
    expect(orderMetaSchema.parse({ fbc: 'fb.1.1764000000000.IwAR2fromCookie' })).toEqual({ fbc: 'fb.1.1764000000000.IwAR2fromCookie' });
    expect(trackMetaSchema.parse({ event: 'PageView', eventId: 'nulbyte-track-2', sourceUrl: 'http://localhost:3000/uz', fbclid: 'IwAR3adClick_abc-123' }).fbclid).toBe(
      'IwAR3adClick_abc-123',
    );
  });
});
