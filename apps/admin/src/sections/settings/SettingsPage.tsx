import './settings.css';
import { Alert, App, Button, ConfigProvider, Form, Result, Skeleton } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, useLocation } from 'react-router';
import { ApiError, errorMessage, isAbortError } from '@/api/client';
import {
  fetchMetaCapi,
  fetchMetaFeed,
  fetchSettings,
  fetchTelegram,
  updateSettings,
  updateTelegram,
  type AllSettings,
  type MetaCapiOverview,
  type MetaFeedStatus,
  type MetaSettings,
  type SeoSettings,
  type SettingsPatches,
  type TelegramPatch,
  type TelegramSettings,
} from '@/api/settings';
import { SECTIONS } from '@/app/sections';
import { PageHeader } from '@/components/PageHeader';
import type { EditorPendingInfo } from '@/components/editor';
import { TOUCH_QUERY, useIsMobile, useMediaQuery } from '@/hooks/useMediaQuery';
import { apiFieldName, useScrollToField } from '@/hooks/useScrollToField';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { AdminsCard } from './AdminsCard';
import { DeliveryCard } from './DeliveryCard';
import { DeliveryTermsCard, type TermsLang } from './DeliveryTermsCard';
import { sameJson } from './editor-doc';
import { LanguagesCard } from './LanguagesCard';
import { MetaCard } from './MetaCard';
import { SETTINGS_ANCHOR } from './parts';
import { SeoCard } from './SeoCard';
import { ShopCard } from './ShopCard';
import {
  deliveryValues,
  FORM_SECTIONS,
  formValues,
  metaValues,
  SECTION_LABEL,
  seoValues,
  settingsPatches,
  shopValues,
  telegramValues,
  type FormSection,
  type SettingsFormValues,
} from './settings-form';
import { TelegramCard } from './TelegramCard';

const TITLE = 'Sozlamalar';
/** `/settings#…` bilan ochiladigan kartalar (tepadagi ogohlantirish, «Reklamaga tayyorlik») */
const ANCHORS: readonly string[] = Object.values(SETTINGS_ANCHOR);
const DESCRIPTION = 'Faqat Administrator rolida koʻrinadi';
const SAVE_LABEL = 'Oʻzgarishlarni saqlash';

interface Loaded {
  settings: AllSettings;
  telegram: TelegramSettings;
}

