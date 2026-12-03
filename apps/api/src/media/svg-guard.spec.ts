import { looksLikeSvg, unsafeSvgReason } from './svg-guard.js';

const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${body}</svg>`;

describe('SVG xavfsizligi', () => {
  it('oddiy ikonka — xavfsiz (xmlns manzili tashqi havola hisoblanmaydi)', () => {
    expect(unsafeSvgReason(svg('<path d="M3 12h18" stroke="#111" stroke-width="2"/><circle cx="12" cy="12" r="4" fill="red"/>'))).toBeNull();
    expect(unsafeSvgReason(svg('<use href="#icon"/><image href="data:image/png;base64,iVBORw0KGgo="/>'))).toBeNull();
  });

  it.each([
    ['<script>alert(1)</script>', 'skript'],
    ['<SCRIPT src="x.js"/>', 'skript'],
    ['<rect width="10" height="10" onload="alert(1)"/>', 'hodisa'],
    ['<a href="javascript:alert(1)"><text>x</text></a>', 'javascript'],
    ['<foreignObject><div>html</div></foreignObject>', 'foreignObject'],
    ['<image href="https://evil.example/x.png"/>', 'tashqi havola'],
    ['<image xlink:href="file:///etc/passwd"/>', 'tashqi havola'],
    ['<image href="data:text/html;base64,PHNjcmlwdD4="/>', 'tashqi havola'],
    ['<style>@import url(https://evil.example/a.css);</style>', 'tashqi uslub'],
    ['<iframe src="/"></iframe>', 'ichki sahifa'],
  ])('%s → rad (%s)', (body, reason) => {
    expect(unsafeSvgReason(svg(body))).toContain(reason);
  });

  it('XML ENTITY (billion laughs, XXE) — rad', () => {
    expect(unsafeSvgReason(`<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY a "aaaa">]>${svg('<text>&a;</text>')}`)).toContain('ENTITY');
  });

  it('SVG ekanini boshidan taniydi (XML sarlavha, izoh, BOM bilan ham)', () => {
    expect(looksLikeSvg('<svg viewBox="0 0 1 1"></svg>')).toBe(true);
    expect(looksLikeSvg('﻿  <?xml version="1.0"?>\n<!-- Figma -->\n<svg width="1">')).toBe(true);
    expect(looksLikeSvg('<html><svg></svg></html>')).toBe(false);
    expect(looksLikeSvg('salom')).toBe(false);
  });
});
