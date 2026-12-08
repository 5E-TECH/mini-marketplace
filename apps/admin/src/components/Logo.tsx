/** «nafis. admin» belgisi (maket: AdminSidebar) */
export function Logo({ tone = 'light', size = 'md' }: { tone?: 'light' | 'dark'; size?: 'md' | 'lg' }) {
  return (
    <span className={`adm-logo adm-logo--${tone} adm-logo--${size}`}>
      <span className="adm-logo__word">
        nafis<span className="adm-logo__dot">.</span>
      </span>
      <span className="adm-logo__tag">admin</span>
    </span>
  );
}
