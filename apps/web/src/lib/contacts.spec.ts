import { formatPhone, httpsUrl, instagramUrl, socialLinks, telegramUrl, telHref } from './contacts';

describe('kontakt havolalari', () => {
  it('TC5: telefon → tel: havolasi, chiroyli ko‘rinish', () => {
    expect(telHref('+998712000000')).toBe('tel:+998712000000');
    expect(telHref('+998 71 200-00-00')).toBe('tel:+998712000000');
    expect(telHref('')).toBeNull();
    expect(telHref(null)).toBeNull();
    expect(formatPhone('+998712000000')).toBe('+998 71 200 00 00');
    expect(formatPhone('+7 495 000 00 00')).toBe('+7 495 000 00 00');
  });

  it("TC5: Telegram → do'kon akkaunti (nom, @nom yoki havola)", () => {
    expect(telegramUrl('nafis_uz')).toBe('https://t.me/nafis_uz');
    expect(telegramUrl('@nafis_uz')).toBe('https://t.me/nafis_uz');
    expect(telegramUrl('https://t.me/nafis_uz')).toBe('https://t.me/nafis_uz');
    expect(telegramUrl('t.me/nafis_uz?start=1')).toBe('https://t.me/nafis_uz');
    expect(telegramUrl('abc')).toBeNull();
    expect(telegramUrl('javascript:alert(1)')).toBeNull();
    expect(telegramUrl(null)).toBeNull();
  });

  it('Instagram va https havolalar', () => {
    expect(instagramUrl('nafis.uz')).toBe('https://www.instagram.com/nafis.uz/');
    expect(instagramUrl('https://instagram.com/nafis.uz')).toBe('https://www.instagram.com/nafis.uz/');
    expect(instagramUrl('nafis uz')).toBeNull();
    expect(httpsUrl('https://facebook.com/nafis')).toBe('https://facebook.com/nafis');
    expect(httpsUrl('http://facebook.com/nafis')).toBeNull();
    expect(httpsUrl('javascript:alert(1)')).toBeNull();
    expect(httpsUrl('emas')).toBeNull();
  });

  it("C: kiritilmagan tarmoq ro'yxatda yo'q (bo'sh ikonka chiqmaydi)", () => {
    const links = socialLinks({
      telegram: 'nafis_uz',
      instagram: 'nafis.uz',
      facebook: '',
      youtube: 'https://youtube.com/@nafis',
      tiktok: null,
    });
    // Maketdagi tartib: Instagram, Telegram, keyin qolganlari
    expect(links).toEqual([
      { kind: 'instagram', href: 'https://www.instagram.com/nafis.uz/' },
      { kind: 'telegram', href: 'https://t.me/nafis_uz' },
      { kind: 'youtube', href: 'https://youtube.com/@nafis' },
    ]);
    expect(socialLinks({ telegram: null, instagram: null, facebook: null, youtube: null, tiktok: null })).toEqual([]);
  });
});
