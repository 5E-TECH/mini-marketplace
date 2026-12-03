import ExcelJS from 'exceljs';
import type { Response } from 'express';
import { toTashkentInput } from './time.js';

export const XLSX_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface XlsxColumn {
  header: string;
  key: string;
  width: number;
  /** Excel son formati, masalan pul uchun '# ##0' */
  numFmt?: string;
}

export interface XlsxExport {
  /** Fayl nomi boshi: «mahsulotlar» → mahsulotlar-2026-12-03.xlsx */
  name: string;
  sheetName: string;
  columns: XlsxColumn[];
  rows: AsyncIterable<Record<string, unknown>>;
  total?: number;
}

/**
 * Excel (.xlsx) faylni javobga oqim bilan yozadi: katta ro'yxat ham xotirani to'ldirmaydi.
 * Matn UTF-8 da — kirill va oʻ/gʻ harflari o'z holicha.
 */
export async function streamXlsx(res: Response, file: XlsxExport): Promise<void> {
  const date = toTashkentInput(new Date()).slice(0, 10);
  res.setHeader('Content-Type', XLSX_CONTENT_TYPE);
  res.setHeader('Content-Disposition', `attachment; filename="${file.name}-${date}.xlsx"`);
  if (file.total !== undefined) res.setHeader('X-Total-Count', String(file.total));

  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: res, useStyles: true, useSharedStrings: false });
  const sheet = workbook.addWorksheet(file.sheetName, { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = file.columns.map(({ header, key, width, numFmt }) => ({ header, key, width, ...(numFmt ? { style: { numFmt } } : {}) }));
  sheet.getRow(1).font = { bold: true };
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: file.columns.length } };

  for await (const row of file.rows) sheet.addRow(row).commit();
  sheet.commit();
  await workbook.commit();
}

/** Katta jadvalni `id` kursori bilan bo'lib o'qiydi (kamayish tartibida). */
export async function* inBatches<T extends { id: number }>(
  fetch: (cursor: number | undefined, take: number) => Promise<T[]>,
  batchSize = 1_000,
): AsyncGenerator<T> {
  let cursor: number | undefined;
  for (;;) {
    const batch = await fetch(cursor, batchSize);
    yield* batch;
    if (batch.length < batchSize) return;
    cursor = batch.at(-1)!.id;
  }
}
