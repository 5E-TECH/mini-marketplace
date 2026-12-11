import { markHistoryEntry, markTraversedEntry, resetSiteHistory, siteBack } from './site-history';

/** Next klient o'tishi: yangi tarix yozuvi (Next o'z holatini yozadi — bizning belgisiz), keyin `SiteHistory` effekti */
function clientNavigate(path: string) {
  window.history.pushState({ __NA: true }, '', path);
  markHistoryEntry();
}

/** Hujjatning birinchi yozuvi (Next gidratsiyada o'z holatini yozadi), keyin `SiteHistory` effekti */
function openDocument(path: string) {
  resetSiteHistory();
  window.history.replaceState({ __NA: true }, '', path);
  markHistoryEntry();
}

/**
 * Next joriy yozuvni o'z holati bilan almashtiradi (`router.refresh()`, shu manzilga havola — sarlavhadagi savat
 * belgisi savatda turib bosildi): bizning belgi o'chadi, yo'l o'zgarmagani uchun effekt ishlamaydi
 */
function nextReplacesEntry() {
  window.history.replaceState({ __NA: true }, '', window.location.href);
}

/** Telefonning «Orqaga»/«Oldinga» si: `popstate` (`SiteHistory` tinglaydi), keyin yo'l o'zgargani uchun effekt */
async function traverse(direction: 'back' | 'forward') {
  const before = window.location.pathname;
  await new Promise<void>((resolve) => {
    window.addEventListener('popstate', () => resolve(), { once: true });
    window.history[direction]();
  });
  if (window.location.pathname !== before) markHistoryEntry();
}

beforeEach(() => {
  resetSiteHistory();
  window.history.replaceState(null, '', '/');
  // `SiteHistory` dagidek
  window.addEventListener('popstate', markTraversedEntry);
});

afterEach(() => {
  window.removeEventListener('popstate', markTraversedEntry);
  vi.restoreAllMocks();
});

describe('«←» uchun tarix belgisi (QA s3-02)', () => {
  it('reklamadan mahsulotga tushib savatga o‘tgan — savatda orqaga (referrer bo‘sh bo‘lsa ham)', () => {
    openDocument('/uz/product/kuzgi-kurtka-qora?utm_source=instagram');
    // Hujjatning birinchi yozuvi — oldingisi Instagram yoki bo'sh tab
    expect(siteBack('uz')).toBeNull();
    clientNavigate('/uz/cart');
    expect(document.referrer).toBe('');
    expect(siteBack('uz')).toEqual({ kind: 'history' });
    // Next o'z holatini saqlab qoladi
    expect(window.history.state).toMatchObject({
      __NA: true,
      nafisBack: { prev: '/uz/product/kuzgi-kurtka-qora', back: '/uz/product/kuzgi-kurtka-qora' },
    });
  });

  it('savat to‘g‘ridan-to‘g‘ri ochildi, keyin mahsulotga o‘tib telefonning «Orqaga» si bilan qaytdi — bosh sahifaga', async () => {
    openDocument('/uz/cart');
    clientNavigate('/uz/product/paxta-futbolka');
    expect(siteBack('uz')).toEqual({ kind: 'history' });
    await traverse('back');
    expect(window.location.pathname).toBe('/uz/cart');
    expect(siteBack('uz')).toBeNull();
  });

  it('sahifa yangilansa (yangi hujjat, belgi `history.state` da) — o‘sha javob', () => {
    openDocument('/uz/product/paxta-futbolka');
    clientNavigate('/uz/cart');
    resetSiteHistory();
    markHistoryEntry();
    expect(siteBack('uz')).toEqual({ kind: 'history' });
  });

  it('`router.refresh()` belgini o‘chirsa ham (Next yozuvni yangi holat bilan almashtiradi) — xotiradan', () => {
    openDocument('/uz/product/paxta-futbolka');
    clientNavigate('/uz/cart');
    nextReplacesEntry();
    expect(siteBack('uz')).toEqual({ kind: 'history' });
  });

  it('belgisi o‘chgan yozuvga «Orqaga» bilan qaytilsa — yangi o‘tish deb olinmaydi (saytdan chiqarib yubormaydi)', async () => {
    // Savat reklamadan to'g'ridan-to'g'ri ochildi, sarlavhadagi savat belgisi bosildi (belgi o'chdi), keyin mahsulotga
    // o'tib telefonning «Orqaga» si bilan qaytdi
    openDocument('/uz/cart');
    nextReplacesEntry();
    clientNavigate('/uz/product/paxta-futbolka');
    await traverse('back');
    expect(window.location.pathname).toBe('/uz/cart');
    // Avval «saytdan kelingan» deb belgilanib, «←» `router.back()` bilan reklamaga (yoki hech qayerga) olib borardi
    expect(siteBack('uz')).toBeNull();
    expect(window.history.state).toMatchObject({ nafisBack: { prev: null, back: null } });
    // «Oldinga» — mahsulot yozuvi belgisi bilan
    await traverse('forward');
    expect(siteBack('uz')).toEqual({ kind: 'history' });
  });

  it('holatsiz yozuv (#xesh havolasi) — o‘sha sahifaning belgisi, Next yozuviga aylantirilmaydi', async () => {
    openDocument('/uz/product/paxta-futbolka');
    clientNavigate('/uz/cart');
    window.history.pushState(null, '', '/uz/cart#buyurtma');
    await traverse('back');
    await traverse('forward');
    expect(window.location.hash).toBe('#buyurtma');
    expect(siteBack('uz')).toEqual({ kind: 'history' });
    // Holatsiz yozuvga belgi yozilsa, Next unga qaytilganda sahifani qayta yuklardi
    expect(window.history.state).toBeNull();
  });

  it('savatda til almashtirildi — orqada savatning o‘zi: kelingan sahifa joriy tilda ochiladi', () => {
    openDocument('/uz/product/paxta-futbolka');
    clientNavigate('/uz/cart');
    // Til almashtirgich — Next klient o'tishi (bitta root layout, faqat `locale` qiymati boshqa)
    clientNavigate('/ru/cart');
    expect(siteBack('ru')).toEqual({ kind: 'page', href: '/ru/product/paxta-futbolka' });
    // Yana almashtirildi — baribir mahsulotga
    clientNavigate('/uz/cart');
    expect(siteBack('uz')).toEqual({ kind: 'page', href: '/uz/product/paxta-futbolka' });
  });

  it('savat to‘g‘ridan-to‘g‘ri ochilib til almashtirildi — bosh sahifaga (eski tildagi savatga emas)', () => {
    openDocument('/uz/cart');
    clientNavigate('/ru/cart');
    expect(siteBack('ru')).toBeNull();
  });

  it('saytning boshqa sahifasidan to‘liq yuklangan (referrer) — orqaga; shu sahifaning boshqa tili bo‘lsa — yo‘q', () => {
    const referrer = vi.spyOn(document, 'referrer', 'get');
    window.history.pushState(null, '', '/uz');
    referrer.mockReturnValue(`${window.location.origin}/uz/product/paxta-futbolka`);
    openDocument('/uz/cart');
    expect(siteBack('uz')).toEqual({ kind: 'history' });
    referrer.mockReturnValue(`${window.location.origin}/ru/cart`);
    expect(siteBack('uz')).toBeNull();
    referrer.mockReturnValue('https://l.instagram.com/');
    expect(siteBack('uz')).toBeNull();
  });
});
