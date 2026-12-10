import { afterEach, describe, expect, it, vi } from 'vitest';
import { postAuthMessage, subscribeAuthMessages, type AuthMessage } from './broadcast';

const tick = () => new Promise((resolve) => setTimeout(resolve, 20));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('oynalararo xabar', () => {
  it('boshqa oynadan kelgan xabar yetadi, o‘z xabarimiz — yo‘q', async () => {
    const received: AuthMessage[] = [];
    const unsubscribe = subscribeAuthMessages((message) => received.push(message));

    postAuthMessage({ type: 'logout' });
    await tick();
    expect(received).toEqual([]);

    const otherTab = new BroadcastChannel('nafis-admin-auth');
    otherTab.postMessage({ type: 'logout', from: 'boshqa-oyna' });
    otherTab.postMessage({ type: 'nimadir', from: 'boshqa-oyna' });
    otherTab.close();
    await vi.waitFor(() => expect(received).toEqual([{ type: 'logout' }]));
    unsubscribe();
  });

  it('BroadcastChannel bo‘lmasa — localStorage (storage hodisasi)', () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    const received: AuthMessage[] = [];
    const unsubscribe = subscribeAuthMessages((message) => received.push(message));

    postAuthMessage({ type: 'login' });
    const own = localStorage.getItem('nafis-admin-auth-event');
    window.dispatchEvent(new StorageEvent('storage', { key: 'nafis-admin-auth-event', newValue: own }));
    expect(received).toEqual([]);

    const other = JSON.stringify({ type: 'logout', from: 'boshqa-oyna', at: 1 });
    window.dispatchEvent(new StorageEvent('storage', { key: 'nafis-admin-auth-event', newValue: other }));
    expect(received).toEqual([{ type: 'logout' }]);
    unsubscribe();
  });
});
