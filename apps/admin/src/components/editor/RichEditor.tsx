import { lazy, Suspense } from 'react';
import type { RichEditorProps } from './types';
import './editor-shell.css';

/*
 * Kengaytirilgan muharrir — yengil o'ram. TipTap va muharrir kodi alohida bo'lakda: forma ochilganda yuklanadi,
 * asosiy bo'lakka (kirish, ro'yxatlar) tushmaydi.
 */

const RichEditorImpl = lazy(() => import('./RichEditorImpl').then((module) => ({ default: module.RichEditorImpl })));

/** Muharrir yuklanguncha: o'sha o'lchamdagi joy (sahifa sakramaydi) */
export function RichEditorSkeleton({ rows = 8, label }: { rows?: number; label: string }) {
  return (
    <div className="adm-re-skeleton" aria-busy="true" aria-label={`${label}: muharrir yuklanmoqda`}>
      <div className="adm-re-skeleton__bar" />
      <div className="adm-re-skeleton__body" style={{ minHeight: Math.max(3, rows) * 24 + 40 }}>
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}

/**
 * Boshqariladigan muharrir: `value` — hujjat (docs/editor.md) yoki eski HTML, `onChange` — toza hujjat yoki null.
 * Forma maydoniga to'g'ridan-to'g'ri qo'yiladi (`<Form.Item name="descriptionUz"><RichEditor … /></Form.Item>`).
 */
export function RichEditor(props: RichEditorProps) {
  return (
    <Suspense fallback={<RichEditorSkeleton rows={props.rows} label={props.label} />}>
      <RichEditorImpl {...props} />
    </Suspense>
  );
}
