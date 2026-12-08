import { Alert, Button, Modal } from 'antd';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { apiEvents } from '@/api/client';
import { loginPath } from '@/auth/redirect';
import { useSession, type SessionLoss } from '@/auth/session';

const TEXT: Record<SessionLoss, { title: string; body: string }> = {
  expired: {
    title: 'Sessiya tugadi',
    body: 'Xavfsizlik uchun sessiya yopildi. Davom etish uchun qaytadan kiring.',
  },
  'signed-out': {
    title: 'Siz tizimdan chiqdingiz',
    body: 'Boshqa oynada tizimdan chiqildi. Davom etish uchun qaytadan kiring.',
  },
};

/**
 * Sessiya ish paytida yo'qolganda (TC6, «Sessiya tugaganda tushunarli xabar»):
 * oyna «Qaytadan kirish» taklif qiladi. Yopilsa — tepada eslatma qoladi (saqlanmagan matnni nusxalab olish uchun),
 * keyingi so'rov 401 bo'lsa oyna yana ochiladi, keyingi o'tishda kirish sahifasi ochiladi (RequireAuth).
 */
export function SessionLost() {
  const { state } = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const lost = state.status === 'authenticated' ? state.lost : null;
  const [dismissed, setDismissed] = useState(false);

  if (!lost && dismissed) setDismissed(false);
  useEffect(() => apiEvents.unauthorized.subscribe(() => setDismissed(false)), []);

  if (!lost) return null;
  const text = TEXT[lost];
  const goToLogin = () => navigate(loginPath(location, lost));

  return (
    <>
      {dismissed ? (
        <Alert
          className="adm-session-alert"
          type="warning"
          showIcon
          title={text.title}
          description={text.body}
          action={
            <Button type="primary" onClick={goToLogin}>
              Qaytadan kirish
            </Button>
          }
        />
      ) : null}
      <Modal
        open={!dismissed}
        title={text.title}
        onCancel={() => setDismissed(true)}
        mask={{ closable: false }}
        footer={[
          <Button key="later" onClick={() => setDismissed(true)}>
            Yopish
          </Button>,
          <Button key="login" type="primary" onClick={goToLogin}>
            Qaytadan kirish
          </Button>,
        ]}
      >
        <p>{text.body}</p>
      </Modal>
    </>
  );
}
