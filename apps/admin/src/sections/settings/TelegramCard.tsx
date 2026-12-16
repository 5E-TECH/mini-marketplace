import { Alert, Button, Checkbox, Form, Input } from 'antd';
import { useState } from 'react';
import { ApiError, errorMessage } from '@/api/client';
import {
  TELEGRAM_REJECTED,
  TELEGRAM_UNAVAILABLE,
  testTelegram,
  type TelegramSettings,
  type TelegramTestResult,
} from '@/api/settings';
import { ErrorCode } from '@/api/types';
import { apiFieldName } from '@/hooks/useScrollToField';
import { fullTime } from './format';
import { savedHint, SecretField, SETTINGS_ANCHOR, SettingsCard, StatusBadge, trimValue } from './parts';
import { MESSAGES, PATTERNS } from './settings-form';

type TestResult = { type: 'success' | 'warning' | 'error'; title: string; text?: string };

interface TelegramCardProps {
  saved: TelegramSettings;
  replacingToken: boolean;
  onReplacingToken(value: boolean): void;
  /** Saqlangan sozlama bilan test muvaffaqiyatli — holat (bot nomi, guruh) qayta o'qiladi */
  onTested(): void;
  /** Server maydon xatosi qo'yilgandan keyin o'sha maydonga o'tish */
  scrollToField(name: (string | number)[]): void;
}

function retryText(error: ApiError): string | undefined {
  const seconds = Number(error.details.retryAfterSeconds);
  return Number.isFinite(seconds) && seconds > 0
    ? `${Math.ceil(seconds)} soniyadan keyin qayta urinib koʻring`
    : undefined;
}

