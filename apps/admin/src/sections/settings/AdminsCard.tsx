import { Alert, App, Button, Dropdown, Skeleton, type MenuProps } from 'antd';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { AdminErrorCode, deleteAdmin, fetchAdmins, updateAdmin, type AdminAccount } from '@/api/admins';
import { ApiError, errorMessage, isAbortError } from '@/api/client';
import { SECTIONS } from '@/app/sections';
import { useAdmin, useSession } from '@/auth/session';
import { ROLE_LABEL } from '@/auth/roles';
import { AddAdminDialog, EditAdminDialog, OwnPasswordDialog, PasswordDialog, ROLE_SCOPE } from './AdminDialogs';
import { logTime } from './format';
import { HistoryIcon, MoreIcon, PlusIcon, SettingsCard } from './parts';

const LAST_ADMIN = 'Oxirgi Administrator — avval boshqa Administrator qoʻshing';

type Dialog =
  | { kind: 'add' }
  | { kind: 'edit'; admin: AdminAccount }
  | { kind: 'password'; admin: AdminAccount }
  | { kind: 'own-password'; admin: AdminAccount }
  | null;

/** Faol Administratorlardan yagonasimi (uni bloklab, o'chirib yoki rolini tushirib bo'lmaydi) */
export function isLastAdmin(admin: AdminAccount, admins: AdminAccount[]): boolean {
  if (admin.role !== 'ADMIN' || !admin.isActive) return false;
  return admins.filter((item) => item.role === 'ADMIN' && item.isActive).length <= 1;
}

