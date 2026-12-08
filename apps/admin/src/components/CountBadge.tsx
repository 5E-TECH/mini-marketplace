interface CountBadgeProps {
  count: number | null | undefined;
  /** Ekran o'quvchi uchun: «3 ta yangi buyurtma» */
  label: (count: number) => string;
  className?: string;
}

/** Qizil son (menyudagi yangi buyurtmalar). 0 yoki noma'lum bo'lsa ko'rinmaydi, 99 dan ko'pi — «99+». */
export function CountBadge({ count, label, className }: CountBadgeProps) {
  if (!count || count <= 0) return null;
  return (
    <span className={className ? `adm-count ${className}` : 'adm-count'}>
      <span aria-hidden="true">{count > 99 ? '99+' : count}</span>
      <span className="sr-only">{`, ${label(count)}`}</span>
    </span>
  );
}
