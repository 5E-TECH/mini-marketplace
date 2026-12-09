import './pages.css';
import { Alert, App, Button, Checkbox, Form, Input, Radio, Segmented } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError, errorMessage, isUnavailable } from '@/api/client';
import {
  createPage,
  deletePage,
  fetchPage,
  LEGAL_PAGE_SLUGS,
  PAGE_ERROR,
  PAGE_SLUG_MAX,
  PAGE_SLUG_PATTERN,
  savePageDraft,
  updatePage,
  type Page,
} from '@/api/pages';
import { useAdmin } from '@/auth/session';
import {
  RichEditor,
  docHasContent,
  useEditorAutosave,
  type EditorLang,
  type EditorPendingInfo,
  type EditorSaveStatus,
} from '@/components/editor';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useIsMobile } from '@/hooks/useMediaQuery';
import { useScrollToField } from '@/hooks/useScrollToField';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { sitePageUrl, updatedLabel } from './format';
import {
  applyDraft,
  changedFields,
  conflictingFields,
  draftPayload,
  FIELD_LABEL,
  localDraftKey,
  mergeChanges,
  NEW_PAGE_VALUES,
  PAGE_FIELDS,
  pageInput,
  pageValues,
  parseDraft,
  effectiveSlug,
  sameField,
  slugError,
  slugFromTitle,
  type PageDraft,
  type PageField,
  type PageFormValues,
} from './page-form';
import { AlertIcon, BackIcon, EyeIcon, LockIcon, StatusPill, TrashIcon } from './parts';
import { useRuEnabled } from './ru-setting';

const LIST_PATH = '/pages';
const SAVE_LABEL = 'Saqlash';
const LANG_OPTIONS: Record<EditorLang, string> = { uz: 'Oʻzbekcha', ru: 'Русский' };
const LANG_SUFFIX: Record<EditorLang, string> = { uz: 'oʻzbekcha', ru: 'ruscha' };

/** Qaysi tildagi maydon (xato bo'lsa o'sha til ochiladi) */
const fieldLang = (field: string): EditorLang | null => (/Ru$/.test(field) ? 'ru' : /Uz$/.test(field) ? 'uz' : null);

/** Vaqt: bugun — «14:20», boshqa kun — «12-noyabr, 14:20» */
const shortTime = (iso: string) => updatedLabel(iso).replace(/^Bugun, /, '');

type Notice =
  /** O'z saqlanmagan o'zgarishlarim (o'sha versiya ustida) — o'zi tiklandi */
  | { kind: 'restored'; draft: PageDraft }
  /** Eskirgan (sahifa orada saqlangan) — tiklashni taklif qilish */
  | { kind: 'offer'; draft: PageDraft };

interface Problem {
  kind: 'conflict' | 'deleted' | 'error';
  title: string;
  description?: ReactNode;
}

interface Start {
  values: PageFormValues;
  notice: Notice | null;
  /** Boshqa adminning avtosaqlangan o'zgarishlari (serverda) */
  other: PageDraft | null;
  /** Serverdagi qoralama shu adminniki — o'zgarishlar bekor qilinsa (forma toza bo'lsa) tozalanadi */
  ownServerDraft: boolean;
}

/** Ochilgandagi holat: serverdagi va shu qurilmadagi saqlanmagan o'zgarishlardan eng yangisi */
function startState(page: Page | null, adminId: number, local: { value: unknown; savedAt: string } | null): Start {
  if (!page) return { values: NEW_PAGE_VALUES, notice: null, other: null, ownServerDraft: false };
  const base = pageValues(page);
  const server = parseDraft(page.draft, page.draftSavedAt);
  const fromDevice = local ? parseDraft(local.value, local.savedAt) : null;
  const own = [server, fromDevice]
    .filter((draft): draft is PageDraft => draft !== null && draft.meta.adminId === adminId)
    .sort((a, b) => Date.parse(b.meta.savedAt) - Date.parse(a.meta.savedAt))[0];
  const other = server && server.meta.adminId !== adminId ? server : null;
  const ownServerDraft = server !== null && server.meta.adminId === adminId;
  // Qoralama hech narsani o'zgartirmasa (masalan, saqlangandan keyin kelgan eski nusxa) — e'tiborsiz
  if (!own || !changedFields(applyDraft(own, base), base).length) {
    return { values: base, notice: null, other, ownServerDraft };
  }
  if (own.meta.version === page.version) {
    return { values: applyDraft(own, base), notice: { kind: 'restored', draft: own }, other, ownServerDraft };
  }
  return { values: base, notice: { kind: 'offer', draft: own }, other, ownServerDraft };
}

