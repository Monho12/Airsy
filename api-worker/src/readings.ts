// Мэдрэгчийн өгөгдлийн шахсан багц (D112). Клиент 100 snapshot-ийг 1 байтаар шахаж (`src/domain/telemetry`),
// deflate-raw-оор жижигрүүлээд нэг record болгон илгээнэ. Энд: шалгах, D1-д BLOB-оор хадгалах, буцааж задлах.
// Value импорт харьцангуй замаар (Worker-ийн bundler `@/` alias-ыг мэдэхгүй).
import {
  HEADER_BYTES,
  MAX_FRAMES,
  TelemetryFormatError,
  decodeBatch,
  layoutHash,
  readBatchHeader,
  type SensorLayoutEntry,
} from '../../src/domain/telemetry/batch';
import { inflateRaw } from './compression';
import type { D1Database } from './db';
import type { SensorResult } from './sensors';

/** Шахсан биеийн дээд хэмжээ (байт) */
export const MAX_COMPRESSED_BYTES = 64 * 1024;
/** Барилга бүрт хадгалах багцын тоо — хуучныг нь устгана (D1-ийн хэмжээ хязгаартай) */
export const KEEP_BATCHES = 500;

export interface ReadingBatchInfo {
  id: number;
  startedAt: number;
  intervalMs: number;
  frameCount: number;
  sensorCount: number;
  /** Хадгалсан (шахсан) хэмжээ */
  bytes: number;
  /** Шахахаас өмнөх хэмжээ */
  rawBytes: number;
  createdAt: string;
}

const fail = (status: number, error: string) => ({ ok: false as const, status, error });

/** D1 BLOB-ийг `ArrayBuffer`, тоон массив (D1), `Uint8Array` (node:sqlite) хэлбэрээр буцааж болно */
function toBytes(value: unknown): Uint8Array {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (Array.isArray(value)) return Uint8Array.from(value as number[]);
  return new Uint8Array(0);
}

/** Барилгын одоогийн мэдрэгчийн дараалал. Барилга байхгүй бол null. */
async function currentLayout(
  db: D1Database,
  buildingId: number,
): Promise<SensorLayoutEntry[] | null> {
  const [building, sensors] = await db.batch([
    db.prepare('SELECT id FROM buildings WHERE id = ?').bind(buildingId),
    db
      .prepare('SELECT code AS id, metric FROM sensors WHERE building_id = ? ORDER BY sort_order')
      .bind(buildingId),
  ]);
  if ((building?.results.length ?? 0) === 0) return null;
  return (sensors?.results ?? []) as unknown as SensorLayoutEntry[];
}

