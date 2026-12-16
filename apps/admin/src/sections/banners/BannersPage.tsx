import { PlusOutlined } from '@ant-design/icons';
import { Alert, App, Button, Skeleton } from 'antd';
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { fetchBanners, reorderBanners, type Banner } from '@/api/banners';
import { ApiError, errorMessage, isAbortError } from '@/api/client';
import { PageHeader } from '@/components/PageHeader';
import { useIsMobile } from '@/hooks/useMediaQuery';
import { AnnouncementCard } from './AnnouncementCard';
import { BannerList } from './BannerList';
import { HomeBlocksCard } from './HomeBlocksCard';
import { deadCategoryTarget } from './link';
import { BANNERS_PATH, editorKey, NEW_BANNER_PATH, parseEditor } from './paths';
import { bannerStateOf } from './time';
import './banners.css';

/** Panel (sana tanlagich, manzil ro'yxatlari) — alohida bo'lak: ro'yxat tezroq ochiladi */
const BannerEditor = lazy(async () => ({ default: (await import('./BannerEditor')).BannerEditor }));

const editorFallback = (
  <section className="adm-bnr-editor" aria-busy="true" aria-label="Panel yuklanmoqda">
    <Skeleton active />
  </section>
);

const byOrder = (banners: Banner[], ids: number[]) =>
  ids.map((id) => banners.find((banner) => banner.id === id)).filter((banner): banner is Banner => Boolean(banner));

/**
 * Bannerlar va bosh sahifa (maket: AdminBanners). Desktopda chapda e'lon satri, slayder va bloklar, o'ngda tanlangan
 * bannerning paneli; telefonda panel alohida ko'rinish bo'lib ochiladi. Panel manzilda (`?id=`, `?new=1`,
 * `?promotion=`), shuning uchun «orqaga» tugmasi va havola bilan ham ishlaydi.
 */
