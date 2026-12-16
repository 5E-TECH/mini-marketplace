import { describe, expect, it } from 'vitest';
import { DIRECT_LABEL, utmText } from './format';

/**
 * Xulq testi. Oddiy apostrofli literal panelga qaytib kelmasligini src/test/uz-apostrophes.spec.ts tekshiradi;
 * bu yerda — UTMsiz belgi apostrof qanday yozilganidan qatʼi nazar «Toʻgʻridan-toʻgʻri» boʻlishi.
 */
describe('utmText — UTMsiz buyurtma manbasi', () => {
  it('API matni ʻ bilan ham, eski oddiy apostrofli koʻrinishi ham — «Toʻgʻridan-toʻgʻri»', () => {
    expect(utmText('Toʻgʻridan-toʻgʻri')).toBe(DIRECT_LABEL);
    expect(utmText("To'g'ridan-to'g'ri")).toBe(DIRECT_LABEL);
    expect(DIRECT_LABEL).toBe('Toʻgʻridan-toʻgʻri');
  });

  it('tirnoq (‘ U+2018) yoki tutuq belgisi (ʼ U+02BC) bilan yozilgani ham panelda ʻ bilan', () => {
    // Eski kod faqat aynan ASCII «To'g'ridan-to'g'ri» ni almashtirardi — bular oʻzgarishsiz chiqardi
    expect(utmText('To‘g‘ridan-to‘g‘ri')).toBe(DIRECT_LABEL);
    expect(utmText('Toʼgʼridan-toʼgʼri')).toBe(DIRECT_LABEL);
  });

  it('UTM manbasi oʻzgarishsiz', () => {
    expect(utmText('instagram / kuzgi_aksiya')).toBe('instagram / kuzgi_aksiya');
    expect(utmText('toʻgʻridan-toʻgʻri / aksiya')).toBe('toʻgʻridan-toʻgʻri / aksiya');
  });
});