/** POST /api/buildings/:id/readings — шахсан record-ийг шалгаж хадгална */
export async function saveReadingBatch(
  db: D1Database,
  buildingId: number,
  compressed: Uint8Array,
): Promise<SensorResult<ReadingBatchInfo>> {
  if (compressed.length === 0) return fail(400, 'Empty body');
  if (compressed.length > MAX_COMPRESSED_BYTES) return fail(413, 'Body too large');
  const layout = await currentLayout(db, buildingId);
  if (layout === null) return fail(404, 'Building not found');

  // Хязгаар нь одоогийн мэдрэгчийн тооны 2 дахин — хуучин дарааллын record-ийг задалж 409 гэж хариулахад хангалттай,
  // гэхдээ хэт том задралыг (zip bomb) зогсооно
  const raw = await inflateRaw(
    compressed,
    HEADER_BYTES + Math.max(layout.length, 1) * 2 * MAX_FRAMES,
  );
  if (raw === null) return fail(400, 'Invalid deflate-raw body');
  let header;
  try {
    header = readBatchHeader(raw);
  } catch (error) {
    if (error instanceof TelemetryFormatError) return fail(400, `Invalid batch: ${error.message}`);
    throw error;
  }
  const hash = layoutHash(layout);
  if (header.sensorCount !== layout.length || header.layoutHash !== hash) {
    // Editor мэдрэгч нэмсэн/устгасан — клиент тохиргоогоо дахин ачаалах ёстой
    return fail(409, 'Sensor layout changed');
  }

  const results = await db.batch([
    db
      .prepare(
        `INSERT INTO sensor_layouts (building_id, layout_hash, sensors) VALUES (?, ?, ?)
           ON CONFLICT (building_id, layout_hash) DO NOTHING`,
      )
      .bind(buildingId, hash, JSON.stringify(layout)),
    db
      .prepare(
        `INSERT INTO reading_batches
           (building_id, layout_id, started_at, interval_ms, frame_count, sensor_count, raw_bytes, payload)
         VALUES (?, (SELECT id FROM sensor_layouts WHERE building_id = ? AND layout_hash = ?), ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        buildingId,
        buildingId,
        hash,
        header.startedAt,
        header.intervalMs,
        header.frameCount,
        header.sensorCount,
        raw.length,
        compressed.slice().buffer,
      ),
    db
      .prepare(
        `DELETE FROM reading_batches
          WHERE building_id = ?
            AND id NOT IN (SELECT id FROM reading_batches WHERE building_id = ? ORDER BY id DESC LIMIT ?)`,
      )
      .bind(buildingId, buildingId, KEEP_BATCHES),
  ]);
  const id = Number(results[1]?.meta.last_row_id ?? 0);
  return {
    ok: true,
    value: {
      id,
      startedAt: header.startedAt,
      intervalMs: header.intervalMs,
      frameCount: header.frameCount,
      sensorCount: header.sensorCount,
      bytes: compressed.length,
      rawBytes: raw.length,
      createdAt: new Date().toISOString(),
    },
  };
}

const INFO_COLUMNS = `id, started_at AS startedAt, interval_ms AS intervalMs, frame_count AS frameCount,
  sensor_count AS sensorCount, length(payload) AS bytes, raw_bytes AS rawBytes, created_at AS createdAt`;

/** GET /api/buildings/:id/readings — сүүлийн багцууд (шинэ нь эхэнд), биегүй */
export async function listReadingBatches(
  db: D1Database,
  buildingId: number,
  limit: number,
): Promise<ReadingBatchInfo[] | null> {
  const [building, batches] = await db.batch([
    db.prepare('SELECT id FROM buildings WHERE id = ?').bind(buildingId),
    db
      .prepare(
        `SELECT ${INFO_COLUMNS} FROM reading_batches WHERE building_id = ? ORDER BY id DESC LIMIT ?`,
      )
      .bind(buildingId, limit),
  ]);
  if ((building?.results.length ?? 0) === 0) return null;
  return (batches?.results ?? []) as unknown as ReadingBatchInfo[];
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
): Promise<SensorResult<DecodedReadingBatch>> {
  const row = await db
    .prepare(
      `SELECT r.id, r.started_at AS startedAt, r.interval_ms AS intervalMs, r.frame_count AS frameCount,
              r.sensor_count AS sensorCount, length(r.payload) AS bytes, r.raw_bytes AS rawBytes,
              r.created_at AS createdAt, r.payload, l.sensors AS layout
         FROM reading_batches r JOIN sensor_layouts l ON l.id = r.layout_id
        WHERE r.id = ? AND r.building_id = ?`,
    )
    .bind(batchId, buildingId)
    .first<ReadingBatchInfo & { payload: unknown; layout: string }>();
  if (row === null) return fail(404, 'Batch not found');

  const layout = JSON.parse(row.layout) as SensorLayoutEntry[];
  const raw = await inflateRaw(toBytes(row.payload), HEADER_BYTES + layout.length * MAX_FRAMES);
  if (raw === null) return fail(500, 'Stored batch is corrupt');
  const { series } = decodeBatch(layout, raw);

  const sensors = layout.map((entry, index) => ({ ...entry, values: series[index] ?? [] }));
  const selected = sensorCode === null ? sensors : sensors.filter((s) => s.id === sensorCode);
  if (selected.length === 0) return fail(404, 'Sensor not in batch');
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
  return { ok: true, value: { ...info, sensors: selected } };
}
