import { Button, Result } from 'antd';
import { useNavigate } from 'react-router';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

/**
 * Rolga yopiq bo'lim (menyu bilan): `RequireRole` va sahifa yuklanishida API 403 bo'lsa (`RouteError`).
 * Sahifadagi amal (saqlash, o'chirish) 403 qaytarsa — xatoni sahifa o'zi ko'rsatadi; sessiya qatlami esa
 * rolni qayta o'qiydi (`apiEvents.forbidden`), rol o'zgargan bo'lsa menyu va ruxsatlar yangilanadi.
 */
export function ForbiddenPage() {
  useDocumentTitle('Ruxsat yoʻq');
  const navigate = useNavigate();
  return (
    <Result
      status="403"
      title={<h1 className="adm-result-title">Ruxsat yoʻq</h1>}
      subTitle="Bu boʻlim faqat Administrator uchun. Kerak boʻlsa, Administratorga murojaat qiling."
      extra={
        <Button type="primary" onClick={() => navigate('/')}>
          Dashboardga qaytish
        </Button>
      }
    />
  );
}
