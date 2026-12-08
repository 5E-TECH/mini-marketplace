import { Button, Result } from 'antd';
import { useNavigate } from 'react-router';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

/** Mavjud bo'lmagan manzil — menyu bilan (qobiq ichida). */
export function NotFoundPage() {
  useDocumentTitle('Sahifa topilmadi');
  const navigate = useNavigate();
  return (
    <Result
      status="404"
      title={<h1 className="adm-result-title">Sahifa topilmadi</h1>}
      subTitle="Bunday manzil yoʻq yoki u oʻzgargan. Menyudan kerakli boʻlimni tanlang."
      extra={
        <Button type="primary" onClick={() => navigate('/')}>
          Dashboardga qaytish
        </Button>
      }
    />
  );
}
