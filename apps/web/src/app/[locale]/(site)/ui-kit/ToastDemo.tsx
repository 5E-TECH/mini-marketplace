'use client';

import { showToast } from '@/components/feedback/toast';
import { Button } from '@/components/ui/Button';
import { localePath } from '@/i18n/config';
import { useLocale, useT } from '@/i18n/provider';

/**
 * Umumiy navbatni jonli ko'rish (FE-13): 5 ta har xil bildirishnoma ketma-ket — ekranda ≤ 3 ta, ustma-ust
 * tushmaydi, muvaffaqiyatlilari 4 soniyada yopiladi, xato — «Yopish» bosilguncha.
 */
export function ToastDemo({ productName }: { productName?: string }) {
  const t = useT();
  const locale = useLocale();
  const fire = () => {
    const cart = { label: t('toast.goToCart'), href: localePath(locale, '/cart') };
    showToast({ title: t('toast.addedToCart'), description: productName, action: cart });
    showToast({ kind: 'info', icon: 'copy', title: t('toast.linkCopied') });
    showToast({ kind: 'error', icon: 'alert', title: t('product.cartFull'), action: cart });
    showToast({ title: t('toast.addedToCart'), description: productName, action: cart });
    showToast({ kind: 'info', icon: 'copy', title: t('toast.linkCopied') });
  };
  return (
    <Button variant="outline" size="md" onClick={fire} className="self-start">
      {t('feedback.toastDemo')}
    </Button>
  );
}
