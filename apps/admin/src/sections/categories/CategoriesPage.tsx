import { App, Button, Drawer, Skeleton } from 'antd';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { ApiError, errorMessage, isAbortError } from '@/api/client';
import {
  CategoryErrorCode,
  fetchCategories,
  reorderCategories,
  updateCategory,
  type AdminCategory,
} from '@/api/categories';
import { ErrorCode } from '@/api/types';
import { PageHeader } from '@/components/PageHeader';
import { useIsMobile, useMediaQuery } from '@/hooks/useMediaQuery';
import { CategoryEditor, type OpenOptions } from './CategoryEditor';
import { CategoryTree, type MoveVia } from './CategoryTree';
import { PlusIcon } from './icons';
import { applyPlacement, bannersLeavingSite, findCategory, locate, saveSteps, type Placement } from './tree';
import { useHideCategory } from './useHideCategory';
import './categories.css';

type Load = { status: 'loading' } | { status: 'error'; error: unknown } | { status: 'ready' };

/**
 * Panel daraxt yonida sig'maydigan kenglik: menyu 232 + chekkalar 64 + daraxt 520 + oraliq 20 + panel 340 = 1176 px.
 * Undan torda panel oynada ochiladi (telefonda — pastdan, 900–1175 px da — o'ngdan), aks holda daraxt ostiga tushib
 * ko'rinmay qolardi
 */
const SHEET_QUERY = '(max-width: 1175px)';

interface SheetState {
  /** Oynadagi panel `history` ga yozuv qo'shib ochiladi — «Orqaga» uni yopadi */
  categorySheet?: true;
  /** Kompyuterda birinchi kategoriya o'zi ochilgan (foydalanuvchi tanlamagan) — tor oynada panel ochilmaydi */
  autoSelected?: true;
  /** Panel ochilganda fokus unga (qo'shish, bekor qilish, o'chirishdan keyin tugma yo'qoladi) */
  focusEditor?: true;
}

function moveError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === ErrorCode.Validation && error.fields.some((field) => field.field === 'ids')) {
      return 'Kategoriyalar boshqa oynada oʻzgargan — roʻyxat yangilandi. Qayta urinib koʻring';
    }
    if (error.code === CategoryErrorCode.HasChildren || error.code === CategoryErrorCode.InvalidParent) {
      return error.message;
    }
  }
  return `Tartib saqlanmadi: ${errorMessage(error)}`;
}

/**
 * Kategoriyalar (ADM-07, maket: AdminCategories). Chapda 2 darajali daraxt — sudrab yoki ↑/↓ bilan tartiblanadi,
 * o'ngda tanlangan kategoriyani tahrirlash paneli (telefonda pastdan ochiladi). Tanlangan kategoriya manzilda:
 * `?id=6`, yangi — `?new=root` yoki `?new=<ota id>`.
 */