function autosaveText(status: EditorSaveStatus, dirty: boolean, exists: boolean, published: boolean): string {
  if (!dirty) return exists ? 'Hammasi saqlangan' : '';
  if (!exists) return 'Saqlanmagan';
  switch (status.kind) {
    case 'saving':
      return 'Avtosaqlanmoqda…';
    case 'saved':
      return `Avtosaqlandi ${shortTime(status.at)}${published ? ' — saytda hali eski matn' : ''}`;
    case 'offline':
      return `Internet yoʻq — ${shortTime(status.at)} da shu qurilmada saqlandi`;
    case 'failed':
      return status.message;
    default:
      return 'Saqlanmagan oʻzgarishlar bor';
  }
}

export interface PageFormProps {
  /** Tahrirlanadigan sahifa; yangi sahifa — null */
  page: Page | null;
  /** Yangi sahifa yaratildi (manzil `/pages/:id` ga o'tadi, forma o'sha qoladi) */
  onCreated?(page: Page): void;
}

/**
 * Sahifa muharriri (ADM-11): sarlavha va matn (uz/ru, mahsulot tavsifidagi ADM-06 muharriri), holat, footer, manzil,
 * SEO. O'zgarishlar avtosaqlanadi (`PUT …/draft` + shu qurilma) — saytda eski matn qoladi; «Saqlash» — saytga.
 */
