import { cameFromSite, markHistoryEntry, resetSiteHistory } from './site-history';

/** Next klient o'tishi: yangi tarix yozuvi (Next o'z holatini yozadi — bizning belgisiz), keyin `SiteHistory` effekti */
function clientNavigate(path: string) {
  window.history.pushState({ __NA: true }, '', path);
  markHistoryEntry();
}

/** Telefonning «Orqaga» si: brauzer yozuvning saqlangan holatini qaytaradi, keyin yo'l o'zgargani uchun effekt */
async function browserBack() {
  await new Promise<void>((resolve) => {
    window.addEventListener('popstate', () => resolve(), { once: true });
    window.history.back();
  });
  markHistoryEntry();
}

beforeEach(() => {
  resetSiteHistory();
  window.history.replaceState(null, '', '/');
});

describe('«←» uchun tarix belgisi (QA s3-02)', () => {
  it('reklamadan mahsulotga tushib savatga o‘tgan — savatda oldingi yozuv saytniki (referrer bo‘sh bo‘lsa ham)', () => {
    window.history.replaceState(null, '', '/uz/product/kuzgi-kurtka-qora?utm_source=instagram');
    markHistoryEntry();
    // Hujjatning birinchi yozuvi — oldingisi Instagram yoki bo'sh tab
    expect(cameFromSite()).toBe(false);
    clientNavigate('/uz/cart');
    expect(document.referrer).toBe('');
    expect(cameFromSite()).toBe(true);
    // Next o'z holatini saqlab qoladi
    expect(window.history.state).toMatchObject({ __NA: true, nafisFromSite: true });
  });

  it('savat to‘g‘ridan-to‘g‘ri ochildi, keyin mahsulotga o‘tib telefonning «Orqaga» si bilan qaytdi — bosh sahifaga', async () => {
    window.history.replaceState(null, '', '/uz/cart');
    markHistoryEntry();
    clientNavigate('/uz/product/paxta-futbolka');
    expect(cameFromSite()).toBe(true);
    await browserBack();
    expect(window.location.pathname).toBe('/uz/cart');
    expect(cameFromSite()).toBe(false);
  });

  it('sahifa yangilansa (yangi hujjat, belgi `history.state` da) — o‘sha javob', () => {
    window.history.replaceState(null, '', '/uz/product/paxta-futbolka');
    markHistoryEntry();
    clientNavigate('/uz/cart');
    resetSiteHistory();
    markHistoryEntry();
    expect(cameFromSite()).toBe(true);
  });

  it('`router.refresh()` belgini o‘chirsa ham (Next yozuvni yangi holat bilan almashtiradi) — xotiradan', () => {
    window.history.replaceState(null, '', '/uz/product/paxta-futbolka');
    markHistoryEntry();
    clientNavigate('/uz/cart');
    window.history.replaceState({ __NA: true }, '', '/uz/cart');
    expect(cameFromSite()).toBe(true);
  });
});
