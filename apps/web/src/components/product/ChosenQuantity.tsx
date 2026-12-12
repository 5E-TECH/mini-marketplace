'use client';

import { createContext, useContext, useEffect, useRef, type ReactNode, type RefObject } from 'react';

/**
 * Mahsulot sahifasidagi «Miqdor» — xarid tugmalari blokida bitta: mobilda u «Savatga qo'shish» va «Bir klikda
 * buyurtma» ning ikkalasi ustida turadi, shuning uchun «Bir klikda» oynasi shu miqdor bilan ochiladi (FE-09).
 * Ref — miqdor o'zgarganda oyna tugmasi qayta chizilmaydi, oyna ochilganda o'qiladi.
 */
const ChosenQuantityContext = createContext<RefObject<number> | null>(null);

export function ChosenQuantityProvider({ children }: { children: ReactNode }) {
  const quantity = useRef(1);
  return <ChosenQuantityContext value={quantity}>{children}</ChosenQuantityContext>;
}

/** Miqdor tanlagich (`AddToCart`): ko'rsatib turgan miqdorini blokka yozadi */
export function useShareChosenQuantity(quantity: number) {
  const sharedRef = useContext(ChosenQuantityContext);
  useEffect(() => {
    if (sharedRef) sharedRef.current = quantity;
  }, [sharedRef, quantity]);
}

/** Sahifadagi tanlangan miqdorni o'qish (blokdan tashqarida — 1) */
export function useReadChosenQuantity(): () => number {
  const sharedRef = useContext(ChosenQuantityContext);
  return () => sharedRef?.current ?? 1;
}
