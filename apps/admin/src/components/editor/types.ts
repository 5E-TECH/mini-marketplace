import type { ReactNode } from 'react';
import type { EditorContent, EditorDoc, EditorLang } from './doc';

/*
 * Ommaviy turlar — og'ir muharrir bo'lagini (TipTap) yuklamasdan import qilinadi.
 */

/** Saqlash holati — ADM-05 `AutosaveStatus` bilan bir xil shakl (forma o'z holatini to'g'ridan-to'g'ri beradi) */
export type EditorSaveStatus =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'saved'; at: string; where: 'server' | 'local' }
  /** Server bilan aloqa yo'q — o'zgarishlar shu qurilmada, aloqa tiklanganda yuboriladi */
  | { kind: 'offline'; at: string }
  | { kind: 'failed'; message: string };

/** Saytdagi qaysi joy: mahsulot tavsifi, «To'lov va yetkazish» bloki yoki alohida sahifa (shriftlar/kenglik shunga qarab) */
export type EditorVariant = 'product' | 'delivery' | 'page';

/** `onPendingChange` ning ikkinchi argumenti */
export interface EditorPendingInfo {
  /** Muharrir yopildi, kutilayotgan so'rovlar bekor qilindi (natija hujjatga tushmadi) */
  cancelled: boolean;
}

export interface RichEditorProps {
  /** Muharrir hujjati (TipTap JSON) yoki eski HTML; bo'sh — null */
  value?: EditorContent | null;
  /** Hujjat; ko'rinadigan narsa qolmasa — null (API ham shunday saqlaydi) */
  onChange?(value: EditorDoc | null): void;
  onBlur?(): void;
  id?: string;
  /** Maydon nomi (ekran o'quvchi uchun) */
  label: string;
  lang: EditorLang;
  placeholder?: string;
  /** Bo'sh muharrir balandligi (qatorlarda) */
  rows?: number;
  /** Sarlavha («To'liq tavsif») — berilsa, muharrir o'z sarlavha qatori bilan chiziladi */
  title?: ReactNode;
  /** Sarlavha qatorining o'ng tomoni (masalan, tillar) */
  extra?: ReactNode;
  variant?: EditorVariant;
  /** Umumiy bloklar (shablon) — faqat mahsulot tavsifida */
  sharedBlocks?: boolean;
  /** «Boshqa tildan nusxa olish»: shu tildagi matnni qaytaradi */
  copyFrom?: { lang: EditorLang; get(): EditorContent | null | undefined };
  /** Pastki qatordagi saqlash holati */
  status?: EditorSaveStatus;
  /** Berilmasa — antd `Form disabled` / `ConfigProvider componentDisabled` dan */
  disabled?: boolean;
  /**
   * Muharrirda kutilayotgan so'rovlar soni (rasm/video yuklanmoqda, nusxa serverda tozalanmoqda, shablon qo'yilmoqda):
   * natija hali hujjatda yo'q — forma saqlashni kutadi va sahifadan chiqishda so'raydi. Son kamayishidan oldin natija
   * formaga berilgan bo'ladi.
   *
   * Muharrir yopilsa (sahifadan chiqildi) kutilayotgan so'rovlar bekor qilinadi va `0` `{ cancelled: true }` bilan
   * keladi: bu «tugadi» emas — natija hujjatga tushmadi, kutib turgan saqlash ham bajarilmasin.
   */
  onPendingChange?(count: number, info: EditorPendingInfo): void;
  /** Xato (forma tekshiruvi): ramka qizil */
  invalid?: boolean;
  /** Form.Item o'zi qo'yadi: tekshiruv xatosi bo'lsa — `invalid` kabi */
  'aria-invalid'?: boolean | 'true' | 'false';
  /** Form.Item o'zi qo'yadi: xato/izoh matni — matn maydoniga bog'lanadi */
  'aria-describedby'?: string;
  /** Form.Item o'zi qo'yadi (majburiy maydon qoidasi bo'lsa) — matn maydoniga */
  'aria-required'?: boolean | 'true' | 'false';
}