export default function CategoriesPage() {
  const { message } = App.useApp();
  // Saqlanmagan o'zgarish bor paytda ko'rinish (o'ngdagi panel ↔ oyna) almashmaydi: oyna kengligi chegaradan
  // o'tsa ham forma qayta yaratilmaydi va yozilgan matn yo'qolmaydi. Saqlangach/bekor qilingach almashadi
  const live = { mobile: useIsMobile(), sheet: useMediaQuery(SHEET_QUERY) };
  const [editorDirty, setEditorDirty] = useState(false);
  const [layout, setLayout] = useState(live);
  if ((layout.mobile !== live.mobile || layout.sheet !== live.sheet) && !editorDirty) setLayout(live);
  const { mobile, sheet } = layout;
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const titleId = useId();

  const [tree, setTreeState] = useState<AdminCategory[]>([]);
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [announcement, setAnnouncement] = useState('');
  const treeRef = useRef<AdminCategory[]>([]);
  const setTree = (next: AdminCategory[]) => {
    treeRef.current = next;
    setTreeState(next);
  };

  // Tartib o'zgarishlari navbat bilan yuboriladi; xato bo'lsa navbatdagilar bekor, ro'yxat serverdan olinadi
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);
  const generation = useRef(0);
  const reloadAfterQueue = useRef(false);
  /** Serverda borligi aniq daraxt: oxirgi o'qilgan ro'yxat + undan keyin saqlangan tartiblar */
  const confirmed = useRef<AdminCategory[]>([]);
  /** Har saqlangan tartibda oshadi — shu orada o'qilgan ro'yxat eski bo'lishi mumkin */
  const epoch = useRef(0);
  /** Saqlanmagan ↑/↓ dan keyin fokus shu kategoriyaga qaytadi */
  const [restoreFocus, setRestoreFocus] = useState<{ id: number; nonce: number } | null>(null);
  // Yashirin otaga ko'chirishdan oldin — saytdan olinadigan bannerlar va tasdiq (tahrirlash formasidagi oyna)
  const { confirmHide, dialog: hideDialog } = useHideCategory();

  const fetchTree = useCallback(async (signal?: AbortSignal) => {
    let started;
    let data;
    do {
      started = epoch.current;
      data = await fetchCategories(signal);
      // Navbatda yuborilmagan o'zgarish bo'lsa — eski ro'yxat ularni o'chirib qo'ymasin, navbat tugagach yana o'qiladi
      if (pending.current > 0) {
        reloadAfterQueue.current = true;
        return;
      }
      // O'qish paytida tartib saqlandi — javob undan oldingi holat bo'lishi mumkin, qayta o'qiladi
    } while (started !== epoch.current);
    confirmed.current = data.items;
    treeRef.current = data.items;
    setTreeState(data.items);
    setLoad({ status: 'ready' });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchTree(controller.signal).catch((error: unknown) => {
      if (!isAbortError(error)) setLoad({ status: 'error', error });
    });
    return () => controller.abort();
  }, [fetchTree]);

  /** Saqlagandan keyin: sonlar va tartib serverdan (xato bo'lsa — eski ro'yxat qoladi) */
  const reload = useCallback(async () => {
    try {
      await fetchTree();
    } catch (error) {
      message.error(`Roʻyxat yangilanmadi: ${errorMessage(error)}`);
    }
  }, [fetchTree, message]);

  const retry = () => {
    setLoad({ status: 'loading' });
    fetchTree().catch((error: unknown) => setLoad({ status: 'error', error }));
  };

  // --- tanlov (manzilda) ---------------------------------------------------------
  const idParam = Number(searchParams.get('id')) || null;
  const newParam = searchParams.get('new');
  const creating = newParam !== null;
  const createParentId = creating && newParam !== 'root' ? Number(newParam) || null : null;
  const validCreateParent =
    createParentId !== null && tree.some((root) => root.id === createParentId) ? createParentId : null;
  const selected = idParam === null ? null : findCategory(tree, idParam);
  const route = (location.state as SheetState | null) ?? {};
  const sheetEntry = route.categorySheet === true;
  const autoSelected = route.autoSelected === true;
  const focusEditor = route.focusEditor === true;

  // `open` so'rov javobidan keyin ham chaqiriladi (qo'shish, o'chirish) — shu paytdagi holatni ko'rsin, eski chizishni
  // emas: ko'rinish (panel ↔ oyna) orada almashgan bo'lishi mumkin. Sahifa yopilgan bo'lsa — `search: null`
  // (qiymatlar pastda, oyna ochiq-yopiqligi hisoblangach yoziladi)
  const latest = useRef({ sheet, sheetEntry, sheetShown: false, search: location.search as string | null });

  const open = useCallback(
    (target: number | null | { newIn: number | null }, { focus = false, ifStill }: OpenOptions = {}) => {
      const { sheet, sheetEntry, sheetShown, search: current } = latest.current;
      // Javob kutilganda foydalanuvchi boshqa kategoriyaga yoki bo'limga o'tgan — uni qaytarib olib kelinmaydi
      if (ifStill !== undefined && current !== ifStill) return;
      if (target === null && sheetEntry) {
        navigate(-1);
        return;
      }
      const search =
        target === null
          ? ''
          : typeof target === 'number'
            ? `?id=${target}`
            : `?new=${target.newIn === null ? 'root' : target.newIn}`;
      const state: SheetState = focus ? { focusEditor: true } : {};
      // Yopiq oyna ochilganda — tarixga bitta yozuv («Orqaga» oynani yopadi). Qolgan hollarda o'rni almashadi:
      // - oyna ochiq, yozuvsiz (oyna kengligi o'zgarib panel oynaga ko'chgan) — aks holda yopilganda oldingi tanlov
      //   (masalan, saqlangan yangi kategoriyaning bo'sh formasi) qaytib ochilardi;
      // - yozuv bor, oyna hali ko'rinmaydi (ro'yxat yuklanmoqda yoki xato) — qayta bosish yozuvni ko'paytirmaydi
      if (sheet && target !== null && !sheetShown && !sheetEntry) {
        navigate({ search }, { state: { ...state, categorySheet: true } satisfies SheetState });
      } else {
        if (sheetEntry && target !== null) state.categorySheet = true;
        navigate({ search }, { replace: true, state: Object.keys(state).length > 0 ? state : null });
      }
    },
    [navigate],
  );

  const close = () => {
    if (sheetEntry) navigate(-1);
    else navigate({ search: '' }, { replace: true });
  };

  // Yangi kategoriya formasidan «Bekor qilish»: ichki bo'lsa — otasiga, aks holda oldin ochilgan kategoriyaga qaytadi
  const lastSelected = useRef<number | null>(null);
  const selectedId = selected?.id ?? null;
  useEffect(() => {
    if (selectedId !== null) lastSelected.current = selectedId;
  }, [selectedId]);
  const cancelCreate = () => {
    const previous = lastSelected.current;
    if (validCreateParent !== null) open(validCreateParent, { focus: true });
    else if (sheet) close();
    else open(previous !== null && findCategory(treeRef.current, previous) ? previous : null, { focus: true });
  };

  // Kompyuterda panel bo'sh turmasin — birinchi kategoriya ochiladi (maketdagidek)
  const firstId = tree[0]?.id;
  useEffect(() => {
    if (load.status !== 'ready' || sheet || creating || idParam !== null || firstId === undefined) return;
    const state: SheetState = focusEditor ? { autoSelected: true, focusEditor: true } : { autoSelected: true };
    navigate({ search: `?id=${firstId}` }, { replace: true, state });
  }, [load.status, sheet, creating, idParam, firstId, navigate, focusEditor]);

  // Oyna torayib panel oynaga o'tdi: o'zi ochilgan kategoriya oynada ochilib qolmaydi (foydalanuvchi tanlamagan)
  useEffect(() => {
    if (sheet && autoSelected && idParam !== null) navigate({ search: '' }, { replace: true });
  }, [sheet, autoSelected, idParam, navigate]);

  // --- tartib ----------------------------------------------------------------------
  const announce = (text: string) => setAnnouncement((previous) => (previous === text ? `${text} ` : text));

  /**
   * Yashirin otaga ko'chirilgan kategoriya saytdan yo'qoladi — unga (va bolalariga) olib boradigan bannerlar ham
   * chiqmaydi. Tahrirlash formasidagi kabi (useHideCategory) avval qaysilari ekani ko'rsatilib, tasdiq so'raladi;
   * daraxt tasdiqdan keyingina o'zgaradi — «Bekor qilish» da hech narsa qaytarilmaydi, so'rov ham ketmaydi (a3-rv-R2)
   */
  const move = (id: number, placement: Placement, via: MoveVia) => {
    const before = treeRef.current;
    const node = findCategory(before, id);
    if (!node || saveSteps(before, applyPlacement(before, id, placement), id).length === 0) return;
    const leaving = bannersLeavingSite(before, node, { isVisible: node.isVisible, parentId: placement.parentId });
    if (leaving.length === 0) {
      applyMove(id, placement, via, 0);
      return;
    }
    void confirmHide(node, leaving).then((ok) => {
      if (ok) applyMove(id, placement, via, leaving.length);
    });
  };

  /** Ko'chirish: daraxtda darhol, serverga navbat bilan. `hiddenBanners` — shu sababli saytdan olinadigan bannerlar soni */
  const applyMove = (id: number, placement: Placement, via: MoveVia, hiddenBanners: number) => {
    // Tasdiq kutilganda daraxt serverdan qayta o'qilgan bo'lishi mumkin — joriy daraxtdan hisoblanadi
    const before = treeRef.current;
    const after = applyPlacement(before, id, placement);
    const steps = saveSteps(before, after, id);
    const at = locate(after, id);
    if (steps.length === 0 || !at) return;
    setTree(after);

    const name = at.node.nameUz;
    const where = at.parent ? `«${at.parent.nameUz}» ichida` : 'asosiy kategoriyalar orasida';
    const verb = via === 'drag' ? 'koʻchirildi' : 'surildi';
    announce(`«${name}» ${verb}: ${where}, ${at.index + 1}-oʻrin (${at.siblings.length} tadan)`);

    const gen = generation.current;
    pending.current += 1;
    const task = async () => {
      if (gen !== generation.current) return;
      try {
        for (const step of steps) {
          if (step.kind === 'parent') await updateCategory(step.id, { parentId: step.parentId });
          else await reorderCategories(step.parentId, step.ids);
        }
        // Navbat ketma-ket: oldingilari saqlangan, demak serverda aynan shu tartib
        confirmed.current = after;
        message.success(
          hiddenBanners > 0
            ? {
                content: `Tartib saqlandi. ${hiddenBanners} ta banner saytda chiqmaydi — kategoriya koʻrsatilsa, qaytadi`,
                key: 'category-order',
                duration: 5,
              }
            : { content: 'Tartib saqlandi', key: 'category-order', duration: 1.5 },
        );
        // Boshqa otaga ko'chdi — otalardagi mahsulot soni serverdan (TC3)
        if (steps.some((item) => item.kind === 'parent')) reloadAfterQueue.current = true;
      } catch (error) {
        generation.current += 1;
        reloadAfterQueue.current = true;
        // Navbatdagilar ham bekor: oxirgi saqlangan tartib darhol qaytadi (ro'yxat o'qilmasa ham shu qoladi)
        setTree(confirmed.current);
        announce(`«${name}» tartibi saqlanmadi — oldingi joyiga qaytdi`);
        if (via === 'step') setRestoreFocus((previous) => ({ id, nonce: (previous?.nonce ?? 0) + 1 }));
        message.error({ content: moveError(error), key: 'category-order', duration: 5 });
      }
    };
    queue.current = queue.current.then(task).finally(async () => {
      pending.current -= 1;
      epoch.current += 1;
      if (pending.current === 0 && reloadAfterQueue.current) {
        reloadAfterQueue.current = false;
        await reload();
      }
    });
  };

  const forbidden = (reason: string) => message.warning({ content: reason, key: 'category-drop', duration: 4 });

  // --- chizish ----------------------------------------------------------------------
  const parents = tree.length;
  const children = tree.reduce((sum, root) => sum + root.children.length, 0);
  const description =
    load.status === 'ready'
      ? `${parents} ta asosiy, ${children} ta ichki · tartibni ${mobile ? '↑ ↓ tugmalari bilan' : 'sudrab'} oʻzgartiring`
      : undefined;

  const addRoot = () => open({ newIn: null });
  const addButton = (
    <Button type="primary" icon={<PlusIcon />} onClick={addRoot}>
      Kategoriya qoʻshish
    </Button>
  );

  // Kalit faqat manzildan: daraxt o'zgarsa (ota sudralib ichki bo'lsa ham) yozilayotgan forma qayta yaratilmaydi
  const editorKey = creating ? `new:${newParam}` : `id:${idParam}`;
  const editor =
    load.status !== 'ready' ? null : creating ? (
      <CategoryEditor
        key={editorKey}
        tree={tree}
        node={null}
        createParentId={validCreateParent}
        reload={reload}
        open={open}
        onCancel={cancelCreate}
        onClose={sheet ? close : undefined}
        onDirtyChange={setEditorDirty}
        focusOnMount={focusEditor}
        selectionKey={location.search}
        titleId={titleId}
      />
    ) : selected ? (
      <CategoryEditor
        key={editorKey}
        tree={tree}
        node={selected}
        createParentId={null}
        reload={reload}
        open={open}
        onCancel={close}
        onClose={sheet ? close : undefined}
        onDirtyChange={setEditorDirty}
        focusOnMount={focusEditor}
        selectionKey={location.search}
        titleId={titleId}
      />
    ) : idParam !== null ? (
      <div className="adm-cat-missing" role="status">
        <h2 id={titleId} className="adm-cat-editor__title">
          Kategoriya topilmadi
        </h2>
        <p>Oʻchirilgan boʻlishi mumkin. Roʻyxatdan boshqasini tanlang.</p>
        <Button onClick={close}>Yopish</Button>
      </div>
    ) : null;

  let body;
  if (load.status === 'loading') {
    body = (
      <div className="adm-cat-loading">
        <p className="sr-only" role="status">
          Kategoriyalar yuklanmoqda…
        </p>
        <Skeleton active title={false} paragraph={{ rows: 8 }} />
      </div>
    );
  } else if (load.status === 'error') {
    body = (
      <div className="adm-cat-failed" role="alert">
        <p>Kategoriyalar yuklanmadi: {errorMessage(load.error)}</p>
        <Button onClick={retry}>Qayta yuklash</Button>
      </div>
    );
  } else if (tree.length === 0) {
    body = (
      <div className="adm-cat-empty">
        <p>Hali kategoriya yoʻq. Birinchisini qoʻshing — saytda menyu shu yerdan quriladi.</p>
        <Button icon={<PlusIcon />} onClick={addRoot}>
          Birinchi kategoriyani qoʻshish
        </Button>
      </div>
    );
  } else {
    body = (
      <CategoryTree
        tree={tree}
        selectedId={creating ? null : idParam}
        draggable={!mobile}
        onSelect={(id) => open(id)}
        onMove={move}
        onForbidden={forbidden}
        restoreFocus={restoreFocus}
      />
    );
  }

  // Oyna yopilayotganda (animatsiya) ichi bo'shab, qisqarib qolmasin — oxirgi panel ko'rinib turadi
  const sheetOpen = sheet && editor !== null && !autoSelected;
  useLayoutEffect(() => {
    latest.current = { sheet, sheetEntry, sheetShown: sheetOpen, search: location.search };
    return () => {
      latest.current = { ...latest.current, search: null };
    };
  }, [sheet, sheetEntry, sheetOpen, location.search]);
  const [shown, setShown] = useState<{
    key: string;
    tree: AdminCategory[];
    node: AdminCategory | null;
    editor: ReactNode;
  } | null>(null);
  if (sheetOpen && (shown?.key !== editorKey || shown.tree !== tree || shown.node !== selected)) {
    setShown({ key: editorKey, tree, node: selected, editor });
  }

  return (
    <div className="adm-cat">
      <PageHeader title="Kategoriyalar" description={description} actions={addButton} />
      <div className="adm-cat-layout">
        <section className="adm-cat-tree" aria-label="Kategoriyalar daraxti">
          {body}
        </section>
        {sheet ? null : (
          <aside className="adm-cat-panel" aria-labelledby={editor ? titleId : undefined}>
            {editor ?? (
              <p className="adm-cat-panel__empty">
                {load.status !== 'ready'
                  ? 'Yuklanmoqda…'
                  : tree.length === 0
                    ? 'Birinchi kategoriyani qoʻshing — shu yerda ochiladi'
                    : 'Tahrirlash uchun kategoriyani tanlang'}
              </p>
            )}
          </aside>
        )}
      </div>
      {sheet ? (
        <Drawer
          open={sheetOpen}
          placement={mobile ? 'bottom' : 'right'}
          size={mobile ? 'auto' : 420}
          onClose={close}
          afterOpenChange={(visible) => {
            if (!visible) setShown(null);
          }}
          aria-labelledby={titleId}
          rootClassName={`adm-cat-sheet adm-cat-sheet--${mobile ? 'bottom' : 'side'}`}
          closable={false}
          destroyOnHidden
        >
          {sheetOpen ? editor : shown?.editor}
        </Drawer>
      ) : null}
      <div className="sr-only" aria-live="polite">
        {announcement}
      </div>
      {hideDialog}
    </div>
  );
}
