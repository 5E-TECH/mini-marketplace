import { HttpStatus, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { AppException, ErrorCode } from '../common/errors.js';
import { type Locale, localized } from '../common/locale.js';
import { HomeBlockType } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const HOME_BLOCK_LABELS: Record<HomeBlockType, string> = {
  BANNERS: 'Slayder (bannerlar)',
  PROMOTIONS: 'Aksiyalar',
  CATEGORIES: 'Kategoriyalar',
  NEW_PRODUCTS: 'Yangi mahsulotlar',
  HIT_PRODUCTS: 'Xit mahsulotlar',
};
const TYPES = Object.keys(HOME_BLOCK_LABELS) as HomeBlockType[];

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Ko'pi bilan ${max} belgi`)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional();

export const homeBlocksSchema = z.strictObject({
  /** Hamma bloklar — yangi tartibda */
  blocks: z
    .array(
      z.strictObject({
        type: z.enum(TYPES as [HomeBlockType, ...HomeBlockType[]], { error: `Blok turi: ${TYPES.join(', ')}` }),
        isVisible: z.boolean(),
        titleUz: text(120),
        titleRu: text(120),
      }),
    )
    .length(TYPES.length, `Hamma ${TYPES.length} ta blok bo'lishi kerak`),
});
export type HomeBlocksBody = z.infer<typeof homeBlocksSchema>;

/** Bosh sahifa bloklari tartibi va ko'rinishi */
@Injectable()
export class HomeBlocksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Yozuvi yo'q blok ham chiqadi (standart tartibda, ko'rinadi) */
  private async rows() {
    const rows = await this.prisma.homeBlock.findMany({ orderBy: [{ position: 'asc' }, { id: 'asc' }] });
    const missing = TYPES.filter((type) => !rows.some((row) => row.type === type)).map((type, index) => ({
      type,
      position: rows.length + index,
      isVisible: true,
      titleUz: null as string | null,
      titleRu: null as string | null,
    }));
    return [...rows, ...missing];
  }

  async list() {
    return { items: (await this.rows()).map((row) => ({ type: row.type, label: HOME_BLOCK_LABELS[row.type], isVisible: row.isVisible, titleUz: row.titleUz, titleRu: row.titleRu })) };
  }

  async replace(body: HomeBlocksBody) {
    const types = body.blocks.map((block) => block.type);
    if (new Set(types).size !== TYPES.length) {
      throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan", [{ field: 'blocks', message: 'Har bir blok bir martadan' }]);
    }
    const before = await this.list();
    await this.prisma.$transaction(async (tx) => {
      for (const [position, block] of body.blocks.entries()) {
        const data = { position, isVisible: block.isVisible, titleUz: block.titleUz ?? null, titleRu: block.titleRu ?? null };
        await tx.homeBlock.upsert({ where: { type: block.type }, create: { type: block.type, ...data }, update: data });
      }
    });
    const after = await this.list();
    const summary = (list: typeof before) => Object.fromEntries(list.items.map((item, index) => [item.type, `${index + 1}${item.isVisible ? '' : ' (yashirin)'}`]));
    await this.audit.recordChange({ action: 'home.update', section: 'banner', entityLabel: 'Bosh sahifa bloklari', before: summary(before), after: summary(after) });
    return after;
  }

  /** Sayt: ko'rinadigan bloklar tartib bilan */
  async visible(locale: Locale) {
    return (await this.rows())
      .filter((row) => row.isVisible)
      .map((row) => ({ type: row.type, title: row.titleUz ? localized(row.titleUz, row.titleRu, locale) : null }));
  }
}
