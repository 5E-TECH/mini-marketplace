import type { ReactNode } from 'react';

/** Tanlangan blok (rasm, video, tugma…) ustidagi kichik asboblar paneli */
export function NodeToolbar({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      className="adm-re-nodebar"
      role="toolbar"
      aria-label={label}
      tabIndex={-1}
      contentEditable={false}
      // Tugma bosilganda muharrir tanlovi (blok) yo'qolmasin
      onMouseDown={(event) => event.preventDefault()}
    >
      {children}
    </div>
  );
}

export function NodeButton({
  label,
  onClick,
  pressed,
  danger,
  children,
  text,
}: {
  label: string;
  onClick(): void;
  pressed?: boolean;
  danger?: boolean;
  children?: ReactNode;
  /** Ikonka o'rniga yoki yonida yozuv */
  text?: string;
}) {
  return (
    <button
      type="button"
      className={`adm-re-nodebar__btn${pressed ? ' is-on' : ''}${danger ? ' is-danger' : ''}${text ? ' has-text' : ''}`}
      aria-label={text ? undefined : label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
    >
      {children}
      {text}
    </button>
  );
}

export const NodeSep = () => <span className="adm-re-nodebar__sep" aria-hidden="true" />;
