/**
 * Saqlanmagan o'zgarishlar ro'yxati (sahifadan tashqaridagi amallar uchun, masalan «Chiqish»).
 * Hook: `useUnsavedChangesGuard` (shu papkada).
 */

export const LEAVE_TEXT = {
  title: 'Saqlanmagan oʻzgarishlar bor',
  content: 'Sahifadan chiqsangiz, kiritilgan maʼlumotlar yoʻqoladi.',
  leave: 'Chiqish',
  stay: 'Qolish',
} as const;

const dirtyForms = new Set<string>();

type ConfirmLeave = () => Promise<boolean>;
let confirmImpl: ConfirmLeave = () => Promise.resolve(window.confirm(`${LEAVE_TEXT.title}. ${LEAVE_TEXT.content}`));

export function setDirty(id: string, dirty: boolean) {
  if (dirty) dirtyForms.add(id);
  else dirtyForms.delete(id);
}

export function hasUnsavedChanges(): boolean {
  return dirtyForms.size > 0;
}

/** Tasdiq oynasi (Ant Design modal) — `LeaveConfirmHost` o'rnatadi */
export function setLeaveConfirm(impl: ConfirmLeave): () => void {
  const previous = confirmImpl;
  confirmImpl = impl;
  return () => {
    confirmImpl = previous;
  };
}

/** Saqlanmagan o'zgarish bo'lsa so'raydi; `true` — davom etish mumkin */
export async function confirmLeave(): Promise<boolean> {
  if (!hasUnsavedChanges()) return true;
  return confirmImpl();
}