/** Telegram bildirishnomalar: bot tokeni, guruh, xabar turlari, «Test xabar» (TC6) */
export function TelegramCard({ saved, replacingToken, onReplacingToken, onTested, scrollToField }: TelegramCardProps) {
  const form = Form.useFormInstance();
  const chatId = Form.useWatch(['telegram', 'chatId']) as string | undefined;
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);

  const state = saved.status.state;
  const badge =
    state === 'OK' ? (
      <StatusBadge tone="success">Ulangan</StatusBadge>
    ) : state === 'FAILING' ? (
      <StatusBadge tone="danger">Xato</StatusBadge>
    ) : saved.botToken.set && saved.chatId ? null : (
      <StatusBadge tone="neutral">Ulanmagan</StatusBadge>
    );

  const runTest = async () => {
    const tokenName = ['telegram', 'botToken'];
    const chatName = ['telegram', 'chatId'];
    try {
      await form.validateFields([tokenName, chatName]);
    } catch {
      return;
    }
    const botToken = String(form.getFieldValue(tokenName) ?? '').trim();
    const typedChat = String(form.getFieldValue(chatName) ?? '').trim();
    // Saqlanmagan qiymat bo'lsa — o'sha bilan sinaladi (saqlamasdan); bo'lmasa saqlangani
    const body = {
      ...(botToken ? { botToken } : {}),
      ...(typedChat && typedChat !== (saved.chatId ?? '') ? { chatId: typedChat } : {}),
    };
    const unsaved = Object.keys(body).length > 0;
    setTesting(true);
    setResult(null);
    try {
      const sent: TelegramTestResult = await testTelegram(body);
      const where = sent.chat.title ? `«${sent.chat.title}» guruhiga` : 'guruhga';
      const bot = sent.bot.username ? ` (@${sent.bot.username})` : '';
      setResult({
        type: 'success',
        title: `Test xabar ${where} yuborildi${bot}`,
        text: unsaved
          ? 'Guruhni tekshiring. Yangi qiymatlar hali saqlanmagan — «Oʻzgarishlarni saqlash» ni bosing.'
          : 'Guruhni tekshiring.',
      });
      if (!unsaved) onTested();
    } catch (error) {
      // Saqlangan sozlama rad etilsa server holatni «xato» qilib yozadi — kartadagi holat ham yangilansin
      if (!unsaved && error instanceof ApiError && error.code !== ErrorCode.TooManyRequests) onTested();
      if (error instanceof ApiError && error.fields.length) {
        const fields = error.fields;
        // Saqlangan token rad etildi — almashtirish maydonini ochamiz (xato shu maydon ostida ko'rinadi)
        if (fields.some((item) => item.field === 'botToken') && !replacingToken && saved.botToken.set) {
          onReplacingToken(true);
        }
        // Maydon endi ochilgan bo'lsa, u chizilgandan keyin
        window.setTimeout(() => {
          form.setFields(
            fields.map(({ field, message }) => ({ name: ['telegram', ...apiFieldName(field)], errors: [message] })),
          );
          scrollToField(['telegram', ...apiFieldName(fields[0]!.field)]);
        }, 0);
      }
      if (error instanceof ApiError && error.code === ErrorCode.TooManyRequests) {
        setResult({ type: 'warning', title: error.message, text: retryText(error) });
      } else if (error instanceof ApiError && error.code === TELEGRAM_UNAVAILABLE) {
        setResult({ type: 'warning', title: 'Telegram javob bermadi', text: error.message });
      } else if (error instanceof ApiError && error.code === TELEGRAM_REJECTED) {
        setResult({ type: 'error', title: 'Telegram rad etdi', text: error.message });
      } else if (error instanceof ApiError && error.code === ErrorCode.Validation) {
        setResult({ type: 'error', title: 'Bot tokeni va guruh chat IDʼsini kiriting' });
      } else {
        setResult({ type: 'error', title: 'Test xabar yuborilmadi', text: errorMessage(error) });
      }
    } finally {
      setTesting(false);
    }
  };

  const tokenNote =
    saved.botToken.source === 'env'
      ? `Server sozlamasidagi token ishlatilmoqda (oxirgi 4 belgisi ${(saved.botToken.hint ?? '').replace(/^…/, '')}). Bu yerda kiritilgan token undan ustun.`
      : saved.botUsername
        ? `Bot: @${saved.botUsername}. Token koʻrsatilmaydi va nusxalab boʻlmaydi — faqat almashtiriladi.`
        : undefined;

  return (
    <SettingsCard id={SETTINGS_ANCHOR.telegram} title="Telegram bildirishnomalar" aside={badge}>
      <SecretField
        name={['telegram', 'botToken']}
        label="Bot tokeni"
        saved={saved.botToken}
        replacing={replacingToken}
        onReplacingChange={onReplacingToken}
        placeholder="123456789:AA…"
        savedNote={tokenNote}
        rules={[{ pattern: PATTERNS.botToken, message: MESSAGES.botToken }]}
        extra={saved.botToken.set ? 'Yangi token saqlanmaguncha eskisi ishlayveradi' : 'BotFather bergan token'}
      />
      <Form.Item
        name={['telegram', 'chatId']}
        label="Guruh (chat ID)"
        rules={[{ pattern: PATTERNS.chatId, message: MESSAGES.chatId }]}
        normalize={trimValue}
        extra={
          savedHint(chatId, saved.chatId ?? '') ??
          (saved.chatTitle ? `Guruh: ${saved.chatTitle}` : 'Odatda -100 bilan boshlanadi')
        }
      >
        <Input inputMode="text" placeholder="-1001234567890" autoComplete="off" spellCheck={false} />
      </Form.Item>
      <div className="adm-st-checks">
        <Form.Item name={['telegram', 'notifyNewOrder']} valuePropName="checked" className="adm-st-check">
          <Checkbox>Yangi buyurtma</Checkbox>
        </Form.Item>
        <Form.Item name={['telegram', 'notifyLowStock']} valuePropName="checked" className="adm-st-check">
          <Checkbox>Mahsulot qoldigʻi {saved.lowStockThreshold} tadan kam</Checkbox>
        </Form.Item>
      </div>

      {state === 'FAILING' && saved.status.error ? (
        <Alert
          type="error"
          showIcon
          title="Xabarlar yuborilmayapti"
          description={
            // Server matni — tepadagi ogohlantirish bilan bir xil (m4-rv-01): tizim hozir nima qilayotgani, eskirgan
            // «3 soniya» yoki hech kim tuzatmaydigan narsaga «tuzatilgach»siz
            <>
              {saved.status.error.message ?? 'Telegram xatosi'}
              {saved.status.error.since ? ` (${fullTime(saved.status.error.since)} dan beri)` : ''}.{' '}
              {saved.status.error.note ?? 'Buyurtmalar saqlanmoqda'}.
            </>
          }
        />
      ) : state === 'OK' && saved.status.lastSuccessAt ? (
        <p className="adm-st-help">Oxirgi xabar yetib bordi: {fullTime(saved.status.lastSuccessAt)}</p>
      ) : null}

      <Button block color="primary" variant="outlined" loading={testing} onClick={() => void runTest()}>
        Test xabar yuborish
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
        ) : null}
      </div>
    </SettingsCard>
  );
}
