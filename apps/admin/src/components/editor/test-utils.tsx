import type { Editor } from '@tiptap/core';
import { act, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import { vi } from 'vitest';
import { EMIT_DELAY_MS } from './controller';
import type { EditorDoc } from './doc';
import { RichEditorImpl, type RichEditorImplProps } from './RichEditorImpl';
import { templatesStore } from './templates/store';

/* Muharrir testlari uchun: komponentni (lazy o'ramsiz) chizish va TipTap obyektini olish */

// jsdom'da matn bo'lagi o'lchami yo'q — ProseMirror kursorni ko'rinadigan joyga surishda so'raydi
if (!('getClientRects' in Range.prototype)) {
  Object.assign(Range.prototype, {
    getClientRects: () => [],
    getBoundingClientRect: () => new DOMRect(),
  });
}

export const MEDIA_BASE = 'http://api.test/files/';
export const mediaUrl = (name: string, uuid = '0f8fad5b-d9cb-469f-a165-70867728950e') =>
  `${MEDIA_BASE}media/2026/12/${uuid}/${name}`;

export function editorOf(container: ParentNode = document): Editor {
  const dom = container.querySelector('.ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
  if (!dom?.editor) throw new Error('Muharrir topilmadi');
  return dom.editor;
}

export interface JsonResponse {
  status?: number;
  body?: unknown;
}

/** `fetch` soxtasi: yo'l → javob (funksiya so'rov tanasini oladi) */
export function mockFetch(routes: Record<string, (body: unknown, url: URL) => JsonResponse | Promise<JsonResponse>>) {
  const calls: Array<{ method: string; path: string; body: unknown }> = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    calls.push({ method, path: url.pathname, body });
    const handler = routes[`${method} ${url.pathname}`];
    if (!handler) {
      return new Response(JSON.stringify({ statusCode: 404, code: 'NOT_FOUND', message: 'Topilmadi' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    const response = await handler(body, url);
    return new Response(response.body === undefined ? null : JSON.stringify(response.body), {
      status: response.status ?? 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls, fetchMock };
}

export function renderEditor(props: Partial<RichEditorImplProps> = {}) {
  templatesStore.reset();
  const onChange = vi.fn<(value: EditorDoc | null) => void>();
  const utils = render(
    <App>
      <RichEditorImpl label="Toʻliq tavsif" lang="uz" onChange={onChange} {...props} />
    </App>,
  );
  const editor = editorOf(utils.container);
  /** Kutilayotgan o'zgarish formaga berilsin */
  const settle = async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, EMIT_DELAY_MS + 20));
    });
  };
  const lastValue = () => onChange.mock.calls.at(-1)?.[0];
  return { ...utils, editor, onChange, settle, lastValue };
}

export async function waitForText(text: string | RegExp) {
  await waitFor(() => expect(screen.getByText(text)).toBeInTheDocument());
}
