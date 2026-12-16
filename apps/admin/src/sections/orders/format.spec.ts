import { describe, expect, it } from 'vitest';
import { DIRECT_LABEL, utmText } from './format';

describe('utmText — UTMsiz buyurtma manbasi', () => {
  it('API matni ʻ bilan ham, eski oddiy apostrofli koʻrinishi ham — «Toʻgʻridan-toʻgʻri»', () => {
    expect(utmText('Toʻgʻridan-toʻgʻri')).toBe(DIRECT_LABEL);
    expect(utmText("To'g'ridan-to'g'ri")).toBe(DIRECT_LABEL);
    expect(DIRECT_LABEL).toBe('Toʻgʻridan-toʻgʻri');
  });

  it('UTM manbasi oʻzgarishsiz', () => {
    expect(utmText('instagram / kuzgi_aksiya')).toBe('instagram / kuzgi_aksiya');
  });
});
