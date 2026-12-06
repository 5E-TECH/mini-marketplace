import { buttonHref, contentLink, cssColor, instagramVideo, mediaSrc, youtubeVideo } from './editor-links.js';

const BASE = 'http://localhost:9100/nafis-media/';
const KEY = 'media/2026/12/0b6f3a4e-1c2d-4e5f-8a9b-0c1d2e3f4a5b';

describe('Matndagi havola', () => {
  it('https, http, sayt ichidagi yo‘l, tel: va mailto: — o‘tadi (o‘zgarmaydi)', () => {
    for (const href of ['https://t.me/nafis_uz', 'http://example.uz/a?b=1#c', '/promotions', '/catalog/kiyim?sort=new', 'mailto:info@nafis.uz']) {
      expect(contentLink(href)).toBe(href);
    }
    expect(contentLink('tel:+998 71 200-00-00')).toBe('tel:+998712000000');
  });

  it('javascript:, data:, vbscript:, protokolsiz va yashirilgan variantlar — rad', () => {
    for (const href of [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      ' javascript:alert(1)',
      'java\tscript:alert(1)',
      'java\nscript:alert(1)',
      'data:text/html;base64,PHNjcmlwdD4=',
      'vbscript:msgbox(1)',
      '//evil.example',
      '/\\evil.example',
      'https://user:parol@evil.example',
      'ftp://files.example',
      'tel:abc',
      '',
      42,
      null,
    ]) {
      expect(contentLink(href)).toBeNull();
    }
  });
});

describe('Rang', () => {
  it('#hex va rgb() → #rrggbb; shaffof, nom va CSS hiylalari — null', () => {
    expect(cssColor('#E03E2D')).toBe('#e03e2d');
    expect(cssColor('#f00')).toBe('#ff0000');
    expect(cssColor('rgb(224, 62, 45)')).toBe('#e03e2d');
    expect(cssColor('rgba(0,0,0,0)')).toBeNull();
    expect(cssColor('transparent')).toBeNull();
    expect(cssColor('windowtext')).toBeNull();
    expect(cssColor('red')).toBeNull();
    expect(cssColor('url(javascript:alert(1))')).toBeNull();
    expect(cssColor('var(--x)')).toBeNull();
    expect(cssColor('rgb(300,0,0)')).toBeNull();
  });
});

describe('Video manbalari', () => {
  it('YouTube: watch, youtu.be, shorts, embed, nocookie → bitta ko‘rinish; vaqt belgisi saqlanadi', () => {
    const src = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
    for (const url of [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL1',
      'https://youtu.be/dQw4w9WgXcQ',
      'https://www.youtube.com/shorts/dQw4w9WgXcQ',
      'https://www.youtube.com/embed/dQw4w9WgXcQ',
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
      'http://m.youtube.com/watch?v=dQw4w9WgXcQ',
    ]) {
      expect(youtubeVideo(url)?.src).toBe(src);
    }
    expect(youtubeVideo('https://youtu.be/dQw4w9WgXcQ?t=1m30s')?.start).toBe(90);
  });

  it('YouTube’ga o‘xshagan begona manzillar — rad', () => {
    for (const url of [
      'https://www.youtube.com.evil.example/embed/dQw4w9WgXcQ',
      'https://evil.example/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com/watch?v=short',
      'https://www.youtube.com/channel/UC123',
      'javascript:alert(1)//youtube.com',
    ]) {
      expect(youtubeVideo(url)).toBeNull();
    }
  });

  it('Instagram Reels va videoli post → /reel/KOD/ yoki /p/KOD/; boshqasi — rad', () => {
    expect(instagramVideo('https://www.instagram.com/reel/C9abcDEF123/?igsh=xyz')?.src).toBe('https://www.instagram.com/reel/C9abcDEF123/');
    expect(instagramVideo('https://instagram.com/reels/C9abcDEF123')?.src).toBe('https://www.instagram.com/reel/C9abcDEF123/');
    expect(instagramVideo('https://www.instagram.com/p/C9abcDEF123/embed')?.src).toBe('https://www.instagram.com/p/C9abcDEF123/');
    expect(instagramVideo('https://www.instagram.com/nafis.uz/')).toBeNull();
    expect(instagramVideo('https://instagram.com.evil.example/reel/C9abcDEF123/')).toBeNull();
    expect(instagramVideo('http://www.instagram.com/reel/C9abcDEF123/')).toBeNull();
  });
});