export default function BannersPage() {
  const { message } = App.useApp();
  const mobile = useIsMobile();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const target = parseEditor(params);
  const key = editorKey(location.search);
  const [banners, setBanners] = useState<Banner[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [orderStatus, setOrderStatus] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const confirmedOrder = useRef<number[]>([]);
  const pendingOrder = useRef<number[] | null>(null);
  const savingOrder = useRef(false);
  // Oxirgi ochilgan panel: banner ID si yoki yangi banner — yopilganda fokus shu joyga qaytadi
  const lastEdited = useRef<number | 'new' | null>(null);
  // Bosh sahifada slayder bloki yashirin — bannerlar saytda chiqmaydi (HomeBlocksCard saqlangan holatidan)
  const [sliderHidden, setSliderHidden] = useState(false);

  const load = useCallback((signal?: AbortSignal) => {
    return fetchBanners(signal)
      .then(({ items }) => {
        confirmedOrder.current = items.map((banner) => banner.id);
        setBanners(items);
      })
      .catch((error: unknown) => {
        if (!isAbortError(error)) setLoadError(errorMessage(error));
      });
  }, []);

  const retry = () => {
    setLoadError(null);
    void load();
  };

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  // Holatlar (Rejalashtirilgan → Faol → Tugagan) sahifa ochiq turganda ham yangilansin
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Panel yopilganda fokus o'sha bannerning «Tahrirlash» tugmasiga (yoki «Banner qoʻshish» ga) qaytadi
  useLayoutEffect(() => {
    if (target) {
      lastEdited.current = target.mode === 'edit' ? target.id : 'new';
      return;
    }
    if (lastEdited.current === null) return;
    const id = lastEdited.current;
    lastEdited.current = null;
    // O'chirilgan yoki yangi banner — «Banner qoʻshish» ga
    const link = id === 'new' ? null : document.querySelector<HTMLElement>(`[data-edit-id="${id}"]`);
    (link ?? document.querySelector<HTMLElement>('.adm-bnr-add'))?.focus();
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Tartib darhol saqlanadi; ketma-ket o'zgarishlar navbat bilan, oxirgisi yuboriladi */
  const flushOrder = useCallback(
    async function flush(): Promise<void> {
      if (savingOrder.current || !pendingOrder.current) return;
      const ids = pendingOrder.current;
      pendingOrder.current = null;
      savingOrder.current = true;
      setOrderStatus('Tartib saqlanmoqda…');
      try {
        const { items } = await reorderBanners(ids);
        confirmedOrder.current = items.map((banner) => banner.id);
        if (!pendingOrder.current) {
          setBanners(items);
          setOrderStatus('Tartib saqlandi');
        }
      } catch (error) {
        pendingOrder.current = null;
        setBanners((list) => (list ? byOrder(list, confirmedOrder.current) : list));
        setOrderStatus('');
        // Boshqa oynada banner qo'shilgan yoki o'chirilgan (API: hamma ID kerak) — ro'yxat yangilanadi
        const changedElsewhere = error instanceof ApiError && error.status === 400;
        message.error(
          changedElsewhere
            ? 'Tartib saqlanmadi: roʻyxat boshqa oynada oʻzgargan. Yangilandi — tartibni qayta oʻzgartiring'
            : `Tartib saqlanmadi: ${errorMessage(error)}`,
        );
        if (changedElsewhere) void load();
      } finally {
        savingOrder.current = false;
        if (pendingOrder.current) void flush();
      }
    },
    [load, message],
  );

  const reorder = (ids: number[]) => {
    setBanners((list) => (list ? byOrder(list, ids) : list));
    pendingOrder.current = ids;
    void flushOrder();
  };

  const onSaved = (saved: Banner, created: boolean) => {
    // Ref updater'dan tashqarida: StrictMode updater'ni ikki marta chaqiradi
    if (created && !confirmedOrder.current.includes(saved.id)) {
      confirmedOrder.current = [...confirmedOrder.current, saved.id];
    }
    setBanners((list) => {
      if (!list) return [saved];
      if (list.some((banner) => banner.id === saved.id)) {
        return list.map((banner) => (banner.id === saved.id ? saved : banner));
      }
      return [...list, saved];
    });
  };

  const onSliderVisible = useCallback((visible: boolean) => setSliderHidden(!visible), []);

  const onDeleted = (id: number) => {
    confirmedOrder.current = confirmedOrder.current.filter((item) => item !== id);
    setBanners((list) => list?.filter((banner) => banner.id !== id) ?? list);
  };

  const editing = target?.mode === 'edit' ? (banners?.find((banner) => banner.id === target.id) ?? null) : null;
  // Hozir saytda chiqadiganlari: faol va yashirin (yoki yo'q) kategoriyaga olib bormaydigan — API `/site/home` qoidasi,
  // aks holda «faol banner yoʻq» ogohlantirishlari saytdagidan farq qilardi (a3-rv-R2)
  const activeCount = banners
    ? banners.filter(
        (banner) =>
          bannerStateOf(
            { isActive: banner.isActive, startsAt: banner.startsAtLocal, endsAt: banner.endsAtLocal },
            now,
          ) === 'ACTIVE' && deadCategoryTarget(banner) === null,
      ).length
    : null;

  const editorPanel = target ? (
    target.mode === 'new' || editing ? (
      <Suspense fallback={editorFallback}>
        <BannerEditor
          key={key}
          target={target}
          banner={editing}
          mobile={mobile}
          onSaved={onSaved}
          onDeleted={onDeleted}
          sliderHidden={sliderHidden}
        />
      </Suspense>
    ) : loadError ? null : banners ? (
      <section className="adm-bnr-editor" aria-label="Banner topilmadi">
        <h2 className="adm-bnr-editor__title">Banner topilmadi</h2>
        <p className="adm-muted">Boshqa oynada oʻchirilgan boʻlishi mumkin.</p>
        <Button onClick={() => navigate(BANNERS_PATH)}>Roʻyxatga qaytish</Button>
      </section>
    ) : (
      editorFallback
    )
  ) : null;

  // Telefonda panel — alohida ko'rinish: sarlavha (h1) va «Orqaga» panelning o'zida. Ro'yxat va kartalar o'chirilmaydi,
  // faqat yashiriladi: eʼlon satri va bloklardagi saqlanmagan o'zgarishlar qaytganda joyida, ekran 900 px chegarasidan
  // o'tganda (planshetni burish) panel ham qayta yaratilmaydi — daraxt bir xil qoladi.
  const editorOnly = mobile && editorPanel !== null;

  const slider = (
    <section className="adm-card adm-bnr-card" aria-labelledby="banners-slider-title">
      <div className="adm-bnr-card__head">
        <h2 id="banners-slider-title" className="adm-card-title">
          Bosh sahifa slayderi
        </h2>
        <span className="adm-bnr-card__hint" aria-hidden={orderStatus ? 'true' : undefined}>
          {orderStatus || (banners && banners.length > 1 ? 'Tartibni sudrab oʻzgartiring' : '')}
        </span>
      </div>
      {loadError ? (
        <Alert
          type="error"
          showIcon
          title={`Bannerlar yuklanmadi: ${loadError}`}
          action={
            <Button size="small" onClick={retry}>
              Qayta urinish
            </Button>
          }
        />
      ) : !banners ? (
        <Skeleton active paragraph={{ rows: 4 }} title={false} />
      ) : banners.length === 0 ? (
        <div className="adm-bnr-empty">
          <p>
            Hali banner yoʻq. Bannerlar boʻlmasa, saytda slayder chiqmaydi — bosh sahifa keyingi blokdan boshlanadi.
          </p>
          <Button className="adm-bnr-empty__add" icon={<PlusOutlined />} onClick={() => navigate(NEW_BANNER_PATH)}>
            Birinchi bannerni qoʻshish
          </Button>
        </div>
      ) : (
        <>
          {sliderHidden ? (
            <Alert
              type="warning"
              role="status"
              showIcon
              className="adm-bnr-alert"
              title="Slayder bloki bosh sahifada yashirin — bannerlar saytda chiqmaydi. Uni pastdagi «Bosh sahifa bloklari»da yoqing"
            />
          ) : null}
          {activeCount === 0 ? (
            <Alert
              type="info"
              role="status"
              showIcon
              className="adm-bnr-alert"
              title="Hozir saytda faol banner yoʻq — slayder chiqmaydi, bosh sahifa keyingi blokdan boshlanadi"
            />
          ) : null}
          <BannerList
            banners={banners}
            selectedId={target?.mode === 'edit' ? target.id : null}
            onReorder={reorder}
            orderStatus={orderStatus}
            now={now}
          />
        </>
      )}
    </section>
  );

  return (
    <div className={`adm-bnr-page${editorOnly ? ' adm-bnr-page--editor' : ''}`}>
      {editorOnly ? null : (
        <PageHeader
          title="Bannerlar"
          description="Bosh sahifa slayderi va yuqoridagi eʼlon satri"
          actions={
            <Button
              type="primary"
              icon={<PlusOutlined />}
              className="adm-bnr-add"
              onClick={() => navigate(NEW_BANNER_PATH)}
              disabled={target?.mode === 'new'}
            >
              Banner qoʻshish
            </Button>
          }
        />
      )}
      <div className={`adm-bnr-layout${editorPanel ? ' adm-bnr-layout--editing' : ''}`}>
        <div className="adm-bnr-main" hidden={editorOnly}>
          <AnnouncementCard />
          {slider}
          <HomeBlocksCard activeBanners={activeCount} onSliderVisible={onSliderVisible} />
        </div>
        {editorPanel ? <aside className="adm-bnr-aside">{editorPanel}</aside> : null}
      </div>
    </div>
  );
}
