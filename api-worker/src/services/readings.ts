// Мэдрэгчийн өгөгдлийн шахсан багц (D112). Клиент 100 snapshot-ийг 1 байтаар шахаж (`src/domain/telemetry`),
// deflate-raw-оор жижигрүүлээд нэг record болгон илгээнэ. Энд: шалгах, хадгалах, буцааж задлах.
// SQL — `db/readings.ts`, HTTP — `routes/readings.ts`.
// Value импорт харьцангуй замаар (Worker-ийн bundler `@/` alias-ыг мэдэхгүй).
import {
  HEADER_BYTES,
  MAX_FRAMES,
  TelemetryFormatError,
  decodeBatch,
  layoutHash,
  readBatchHeader,
  type SensorLayoutEntry,
} from '../../../src/domain/telemetry/batch';
import type { D1Database } from '../db/d1';
import {
  insertReadingBatch,
  selectReadingBatches,
  selectSensorLayout,
  selectStoredBatch,
  type ReadingBatchInfo,
} from '../db/readings';
import { ApiError } from '../errors';
import { inflateRaw } from '../lib/compression';

export type { ReadingBatchInfo } from '../db/readings';

/** Шахсан биеийн дээд хэмжээ (байт) */
export const MAX_COMPRESSED_BYTES = 64 * 1024;
/** Барилга бүрт хадгалах багцын тоо — хуучныг нь устгана (D1-ийн хэмжээ хязгаартай) */
export const KEEP_BATCHES = 500;

/** D1 BLOB-ийг `ArrayBuffer`, тоон массив (D1), `Uint8Array` (node:sqlite) хэлбэрээр буцааж болно */
function toBytes(value: unknown): Uint8Array {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (Array.isArray(value)) return Uint8Array.from(value as number[]);
  return new Uint8Array(0);
}

/** POST /api/buildings/:id/readings — шахсан record-ийг шалгаж хадгална */
export async function saveReadingBatch(
  db: D1Database,
  buildingId: number,
  compressed: Uint8Array,
): Promise<ReadingBatchInfo> {
  if (compressed.length === 0) throw new ApiError(400, 'Empty body');
  if (compressed.length > MAX_COMPRESSED_BYTES) throw new ApiError(413, 'Body too large');
  const layout = await selectSensorLayout(db, buildingId);
  if (layout === null) throw new ApiError(404, 'Building not found');

  // Хязгаар нь одоогийн мэдрэгчийн тооны 2 дахин — хуучин дарааллын record-ийг задалж 409 гэж хариулахад хангалттай,
  // гэхдээ хэт том задралыг (zip bomb) зогсооно
  const raw = await inflateRaw(
    compressed,
    HEADER_BYTES + Math.max(layout.length, 1) * 2 * MAX_FRAMES,
  );
  if (raw === null) throw new ApiError(400, 'Invalid deflate-raw body');
  let header;
  try {
    header = readBatchHeader(raw);
  } catch (error) {
    if (error instanceof TelemetryFormatError) {
      throw new ApiError(400, `Invalid batch: ${error.message}`);
    }
    throw error;
  }
  const hash = layoutHash(layout);
  if (header.sensorCount !== layout.length || header.layoutHash !== hash) {
    // Editor мэдрэгч нэмсэн/устгасан — клиент тохиргоогоо дахин ачаалах ёстой
    throw new ApiError(409, 'Sensor layout changed');
  }

  const id = await insertReadingBatch(
    db,
    {
      buildingId,
      layoutHash: hash,
      layout,
      startedAt: header.startedAt,
      intervalMs: header.intervalMs,
      frameCount: header.frameCount,
      sensorCount: header.sensorCount,
      rawBytes: raw.length,
      payload: compressed,
    },
    KEEP_BATCHES,
  );
  return {
    id,
    startedAt: header.startedAt,
    intervalMs: header.intervalMs,
    frameCount: header.frameCount,
    sensorCount: header.sensorCount,
    bytes: compressed.length,
    rawBytes: raw.length,
    createdAt: new Date().toISOString(),
  };
}

/** GET /api/buildings/:id/readings — сүүлийн багцууд (шинэ нь эхэнд), биегүй */
export async function listReadingBatches(
  db: D1Database,
  buildingId: number,
  limit: number,
): Promise<ReadingBatchInfo[]> {
  const batches = await selectReadingBatches(db, buildingId, limit);
  if (batches === null) throw new ApiError(404, 'Building not found');
  return batches;
}

export interface DecodedReadingBatch extends ReadingBatchInfo {
  sensors: { id: string; metric: SensorLayoutEntry['metric']; values: (number | null)[] }[];
}

/** GET /api/buildings/:id/readings/:batchId[?sensor=CODE] — багцыг задалж мэдрэгч бүрийн утгын цуваа */
export async function getReadingBatch(
  db: D1Database,
  buildingId: number,
  batchId: number,
  sensorCode: string | null,
): Promise<DecodedReadingBatch> {
  const row = await selectStoredBatch(db, buildingId, batchId);
  if (row === null) throw new ApiError(404, 'Batch not found');

  const layout = JSON.parse(row.layout) as SensorLayoutEntry[];
  const raw = await inflateRaw(toBytes(row.payload), HEADER_BYTES + layout.length * MAX_FRAMES);
  if (raw === null) throw new ApiError(500, 'Stored batch is corrupt');
  const { series } = decodeBatch(layout, raw);

  const sensors = layout.map((entry, index) => ({ ...entry, values: series[index] ?? [] }));
  const selected = sensorCode === null ? sensors : sensors.filter((s) => s.id === sensorCode);
  if (selected.length === 0) throw new ApiError(404, 'Sensor not in batch');
  const info: ReadingBatchInfo = {
    id: row.id,
    startedAt: row.startedAt,
    intervalMs: row.intervalMs,
    frameCount: row.frameCount,
    sensorCount: row.sensorCount,
    bytes: row.bytes,
    rawBytes: row.rawBytes,
    createdAt: row.createdAt,
  };
  return { ...info, sensors: selected };
}