describe('O‘z xotiramizdagi fayl', () => {
  it('saqlashda: faqat joriy ochiq manzil, to‘g‘ri kalit va kengaytma', () => {
    expect(mediaSrc(`${BASE}${KEY}/original.jpg`, 'image', { base: BASE })).toBe(`${BASE}${KEY}/original.jpg`);
    expect(mediaSrc(`${BASE}${KEY}/w800.webp`, 'image', { base: BASE })).toBe(`${BASE}${KEY}/w800.webp`);
    expect(mediaSrc(`${BASE}${KEY}/original.mp4`, 'video', { base: BASE })).toBe(`${BASE}${KEY}/original.mp4`);
    expect(mediaSrc(`${BASE}${KEY}/original.mp4`, 'image', { base: BASE })).toBeNull();
    expect(mediaSrc(`https://cdn.evil.example/nafis-media/${KEY}/original.jpg`, 'image', { base: BASE })).toBeNull();
    expect(mediaSrc(`${BASE}media/2026/12/boshqa/original.jpg`, 'image', { base: BASE })).toBeNull();
    expect(mediaSrc(`${BASE}${KEY}/original.jpg?x=1`, 'image', { base: BASE })).toBeNull();
    expect(mediaSrc('data:image/png;base64,AAAA', 'image', { base: BASE })).toBeNull();
  });

  it('saytga berishda (anyHost): eski/boshqa ochiq manzil joriy manzilga o‘giriladi', () => {
    expect(mediaSrc(`https://old-cdn.nafis.uz/files/${KEY}/original.jpg`, 'image', { base: BASE, anyHost: true })).toBe(`${BASE}${KEY}/original.jpg`);
    expect(mediaSrc('https://evil.example/x.jpg', 'image', { base: BASE, anyHost: true })).toBeNull();
  });
});

describe('Tugma havolasi', () => {
  it('Telegram, telefon, WhatsApp — turli yozuvlar bitta ko‘rinishga', () => {
    expect(buttonHref('telegram', '@nafis_uz')).toBe('https://t.me/nafis_uz');
    expect(buttonHref('telegram', 't.me/nafis_uz')).toBe('https://t.me/nafis_uz');
    expect(buttonHref('telegram', 'https://t.me/+AbCdEf12345')).toBe('https://t.me/+AbCdEf12345');
    expect(buttonHref('phone', '+998 71 200 00 00')).toBe('tel:+998712000000');
    expect(buttonHref('phone', 'tel:+998712000000')).toBe('tel:+998712000000');
    expect(buttonHref('whatsapp', '+998 90 123 45 67')).toBe('https://wa.me/998901234567');
    expect(buttonHref('whatsapp', 'https://wa.me/998901234567')).toBe('https://wa.me/998901234567');
    expect(buttonHref('link', '/promotions')).toBe('/promotions');
    expect(buttonHref('link', 'https://nafis.uz/a')).toBe('https://nafis.uz/a');
  });

  it('noto‘g‘ri yoki xavfli — rad', () => {
    expect(buttonHref('telegram', 'https://evil.example/nafis')).toBeNull();
    expect(buttonHref('phone', 'qo‘ng‘iroq')).toBeNull();
    expect(buttonHref('whatsapp', 'javascript:alert(1)')).toBeNull();
    expect(buttonHref('link', 'javascript:alert(1)')).toBeNull();
    expect(buttonHref('link', 'http://example.uz')).toBeNull();
  });
});
