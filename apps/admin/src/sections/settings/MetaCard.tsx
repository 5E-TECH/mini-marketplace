import { Alert, App, Button, Form, Input } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { errorMessage, isAbortError } from '@/api/client';
import {
  fetchMetaCapi,
  retryMetaCapi,
  sendMetaTestEvent,
  type MetaCapiOverview,
  type MetaCapiStatus,
  type MetaFeedStatus,
  type MetaSettings,
} from '@/api/settings';
import { formatCount, timeAgo } from './format';
import { CopyIcon, savedHint, SecretField, SettingsCard, StatusBadge, trimValue } from './parts';
import { MESSAGES, PATTERNS } from './settings-form';

/** «Test hodisa» natijasini kutish: navbat ishchisi hodisani odatda 1–3 s da yuboradi */
export const META_TEST_POLL = { intervalMs: 1_500, timeoutMs: 20_000 };

type TestResult = { type: 'success' | 'info' | 'warning' | 'error'; title: string; text?: string };

const KIND_TEXT: Record<NonNullable<MetaCapiStatus['kind']>, string> = {
  TOKEN: 'Conversions API tokeni notoʻgʻri yoki muddati oʻtgan — yangi token kiriting',
  REQUEST: 'Meta hodisani qabul qilmadi — Pixel ID va Test Events kodini tekshiring',
  TEMPORARY: 'Meta javob bermayapti — hodisalar navbatda, qayta yuboriladi',
};

const failureText = (status: MetaCapiStatus) => (status.kind ? KIND_TEXT[status.kind] : 'Hodisalar yuborilmayapti');

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      window.clearTimeout(timer);
      reject(new DOMException('aborted', 'AbortError'));
    });
  });

function newEventId(): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return `admin-test-${random}`;
}

interface MetaCardProps {
  /** Saqlangan qiymatlar (test shu bilan yuboriladi) */
  saved: MetaSettings;
  /** Meta maydonlarida saqlanmagan o'zgarish bor */
  dirty: boolean;
  overview: MetaCapiOverview | null;
  overviewError: unknown;
  onOverview(overview: MetaCapiOverview): void;
  feed: MetaFeedStatus | null;
  replacingToken: boolean;
  onReplacingToken(value: boolean): void;
}

