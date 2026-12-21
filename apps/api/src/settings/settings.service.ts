import { createHash } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditService } from '../audit/audit.service.js';
import { AppException, ValidationException } from '../common/errors.js';
import { SecretBox } from '../common/secret-box.js';
import { toFieldErrors } from '../common/validation.js';
import type { Env } from '../config/env.js';
import { EditorService } from '../editor/editor.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type SettingSection, SETTING_SECTIONS } from './settings.schemas.js';

type Json = Record<string, unknown>;

/** Bazada yozuv bo'lmasa — shu qiymatlar */
export const SETTING_DEFAULTS: Record<SettingSection, Json> = {
  shop: { name: 'Tarvuz market', phone: null, telegram: null, instagram: null, facebook: null, youtube: null, tiktok: null, address: null, workingHours: null },
  delivery: { tashkentCity: null, tashkentRegion: null, otherRegions: null, freeFrom: null, pickupAddress: null },
  deliveryTerms: { uz: null, ru: null },
  announcement: { enabled: false, textUz: null, textRu: null, path: null },
  meta: { pixelId: null, domainVerification: null, testEventCode: null },
  languages: { ruEnabled: true },
  inventory: { lowStockThreshold: 3 },
  orderPage: { benefits: [], faq: [] },
  seo: { seoTitleUz: null, seoTitleRu: null, seoDescriptionUz: null, seoDescriptionRu: null },
};

const marker = (value: unknown) => (value === null || value === undefined ? null : `#${createHash('sha1').update(JSON.stringify(value)).digest('hex').slice(0, 8)}`);

/**
 * Sozlamalar (faqat Administrator). Har bo'lim alohida yangilanadi — faqat yuborilgan maydonlar.
 * Maxfiy qiymatlar (Meta CAPI tokeni) bazada shifrlangan, javob va jurnalda ko'rinmaydi.
 */
@Injectable()
export class SettingsService {
  private readonly box: SecretBox;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    config: ConfigService<Env, true>,
    private readonly editor: EditorService,
  ) {
    this.box = new SecretBox(config.get('AUTH_SECRET', { infer: true }));
  }

  /** Bazadagi qiymat standartlar bilan to'ldirilgan (maxfiy maydonlar shifrlangan holda) */
  async raw(section: SettingSection): Promise<Json> {
    const row = await this.prisma.setting.findUnique({ where: { key: section } });
    return { ...SETTING_DEFAULTS[section], ...((row?.value ?? {}) as Json) };
  }

  async rawMany<K extends SettingSection>(sections: K[]): Promise<Record<K, Json>> {
    const rows = await this.prisma.setting.findMany({ where: { key: { in: sections } } });
    return Object.fromEntries(sections.map((section) => [section, { ...SETTING_DEFAULTS[section], ...((rows.find((row) => row.key === section)?.value ?? {}) as Json) }])) as Record<K, Json>;
  }

  async all() {
    const sections = Object.keys(SETTING_SECTIONS) as SettingSection[];
    const values = await this.rawMany(sections);
    return Object.fromEntries(sections.map((section) => [section, this.view(section, values[section])]));
  }

  async get(section: SettingSection) {
    return this.view(section, await this.raw(section));
  }

  /** Meta CAPI tokeni (META kartasi ishlatadi) */
  async metaCapiToken(): Promise<string | null> {
    return this.box.open((await this.raw('meta')).capiTokenEnc as string | undefined);
  }

  /** Conversions API ulanishi (META-03): Pixel ID, token va Test Events kodi. Pixel yoki token bo'lmasa — null */
  async metaCapi(): Promise<{ pixelId: string; token: string; testEventCode: string | null } | null> {
    const meta = await this.raw('meta');
    const token = this.box.open(meta.capiTokenEnc as string | undefined);
    const pixelId = typeof meta.pixelId === 'string' ? meta.pixelId : null;
    if (!pixelId || !token) return null;
    return { pixelId, token, testEventCode: typeof meta.testEventCode === 'string' ? meta.testEventCode : null };
  }

  async update(section: SettingSection, input: unknown) {
    const parsed = SETTING_SECTIONS[section].schema.safeParse(input);
    if (!parsed.success) throw new ValidationException(toFieldErrors(parsed.error.issues));
    let body = parsed.data as Json;
    if (!Object.keys(body).length) throw new AppException(HttpStatus.BAD_REQUEST, 'NOTHING_TO_UPDATE', 'Kamida bitta maydonni oʻzgartiring');
    // Muharrir matni: XSS tozalash, HTML → hujjat (BE-13)
    if (section === 'deliveryTerms') body = this.editor.cleanFields(body, ['uz', 'ru']);

    const { before, after } = await this.prisma.$transaction(async (tx) => {
      // Bir vaqtda ikki admin saqlasa — navbat bilan (biri ikkinchisining o'zgarishini o'chirib yubormaydi).
      // Yozuv hali yo'q bo'lsa ham qulflanadigan qator bo'lsin: avval bo'sh yozuv (bor bo'lsa — tegilmaydi),
      // ikkinchi so'rov birinchisi tugashini kutadi va uning natijasi ustiga qo'shadi.
      await tx.$executeRaw`INSERT INTO settings (key, value, updated_at) VALUES (${section}, '{}'::jsonb, now()) ON CONFLICT (key) DO NOTHING`;
      const [row] = await tx.$queryRaw<{ value: Json }[]>`SELECT value FROM settings WHERE key = ${section} FOR UPDATE`;
      const stored = { ...SETTING_DEFAULTS[section], ...row?.value };
      const next: Json = { ...stored, ...body };
      if (section === 'meta' && 'capiToken' in body) {
        next.capiTokenEnc = body.capiToken ? this.box.seal(body.capiToken as string) : null;
      }
      delete next.capiToken;
      await tx.setting.update({ where: { key: section }, data: { value: next as Prisma.InputJsonObject } });
      return { before: stored, after: next };
    });

    await this.audit.recordChange({
      action: 'setting.update',
      section: 'setting',
      entityLabel: SETTING_SECTIONS[section].label,
      before: this.auditView(section, before),
      after: this.auditView(section, after),
    });
    return this.view(section, after);
  }

  /** Javob: maxfiy qiymat o'rniga — bor-yo'qligi va oxirgi 4 belgisi */
  view(section: SettingSection, value: Json) {
    if (section !== 'meta') return value;
    const { capiTokenEnc, capiToken: _legacy, ...rest } = value;
    const token = this.box.open(capiTokenEnc as string | undefined);
    return { ...rest, capiToken: { set: Boolean(token), hint: token ? `…${token.slice(-4)}` : null, unreadable: Boolean(capiTokenEnc) && !token } };
  }

  /** Jurnal uchun: katta matnlar o'rniga qisqa belgi (o'zgargani ko'rinadi); token — «[yashirilgan]» (kalit nomi bo'yicha) */
  private auditView(section: SettingSection, value: Json): Json {
    if (section === 'deliveryTerms') return { uz: marker(value.uz), ru: marker(value.ru) };
    if (section === 'orderPage') {
      const count = (list: unknown) => (Array.isArray(list) ? `${list.length} ta ${marker(list)}` : null);
      return { benefits: count(value.benefits), faq: count(value.faq) };
    }
    return value;
  }
}