/** Sozlamalar (ADM-13): do'kon, bosh sahifa (Google), to'lov matni, adminlar, yetkazish narxlari, Meta, Telegram, tillar */
export default function SettingsPage() {
  const [attempt, setAttempt] = useState(0);
  // Natija qaysi urinishga tegishli: «Qayta yuklash» bosilgach eski xato ko'rinmaydi
  const [result, setResult] = useState<{ attempt: number; data: Loaded | null; error: unknown }>({
    attempt: 0,
    data: null,
    error: null,
  });

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([fetchSettings(controller.signal), fetchTelegram(controller.signal)]).then(
      ([settings, telegram]) => setResult({ attempt, data: { settings, telegram }, error: null }),
      (error: unknown) => {
        if (!isAbortError(error)) setResult({ attempt, data: null, error });
      },
    );
    return () => controller.abort();
  }, [attempt]);

  const data = result.data;
  const loadError = result.attempt === attempt ? result.error : null;

  if (data) return <SettingsForm initial={data} />;

  if (loadError) {
    // 403 — rol tushirilgan: sessiya qatlami rolni qayta o'qiydi, keyingi o'tishda «Ruxsat yoʻq»
    return (
      <>
        <PageHeader title={TITLE} description={DESCRIPTION} />
        <Result
          status="warning"
          title="Sozlamalar yuklanmadi"
          subTitle={errorMessage(loadError)}
          extra={
            <>
              <Button type="primary" onClick={() => setAttempt((value) => value + 1)}>
                Qayta yuklash
              </Button>
              {/* Jurnal sozlamalarga bog'liq emas — u ochilaversin */}
              <Link to={SECTIONS.auditLog.path} className="adm-st-result-link">
                Harakatlar jurnali
              </Link>
            </>
          }
        />
      </>
    );
  }

  return (
    <>
      <PageHeader title={TITLE} description={DESCRIPTION} />
      <div className="adm-st-layout" aria-busy="true" aria-label="Sozlamalar yuklanmoqda">
        <div className="adm-st-col adm-st-col--main">
          {[0, 1, 2].map((key) => (
            <div key={key} className="adm-st-card">
              <Skeleton active paragraph={{ rows: 4 }} />
            </div>
          ))}
        </div>
        <div className="adm-st-col adm-st-col--side">
          {[0, 1].map((key) => (
            <div key={key} className="adm-st-card">
              <Skeleton active paragraph={{ rows: 4 }} />
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

/** Bo'limlarni saqlash natijasi: muvaffaqiyatsizlari — xabar bilan */
interface SaveFailure {
  section: FormSection;
  message: string;
}

function SettingsForm({ initial }: { initial: Loaded }) {
  const [form] = Form.useForm<SettingsFormValues>();
  const { message } = App.useApp();
  const mobile = useIsMobile();
  const touch = useMediaQuery(TOUCH_QUERY) || mobile;
  const scrollToField = useScrollToField(form);
  // Maket: maydonlar 42 px (sensorli ekranda — umumiy 44 px)
  const controlHeight = touch ? 44 : 42;
  // antd to'q yashil asosdan xira-kulrang fon chiqaradi (#9ea8a2) — test natijalari uchun --adm-success-soft
  const theme = useMemo(
    () => ({ token: { controlHeight, colorSuccessBg: '#e6f2eb', colorSuccessBorder: '#b9d8c5' } }),
    [controlHeight],
  );

  const initialValues = useMemo(() => formValues(initial.settings, initial.telegram), [initial]);
  // Serverdagi (saqlangan) holat: o'zgarishlar shu bilan solishtiriladi
  const [baseline, setBaseline] = useState(initialValues);
  // save() o'qiydi (await'dan keyin ham eng so'nggi holat); faqat save() yangilaydi
  const baselineRef = useRef(baseline);
  const [savedMeta, setSavedMeta] = useState<MetaSettings>(initial.settings.meta);
  const [savedTelegram, setSavedTelegram] = useState<TelegramSettings>(initial.telegram);
  const [hasAddress, setHasAddress] = useState(Boolean(initial.settings.shop.address));
  // Telefon saqlangan bo'lsa — o'chirib bo'lmaydi (API); yangi bazada bo'sh — boshqa bo'limlarni saqlashga xalaqit bermasin
  const [hasPhone, setHasPhone] = useState(Boolean(initial.settings.shop.phone));
  const [replacingCapi, setReplacingCapi] = useState(false);
  const [replacingBot, setReplacingBot] = useState(false);
  const [termsLang, setTermsLang] = useState<TermsLang>('uz');
  const [saving, setSaving] = useState(false);
  const [failures, setFailures] = useState<SaveFailure[]>([]);
  const [savedOthers, setSavedOthers] = useState(false);

  const [overview, setOverview] = useState<MetaCapiOverview | null>(null);
  const [overviewError, setOverviewError] = useState<unknown>(null);
  const [feed, setFeed] = useState<MetaFeedStatus | null>(null);
  const [feedError, setFeedError] = useState<unknown>(null);

  const loadOverview = useCallback(async (signal?: AbortSignal) => {
    try {
      setOverview(await fetchMetaCapi(signal));
      setOverviewError(null);
    } catch (error) {
      if (!isAbortError(error)) setOverviewError(error);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchMetaCapi(controller.signal).then(setOverview, (error: unknown) => {
      if (!isAbortError(error)) setOverviewError(error);
    });
    // Feed holati: yasab bo'lmasa (503 — hali hech qachon yasalmagan) Meta kartasida sababi bilan ko'rinadi
    fetchMetaFeed(controller.signal).then(setFeed, (error: unknown) => {
      if (!isAbortError(error)) setFeedError(error);
    });
    return () => controller.abort();
  }, []);

  // `/settings#settings-meta` (tepadagi ogohlantirish, «Reklamaga tayyorlik») — o'sha kartaga. Faqat o'z kartalarimiz:
  // qo'lda yozilgan yoki kesilgan manzil (`#%`, `#%E0%A4`) dekodlanmaydi va sahifani yiqitmaydi
  const { hash } = useLocation();
  useEffect(() => {
    const anchor = hash.slice(1);
    if (ANCHORS.includes(anchor)) document.getElementById(anchor)?.scrollIntoView?.({ block: 'start' });
  }, [hash]);

  // Hamma qiymatlar, ko'rinmayotgan maydonlar ham (yopilgan token maydoni, boshqa tildagi matn)
  const values = Form.useWatch([], { form, preserve: true }) as SettingsFormValues | undefined;
  const patches = useMemo(() => settingsPatches(values, baseline), [values, baseline]);
  const dirty = Object.keys(patches).length > 0;
  // «To'lov va yetkazish» muharririda rasm/video yuklanmoqda yoki nusxa tozalanmoqda (natija hali matnda yo'q):
  // saqlash tugashini kutadi, sahifadan chiqishda so'raladi
  const editorPending = useRef<Record<string, number>>({});
  const waitingEditors = useRef(false);
  const [pendingInEditors, setPendingInEditors] = useState(0);
  useUnsavedChangesGuard(dirty || pendingInEditors > 0, {
    // «Chiqish» tanlandi: sahifa bir lahza ochiq qolsa ham, shu payt tugagan tozalash kutilgan saqlashni boshlamasin
    onLeave: () => {
      waitingEditors.current = false;
    },
  });
  const onEditorPending = useCallback(
    (field: string, count: number, info: EditorPendingInfo) => {
      editorPending.current[field] = count;
      const total = Object.values(editorPending.current).reduce((sum, item) => sum + item, 0);
      setPendingInEditors(total);
      // Muharrir yopildi (sahifadan chiqildi) — so'rovlari bekor qilindi: kutilgan saqlash ham bekor, «Chiqish» ni
      // tanlagan foydalanuvchining matni orqadan saqlanmasin
      if (info.cancelled) waitingEditors.current = false;
      if (total === 0 && waitingEditors.current) {
        waitingEditors.current = false;
        form.submit();
      }
    },
    [form],
  );

  const refreshTelegram = useCallback(async () => {
    try {
      setSavedTelegram(await fetchTelegram());
    } catch {
      // holat keyingi ochilishda yangilanadi
    }
  }, []);

  /**
   * Saqlangan token maydoni yopiladimi. Saqlash davomida boshqa token yozilgan bo'lsa — maydon ochiq qoladi
   * (yangi qiymat yo'qolmasin); saqlangan tokenning o'zi qolgan bo'lsa — tozalanadi (qayta yuborilmasin).
   */
  const closeSecret = (name: [FormSection, string], sent: string | undefined) => {
    const current = String(form.getFieldValue(name) ?? '').trim();
    if (current && current !== (sent ?? '').trim()) return false;
    if (current) form.setFieldValue(name, '');
    return true;
  };

  const save = async () => {
    if (saving) return;
    if (Object.values(editorPending.current).some((count) => count > 0)) {
      if (!waitingEditors.current) void message.info('Rasm yoki nusxa hali yuklanmoqda — tugashi bilan saqlanadi');
      waitingEditors.current = true;
      return;
    }
    const submitted = form.getFieldsValue(true) as SettingsFormValues;
    const toSave = settingsPatches(submitted, baselineRef.current);
    const sections = FORM_SECTIONS.filter((section) => toSave[section] !== undefined);
    if (!sections.length) {
      void message.info('Oʻzgarish yoʻq — hammasi saqlangan');
      return;
    }
    setSaving(true);
    setFailures([]);
    const results = await Promise.allSettled(
      sections.map((section) =>
        section === 'telegram'
          ? updateTelegram(toSave.telegram as TelegramPatch)
          : updateSettings(section, toSave[section] as SettingsPatches[typeof section]),
      ),
    );

    const nextBaseline: SettingsFormValues = { ...baselineRef.current };
    const fieldErrors: { name: (string | number)[]; errors: string[] }[] = [];
    const failed: SaveFailure[] = [];
    let metaSaved = false;

    results.forEach((result, index) => {
      const section = sections[index]!;
      if (result.status === 'rejected') {
        const error: unknown = result.reason;
        if (error instanceof ApiError && error.fields.length) {
          for (const { field, message: text } of error.fields) {
            fieldErrors.push({ name: [section, ...apiFieldName(field)], errors: [text] });
          }
          failed.push({ section, message: 'maydondagi xatoni tuzating' });
        } else {
          failed.push({ section, message: errorMessage(error) });
        }
        return;
      }
      const fresh = sectionValues(section, result.value);
      nextBaseline[section] = fresh as never;
      // Saqlash davomida maydon o'zgartirilmagan bo'lsa — serverdagi ko'rinishga (telefon formati, tozalangan matn)
      if (sameJson(form.getFieldValue(section), submitted[section])) form.setFieldValue(section, fresh);
      if (section === 'meta') {
        setSavedMeta(result.value as MetaSettings);
        if (closeSecret(['meta', 'capiToken'], submitted.meta.capiToken)) setReplacingCapi(false);
        metaSaved = true;
      }
      if (section === 'telegram') {
        setSavedTelegram(result.value as TelegramSettings);
        if (closeSecret(['telegram', 'botToken'], submitted.telegram.botToken)) setReplacingBot(false);
      }
      if (section === 'shop') {
        const shop = result.value as AllSettings['shop'];
        setHasAddress(Boolean(shop.address));
        setHasPhone(Boolean(shop.phone));
      }
    });

    baselineRef.current = nextBaseline;
    setBaseline(nextBaseline);
    setSaving(false);
    if (metaSaved) void loadOverview();

    if (fieldErrors.length) {
      form.setFields(fieldErrors);
      const first = fieldErrors[0]!.name;
      if (first[0] === 'deliveryTerms' && (first[1] === 'uz' || first[1] === 'ru')) setTermsLang(first[1]);
      window.setTimeout(() => scrollToField(first), 0);
    }
    if (failed.length) {
      setFailures(failed);
      setSavedOthers(failed.length < sections.length);
      if (!fieldErrors.length) void message.error('Baʼzi oʻzgarishlar saqlanmadi');
    } else {
      void message.success('Saqlandi. Saytda 1 daqiqa ichida yangilanadi');
    }
  };

  const saveButton = (
    <Button type="primary" loading={saving} onClick={() => form.submit()}>
      {SAVE_LABEL}
    </Button>
  );

  return (
    <ConfigProvider theme={theme}>
      <PageHeader title={TITLE} description={DESCRIPTION} actions={mobile ? undefined : saveButton} />
      {failures.length ? (
        <Alert
          type="error"
          showIcon
          role="alert"
          title={savedOthers ? 'Baʼzi oʻzgarishlar saqlanmadi, qolganlari saqlandi' : 'Oʻzgarishlar saqlanmadi'}
          description={
            <ul className="adm-st-failures">
              {failures.map((failure) => (
                <li key={failure.section}>
                  {SECTION_LABEL[failure.section]}: {failure.message}
                </li>
              ))}
            </ul>
          }
          closable={{ 'aria-label': 'Yopish' }}
          onClose={() => setFailures([])}
        />
      ) : null}
      <Form<SettingsFormValues>
        form={form}
        layout="vertical"
        requiredMark={false}
        initialValues={initialValues}
        onFinish={() => void save()}
        onFinishFailed={({ errorFields }) => {
          const first = errorFields[0]?.name;
          if (!first) return;
          if (first[0] === 'deliveryTerms' && (first[1] === 'uz' || first[1] === 'ru')) setTermsLang(first[1]);
          // Telefonda xato maydon ko'rinmay qolishi mumkin (pastki paneldan saqlanganda)
          window.setTimeout(() => scrollToField(first), 0);
        }}
        className={`adm-st-form${mobile ? ' adm-st-form--mobile' : ''}${touch ? ' adm-st-form--touch' : ''}`}
        style={{ '--adm-st-control-h': `${controlHeight}px` } as CSSProperties}
        aria-label={TITLE}
      >
        <div className="adm-st-layout">
          <div className="adm-st-col adm-st-col--main">
            <ShopCard hasAddress={hasAddress} hasPhone={hasPhone} />
            <SeoCard />
            <DeliveryTermsCard lang={termsLang} onLangChange={setTermsLang} onPendingChange={onEditorPending} />
            <AdminsCard />
            <DeliveryCard />
          </div>
          <div className="adm-st-col adm-st-col--side">
            <MetaCard
              saved={savedMeta}
              dirty={patches.meta !== undefined}
              overview={overview}
              overviewError={overviewError}
              onOverview={setOverview}
              feed={feed}
              feedError={feedError}
              replacingToken={replacingCapi}
              onReplacingToken={setReplacingCapi}
            />
            <TelegramCard
              saved={savedTelegram}
              replacingToken={replacingBot}
              onReplacingToken={setReplacingBot}
              onTested={() => void refreshTelegram()}
              scrollToField={scrollToField}
            />
            <LanguagesCard />
          </div>
        </div>
        {mobile ? (
          <div className="adm-st-savebar">
            <span className="adm-st-savebar__state" aria-live="polite">
              {dirty ? 'Saqlanmagan oʻzgarishlar bor' : 'Hammasi saqlangan'}
            </span>
            {saveButton}
          </div>
        ) : null}
      </Form>
    </ConfigProvider>
  );
}

/** Saqlangan bo'limning forma ko'rinishi (server javobidan) */
function sectionValues(section: FormSection, value: unknown): SettingsFormValues[FormSection] {
  switch (section) {
    case 'shop':
      return shopValues(value as AllSettings['shop']);
    case 'seo':
      return seoValues(value as SeoSettings);
    case 'delivery':
      return deliveryValues(value as AllSettings['delivery']);
    case 'deliveryTerms': {
      const terms = value as AllSettings['deliveryTerms'];
      return { uz: terms.uz ?? null, ru: terms.ru ?? null };
    }
    case 'meta':
      return metaValues(value as MetaSettings);
    case 'languages':
      return { ruEnabled: (value as AllSettings['languages']).ruEnabled !== false };
    case 'telegram':
      return telegramValues(value as TelegramSettings);
  }
}
