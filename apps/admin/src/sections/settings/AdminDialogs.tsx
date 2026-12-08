import { App, Form, Input, Modal, Radio, type FormInstance } from 'antd';
import { useId, useState } from 'react';
import {
  AdminErrorCode,
  changeOwnPassword,
  createAdmin,
  setAdminPassword,
  updateAdmin,
  type AdminAccount,
  type AdminPatch,
} from '@/api/admins';
import { ApiError, errorMessage } from '@/api/client';
import type { AdminRole } from '@/api/types';
import { passwordRules, passwordTooLong, PASSWORD_MAX_LENGTH } from '@/auth/password-rules';
import { ROLE_LABEL } from '@/auth/roles';
import { PasswordInput } from '@/components/PasswordInput';
import { PasswordRules } from '@/components/PasswordRules';
import { apiFieldName, useScrollToField } from '@/hooks/useScrollToField';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';

/** Rol nimaga ruxsat beradi (maket: «Hamma boʻlimlar va sozlamalar» / «Mahsulotlar, aksiyalar, buyurtmalar») */
export const ROLE_SCOPE: Record<AdminRole, string> = {
  ADMIN: 'Hamma boʻlimlar va sozlamalar',
  MANAGER: 'Mahsulotlar, aksiyalar, buyurtmalar',
};

const LOGIN_PATTERN = /^[a-z0-9._-]{3,50}$/;
const CHAT_ID_PATTERN = /^-?\d{5,20}$/;

const passwordRule = {
  validator: (_rule: unknown, value: string | undefined) => {
    const password = value ?? '';
    if (!password) return Promise.reject(new Error('Parolni kiriting'));
    if (passwordTooLong(password)) return Promise.reject(new Error(`Koʻpi bilan ${PASSWORD_MAX_LENGTH} belgi`));
    const failed = passwordRules(password).find((rule) => !rule.met);
    return failed ? Promise.reject(new Error(`Parol talabi: ${failed.label.toLowerCase()}`)) : Promise.resolve();
  },
};

const roleOptions = (['MANAGER', 'ADMIN'] as const).map((role) => ({
  value: role,
  label: (
    <span className="adm-st-role-option">
      <strong>{ROLE_LABEL[role]}</strong>
      <span>{ROLE_SCOPE[role]}</span>
    </span>
  ),
}));

function useServerErrors(form: FormInstance) {
  const scrollToField = useScrollToField(form);
  return (error: unknown): boolean => {
    if (!(error instanceof ApiError) || !error.fields.length) return false;
    form.setFields(error.fields.map(({ field, message }) => ({ name: apiFieldName(field), errors: [message] })));
    scrollToField(apiFieldName(error.fields[0]!.field));
    return true;
  };
}

/** Ro'yxat eskirgan: admin boshqa oynada o'chirilgan (404) yoki oxirgi Administrator holati o'zgargan */
const isStale = (error: unknown) =>
  error instanceof ApiError && (error.status === 404 || error.code === AdminErrorCode.LastAdmin);

interface NewAdminValues {
  fullName: string;
  login: string;
  role: AdminRole;
  password: string;
  telegramChatId: string;
}