export function PageForm({ page, onCreated }: PageFormProps) {
  const admin = useAdmin();
  const navigate = useNavigate();
  const { message, modal } = App.useApp();
  const mobile = useIsMobile();
  const [form] = Form.useForm<PageFormValues>();
  const scrollToField = useScrollToField(form);

  const [saved, setSaved] = useState<Page | null>(page);
  const savedRef = useRef(saved);
  savedRef.current = saved;
  const storageKey = localDraftKey(saved?.id ?? 0, admin.id);

  // Ochilgandagi holat bir marta hisoblanadi (qurilmadagi nusxa ham shu payt o'qiladi)
  const [start] = useState<Start>(() => {
    let local: { value: unknown; savedAt: string } | null = null;
    if (page) {
      try {
        const raw = localStorage.getItem(localDraftKey(page.id, admin.id));
        local = raw ? (JSON.parse(raw) as { value: unknown; savedAt: string }) : null;
      } catch {
        local = null;
      }
    }
    return startState(page, admin.id, local);
  });
  const [baseline, setBaseline] = useState<PageFormValues>(() => (page ? pageValues(page) : NEW_PAGE_VALUES));
  const baselineRef = useRef(baseline);
  const [values, setValues] = useState<PageFormValues>(start.values);
  const [notice, setNotice] = useState<Notice | null>(start.notice);
  const [other, setOther] = useState<PageDraft | null>(start.other);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [lang, setLang] = useState<EditorLang>('uz');
  const ruSetting = useRuEnabled();
  const [saving, setSaving] = useState(false);

  const deleted = problem?.kind === 'deleted';
  const dirty = useMemo(() => changedFields(values, baseline).length > 0, [values, baseline]);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  // --- muharrirlarda kutilayotgan yuklashlar (rasm/video, nusxani tozalash) ---------------------------------------
  const editorPending = useRef<Record<string, number>>({});
  const waitingEditors = useRef(false);
  const [pendingInEditors, setPendingInEditors] = useState(0);
  const { allowLeave } = useUnsavedChangesGuard((dirty || pendingInEditors > 0) && !deleted, {
    // «Chiqish» tanlandi: sahifa bir lahza ochiq qolsa ham, shu payt tugagan yuklash kutilgan saqlashni boshlamasin
    onLeave: () => {
      waitingEditors.current = false;
    },
  });
  const onEditorPending = useCallback(
    (field: string, count: number, info: EditorPendingInfo) => {
      editorPending.current[field] = count;
      const total = Object.values(editorPending.current).reduce((sum, item) => sum + item, 0);
      setPendingInEditors(total);
      // Muharrir yopildi — so'rovlari bekor: kutilgan saqlash ham bekor
      if (info.cancelled) waitingEditors.current = false;
      if (total === 0 && waitingEditors.current) {
        waitingEditors.current = false;
        form.submit();
      }
    },
    [form],
  );

  // --- avtosaqlash ------------------------------------------------------------------------------------------------
  /** «Saqlash» (PATCH) davom etmoqda — avtosaqlash uni kutadi (PATCH qoralamani tozalaydi, keyin qaytib yozilmasin) */
  const patching = useRef<Promise<unknown> | null>(null);
  const draftInFlight = useRef<Promise<unknown> | null>(null);
  const payload = useMemo(
    () => (saved ? draftPayload(values, baseline, admin, saved.version) : null),
    [values, baseline, admin, saved],
  );
  /** Serverdagi qoralama shu adminniki (bizning avtosaqlash yozgan yoki ochilganda o'zimizniki edi) */
  const draftOnServer = useRef(start.ownServerDraft);
  const autosave = useEditorAutosave<Record<string, unknown> | null>({
    storageKey,
    value: payload,
    dirty,
    enabled: saved !== null && !deleted,
    save: async (data, signal) => {
      if (patching.current) await patching.current.catch(() => undefined);
      const current = savedRef.current;
      if (!data || !current || signal.aborted) return;
      const info = data._draft as { meta: Record<string, unknown> };
      // Orada saqlandi (versiya o'zgardi) yoki forma toza — eski nusxa qayta yozilmasin. Ref'lar render'ni
      // kutmaydi: «Saqlash» tugashi bilan bu yerga kelinadi, `dirty` esa keyingi chizishda yangilanadi
      const stale = info.meta.version !== current.version;
      if (stale || !changedFields(form.getFieldsValue(true) as PageFormValues, baselineRef.current).length) return;
      const request = savePageDraft(
        current.id,
        { ...data, _draft: { ...info, meta: { ...info.meta, savedAt: new Date().toISOString() } } },
        signal,
      );
      draftInFlight.current = request;
      try {
        const result = await request;
        draftOnServer.current = true;
        return result.draftSavedAt;
      } finally {
        if (draftInFlight.current === request) draftInFlight.current = null;
      }
    },
  });

  // Qoralama serverda boshqa adminniki bo'lsa, birinchi avtosaqlashimiz uni almashtiradi — ogohlantirish qoladi
  useDocumentTitle(saved ? saved.titleUz : 'Yangi sahifa');

  const setFormValues = useCallback(
    (next: PageFormValues) => {
      form.setFieldsValue(next);
      setValues(next);
    },
    [form],
  );

  // Ctrl+S / ⌘S — saqlash (muharrir oxirgi yozilganni oldin formaga beradi)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // `code` — ruscha klaviatura tartibida ham (`key` u holda «ы»)
      const isS = event.code === 'KeyS' || (typeof event.key === 'string' && event.key.toLowerCase() === 's');
      if ((event.ctrlKey || event.metaKey) && !event.altKey && isS) {
        event.preventDefault();
        if (!deleted) form.submit();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [form, deleted]);

  /** Serverdagi o'z qoralamamizni tozalash (boshqa adminniki qoladi); yo'ldagi avtosaqlash tugagach — aks holda u qaytib yozilardi */
  const clearOwnServerDraft = () => {
    const current = savedRef.current;
    if (!current || !draftOnServer.current) return;
    draftOnServer.current = false;
    const inFlight = draftInFlight.current;
    void (async () => {
      await inFlight?.catch(() => undefined);
      await savePageDraft(current.id, {});
    })().catch(() => undefined);
  };

  // O'zgarishlar qo'lda bekor qilindi (forma saqlanmay toza bo'ldi) — qurilmadagi va serverdagi nusxa ham kerak emas,
  // aks holda keyingi ochilishda bekor qilingan o'zgarish «tiklanardi». Saqlashdan keyin server qoralamasi allaqachon yo'q
  const wasDirty = useRef(dirty);
  useEffect(() => {
    if (wasDirty.current && !dirty && saved && !deleted) {
      autosave.discardBackup();
      clearOwnServerDraft();
    }
    wasDirty.current = dirty;
  });

  /** «Kerak emas» (eskirgan qoralama taklifi): ochilgandan beri yozilganlar o'sha joyga avtosaqlanadi — ular o'chmasin */
  const dismissOffer = () => {
    setNotice(null);
    if (dirtyRef.current) return;
    autosave.discardBackup();
    clearOwnServerDraft();
  };

  /** «Bekor qilish» (tiklangan qoralama): faqat tiklangan va keyin o'zgartirilmagan maydonlar serverdagiga qaytadi */
  const undoRestore = (draft: PageDraft) => {
    const current = form.getFieldsValue(true) as PageFormValues;
    let next = current;
    for (const field of draft.changed) {
      if (sameField(current, start.values, field)) next = { ...next, [field]: baselineRef.current[field] };
    }
    setFormValues(next);
    setNotice(null);
  };

  // --- saqlash ----------------------------------------------------------------------------------------------------

  const showFieldErrors = (fields: { name: PageField; message: string }[]) => {
    if (!fields.length) return;
    form.setFields(fields.map((item) => ({ name: item.name, errors: [item.message] })));
    const first = fields[0]!.name;
    const target = fieldLang(first);
    if (target && target !== lang) setLang(target);
    window.setTimeout(() => scrollToField(first), 0);
  };

  /** 409: boshqa admin orada saqlagan — uning o'zgarishlari olinadi, bu formadagilari qoladi */
  const mergeRemote = async () => {
    const current = savedRef.current;
    if (!current) return;
    try {
      const fresh = await fetchPage(current.id);
      const from = baselineRef.current;
      const ours = { ...(form.getFieldsValue(true) as PageFormValues) };
      const theirs = pageValues(fresh);
      const conflicts = conflictingFields(from, ours, theirs);
      baselineRef.current = theirs;
      savedRef.current = fresh;
      // Uning «Saqlash»i qoralamani tozalagan; keyin yozilgan bo'lsa — kimniki ekanini serverdagisi aytadi
      draftOnServer.current = parseDraft(fresh.draft, fresh.draftSavedAt)?.meta.adminId === admin.id;
      setBaseline(theirs);
      setSaved(fresh);
      setFormValues(mergeChanges(from, ours, theirs));
      // Telefonda ogohlantirish tepada, ko'rinmay qolishi mumkin
      void message.warning('Sahifani boshqa admin oʻzgartirgan — tekshirib, qayta saqlang');
      // Vaqt ko'rsatilmaydi: API `updatedAt` ni avtosaqlashda ham yangilaydi — u boshqa adminning saqlagan vaqti emas
      setProblem({
        kind: 'conflict',
        title: 'Bu sahifani boshqa admin oʻzgartirdi',
        description: (
          <>
            Uning oʻzgarishlari olindi, siz yozganlar saqlanib qoldi — tekshirib, «{SAVE_LABEL}» ni qayta bosing.
            {conflicts.length ? (
              <>
                {' '}
                Ikkalangiz oʻzgartirgan maydonlarda sizniki qoldi: {conflicts.map((f) => FIELD_LABEL[f]).join(', ')}.
              </>
            ) : null}
          </>
        ),
      });
    } catch (error) {
      setProblem({ kind: 'error', title: 'Sahifa yangilanmadi', description: errorMessage(error) });
    }
  };

  /** Saqlash boshlangan (tasdiq oynasi ochiq bo'lsa ham) — ikkinchi Ctrl+S ikkinchi so'rov yubormasin */
  const inSave = useRef(false);

  /** Xato: ogohlantirish forma tepasida (telefonda ko'rinmay qolishi mumkin) — qisqa xabar ham */
  const showProblem = (next: Problem, toast: string) => {
    setProblem(next);
    void message.error(toast);
  };

  const save = async () => {
    if (saving || deleted || inSave.current) return;
    if (Object.values(editorPending.current).some((count) => count > 0)) {
      if (!waitingEditors.current) void message.info('Rasm yoki nusxa hali yuklanmoqda — tugashi bilan saqlanadi');
      waitingEditors.current = true;
      return;
    }
    inSave.current = true;
    try {
      await submit();
    } finally {
      inSave.current = false;
    }
  };

  const submit = async () => {
    const submitted = { ...(form.getFieldsValue(true) as PageFormValues) };
    const current = savedRef.current;
    const base = baselineRef.current;
    const input = pageInput(submitted, current ? base : null, current?.isSystem ?? false);
    if (current && !Object.keys(input).length) {
      void message.info('Oʻzgarish yoʻq — hammasi saqlangan');
      return;
    }
    // Huquqiy sahifani qoralamaga: buyurtma formasi va footerdagi havola yo'qoladi — so'raladi
    if (current && LEGAL_PAGE_SLUGS.has(current.slug) && current.status === 'PUBLISHED' && input.status === 'DRAFT') {
      const confirmed = await modal.confirm({
        title: `«${current.titleUz}» qoralamaga oʻtkazilsinmi?`,
        content: 'Saytda sahifa ochilmaydi (404), buyurtma formasidagi va footerdagi havola koʻrinmaydi.',
        okText: 'Qoralamaga oʻtkazish',
        cancelText: 'Bekor qilish',
        okButtonProps: { danger: true },
        focusable: { autoFocusButton: 'cancel' },
      });
      if (!confirmed) return;
    }

    setSaving(true);
    setProblem(null);
    let done!: () => void;
    patching.current = new Promise<void>((resolve) => {
      done = resolve;
    });
    try {
      // Yo'ldagi avtosaqlash PATCH dan oldin tugasin — aks holda tozalangan qoralama qaytib yozilardi
      await draftInFlight.current?.catch(() => undefined);
      const result = current
        ? await updatePage(current.id, { ...input, version: current.version })
        : await createPage({ ...input, titleUz: submitted.titleUz.trim() });
      const fresh = pageValues(result);
      const now = { ...(form.getFieldsValue(true) as PageFormValues) };
      // Saqlash paytida yozilganlar qoladi
      const next = changedFields(now, submitted).length ? mergeChanges(submitted, now, fresh) : fresh;
      // Ref'lar darhol (avtosaqlash va tugmalar keyingi chizishni kutmasin); PATCH serverdagi qoralamani tozaladi
      baselineRef.current = fresh;
      savedRef.current = result;
      dirtyRef.current = changedFields(next, fresh).length > 0;
      draftOnServer.current = false;
      setBaseline(fresh);
      setSaved(result);
      setFormValues(next);
      setNotice(null);
      setOther(null);
      if (!dirtyRef.current) autosave.discardBackup();
      void message.success(
        result.status === 'PUBLISHED'
          ? 'Saqlandi. Saytda 1 daqiqa ichida yangilanadi'
          : 'Saqlandi. Sahifa qoralamada — saytda koʻrinmaydi',
      );
      if (!current) {
        allowLeave();
        onCreated?.(result);
      }
    } catch (error) {
      if (error instanceof ApiError && error.code === PAGE_ERROR.versionConflict) {
        await mergeRemote();
      } else if (error instanceof ApiError && error.status === 404 && current) {
        showProblem(
          {
            kind: 'deleted',
            title: 'Bu sahifa oʻchirilgan',
            description: 'Boshqa admin uni oʻchirgan. Matnni nusxalab oling — saqlab boʻlmaydi.',
          },
          'Saqlanmadi: sahifa oʻchirilgan',
        );
      } else if (error instanceof ApiError && error.fields.length) {
        const fields = error.fields
          .filter((item) => PAGE_FIELDS.includes(item.field as PageField))
          .map((item) => {
            const name = item.field as PageField;
            // Manzil bo'sh qoldirilgan — sarlavhadan olingani band
            if (name === 'slug' && error.code === PAGE_ERROR.slugTaken && !submitted.slug.trim()) {
              const auto = slugFromTitle(submitted.titleUz);
              return { name, message: `Sarlavhadan olingan manzil (${auto}) band — boshqa manzil yozing` };
            }
            return { name, message: item.message };
          });
        showFieldErrors(fields);
        if (!fields.length) {
          showProblem(
            { kind: 'error', title: 'Saqlanmadi', description: error.message },
            `Saqlanmadi: ${error.message}`,
          );
        } else void message.error(error.message);
      } else if (isUnavailable(error)) {
        // Mavjud sahifa avtosaqlanadi (qurilmaga ham); yangi sahifa hali hech qayerda yo'q
        const description = current
          ? `${errorMessage(error)}. Oʻzgarishlar shu qurilmada saqlanib turadi — aloqa tiklangach «${SAVE_LABEL}» ni qayta bosing.`
          : `${errorMessage(error)}. Sahifa hali yaratilmadi va hech qayerda saqlanmagan — oynani yopmang, aloqa tiklangach «${SAVE_LABEL}» ni qayta bosing (takrorlanmasligi uchun avval roʻyxatni tekshiring).`;
        showProblem({ kind: 'error', title: 'Saqlanmadi', description }, `Saqlanmadi: ${errorMessage(error)}`);
      } else {
        showProblem(
          { kind: 'error', title: 'Saqlanmadi', description: errorMessage(error) },
          `Saqlanmadi: ${errorMessage(error)}`,
        );
      }
    } finally {
      done();
      patching.current = null;
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!saved || saved.isSystem) return;
    const confirmed = await modal.confirm({
      title: `«${saved.titleUz}» oʻchirilsinmi?`,
      content: `Saytdagi /page/${saved.slug} manzili ochilmay qoladi (404). Bu amalni qaytarib boʻlmaydi.`,
      okText: 'Oʻchirish',
      cancelText: 'Bekor qilish',
      okButtonProps: { danger: true },
      focusable: { autoFocusButton: 'cancel' },
    });
    if (!confirmed) return;
    try {
      await deletePage(saved.id);
      autosave.discardBackup();
      allowLeave();
      void message.success(`«${saved.titleUz}» oʻchirildi`);
      navigate(LIST_PATH);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        allowLeave();
        navigate(LIST_PATH);
        return;
      }
      void message.error(errorMessage(error));
    }
  };

  // --- ko'rinish --------------------------------------------------------------------------------------------------

  const published = saved?.status === 'PUBLISHED';
  /**
   * Rus tili sozlamalarda yoqilganmi. Sozlama o'qilmagan bo'lsa — sahifadan taxmin: o'chirilganda API `RU_MISSING`
   * bermaydi (`languages.ru` esa sozlamani hisobga olmaydi).
   */
  const ruEnabled =
    ruSetting ?? (!saved || saved.languages.ru || saved.warnings.some((item) => item.code === 'RU_MISSING'));
  const ruIncomplete = !values.titleRu.trim() || !docHasContent(values.contentRu);
  const statusText = autosaveText(autosave.status, dirty, saved !== null, published);

  const siteButton = (() => {
    const icon = <EyeIcon size={16} />;
    if (!saved) {
      return (
        <Button icon={icon} disabled title="Sahifa saqlangach ochiladi">
          Saytda koʻrish
        </Button>
      );
    }
    if (!published) {
      return (
        <Button
          icon={icon}
          onClick={() =>
            void message.info(
              'Sahifa qoralamada — saytda koʻrinmaydi (404). Holatni «Nashr etilgan» qilib saqlang. Saqlanmagan matnni muharrirdagi «Saytda koʻrish» tugmasida koʻrish mumkin.',
            )
          }
        >
          Saytda koʻrish
        </Button>
      );
    }
    return (
      <Button
        icon={icon}
        href={sitePageUrl(saved.slug, lang)}
        target="_blank"
        rel="noopener"
        onClick={() => {
          if (dirty)
            void message.info('Saytda oxirgi saqlangan holat ochildi — yangi oʻzgarishlar «Saqlash» dan keyin chiqadi');
        }}
      >
        Saytda koʻrish
      </Button>
    );
  })();

  const saveButton = (
    <Button type="primary" className="adm-pg-save" loading={saving} disabled={deleted} onClick={() => form.submit()}>
      {SAVE_LABEL}
    </Button>
  );

  const alerts: ReactNode[] = [];
  if (problem) {
    alerts.push(
      <Alert
        key="problem"
        type={problem.kind === 'conflict' ? 'warning' : 'error'}
        showIcon
        title={problem.title}
        description={problem.description}
        closable={problem.kind !== 'deleted'}
        onClose={() => setProblem(null)}
      />,
    );
  }
  if (notice?.kind === 'restored') {
    alerts.push(
      <Alert
        key="restored"
        type="info"
        showIcon
        title={`Saqlanmagan oʻzgarishlar tiklandi (${shortTime(notice.draft.meta.savedAt)})`}
        description={
          published ? 'Saytda hali eski matn. Tekshirib, «Saqlash» ni bosing.' : 'Tekshirib, «Saqlash» ni bosing.'
        }
        action={
          <Button size="small" onClick={() => undoRestore(notice.draft)}>
            Bekor qilish
          </Button>
        }
      />,
    );
  }
  if (notice?.kind === 'offer') {
    alerts.push(
      <Alert
        key="offer"
        type="warning"
        showIcon
        title={`${shortTime(notice.draft.meta.savedAt)} dagi saqlanmagan oʻzgarishlaringiz bor`}
        description="Sahifa shundan keyin saqlangan. Tiklasangiz, siz oʻzgartirgan maydonlar hozirgi holat ustiga qoʻyiladi."
        action={
          <span className="adm-pg-alert-actions">
            <Button
              size="small"
              type="primary"
              onClick={() => {
                setFormValues(applyDraft(notice.draft, form.getFieldsValue(true) as PageFormValues));
                setNotice(null);
              }}
            >
              Tiklash
            </Button>
            <Button size="small" onClick={dismissOffer}>
              Kerak emas
            </Button>
          </span>
        }
      />,
    );
  }
  if (other) {
    alerts.push(
      <Alert
        key="other"
        type="warning"
        showIcon
        title={`${other.meta.adminName || 'Boshqa admin'}ning saqlanmagan oʻzgarishlari bor (${shortTime(other.meta.savedAt)})`}
        description="Avtosaqlash joyi sahifaga bitta: siz oʻzgartirsangiz yoki saqlasangiz, ular oʻchadi. Kerak boʻlsa, avval «Uning oʻzgarishlarini olish» ni bosing."
        action={
          <Button
            size="small"
            onClick={() => {
              setFormValues(applyDraft(other, form.getFieldsValue(true) as PageFormValues));
              setOther(null);
            }}
          >
            Uning oʻzgarishlarini olish
          </Button>
        }
      />,
    );
  }
  for (const warning of saved?.warnings ?? []) {
    alerts.push(<Alert key={warning.code} type="warning" showIcon title={warning.message} />);
  }

  const slug = values.slug.trim().toLowerCase();
  const autoSlug = slugFromTitle(values.titleUz);
  /** Saqlanadigan manzil (bo'sh bo'lsa — sarlavhadan) o'zgaradi — eski havola ishlamay qoladi */
  const nextSlug = effectiveSlug(values);
  const slugChanged = saved !== null && !saved.isSystem && nextSlug !== '' && nextSlug !== saved.slug;

  return (
    <div className={`adm-pg-form${mobile ? ' adm-pg-form--mobile' : ''}`}>
      <header className="adm-pg-form__header">
        <div className="adm-pg-form__heading">
          <Link to={LIST_PATH} className="adm-pg-back">
            <BackIcon size={16} />
            Sahifalar
          </Link>
          <div className="adm-pg-form__title-row">
            <h1 className="adm-page-title adm-pg-form__title">{saved ? saved.titleUz : 'Yangi sahifa'}</h1>
            {saved ? <StatusPill status={saved.status} /> : null}
          </div>
          {saved ? (
            <div className="adm-pg-path">{sitePageUrl(saved.slug, 'uz').replace(/^https?:\/\//, '')}</div>
          ) : null}
        </div>
        <div className="adm-pg-form__actions">
          {mobile ? null : (
            <span className="adm-pg-autosave" role="status">
              {statusText}
            </span>
          )}
          {siteButton}
          {mobile ? null : saveButton}
        </div>
      </header>

      {alerts.length ? <div className="adm-pg-alerts">{alerts}</div> : null}

      <Form<PageFormValues>
        form={form}
        name="page"
        layout="vertical"
        requiredMark={false}
        initialValues={start.values}
        disabled={deleted}
        scrollToFirstError={false}
        onValuesChange={() => setValues({ ...(form.getFieldsValue(true) as PageFormValues) })}
        onFinish={() => void save()}
        onFinishFailed={({ errorFields }) => {
          const first = errorFields[0]?.name[0];
          if (typeof first === 'string') {
            const target = fieldLang(first);
            if (target && target !== lang) setLang(target);
            window.setTimeout(() => scrollToField(first), 0);
          }
        }}
        className="adm-pg-form__body"
      >
        <div className="adm-pg-grid">
          <section className="adm-card adm-pg-main" aria-labelledby="adm-pg-text-title">
            <div className="adm-pg-main__bar">
              <h2 id="adm-pg-text-title" className="adm-pg-side__title">
                Sarlavha va matn
              </h2>
              <Segmented<EditorLang>
                aria-label="Til"
                value={lang}
                onChange={setLang}
                options={(['uz', 'ru'] as const).map((item) => ({
                  value: item,
                  label:
                    item === 'ru' && ruEnabled && ruIncomplete ? (
                      <span className="adm-pg-lang-tab">
                        {LANG_OPTIONS.ru}
                        <span className="adm-pg-lang adm-pg-lang--missing">RU yoʻq</span>
                      </span>
                    ) : (
                      LANG_OPTIONS[item]
                    ),
                }))}
              />
            </div>
            {lang === 'ru' ? (
              <p className="adm-pg-side__hint">
                {ruEnabled
                  ? 'Ruscha sarlavha yoki matn boʻlmasa, rus tilidagi saytda oʻzbekchasi chiqadi.'
                  : 'Rus tili sozlamalarda oʻchirilgan — saytda faqat oʻzbekcha chiqadi. Ruscha matn keyinga saqlanadi.'}
              </p>
            ) : null}
            {(['uz', 'ru'] as const).map((item) => {
              const suffix = item === 'uz' ? 'Uz' : 'Ru';
              const other: EditorLang = item === 'uz' ? 'ru' : 'uz';
              return (
                <div key={item} hidden={lang !== item} className="adm-pg-lang-pane">
                  <Form.Item
                    name={`title${suffix}`}
                    label={`Sarlavha (${LANG_SUFFIX[item]})`}
                    rules={[
                      ...(item === 'uz' ? [{ required: true, whitespace: true, message: 'Sarlavhani kiriting' }] : []),
                      { max: 200, message: 'Koʻpi bilan 200 belgi' },
                    ]}
                  >
                    <Input
                      maxLength={200}
                      placeholder={item === 'uz' ? 'Masalan, Qaytarish shartlari' : 'Например, Условия возврата'}
                    />
                  </Form.Item>
                  <Form.Item
                    name={`content${suffix}`}
                    label={`Sahifa matni (${LANG_SUFFIX[item]})`}
                    className="adm-pg-editor-item"
                  >
                    <RichEditor
                      label={`Sahifa matni (${LANG_SUFFIX[item]})`}
                      lang={item}
                      variant="page"
                      rows={12}
                      placeholder={
                        item === 'uz'
                          ? 'Sahifa matni: sarlavhalar, roʻyxatlar, jadval, rasm. «/» — blok qoʻshish'
                          : 'Текст страницы. «/» — добавить блок'
                      }
                      copyFrom={
                        item === 'ru'
                          ? { lang: other, get: () => form.getFieldValue(`content${other === 'uz' ? 'Uz' : 'Ru'}`) }
                          : undefined
                      }
                      onPendingChange={(count, info) => onEditorPending(`content${suffix}`, count, info)}
                    />
                  </Form.Item>
                </div>
              );
            })}
          </section>

          <div className="adm-pg-side">
            <section className="adm-card adm-pg-panel" aria-labelledby="adm-pg-publish-title">
              <h2 id="adm-pg-publish-title" className="adm-pg-side__title">
                Nashr
              </h2>
              <Form.Item name="status" label="Holat" className="adm-pg-tight">
                <Radio.Group
                  optionType="button"
                  buttonStyle="solid"
                  className="adm-pg-radio"
                  options={[
                    { value: 'PUBLISHED', label: 'Nashr etilgan' },
                    { value: 'DRAFT', label: 'Qoralama' },
                  ]}
                />
              </Form.Item>
              <p className="adm-pg-side__hint">
                {values.status === 'PUBLISHED'
                  ? 'Saytda ochiladi. Oʻzgarishlar «Saqlash» dan keyin 1 daqiqa ichida chiqadi.'
                  : 'Saytda ochilmaydi (404) — havolalar ham koʻrinmaydi.'}
              </p>
              <Form.Item name="showInFooter" valuePropName="checked" className="adm-pg-tight">
                <Checkbox className="adm-pg-checkbox">Footerda va telefon menyusida koʻrsatish</Checkbox>
              </Form.Item>
              {values.showInFooter && values.status !== 'PUBLISHED' ? (
                <p className="adm-pg-side__hint">Qoralama — nashr etilgach footerda koʻrinadi.</p>
              ) : null}
            </section>

            <section className="adm-card adm-pg-panel" aria-labelledby="adm-pg-url-title">
              <h2 id="adm-pg-url-title" className="adm-pg-side__title">
                Manzil
              </h2>
              {saved?.isSystem ? (
                <>
                  <div className="adm-pg-locked">
                    <LockIcon size={16} />
                    <span className="adm-pg-path">/page/{saved.slug}</span>
                  </div>
                  <p className="adm-pg-side__hint">
                    Doimiy sahifa: manzili oʻzgarmaydi va oʻchirilmaydi — sayt, footer va buyurtma formasi unga havola
                    qiladi.
                  </p>
                </>
              ) : (
                <Form.Item
                  name="slug"
                  label="Saytdagi manzil"
                  className="adm-pg-tight"
                  dependencies={['titleUz']}
                  rules={[
                    ({ getFieldValue }) => ({
                      validator: (_, value: string) => {
                        const typed = String(value ?? '');
                        // Bo'sh — sarlavhadan olinadi; bazadagi ustun 120 belgi (API sxemasi 200 ni o'tkazib yuboradi)
                        const auto = typed.trim() ? '' : slugFromTitle(String(getFieldValue('titleUz') ?? ''));
                        const text =
                          slugError(typed, PAGE_SLUG_PATTERN, PAGE_SLUG_MAX) ??
                          (auto.length > PAGE_SLUG_MAX
                            ? `Sarlavhadan olingan manzil ${PAGE_SLUG_MAX} belgidan uzun — qisqaroq manzil yozing`
                            : null);
                        return text ? Promise.reject(new Error(text)) : Promise.resolve();
                      },
                    }),
                  ]}
                  extra={
                    <>
                      <div>
                        {!slug
                          ? autoSlug
                            ? `Boʻsh qoldirsangiz — sarlavhadan: /page/${autoSlug}`
                            : 'Boʻsh qoldirsangiz — sarlavhadan olinadi'
                          : 'Kichik lotin harflari, raqam va «-»'}
                      </div>
                      {slugChanged && published ? (
                        <div className="adm-pg-warn-text">
                          Eski havola (/page/{saved.slug}) ishlamay qoladi — footer va menyu yangisini oladi.
                        </div>
                      ) : null}
                    </>
                  }
                >
                  <Input
                    prefix={<span className="adm-pg-slug-prefix">/page/</span>}
                    maxLength={PAGE_SLUG_MAX}
                    placeholder={autoSlug || 'qaytarish-shartlari'}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                </Form.Item>
              )}
            </section>

            <section className="adm-card adm-pg-panel" aria-labelledby="adm-pg-seo-title">
              <h2 id="adm-pg-seo-title" className="adm-pg-side__title">
                SEO
              </h2>
              {(['Uz', 'Ru'] as const).map((suffix) => (
                <div key={suffix} hidden={lang !== suffix.toLowerCase()}>
                  <Form.Item
                    name={`seoTitle${suffix}`}
                    label={`SEO sarlavha (${LANG_SUFFIX[suffix === 'Uz' ? 'uz' : 'ru']})`}
                    rules={[{ max: 200, message: 'Koʻpi bilan 200 belgi' }]}
                  >
                    <Input maxLength={200} placeholder="Boʻsh boʻlsa — sahifa sarlavhasi" />
                  </Form.Item>
                  <Form.Item
                    name={`seoDescription${suffix}`}
                    label={`SEO tavsif (${LANG_SUFFIX[suffix === 'Uz' ? 'uz' : 'ru']})`}
                    rules={[{ max: 500, message: 'Koʻpi bilan 500 belgi' }]}
                    className="adm-pg-tight"
                  >
                    <Input.TextArea
                      maxLength={500}
                      showCount
                      autoSize={{ minRows: 2, maxRows: 5 }}
                      placeholder="Qidiruv natijasida chiqadigan 1–2 gap"
                    />
                  </Form.Item>
                </div>
              ))}
            </section>

            {saved ? (
              <section className="adm-card adm-pg-panel" aria-label="Sahifani oʻchirish">
                {saved.isSystem ? (
                  <p className="adm-pg-side__hint adm-pg-locked">
                    <LockIcon size={16} />
                    <span>
                      Doimiy sahifani oʻchirib boʻlmaydi. Saytda koʻrinmasin desangiz, holatini «Qoralama» qiling.
                    </span>
                  </p>
                ) : (
                  <Button danger icon={<TrashIcon size={16} />} onClick={() => void remove()} disabled={saving}>
                    Sahifani oʻchirish
                  </Button>
                )}
              </section>
            ) : null}
          </div>
        </div>
      </Form>

      {mobile ? (
        <div className="adm-pg-savebar">
          <span className="adm-pg-autosave" role="status">
            {statusText}
          </span>
          {saveButton}
        </div>
      ) : null}
      {deleted ? (
        <p className="adm-pg-side__hint">
          <AlertIcon size={14} /> Sahifa oʻchirilgan — <Link to={LIST_PATH}>roʻyxatga qaytish</Link>
        </p>
      ) : null}
    </div>
  );
}