/** Meta · Instagram va Facebook: Pixel, Conversions API, katalog feed, test hodisa (TC5) */
export function MetaCard({
  saved,
  dirty,
  overview,
  overviewError,
  onOverview,
  feed,
  replacingToken,
  onReplacingToken,
}: MetaCardProps) {
  const { message } = App.useApp();
  const pixelId = Form.useWatch(['meta', 'pixelId']) as string | undefined;
  const testEventCode = Form.useWatch(['meta', 'testEventCode']) as string | undefined;
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);
  const [retrying, setRetrying] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const configured = Boolean(saved.pixelId && saved.capiToken.set && !saved.capiToken.unreadable);
  const failing = overview?.status.state === 'FAILING';
  const badge = !configured ? (
    <StatusBadge tone="neutral">Ulanmagan</StatusBadge>
  ) : failing ? (
    <StatusBadge tone="danger">Xato</StatusBadge>
  ) : (
    <StatusBadge tone="success">Ulangan</StatusBadge>
  );

  const runTest = async () => {
    if (dirty) {
      setResult({
        type: 'warning',
        title: 'Avval oʻzgarishlarni saqlang',
        text: 'Test hodisa saqlangan Pixel ID, token va Test Events kodi bilan yuboriladi.',
      });
      return;
    }
    if (!configured) {
      setResult({ type: 'warning', title: 'Avval Pixel ID va Conversions API tokenini kiriting va saqlang' });
      return;
    }
    if (!saved.testEventCode) {
      setResult({
        type: 'warning',
        title: 'Test Events kodini kiriting va saqlang',
        text: 'Events Manager › Data sources › Pixel › Test events oynasidagi kod. Busiz test hodisa reklama statistikasiga tushadi.',
      });
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setTesting(true);
    setResult(null);
    let accepted = false;
    try {
      const before = await fetchMetaCapi(controller.signal);
      const sent = await sendMetaTestEvent(newEventId());
      accepted = sent.accepted;
      if (!sent.accepted) {
        setResult({
          type: 'error',
          title: 'Hodisa yuborilmadi',
          text:
            sent.reason === 'not_configured'
              ? 'Server Pixel ID yoki tokenni topmadi — sahifani yangilab, qayta saqlang.'
              : sent.reason === 'foreign_url'
                ? 'Admin paneldagi sayt manzili (VITE_SITE_URL) serverdagi SITE_URL bilan bir xil emas.'
                : 'Server soʻrovni bot deb hisobladi — oddiy brauzerdan urinib koʻring.',
        });
        return;
      }
      const deadline = Date.now() + META_TEST_POLL.timeoutMs;
      let latest = before;
      while (Date.now() < deadline) {
        await wait(META_TEST_POLL.intervalMs, controller.signal);
        latest = await fetchMetaCapi(controller.signal);
        onOverview(latest);
        if (latest.status.lastSuccessAt && latest.status.lastSuccessAt !== before.status.lastSuccessAt) {
          setResult({
            type: 'success',
            title: 'Meta hodisani qabul qildi',
            text: `Events Manager › Test events oynasida «PageView» (Server) koʻrinadi. Test kodi: ${saved.testEventCode}. Tekshirib boʻlgach kodni oʻchiring.`,
          });
          return;
        }
        const changed =
          latest.status.state === 'FAILING' &&
          (before.status.state !== 'FAILING' ||
            latest.status.kind !== before.status.kind ||
            latest.status.message !== before.status.message);
        if (changed) {
          setResult({ type: 'error', title: failureText(latest.status), text: latest.status.message ?? undefined });
          return;
        }
      }
      setResult(
        latest.status.state === 'FAILING'
          ? { type: 'error', title: failureText(latest.status), text: latest.status.message ?? undefined }
          : {
              type: 'info',
              title: 'Hodisa navbatga qoʻyildi, lekin hali yuborilmadi',
              text: 'Birozdan keyin Events Manager › Test events oynasini tekshiring.',
            },
      );
    } catch (error) {
      if (isAbortError(error)) return;
      setResult(
        accepted
          ? {
              // Hodisa navbatda — faqat natijasini kuzatib bo'lmadi; qayta yuborish shart emas
              type: 'info',
              title: 'Hodisa yuborildi, natijasini tekshirib boʻlmadi',
              text: `Events Manager › Test events oynasini tekshiring. (${errorMessage(error)})`,
            }
          : { type: 'error', title: 'Test hodisa yuborilmadi', text: errorMessage(error) },
      );
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setTesting(false);
      }
    }
  };

  const retry = async () => {
    setRetrying(true);
    try {
      const { retried, expired } = await retryMetaCapi();
      void message.success(
        expired
          ? `${retried} ta hodisa qayta yuborildi, ${expired} tasi eskirgan (7 kundan oshgan)`
          : `${retried} ta hodisa qayta yuborildi`,
      );
      onOverview(await fetchMetaCapi());
    } catch (error) {
      void message.error(errorMessage(error));
    } finally {
      setRetrying(false);
    }
  };

  const copyFeed = async () => {
    if (!feed) return;
    try {
      await navigator.clipboard.writeText(feed.url);
      void message.success('Feed manzili nusxalandi');
    } catch {
      void message.error('Nusxalab boʻlmadi — manzilni belgilab, oʻzingiz nusxalang');
    }
  };

  return (
    <SettingsCard title="Meta · Instagram va Facebook" aside={badge}>
      <Form.Item
        name={['meta', 'pixelId']}
        label="Pixel ID"
        rules={[{ pattern: PATTERNS.pixelId, message: MESSAGES.pixelId }]}
        normalize={trimValue}
        extra={savedHint(pixelId, saved.pixelId ?? '')}
      >
        <Input inputMode="numeric" placeholder="123456789012345" autoComplete="off" spellCheck={false} />
      </Form.Item>
      <SecretField
        name={['meta', 'capiToken']}
        label="Conversions API tokeni"
        saved={saved.capiToken}
        replacing={replacingToken}
        onReplacingChange={onReplacingToken}
        placeholder="EAAG…"
        rules={[
          { min: 20, message: MESSAGES.capiTokenShort },
          { max: 500, message: 'Koʻpi bilan 500 belgi' },
          { pattern: /^\S*$/, message: MESSAGES.capiTokenSpace },
        ]}
        extra={
          saved.capiToken.set
            ? 'Yangi token saqlanmaguncha eskisi ishlayveradi'
            : 'Events Manager › Settings › Conversions API'
        }
      />
      <Form.Item
        name={['meta', 'testEventCode']}
        label="Test Events kodi"
        rules={[{ pattern: PATTERNS.testEventCode, message: MESSAGES.testEventCode }]}
        normalize={trimValue}
        extra={
          savedHint(testEventCode, saved.testEventCode ?? '') ??
          'Kiritilsa server hodisalari Events Manager › Test events oynasiga tushadi. Tekshirib boʻlgach oʻchiring.'
        }
      >
        <Input placeholder="TEST12345" autoComplete="off" spellCheck={false} autoCapitalize="characters" />
      </Form.Item>
      <Form.Item
        name={['meta', 'domainVerification']}
        label="Domen tasdiqlash kodi"
        rules={[{ pattern: PATTERNS.domainVerification, message: MESSAGES.domainVerification }]}
        normalize={trimValue}
        extra="Business Manager › Brand safety › Domains: meta-teg kodi (facebook-domain-verification)"
      >
        <Input autoComplete="off" spellCheck={false} autoCapitalize="off" />
      </Form.Item>

      {feed ? (
        <div className="adm-st-feed">
          <span className="adm-st-field-label">Katalog feed manzili</span>
          <div className="adm-st-feed__row">
            <code className="adm-st-feed__url">{feed.url.replace(/^https?:\/\//, '')}</code>
            <Button icon={<CopyIcon />} aria-label="Feed manzilini nusxalash" onClick={() => void copyFeed()} />
          </div>
        </div>
      ) : null}

      <dl className="adm-st-facts">
        <div>
          <dt>Katalogdagi mahsulotlar</dt>
          <dd>
            {feed
              ? `${formatCount(feed.items)} ta${feed.excludedCount ? ` (${formatCount(feed.excludedCount)} tasi tushmadi)` : ''}`
              : '—'}
          </dd>
        </div>
        <div>
          <dt>Oxirgi hodisa</dt>
          <dd>{overview?.status.lastSuccessAt ? timeAgo(overview.status.lastSuccessAt) : '—'}</dd>
        </div>
        {overview && overview.queue.failed > 0 ? (
          <div>
            <dt>Yuborilmagan hodisalar</dt>
            <dd>
              {formatCount(overview.queue.failed)} ta{' '}
              <Button type="link" size="small" loading={retrying} onClick={() => void retry()}>
                Qayta yuborish
              </Button>
            </dd>
          </div>
        ) : null}
      </dl>

      {overviewError ? (
        <Alert
          type="warning"
          showIcon
          title="Conversions API holati yuklanmadi"
          description={errorMessage(overviewError)}
        />
      ) : failing && overview ? (
        <Alert
          type="error"
          showIcon
          title={failureText(overview.status)}
          description={overview.status.message ?? undefined}
        />
      ) : null}

      <Button block color="primary" variant="outlined" loading={testing} onClick={() => void runTest()}>
        Test hodisa yuborish
      </Button>
      <div aria-live="polite" className="adm-st-result">
        {result ? (
          <Alert
            type={result.type}
            showIcon
            title={result.title}
            description={result.text}
            role={result.type === 'error' ? 'alert' : 'status'}
          />
        ) : testing ? (
          <p className="adm-st-help">Hodisa yuborildi, Meta javobini kutyapmiz…</p>
        ) : null}
      </div>
    </SettingsCard>
  );
}
