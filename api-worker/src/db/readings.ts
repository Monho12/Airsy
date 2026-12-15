// Мэдрэгчийн өгөгдлийн шахсан багцын SQL (D112): `sensor_layouts` (мэдрэгчийн дараалал, нэг удаа) ба
// `reading_batches` (100 snapshot-ийн шахсан BLOB). Шалгалт ба задлах — `services/readings.ts`.
import type { SensorLayoutEntry } from '../../../src/domain/telemetry/batch';
import type { D1Database } from './d1';

/** Багцын товч мэдээлэл (биегүй) — API-ийн хариутай яг ижил талбарууд */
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

/** Багц + шахсан бие + задлах дараалал (JSON) */
export interface StoredBatchRow extends ReadingBatchInfo {
  payload: unknown;
  layout: string;
}

export interface NewReadingBatch {
  buildingId: number;
  layoutHash: number;
  layout: SensorLayoutEntry[];
  startedAt: number;
  intervalMs: number;
  frameCount: number;
  sensorCount: number;
  rawBytes: number;
  payload: Uint8Array;
}

/** Барилгын одоогийн мэдрэгчийн дараалал. Барилга байхгүй бол null. */
export async function selectSensorLayout(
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

/**
 * Багцыг хадгалаад хуучныг устгана (нэг transaction): дараалал (байхгүй бол), багц, `keep`-ээс хуучин багцууд.
 * Шинэ багцын id-г буцаана.
 */
export async function insertReadingBatch(
  db: D1Database,
  batch: NewReadingBatch,
  keep: number,
): Promise<number> {
  const { buildingId, layoutHash } = batch;
  const results = await db.batch([
    db
      .prepare(
        `INSERT INTO sensor_layouts (building_id, layout_hash, sensors) VALUES (?, ?, ?)
           ON CONFLICT (building_id, layout_hash) DO NOTHING`,
      )
      .bind(buildingId, layoutHash, JSON.stringify(batch.layout)),
    db
      .prepare(
        `INSERT INTO reading_batches
           (building_id, layout_id, started_at, interval_ms, frame_count, sensor_count, raw_bytes, payload)
         VALUES (?, (SELECT id FROM sensor_layouts WHERE building_id = ? AND layout_hash = ?), ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        buildingId,
        buildingId,
        layoutHash,
        batch.startedAt,
        batch.intervalMs,
        batch.frameCount,
        batch.sensorCount,
        batch.rawBytes,
        batch.payload.slice().buffer,
      ),
    db
      .prepare(
        `DELETE FROM reading_batches
          WHERE building_id = ?
            AND id NOT IN (SELECT id FROM reading_batches WHERE building_id = ? ORDER BY id DESC LIMIT ?)`,
      )
      .bind(buildingId, buildingId, keep),
  ]);
  return Number(results[1]?.meta.last_row_id ?? 0);
}

const INFO_COLUMNS = `id, started_at AS startedAt, interval_ms AS intervalMs, frame_count AS frameCount,
  sensor_count AS sensorCount, length(payload) AS bytes, raw_bytes AS rawBytes, created_at AS createdAt`;

/** Сүүлийн багцууд (шинэ нь эхэнд), биегүй. Барилга байхгүй бол null. */
export async function selectReadingBatches(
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

/** Нэг багц биеийн хамт (задлахад) */
export function selectStoredBatch(db: D1Database, buildingId: number, batchId: number) {
  return db
    .prepare(
      `SELECT r.id, r.started_at AS startedAt, r.interval_ms AS intervalMs, r.frame_count AS frameCount,
              r.sensor_count AS sensorCount, length(r.payload) AS bytes, r.raw_bytes AS rawBytes,
              r.created_at AS createdAt, r.payload, l.sensors AS layout
         FROM reading_batches r JOIN sensor_layouts l ON l.id = r.layout_id
        WHERE r.id = ? AND r.building_id = ?`,
    )
    .bind(batchId, buildingId)
    .first<StoredBatchRow>();
}
