import { z } from 'zod';

/** BotFather bergan token: `123456789:AA…` */
export const BOT_TOKEN = /^\d{5,15}:[A-Za-z0-9_-]{30,64}$/;
/** Guruh ID'si (supergroup uchun -100… bilan boshlanadi) yoki kanal nomi @… */
export const CHAT_ID = /^(-?\d{5,20}|@[A-Za-z][A-Za-z0-9_]{4,31})$/;

const botToken = z
  .string({ error: 'Bot tokenini kiriting' })
  .trim()
  .regex(BOT_TOKEN, "Bot tokeni ko'rinishi noto'g'ri: BotFather bergan to'liq satrni kiriting (123456789:AA… ko'rinishida)");
const chatId = z
  .string({ error: 'Guruh chat ID’sini kiriting' })
  .trim()
  .regex(CHAT_ID, "Chat ID noto'g'ri: guruh ID'si raqam bo'ladi, odatda -100 bilan boshlanadi (masalan, -1001234567890)");

export const updateTelegramSchema = z
  .strictObject({
    /** Yangi token; `null` — sozlamalardan o'chirish. Berilmasa — o'zgarmaydi */
    botToken: botToken.nullable().optional(),
    chatId: chatId.nullable().optional(),
    notifyNewOrder: z.boolean().optional(),
    notifyLowStock: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: "Kamida bitta maydonni o'zgartiring" });
export type UpdateTelegramBody = z.infer<typeof updateTelegramSchema>;

/** Saqlamasdan oldin sinab ko'rish mumkin: berilgan qiymat, bo'lmasa saqlangani */
export const testTelegramSchema = z.strictObject({ botToken: botToken.optional(), chatId: chatId.optional() });
export type TestTelegramBody = z.infer<typeof testTelegramSchema>;
