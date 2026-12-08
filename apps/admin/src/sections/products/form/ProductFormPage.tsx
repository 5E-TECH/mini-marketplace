import { Button, Result, Spin } from 'antd';
import { useCallback, useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { ApiError, errorMessage } from '@/api/client';
import { fetchProductFull, type ProductFull } from '@/api/products';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { LinkButton } from '../controls';
import { productsListPath } from '../list-query';
import { ProductForm } from './ProductForm';

type Load =
  | { id: number; state: 'loading' }
  | { id: number; state: 'ready'; product: ProductFull }
  | { id: number; state: 'error'; error: unknown };

function NotFound() {
  useDocumentTitle('Mahsulot topilmadi');
  return (
    <Result
      status="404"
      title={<h1 className="adm-result-title">Mahsulot topilmadi</h1>}
      subTitle="U oʻchirilgan yoki havola notoʻgʻri."
      extra={
        <LinkButton to={productsListPath()} type="primary">
          Mahsulotlar roʻyxati
        </LinkButton>
      }
    />
  );
}

/** Mavjud mahsulot: yuklanadi, keyin forma (har mahsulot uchun yangidan — `key`) */
function EditProduct({ id }: { id: number }) {
  const [load, setLoad] = useState<Load>({ id, state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setLoad({ id, state: 'loading' });
    setAttempt((value) => value + 1);
  }, [id]);

  useEffect(() => {
    const controller = new AbortController();
    fetchProductFull(id, controller.signal).then(
      (product) => setLoad({ id, state: 'ready', product }),
      (error: unknown) => {
        if (!controller.signal.aborted) setLoad({ id, state: 'error', error });
      },
    );
    return () => controller.abort();
  }, [id, attempt]);

  if (load.id !== id || load.state === 'loading') {
    return (
      <div className="adm-pf-loading" role="status">
        <Spin size="large" />
        <span className="sr-only">Mahsulot yuklanmoqda…</span>
      </div>
    );
  }
  if (load.state === 'error') {
    if (load.error instanceof ApiError && load.error.status === 404) return <NotFound />;
    return (
      <Result
        status="warning"
        title={<h1 className="adm-result-title">Mahsulotni yuklab boʻlmadi</h1>}
        subTitle={errorMessage(load.error)}
        extra={
          <Button type="primary" onClick={retry}>
            Qayta urinish
          </Button>
        }
      />
    );
  }
  return <ProductForm key={load.product.id} product={load.product} />;
}

/**
 * `/products/new` va `/products/:id`. Yangi mahsulot qo'shilgach manzil `/products/:id` ga o'zgaradi, lekin forma
 * o'sha qoladi (bir xil `key`): saqlash paytida yozilgan matn va yuklanayotgan rasmlar yo'qolmaydi. Sahifa yangilansa
 * (bu holat xotirada) — mahsulot serverdan yuklanadi.
 */
export default function ProductFormPage() {
  const { id } = useParams();
  const location = useLocation();
  const [created, setCreated] = useState<{ product: ProductFull; formKey: string } | null>(null);
  const productId = id !== undefined && /^[1-9]\d{0,9}$/.test(id) ? Number(id) : null;
  // Har ochilishda yangi bo'sh forma (oldingi qo'shilgan mahsulot formasi qayta ishlatilmaydi)
  const formKey = `new:${location.key}`;
  // Boshqa sahifaga o'tildi — qo'shilgan mahsulot formasi endi kerak emas (qaytilsa serverdan yuklanadi)
  if (created && (id === undefined ? created.formKey !== formKey : created.product.id !== productId)) setCreated(null);

  if (id === undefined) {
    return <ProductForm key={formKey} product={null} onCreated={(product) => setCreated({ product, formKey })} />;
  }
  if (productId === null) return <NotFound />;
  if (created?.product.id === productId) return <ProductForm key={created.formKey} product={created.product} />;
  return <EditProduct id={productId} />;
}