/** «Admin qo'shish» (TC4): ism, login, rol (standart — Menejer), boshlang'ich parol, Telegram chat ID */
export function AddAdminDialog({ onClose, onCreated }: { onClose(): void; onCreated(admin: AdminAccount): void }) {
  const [form] = Form.useForm<NewAdminValues>();
  const { message } = App.useApp();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const password = (Form.useWatch('password', form) as string | undefined) ?? '';
  const values = Form.useWatch([], form);
  const { allowLeave } = useUnsavedChangesGuard(values !== undefined && form.isFieldsTouched());
  const applyServerErrors = useServerErrors(form);
  const rulesId = useId();

  const submit = async (data: NewAdminValues) => {
    setSaving(true);
    setError(null);
    try {
      const admin = await createAdmin({
        fullName: data.fullName.trim(),
        login: data.login.trim().toLowerCase(),
        role: data.role,
        password: data.password,
        telegramChatId: data.telegramChatId?.trim() || null,
      });
      allowLeave();
      void message.success(`${admin.fullName} qoʻshildi (${ROLE_LABEL[admin.role]}). Login va parolni unga bering.`);
      onCreated(admin);
      onClose();
    } catch (caught) {
      if (!applyServerErrors(caught)) setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      title="Admin qoʻshish"
      okText="Qoʻshish"
      cancelText="Bekor qilish"
      confirmLoading={saving}
      onOk={() => form.submit()}
      onCancel={onClose}
      className="adm-st-dialog"
    >
      <Form<NewAdminValues>
        form={form}
        layout="vertical"
        requiredMark={false}
        initialValues={{ role: 'MANAGER', fullName: '', login: '', password: '', telegramChatId: '' }}
        onFinish={(data) => void submit(data)}
      >
        <Form.Item
          name="fullName"
          label="Ism"
          rules={[
            { required: true, whitespace: true, message: 'Ismni kiriting' },
            { min: 2, message: 'Ism kamida 2 belgi' },
            { max: 100, message: 'Ism juda uzun' },
          ]}
        >
          <Input autoComplete="off" placeholder="Dilnoza Rahimova" />
        </Form.Item>
        <Form.Item
          name="login"
          label="Login"
          normalize={(value: string) => value.toLowerCase()}
          rules={[
            { required: true, message: 'Loginni kiriting' },
            {
              pattern: LOGIN_PATTERN,
              message: '3–50 belgi: lotin harflari, raqamlar, nuqta, tire yoki pastki chiziq',
            },
          ]}
        >
          <Input autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="dilnoza" />
        </Form.Item>
        <Form.Item name="role" label="Rol">
          <Radio.Group className="adm-st-roles" options={roleOptions} />
        </Form.Item>
        <Form.Item
          name="password"
          label="Parol"
          rules={[passwordRule]}
          extra={<PasswordRules id={rulesId} rules={passwordRules(password)} />}
        >
          <PasswordInput autoComplete="new-password" describedBy={rulesId} />
        </Form.Item>
        <Form.Item
          name="telegramChatId"
          label="Telegram chat ID (ixtiyoriy)"
          rules={[{ pattern: CHAT_ID_PATTERN, message: 'Telegram chat ID raqamlardan iborat (masalan: 123456789)' }]}
          extra="Parolni unutsa, tiklash kodi shu chatga keladi"
        >
          <Input inputMode="numeric" autoComplete="off" placeholder="123456789" />
        </Form.Item>
        {error ? (
          <p className="adm-st-form-error" role="alert">
            {error}
          </p>
        ) : null}
      </Form>
    </Modal>
  );
}

interface EditAdminValues {
  fullName: string;
  role: AdminRole;
  telegramChatId: string;
}

interface EditAdminDialogProps {
  admin: AdminAccount;
  /** Rolni o'zgartirib bo'lmaydi: o'zi yoki oxirgi Administrator — sababi */
  roleLocked: string | null;
  onClose(): void;
  onSaved(admin: AdminAccount): void;
  /** Ro'yxatni qayta yuklash kerak (404 / LAST_ADMIN) */
  onStale(): void;
}

/** Ism, rol va Telegram chat ID ni tahrirlash */
export function EditAdminDialog({ admin, roleLocked, onClose, onSaved, onStale }: EditAdminDialogProps) {
  const [form] = Form.useForm<EditAdminValues>();
  const { message } = App.useApp();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const values = Form.useWatch([], form);
  const { allowLeave } = useUnsavedChangesGuard(values !== undefined && form.isFieldsTouched());
  const applyServerErrors = useServerErrors(form);

  const submit = async (data: EditAdminValues) => {
    const patch: AdminPatch = {};
    if (data.fullName.trim() !== admin.fullName) patch.fullName = data.fullName.trim();
    if (data.role !== admin.role) patch.role = data.role;
    const chat = data.telegramChatId.trim() || null;
    if (chat !== admin.telegramChatId) patch.telegramChatId = chat;
    if (!Object.keys(patch).length) {
      onClose();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await updateAdmin(admin.id, patch);
      allowLeave();
      void message.success('Saqlandi');
      onSaved(saved);
      onClose();
    } catch (caught) {
      if (isStale(caught)) onStale();
      if (caught instanceof ApiError && caught.status === 404) {
        void message.error(caught.message);
        allowLeave();
        onClose();
        return;
      }
      if (!applyServerErrors(caught)) setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      title={`${admin.fullName} (${admin.login})`}
      okText="Saqlash"
      cancelText="Bekor qilish"
      confirmLoading={saving}
      onOk={() => form.submit()}
      onCancel={onClose}
      className="adm-st-dialog"
    >
      <Form<EditAdminValues>
        form={form}
        layout="vertical"
        requiredMark={false}
        initialValues={{ fullName: admin.fullName, role: admin.role, telegramChatId: admin.telegramChatId ?? '' }}
        onFinish={(data) => void submit(data)}
      >
        <Form.Item
          name="fullName"
          label="Ism"
          rules={[
            { required: true, whitespace: true, message: 'Ismni kiriting' },
            { min: 2, message: 'Ism kamida 2 belgi' },
            { max: 100, message: 'Ism juda uzun' },
          ]}
        >
          <Input autoComplete="off" />
        </Form.Item>
        <Form.Item name="role" label="Rol" extra={roleLocked ?? undefined}>
          <Radio.Group className="adm-st-roles" options={roleOptions} disabled={roleLocked !== null} />
        </Form.Item>
        <Form.Item
          name="telegramChatId"
          label="Telegram chat ID"
          rules={[{ pattern: CHAT_ID_PATTERN, message: 'Telegram chat ID raqamlardan iborat (masalan: 123456789)' }]}
          extra="Parolni tiklash kodi shu chatga keladi. Boʻsh — Telegram ulanmagan"
        >
          <Input inputMode="numeric" autoComplete="off" />
        </Form.Item>
        {error ? (
          <p className="adm-st-form-error" role="alert">
            {error}
          </p>
        ) : null}
      </Form>
    </Modal>
  );
}

/** Yangi parol berish (Telegram ulanmagan admin parolini unutganda). Uning ochiq sessiyalari yopiladi */
export function PasswordDialog({ admin, onClose, onStale }: { admin: AdminAccount; onClose(): void; onStale(): void }) {
  const [form] = Form.useForm<{ password: string }>();
  const { message } = App.useApp();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const password = (Form.useWatch('password', form) as string | undefined) ?? '';
  const { allowLeave } = useUnsavedChangesGuard(password !== '');
  const applyServerErrors = useServerErrors(form);
  const rulesId = useId();

  const submit = async ({ password: value }: { password: string }) => {
    setSaving(true);
    setError(null);
    try {
      const { closedSessions } = await setAdminPassword(admin.id, value);
      allowLeave();
      void message.success(
        closedSessions
          ? `Yangi parol saqlandi. ${admin.fullName} ning ${closedSessions} ta ochiq sessiyasi yopildi`
          : 'Yangi parol saqlandi',
      );
      onClose();
    } catch (caught) {
      if (isStale(caught)) onStale();
      if (caught instanceof ApiError && caught.status === 404) {
        void message.error(caught.message);
        allowLeave();
        onClose();
        return;
      }
      if (!applyServerErrors(caught)) setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      title={`Yangi parol: ${admin.fullName} (${admin.login})`}
      okText="Parolni saqlash"
      cancelText="Bekor qilish"
      confirmLoading={saving}
      onOk={() => form.submit()}
      onCancel={onClose}
      className="adm-st-dialog"
    >
      <p className="adm-st-help">Saqlangach u hamma qurilmalardan chiqariladi va yangi parol bilan kiradi.</p>
      <Form form={form} layout="vertical" requiredMark={false} onFinish={(data) => void submit(data)}>
        <Form.Item
          name="password"
          label="Yangi parol"
          rules={[passwordRule]}
          extra={<PasswordRules id={rulesId} rules={passwordRules(password)} />}
        >
          <PasswordInput autoComplete="new-password" describedBy={rulesId} />
        </Form.Item>
        {error ? (
          <p className="adm-st-form-error" role="alert">
            {error}
          </p>
        ) : null}
      </Form>
    </Modal>
  );
}

interface OwnPasswordValues {
  currentPassword: string;
  newPassword: string;
}

/**
 * O'z parolini almashtirish: joriy parol so'raladi (`POST /admin/auth/change-password`). Ochiq qolgan seansdan
 * boshqa birov parolni almashtirib, egasini chiqarib yubora olmasin. Boshqa qurilmalardagi kirishlar yopiladi.
 */
export function OwnPasswordDialog({ onClose }: { onClose(): void }) {
  const [form] = Form.useForm<OwnPasswordValues>();
  const { message } = App.useApp();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const values = Form.useWatch([], form) as Partial<OwnPasswordValues> | undefined;
  const newPassword = values?.newPassword ?? '';
  const { allowLeave } = useUnsavedChangesGuard(Boolean(values?.currentPassword || values?.newPassword));
  const applyServerErrors = useServerErrors(form);
  const rulesId = useId();

  const submit = async (data: OwnPasswordValues) => {
    setSaving(true);
    setError(null);
    try {
      const { closedSessions } = await changeOwnPassword(data.currentPassword, data.newPassword);
      allowLeave();
      void message.success(
        closedSessions
          ? `Parol almashtirildi. Boshqa qurilmalardagi ${closedSessions} ta kirish yopildi`
          : 'Parol almashtirildi',
      );
      onClose();
    } catch (caught) {
      if (!applyServerErrors(caught)) setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      title="Parolni almashtirish"
      okText="Parolni saqlash"
      cancelText="Bekor qilish"
      confirmLoading={saving}
      onOk={() => form.submit()}
      onCancel={onClose}
      className="adm-st-dialog"
    >
      <p className="adm-st-help">Saqlangach boshqa qurilmalardagi kirishlar yopiladi, bu qurilmada qolasiz.</p>
      <Form form={form} layout="vertical" requiredMark={false} onFinish={(data) => void submit(data)}>
        <Form.Item
          name="currentPassword"
          label="Joriy parol"
          rules={[{ required: true, message: 'Joriy parolni kiriting' }]}
        >
          <PasswordInput autoComplete="current-password" />
        </Form.Item>
        <Form.Item
          name="newPassword"
          label="Yangi parol"
          rules={[passwordRule]}
          extra={<PasswordRules id={rulesId} rules={passwordRules(newPassword)} />}
        >
          <PasswordInput autoComplete="new-password" describedBy={rulesId} />
        </Form.Item>
        {error ? (
          <p className="adm-st-form-error" role="alert">
            {error}
          </p>
        ) : null}
      </Form>
    </Modal>
  );
}
