import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { TelegramApi } from './telegram.api.js';
import { TelegramError, TelegramErrorKind } from './telegram.errors.js';

const TOKEN = '123456789:AAFakeTokenForUnitTestsOnly_abcdefghijk';

/** Telegram Bot API o'rnida mahalliy server: haqiqiy HTTP so'rov, javobni test belgilaydi */
let server: Server;
let baseUrl: string;
let reply: (req: IncomingMessage, body: Record<string, unknown>) => { status: number; json?: unknown; delayMs?: number };
const requests: { url: string; body: Record<string, unknown> }[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk: Buffer) => (raw += chunk.toString()));
    req.on('end', () => {
      const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      requests.push({ url: req.url ?? '', body });
      const answer = reply(req, body);
      setTimeout(() => {
        res.writeHead(answer.status, { 'content-type': 'application/json' });
        res.end(answer.json === undefined ? '' : JSON.stringify(answer.json));
      }, answer.delayMs ?? 0);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

const api = (url = baseUrl) => new TelegramApi({ get: () => url } as unknown as ConfigService<Env, true>);

async function failure(run: Promise<unknown>): Promise<TelegramError> {
  const error = await run.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(TelegramError);
  return error as TelegramError;
}

describe('TelegramApi (haqiqiy HTTP)', () => {
  it('sendMessage: oddiy matn (parse_mode yo‘q — ismdagi <b> va _ xabarni buzmaydi), havola oldindan ko‘rinmaydi', async () => {
    reply = () => ({ status: 200, json: { ok: true, result: { message_id: 5, chat: { id: -100123, type: 'supergroup', title: 'Nafis' } } } });
    const sent = await api().sendMessage(TOKEN, '-100123', 'Mijoz: Aziz <b>Karimov</b>_');
    expect(sent).toMatchObject({ message_id: 5, chat: { title: 'Nafis' } });
    const request = requests.at(-1)!;
    expect(request.url).toBe(`/bot${TOKEN}/sendMessage`);
    expect(request.body).toEqual({ chat_id: '-100123', text: 'Mijoz: Aziz <b>Karimov</b>_', link_preview_options: { is_disabled: true } });
    expect(request.body).not.toHaveProperty('parse_mode');
  });

  it('429 → RATE_LIMITED va kutish vaqti', async () => {
    reply = () => ({ status: 429, json: { ok: false, error_code: 429, description: 'Too Many Requests: retry after 3', parameters: { retry_after: 3 } } });
    const error = await failure(api().sendMessage(TOKEN, '-100123', 'x'));
    expect(error).toMatchObject({ kind: TelegramErrorKind.RateLimited, retryAfterSeconds: 3 });
  });

  it('403 bot chiqarilgan → BOT_REMOVED; xato matnida token yo‘q', async () => {
    reply = () => ({ status: 403, json: { ok: false, error_code: 403, description: 'Forbidden: bot was kicked from the supergroup chat' } });
    const error = await failure(api().sendMessage(TOKEN, '-100123', 'x'));
    expect(error.kind).toBe(TelegramErrorKind.BotRemoved);
    expect(`${error.message} ${error.stack} ${JSON.stringify(error.details)}`).not.toContain(TOKEN);
  });

  it('getMe 401 → UNAUTHORIZED', async () => {
    reply = () => ({ status: 401, json: { ok: false, error_code: 401, description: 'Unauthorized' } });
    expect((await failure(api().getMe(TOKEN))).kind).toBe(TelegramErrorKind.Unauthorized);
  });

  it('JSON bo‘lmagan 502 → SERVER (vaqtinchalik)', async () => {
    reply = () => ({ status: 502 });
    expect(await failure(api().sendMessage(TOKEN, '-100123', 'x'))).toMatchObject({ kind: TelegramErrorKind.Server, temporary: true });
  });

  it('server javob bermaydi → NETWORK; manzil (token bilan) xatoga tushmaydi', async () => {
    reply = () => ({ status: 200, json: { ok: true, result: {} }, delayMs: 2_000 });
    const error = await failure(api().call(TOKEN, 'sendMessage', {}, 200));
    expect(error).toMatchObject({ kind: TelegramErrorKind.Network, temporary: true });
    expect(error.message).toBe('Telegram bilan aloqa yoʻq (javob kelmadi)');
    expect(error.message).not.toContain(TOKEN);
  });

  it('ulanib bo‘lmaydi → NETWORK', async () => {
    const error = await failure(api('http://127.0.0.1:9').sendMessage(TOKEN, '-100123', 'x'));
    expect(error.kind).toBe(TelegramErrorKind.Network);
    expect(error.message).not.toContain(TOKEN);
  });
});
