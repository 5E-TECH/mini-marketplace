import { Tooltip } from 'antd';
import { ROLE_HINT } from '@/auth/roles';
import { useAdmin } from '@/auth/session';
import { LogoutIcon } from '@/components/icons';
import { useLogout } from './useLogout';

export function initialOf(name: string): string {
  return (name.trim()[0] ?? '?').toLocaleUpperCase('uz');
}

/** Yon menyu pastidagi kirgan admin va «Chiqish» */
export function UserCard() {
  const admin = useAdmin();
  const { logout, pending } = useLogout();
  const name = admin.fullName || admin.login;
  return (
    <div className="adm-user">
      <span className="adm-avatar" aria-hidden="true">
        {initialOf(name)}
      </span>
      <div className="adm-user__text">
        <div className="adm-user__name" title={name}>
          {name}
        </div>
        <div className="adm-user__hint">{ROLE_HINT[admin.role]}</div>
      </div>
      <Tooltip title="Chiqish" placement="right">
        <button
          type="button"
          className="adm-user__logout"
          aria-label="Chiqish"
          onClick={() => void logout()}
          disabled={pending}
        >
          <LogoutIcon size={18} />
        </button>
      </Tooltip>
    </div>
  );
}
