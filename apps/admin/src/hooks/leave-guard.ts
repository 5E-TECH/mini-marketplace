import type { ModalFuncProps } from 'antd';
import type { BlockerFunction } from 'react-router';

/**
 * Saqlanmagan formalar ro'yxati. Formalar `useUnsavedChangesGuard` bilan yoziladi;
 * router'ning yagona blocker'i (`UnsavedChangesBlocker`) va «Chiqish» (`confirmLeave`) shu ro'yxatga qaraydi.
 * React Router bitta blocker'ni qo'llaydi — shuning uchun har forma o'z blocker'ini emas, shu ro'yxatni ishlatadi.
 */

export const LEAVE_TEXT = {
  title: 'Saqlanmagan oʻzgarishlar bor',
  content: 'Sahifadan chiqsangiz, kiritilgan maʼlumotlar yoʻqoladi.',
  leave: 'Chiqish',
  stay: 'Qolish',
} as const;

/**
 * Ikkala tasdiq oynasi uchun umumiy sozlama. Fokus «Qolish» da: Enter (yoki bosilib qolgan tugma)
 * kiritilgan ma'lumotni o'chirib yubormasin.
 */
export const LEAVE_CONFIRM = {
  title: LEAVE_TEXT.title,
  content: LEAVE_TEXT.content,
  okText: LEAVE_TEXT.leave,
  cancelText: LEAVE_TEXT.stay,
  okButtonProps: { danger: true },
  focusable: { autoFocusButton: 'cancel' },
} satisfies ModalFuncProps;

/** Standart: boshqa sahifaga o'tish to'xtatiladi, shu sahifadagi `?tab=ru` kabi o'zgarish — yo'q */
export const pathChanged: BlockerFunction = ({ currentLocation, nextLocation }) =>
  currentLocation.pathname !== nextLocation.pathname;

const dirtyForms = new Map<string, BlockerFunction>();

export function setDirty(id: string, dirty: boolean, shouldBlock: BlockerFunction = pathChanged) {
  if (dirty) dirtyForms.set(id, shouldBlock);
  else dirtyForms.delete(id);
}

export function hasUnsavedChanges(): boolean {
  return dirtyForms.size > 0;
}

/** Shu o'tish to'xtatilsinmi — saqlanmagan formalardan birortasi so'rasa */
export const shouldBlockNavigation: BlockerFunction = (args) =>
  [...dirtyForms.values()].some((shouldBlock) => shouldBlock(args));

type ConfirmLeave = () => Promise<boolean>;
let confirmImpl: ConfirmLeave = () => Promise.resolve(window.confirm(`${LEAVE_TEXT.title}. ${LEAVE_TEXT.content}`));

/** Tasdiq oynasi (Ant Design modal) — `LeaveConfirmHost` o'rnatadi */
export function setLeaveConfirm(impl: ConfirmLeave): () => void {
  const previous = confirmImpl;
  confirmImpl = impl;
  return () => {
    confirmImpl = previous;
  };
}

const leaveListeners = new Set<() => void>();

/**
 * Admin «Chiqish» ni tanladi (kiritilganlar yo'qolishiga rozi). Sahifa yangi sahifa chizilguncha bir lahza ochiq turishi
 * mumkin — shu payt tugagan yuklash kutib turgan saqlashni boshlab yubormasin (`useUnsavedChangesGuard` `onLeave`).
 */
export function onLeaveConfirmed(listener: () => void): () => void {
  leaveListeners.add(listener);
  return () => {
    leaveListeners.delete(listener);
  };
}

/** «Chiqish» tasdiqlandi — `UnsavedChangesBlocker` va `confirmLeave` chaqiradi */
export function leaveConfirmed() {
  for (const listener of [...leaveListeners]) listener();
}

/** Saqlanmagan o'zgarish bo'lsa so'raydi; `true` — davom etish mumkin */
export async function confirmLeave(): Promise<boolean> {
  if (!hasUnsavedChanges()) return true;
  const confirmed = await confirmImpl();
  if (confirmed) leaveConfirmed();
  return confirmed;
}
