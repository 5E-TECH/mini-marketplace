import { adLinkUrl, AD_NAME_TOKEN, mediumFor, normalizeCampaign } from './ad-link-url.js';
import { isBot } from './bot-filter.js';
import { parseLanding } from './landing-target.js';
import { addDays, daysOf, percent, periodRange, tashkentDay, weekdayOf } from './period.js';

describe('Davr va Toshkent kunlari (TC6)', () => {
  it('23:59 va 00:01 (Toshkent) — turli kunlar', () => {
    expect(tashkentDay(new Date('2026-12-06T18:59:00Z'))).toBe('2026-12-06'); // 23:59 Toshkent
    expect(tashkentDay(new Date('2026-12-06T19:01:00Z'))).toBe('2026-12-07'); // 00:01 Toshkent
  });

  it('bugun / 7 kun / 30 kun — bugun ham ichida; oldingi davr xuddi shu uzunlikda', () => {
    const now = new Date('2026-12-07T06:00:00Z'); // 11:00 Toshkent
    const today = periodRange('today', now);
    expect(today).toMatchObject({ from: '2026-12-07', to: '2026-12-07', previous: { from: '2026-12-06', to: '2026-12-06' } });
    expect(today.start.toISOString()).toBe('2026-12-06T19:00:00.000Z');
    expect(today.end.toISOString()).toBe('2026-12-07T19:00:00.000Z');
    expect(periodRange('7d', now)).toMatchObject({ from: '2026-12-01', to: '2026-12-07', previous: { from: '2026-11-24', to: '2026-11-30' } });
    expect(periodRange('30d', now)).toMatchObject({ from: '2026-11-08', to: '2026-12-07' });
    expect(daysOf('2026-12-01', '2026-12-07')).toHaveLength(7);
  });

  it('oy va yil chegarasi, hafta kuni', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(weekdayOf('2026-12-07')).toBe('Du');
    expect(weekdayOf('2026-12-06')).toBe('Ya');
  });

  it('foiz: maxraj 0 — null (nolga bo‘linish yo‘q); bir xona aniqlik', () => {
    expect(percent(0, 0)).toBeNull();
    expect(percent(5, 0)).toBeNull();
    expect(percent(1, 5)).toBe(20);
    expect(percent(85, 2310)).toBe(3.7);
  });
});

describe('Botlar', () => {
  it('qidiruv, Meta/Telegram havola ko‘rinishi, monitoring, skript va UA yo‘q — bot', () => {
    for (const ua of [
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
      'meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)',
      'TelegramBot (like TwitterBot)',
      'WhatsApp/2.23.20.0',
      'Mozilla/5.0 (compatible; YandexBot/3.0; +http://yandex.com/bots)',
      'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/109.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse',
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/120.0.0.0 Safari/537.36',
      'curl/8.4.0',
      'python-requests/2.31.0',
      'UptimeRobot/2.0',
      '',
      null,
    ]) {
      expect(isBot(ua)).toBe(true);
    }
  });

  it('oddiy brauzer va Instagram/Facebook/Telegram ichki brauzerlari — bot emas', () => {
    for (const ua of [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 307.0.0.34.111 (iPhone14,5; iOS 17_1; ru_RU)',
      'Mozilla/5.0 (Linux; Android 13; SM-A536B Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/119.0.6045.163 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/442.0.0.33.113;]',
      'Mozilla/5.0 (Linux; Android 12; CUBOT X30) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 YaBrowser/23.11.0.0 Safari/537.36',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1',
    ]) {
      expect(isBot(ua)).toBe(false);
    }
  });
});

describe('Tushgan sahifa', () => {
  it('til prefiksi, query va to‘liq havola tushuniladi', () => {
    expect(parseLanding('/uz/order/paxta-futbolka')).toEqual({ kind: 'order', slug: 'paxta-futbolka' });
    expect(parseLanding('/ru/product/Paxta-Futbolka/?utm_source=instagram')).toEqual({ kind: 'product', slug: 'paxta-futbolka' });
    expect(parseLanding('https://nafis.uz/uz/catalog/kiyim?sort=new')).toEqual({ kind: 'category', slug: 'kiyim' });
    expect(parseLanding('/uz/promotions?promotion=3&utm_source=facebook')).toEqual({ kind: 'promotion', id: 3 });
    expect(parseLanding('/uz')).toEqual({ kind: 'home' });
    expect(parseLanding('/')).toEqual({ kind: 'home' });
  });

  it('boshqa sahifa yoki noto‘g‘ri yo‘l — null', () => {
    for (const path of ['/uz/cart', '/uz/promotions', '/uz/product/a/b', '/uz/order/<script>', '', null, '/uz/promotions?promotion=x']) {
      expect(parseLanding(path)).toBeNull();
    }
  });
});

describe('Reklama havolasi', () => {
  it('kampaniya nomi: bo‘sh joy, kirill va & — xavfsiz ko‘rinishga', () => {
    expect(normalizeCampaign('Kuzgi aksiya')).toBe('kuzgi_aksiya');
    expect(normalizeCampaign('  Kuzgi aksiya & Чегирма  ')).toBe('kuzgi_aksiya_chegirma');
    expect(normalizeCampaign('Oʻzbekcha nom 2026')).toBe('ozbekcha_nom_2026');
    expect(normalizeCampaign('***')).toBe('');
  });

  it('ADM-12 TC1/TC3: buyurtma sahifasi + Instagram + e’lon nomi — {{ad.name}} kodlanmagan', () => {
    expect(adLinkUrl('https://nafis.uz', 'uz', '/order/paxta-futbolka-oversize', { source: 'instagram', medium: mediumFor('instagram'), campaign: 'kuzgi_aksiya', content: AD_NAME_TOKEN })).toBe(
      'https://nafis.uz/uz/order/paxta-futbolka-oversize?utm_source=instagram&utm_medium=paid_social&utm_campaign=kuzgi_aksiya&utm_content={{ad.name}}',
    );
  });

  it('ADM-12 TC4: Telegram — social, utm_content yo‘q; aksiya sahifasi — mavjud query davom etadi', () => {
    expect(adLinkUrl('https://nafis.uz', 'uz', '/product/a', { source: 'telegram', medium: mediumFor('telegram'), campaign: 'kanal_post', content: '' })).toBe(
      'https://nafis.uz/uz/product/a?utm_source=telegram&utm_medium=social&utm_campaign=kanal_post',
    );
    expect(adLinkUrl('https://nafis.uz', 'ru', '/promotions?promotion=3', { source: 'facebook', medium: 'paid_social', campaign: 'x' })).toBe(
      'https://nafis.uz/ru/promotions?promotion=3&utm_source=facebook&utm_medium=paid_social&utm_campaign=x',
    );
  });
});