/** Sozlamalar › Adminlar (TC4): ro'yxat, qo'shish, tahrirlash, yangi parol, bloklash, o'chirish */
export function AdminsCard() {
  const me = useAdmin();
  const { revalidate } = useSession();
  const logLinkId = useId();
  const { modal, message } = App.useApp();
  const [admins, setAdmins] = useState<AdminAccount[] | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  /** Oyna yopilgach fokus uni ochgan tugmaga qaytadi (oyna o'chiriladi — antd o'zi qaytarmaydi) */
  const closeDialog = () => {
    const opened = dialog;
    setDialog(null);
    window.setTimeout(() => {
      const row =
        opened && opened.kind !== 'add'
          ? listRef.current?.querySelector<HTMLElement>(`[data-admin-actions="${opened.admin.id}"]`)
          : null;
      (row ?? addRef.current)?.focus();
    }, 0);
  };

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const list = await fetchAdmins(signal);
      setAdmins(list);
      setLoadError(null);
    } catch (error) {
      if (!isAbortError(error)) setLoadError(error);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchAdmins(controller.signal).then(setAdmins, (error: unknown) => {
      if (!isAbortError(error)) setLoadError(error);
    });
    return () => controller.abort();
  }, []);

  const replace = (admin: AdminAccount) =>
    setAdmins((list) => list?.map((item) => (item.id === admin.id ? admin : item)) ?? list);

  const failed = async (error: unknown) => {
    void message.error(errorMessage(error));
    // Oxirgi Administrator yoki boshqa admin o'zgartirgan holat — ro'yxat yangilanadi
    if (error instanceof ApiError && (error.code === AdminErrorCode.LastAdmin || error.status === 404)) await load();
  };

  const setActive = async (admin: AdminAccount, isActive: boolean) => {
    setBusyId(admin.id);
    try {
      const saved = await updateAdmin(admin.id, { isActive });
      replace(saved);
      void message.success(
        isActive ? `${admin.fullName} blokdan chiqarildi` : `${admin.fullName} bloklandi — u endi kira olmaydi`,
      );
    } catch (error) {
      await failed(error);
    } finally {
      setBusyId(null);
    }
  };

  const confirmBlock = (admin: AdminAccount) =>
    modal.confirm({
      title: `${admin.fullName} (${admin.login}) bloklansinmi?`,
      content: 'U darhol tizimdan chiqariladi va kira olmaydi. Keyin blokdan chiqarish mumkin.',
      okText: 'Bloklash',
      okButtonProps: { danger: true },
      cancelText: 'Bekor qilish',
      // Xavfli amal: Enter tasodifan bloklab qo'ymasin
      focusable: { autoFocusButton: 'cancel' },
      onOk: () => setActive(admin, false),
    });

  const confirmDelete = (admin: AdminAccount) =>
    modal.confirm({
      title: `${admin.fullName} (${admin.login}) oʻchirilsinmi?`,
      content: 'U tizimdan chiqariladi va kira olmaydi. Jurnaldagi yozuvlari saqlanadi. Bu amalni qaytarib boʻlmaydi.',
      okText: 'Oʻchirish',
      okButtonProps: { danger: true },
      cancelText: 'Bekor qilish',
      focusable: { autoFocusButton: 'cancel' },
      onOk: async () => {
        setBusyId(admin.id);
        try {
          await deleteAdmin(admin.id);
          setAdmins((list) => list?.filter((item) => item.id !== admin.id) ?? list);
          void message.success(`${admin.fullName} oʻchirildi`);
        } catch (error) {
          await failed(error);
        } finally {
          setBusyId(null);
        }
      },
    });

  const menu = (admin: AdminAccount, list: AdminAccount[]): MenuProps => {
    const self = admin.id === me.id;
    const last = isLastAdmin(admin, list);
    const blockReason = self ? 'Oʻzingizni bloklay olmaysiz' : last ? LAST_ADMIN : null;
    const deleteReason = self ? 'Oʻzingizni oʻchira olmaysiz' : last ? LAST_ADMIN : null;
    return {
      items: [
        { key: 'edit', label: 'Tahrirlash' },
        // O'ziga — joriy parol bilan almashtirish (yangi parol berish joriy parolni so'ramaydi)
        self
          ? { key: 'own-password', label: 'Parolni almashtirish' }
          : { key: 'password', label: 'Yangi parol berish' },
        admin.isActive
          ? {
              key: 'block',
              label: blockReason ? `Bloklash — ${blockReason.toLowerCase()}` : 'Bloklash',
              disabled: blockReason !== null,
            }
          : { key: 'unblock', label: 'Blokdan chiqarish' },
        { type: 'divider' },
        {
          key: 'delete',
          label: deleteReason ? `Oʻchirish — ${deleteReason.toLowerCase()}` : 'Oʻchirish',
          danger: deleteReason === null,
          disabled: deleteReason !== null,
        },
      ],
      onClick: ({ key }) => {
        if (key === 'edit') setDialog({ kind: 'edit', admin });
        else if (key === 'password') setDialog({ kind: 'password', admin });
        else if (key === 'own-password') setDialog({ kind: 'own-password', admin });
        else if (key === 'block') confirmBlock(admin);
        else if (key === 'unblock') void setActive(admin, true);
        else if (key === 'delete') confirmDelete(admin);
      },
    };
  };

  const roleLocked = (admin: AdminAccount, list: AdminAccount[]) =>
    admin.id === me.id ? 'Oʻz rolingizni oʻzgartira olmaysiz' : isLastAdmin(admin, list) ? LAST_ADMIN : null;

  return (
    <SettingsCard
      title="Adminlar"
      aside={
        <Button ref={addRef} className="adm-st-soft-btn" icon={<PlusIcon />} onClick={() => setDialog({ kind: 'add' })}>
          Admin qoʻshish
        </Button>
      }
    >
      {admins === null && !loadError ? <Skeleton active title={false} paragraph={{ rows: 3 }} /> : null}
      {loadError && admins === null ? (
        <Alert
          type="error"
          showIcon
          title="Adminlar roʻyxati yuklanmadi"
          description={errorMessage(loadError)}
          action={
            <Button size="small" onClick={() => void load()}>
              Qayta yuklash
            </Button>
          }
        />
      ) : null}
      {admins ? (
        <ul ref={listRef} className="adm-st-admins" aria-label="Adminlar roʻyxati">
          {admins.map((admin) => (
            <li key={admin.id} className={`adm-st-admin${admin.isActive ? '' : ' adm-st-admin--blocked'}`}>
              <span className={`adm-st-avatar adm-st-avatar--${admin.role.toLowerCase()}`} aria-hidden="true">
                {(admin.fullName.trim()[0] ?? '?').toUpperCase()}
              </span>
              <div className="adm-st-admin__text">
                <div className="adm-st-admin__name">
                  {admin.fullName} <span className="adm-st-muted">({admin.login})</span>
                  {admin.id === me.id ? <span className="adm-st-you">siz</span> : null}
                </div>
                <div className="adm-st-admin__sub">
                  {ROLE_SCOPE[admin.role]}
                  {admin.lastLoginAt ? ` · Oxirgi kirish: ${logTime(admin.lastLoginAt)}` : ' · Hali kirmagan'}
                </div>
              </div>
              <div className="adm-st-admin__badges">
                {admin.isActive ? null : <span className="adm-st-badge adm-st-badge--danger">Bloklangan</span>}
                <span className={`adm-st-role adm-st-role--${admin.role.toLowerCase()}`}>{ROLE_LABEL[admin.role]}</span>
              </div>
              <Dropdown menu={menu(admin, admins)} trigger={['click']} placement="bottomRight">
                <Button
                  type="text"
                  className="adm-st-admin__more"
                  icon={<MoreIcon />}
                  loading={busyId === admin.id}
                  aria-label={`Amallar: ${admin.fullName}`}
                  data-admin-actions={admin.id}
                />
              </Dropdown>
            </li>
          ))}
        </ul>
      ) : null}
      <Link
        to={SECTIONS.auditLog.path}
        className="adm-st-loglink"
        aria-labelledby={`${logLinkId}-t`}
        aria-describedby={`${logLinkId}-h`}
      >
        <HistoryIcon />
        <span className="adm-st-loglink__title" id={`${logLinkId}-t`}>
          Harakatlar jurnali
        </span>
        <span className="adm-st-loglink__hint" id={`${logLinkId}-h`}>
          kim nimani oʻzgartirdi
        </span>
      </Link>

      {dialog?.kind === 'add' ? (
        <AddAdminDialog
          onClose={closeDialog}
          onCreated={(admin) => setAdmins((list) => (list ? [...list, admin] : [admin]))}
        />
      ) : null}
      {dialog?.kind === 'edit' ? (
        <EditAdminDialog
          admin={dialog.admin}
          roleLocked={roleLocked(dialog.admin, admins ?? [])}
          onClose={closeDialog}
          onSaved={(saved) => {
            replace(saved);
            // O'z ismi o'zgardi — menyudagi ism va belgi darhol yangilansin
            if (saved.id === me.id) void revalidate({ force: true });
          }}
          onStale={() => void load()}
        />
      ) : null}
      {dialog?.kind === 'password' ? (
        <PasswordDialog admin={dialog.admin} onClose={closeDialog} onStale={() => void load()} />
      ) : null}
      {dialog?.kind === 'own-password' ? <OwnPasswordDialog onClose={closeDialog} /> : null}
    </SettingsCard>
  );
}
