// Мэдрэгчийн өгөгдлийн шахсан багц (D112). Клиент 100 snapshot-ийг 1 байтаар шахаж (`src/domain/telemetry`),
// deflate-raw-оор жижигрүүлээд нэг record болгон илгээнэ. Энд: шалгах, хадгалах, буцааж задлах.
// Хадгалах газар (D133): R2 (FILES) байвал бие нь R2-д, D1-д зөвхөн жижиг мөр; байхгүй бол хуучин аргаар D1-ийн BLOB-д.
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
  type StoredBatchRow,
} from '../db/readings';
import { ApiError } from '../errors';
import { inflateRaw } from '../lib/compression';
import { deleteObjects, uniqueSuffix, type R2Bucket } from '../storage/r2';

export type { ReadingBatchInfo } from '../db/readings';

/** Шахсан биеийн дээд хэмжээ (байт) */
export const MAX_COMPRESSED_BYTES = 64 * 1024;
/** Бие нь D1-д бол барилга бүрт хадгалах багцын тоо — хуучныг нь устгана (D1-ийн хэмжээ хязгаартай) */
export const KEEP_BATCHES = 500;
/**
 * Бие нь R2-д бол хадгалах багцын тоо (D133). D1-д нэг багц ~100 байт мөр, R2-д ~5 KB: 20 000 багц ≈ 2 MB D1 +
 * ~100 MB R2 — хоёулаа үнэгүй хязгаарт (D1 5 GB, R2 10 GB) хол дотор.
 */
export const KEEP_BATCHES_IN_R2 = 20_000;

/** R2 дахь багцын түлхүүр: `readings/<барилга>/<давтагдахгүй>.bin` */
const batchKey = (buildingId: number) => `readings/${buildingId}/${uniqueSuffix()}.bin`;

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
  files: R2Bucket | undefined,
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

  const batch = {
    buildingId,
    layoutHash: hash,
    layout,
    startedAt: header.startedAt,
    intervalMs: header.intervalMs,
    frameCount: header.frameCount,
    sensorCount: header.sensorCount,
    rawBytes: raw.length,
  };
  let id: number;
  if (files === undefined) {
    ({ id } = await insertReadingBatch(
      db,
      { ...batch, stored: { kind: 'd1', payload: compressed } },
      KEEP_BATCHES,
    ));
  } else {
    // Эхлээд R2, дараа нь D1-ийн мөр: D1 бүтэлгүйтвэл R2-ийн файлыг буцааж устгана (өнчин файл үлдээхгүй)
    const key = batchKey(buildingId);
    await files.put(key, compressed, {
      httpMetadata: { contentType: 'application/octet-stream' },
    });
    let inserted;
    try {
      inserted = await insertReadingBatch(
        db,
        { ...batch, stored: { kind: 'r2', key, bytes: compressed.length } },
        KEEP_BATCHES_IN_R2,
      );
    } catch (error) {
      await deleteObjects(files, [key]);
      throw error;
    }
    id = inserted.id;
    await deleteObjects(files, inserted.removedKeys);
  }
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

/** Багцын шахсан бие: R2-д бол R2-оос, үгүй бол D1-ийн BLOB */
async function loadPayload(files: R2Bucket | undefined, row: StoredBatchRow): Promise<Uint8Array> {
  if (row.payloadKey === null) return toBytes(row.payload);
  if (files === undefined) throw new ApiError(503, 'File storage is not configured');
  const object = await files.get(row.payloadKey);
  if (object === null) throw new ApiError(500, 'Stored batch is missing');
  return new Uint8Array(await object.arrayBuffer());
}

export interface DecodedReadingBatch extends ReadingBatchInfo {
  sensors: { id: string; metric: SensorLayoutEntry['metric']; values: (number | null)[] }[];
}

/** GET /api/buildings/:id/readings/:batchId[?sensor=CODE] — багцыг задалж мэдрэгч бүрийн утгын цуваа */
export async function getReadingBatch(
  db: D1Database,
  files: R2Bucket | undefined,
  buildingId: number,
  batchId: number,
  sensorCode: string | null,
): Promise<DecodedReadingBatch> {
  const row = await selectStoredBatch(db, buildingId, batchId);
  if (row === null) throw new ApiError(404, 'Batch not found');

  const layout = JSON.parse(row.layout) as SensorLayoutEntry[];
  const compressed = await loadPayload(files, row);
  const raw = await inflateRaw(compressed, HEADER_BYTES + layout.length * MAX_FRAMES);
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
