import { Button, Result, Spin } from 'antd';
import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { ApiError, errorMessage, isAbortError } from '@/api/client';
import { fetchPage, type Page } from '@/api/pages';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { PageForm } from './PageForm';
import { LinkButton } from './parts';

type Load =
  | { id: number; state: 'loading' }
  | { id: number; state: 'ready'; page: Page }
  | { id: number; state: 'error'; error: unknown };

function NotFound() {
  useDocumentTitle('Sahifa topilmadi');
  return (
    <Result
      status="404"
      title={<h1 className="adm-result-title">Sahifa topilmadi</h1>}
      subTitle="U oʻchirilgan yoki havola notoʻgʻri."
      extra={
        <LinkButton to="/pages" type="primary">
          Sahifalar roʻyxati
        </LinkButton>
      }
    />
  );
}

/** Mavjud sahifa: yuklanadi, keyin forma (har sahifa uchun yangidan — `key`) */
function EditPage({ id }: { id: number }) {
  const [load, setLoad] = useState<Load>({ id, state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setLoad({ id, state: 'loading' });
    setAttempt((value) => value + 1);
  }, [id]);

  useEffect(() => {
    const controller = new AbortController();
    fetchPage(id, controller.signal).then(
      (page) => setLoad({ id, state: 'ready', page }),
      (error: unknown) => {
        if (!controller.signal.aborted && !isAbortError(error)) setLoad({ id, state: 'error', error });
      },
    );
    return () => controller.abort();
  }, [id, attempt]);

  if (load.id !== id || load.state === 'loading') {
    return (
      <div className="adm-pg-loading" role="status">
        <Spin size="large" />
        <span className="sr-only">Sahifa yuklanmoqda…</span>
      </div>
    );
  }
  if (load.state === 'error') {
    if (load.error instanceof ApiError && load.error.status === 404) return <NotFound />;
    return (
      <Result
        status="warning"
        title={<h1 className="adm-result-title">Sahifani yuklab boʻlmadi</h1>}
        subTitle={errorMessage(load.error)}
        extra={
          <Button type="primary" onClick={retry}>
            Qayta urinish
          </Button>
        }
      />
    );
  }
  return <PageForm key={load.page.id} page={load.page} />;
}

/**
 * `/pages/new` va `/pages/:id`. Yangi sahifa yaratilgach manzil `/pages/:id` ga o'zgaradi, lekin forma o'sha qoladi
 * (bir xil `key`): saqlash paytida yozilgan matn yo'qolmaydi. Sahifa yangilansa — serverdan yuklanadi.
 */
export default function PageEditorPage() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [created, setCreated] = useState<{ page: Page; formKey: string } | null>(null);
  const pageId = id !== undefined && /^[1-9]\d{0,9}$/.test(id) ? Number(id) : null;
  // Har ochilishda yangi bo'sh forma
  const formKey = `new:${location.key}`;
  // Boshqa sahifaga o'tildi — yaratilgan forma endi kerak emas (qaytilsa serverdan yuklanadi)
  if (created && (id === undefined ? created.formKey !== formKey : created.page.id !== pageId)) setCreated(null);

  if (id === undefined) {
    return (
      <PageForm
        key={formKey}
        page={null}
        onCreated={(page) => {
          setCreated({ page, formKey });
          navigate(`/pages/${page.id}`, { replace: true });
        }}
      />
    );
  }
  if (pageId === null) return <NotFound />;
  if (created?.page.id === pageId) return <PageForm key={created.formKey} page={created.page} />;
  return <EditPage id={pageId} />;
}
