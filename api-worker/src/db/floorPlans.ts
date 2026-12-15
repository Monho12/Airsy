// Давхрын зургийн SQL (D133). Файл нь R2-д — энд зөвхөн түлхүүр, төрөл, хэмжээ, ETag.
import type { D1Database } from './d1';

export interface FloorPlanRow {
  floorId: number;
  objectKey: string;
  contentType: string;
  bytes: number;
  etag: string;
  updatedAt: string;
}

const COLUMNS = `floor_id AS floorId, object_key AS objectKey, content_type AS contentType, bytes, etag,
  updated_at AS updatedAt`;

/** Давхар энэ барилгынх эсэх */
export async function floorBelongsToBuilding(
  db: D1Database,
  buildingId: number,
  floorId: number,
): Promise<boolean> {
  const row = await db
    .prepare('SELECT id FROM floors WHERE id = ? AND building_id = ?')
    .bind(floorId, buildingId)
    .first<{ id: number }>();
  return row !== null;
}

/** Давхрын зураг (барилгаар шүүнэ — өөр барилгын давхрын зургийг буцаахгүй). Байхгүй бол null. */
export function selectFloorPlan(
  db: D1Database,
  buildingId: number,
  floorId: number,
): Promise<FloorPlanRow | null> {
  return db
    .prepare(
      `SELECT ${COLUMNS} FROM floor_plans
        WHERE floor_id = ? AND floor_id IN (SELECT id FROM floors WHERE building_id = ?)`,
    )
    .bind(floorId, buildingId)
    .first<FloorPlanRow>();
}

/** Зургийг шинээр бичнэ эсвэл солино. Өмнөх файлын түлхүүрийг буцаана (R2-оос устгахад), өмнө байгаагүй бол null. */
export async function upsertFloorPlan(
  db: D1Database,
  plan: Omit<FloorPlanRow, 'updatedAt'>,
): Promise<{ previousKey: string | null; row: FloorPlanRow }> {
  const [previous, , saved] = await db.batch([
    db.prepare('SELECT object_key AS key FROM floor_plans WHERE floor_id = ?').bind(plan.floorId),
    db
      .prepare(
        `INSERT INTO floor_plans (floor_id, object_key, content_type, bytes, etag) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (floor_id) DO UPDATE SET
             object_key = excluded.object_key, content_type = excluded.content_type, bytes = excluded.bytes,
             etag = excluded.etag, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
      )
      .bind(plan.floorId, plan.objectKey, plan.contentType, plan.bytes, plan.etag),
    db.prepare(`SELECT ${COLUMNS} FROM floor_plans WHERE floor_id = ?`).bind(plan.floorId),
  ]);
  const previousRow = previous?.results[0] as { key: string } | undefined;
  return {
    previousKey: previousRow?.key ?? null,
    row: saved?.results[0] as unknown as FloorPlanRow,
  };
}

/** Мөрийг устгаад файлын түлхүүрийг буцаана. Байгаагүй бол null. */
export async function deleteFloorPlanRow(db: D1Database, floorId: number): Promise<string | null> {
  const [previous] = await db.batch([
    db.prepare('SELECT object_key AS key FROM floor_plans WHERE floor_id = ?').bind(floorId),
    db.prepare('DELETE FROM floor_plans WHERE floor_id = ?').bind(floorId),
  ]);
  const row = previous?.results[0] as { key: string } | undefined;
  return row?.key ?? null;
}
