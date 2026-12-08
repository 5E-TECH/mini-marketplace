/**
 * Bir brauzerdagi boshqa oynalarga kirish/chiqish haqida xabar.
 * Hamma oyna bitta cookie (bitta sessiya) bilan ishlaydi: bir oynada chiqilsa, qolganlarida ham sessiya yopiladi.
 * BroadcastChannel bo'lmasa (iOS 15.0–15.3) — localStorage `storage` hodisasi.
 */
export type AuthMessage = { type: 'login' } | { type: 'logout' };

const CHANNEL = 'nafis-admin-auth';
const STORAGE_KEY = 'nafis-admin-auth-event';

/**
 * Shu oynaning belgisi. BroadcastChannel xabari shu oynadagi boshqa kanal obyektlariga ham yetadi —
 * o'z xabarimizni (masalan «chiqdim») o'zimiz «boshqa oynada chiqildi» deb qabul qilmasligimiz uchun.
 */
const TAB_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

type Envelope = AuthMessage & { from: string };

function openChannel(): BroadcastChannel | null {
  try {
    return typeof BroadcastChannel === 'function' ? new BroadcastChannel(CHANNEL) : null;
  } catch {
    return null;
  }
}

/** Boshqa oynadan kelgan bizning xabarmi */
function fromOtherTab(value: unknown): value is Envelope {
  const data = value as { type?: unknown; from?: unknown } | null;
  return (data?.type === 'login' || data?.type === 'logout') && typeof data.from === 'string' && data.from !== TAB_ID;
}

export function postAuthMessage(message: AuthMessage) {
  const envelope: Envelope = { ...message, from: TAB_ID };
  const channel = openChannel();
  if (channel) {
    channel.postMessage(envelope);
    channel.close();
    return;
  }
  try {
    // `at` — bir xil xabar ketma-ket yuborilsa ham `storage` hodisasi chiqsin
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...envelope, at: Date.now() }));
  } catch {
    // maxfiy rejim: boshqa oyna fokusga qaytganda sessiyani o'zi tekshiradi
  }
}

export function subscribeAuthMessages(listener: (message: AuthMessage) => void): () => void {
  const channel = openChannel();
  if (channel) {
    channel.onmessage = (event: MessageEvent) => {
      if (fromOtherTab(event.data)) listener({ type: event.data.type });
    };
    return () => channel.close();
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY || !event.newValue) return;
    try {
      const data: unknown = JSON.parse(event.newValue);
      if (fromOtherTab(data)) listener({ type: data.type });
    } catch {
      // begona qiymat
    }
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}
