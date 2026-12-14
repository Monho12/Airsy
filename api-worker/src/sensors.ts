// Мэдрэгчийн editor-ын өгөгдлийн сангийн үйлдэл (D109): жагсаах, нэмэх, байрлал засах, устгах.
// Хөгжүүлэгчийн хүсэлт: «сенсоруудыг editor хүссэн газраа дарж тавьдаг болгох (add, edit, delete); database дээрээс
// түүний байрлалын хэмжээг авна». Байрлал нь давхрын локал координат (метр); бүсийн хүрээ (`areas.bounds`) ба давхрын
// өндрөөс (`buildings.floor_height`) гарахыг хориглоно — хэмжээг өгөгдлийн сангаас авч шалгана.
// Өөрчлөлт бүр `buildings.config_version`-ийг яг +1 болгоно (frontend ба WebSocket, D110): migration 0005-ийн trigger
// байвал trigger, байхгүй бол (remote D1-д migration хэрэгжээгүй) энд — D119.
// Value импорт харьцангуй замаар — Worker-ийн bundler `@/` alias-ыг мэдэхгүй.
import type { MetricType, Rect2D, Vec3 } from '@/domain/types';

import { METRICS } from '../../src/domain/config/building';
import { metricSpecs } from '../../src/domain/config/thresholds';
import type { D1Database } from './db';

/** Editor-т харуулах мэдрэгч (тоон id-тай — засах/устгахад энэ id-г ашиглана) */
export interface SensorRecord {
  id: number;
  code: string;
  areaCode: string | null;
  floorCode: string | null;
  metric: MetricType;
  unit: string;
  location: 'indoor' | 'outdoor';
  /** Байрлуулаагүй бол null (бүсийн тэмдгийн байрлалд харагдана) */
  position: Vec3 | null;
}

/** Үйлдлийн үр дүн — алдаа нь HTTP статус ба богино англи мессеж (index.ts хариу болгоно) */
export type SensorResult<T> = { ok: true; value: T } | { ok: false; status: number; error: string };

const fail = (status: number, error: string): { ok: false; status: number; error: string } => ({
  ok: false,
  status,
  error,
});

interface SensorRow {
  id: number;
  code: string;
  metric: MetricType;
  unit: string;
  location: 'indoor' | 'outdoor';
  position_x: number | null;
  position_y: number | null;
  position_z: number | null;
  area_code: string | null;
  floor_code: string | null;
}

const SENSOR_SELECT = `SELECT s.id, s.code, s.metric, s.unit, s.location, s.position_x, s.position_y, s.position_z,
       a.code AS area_code, f.code AS floor_code
  FROM sensors s
  LEFT JOIN areas a ON a.id = s.area_id
  LEFT JOIN floors f ON f.id = a.floor_id`;

function toRecord(row: SensorRow): SensorRecord {
  return {
    id: row.id,
    code: row.code,
    areaCode: row.area_code,
    floorCode: row.floor_code,
    metric: row.metric,
    unit: row.unit,
    location: row.location,
    position:
      row.position_x === null || row.position_y === null || row.position_z === null
        ? null
        : { x: row.position_x, y: row.position_y, z: row.position_z },
  };
}

export async function listSensors(
  db: D1Database,
  buildingId: number,
): Promise<SensorRecord[] | null> {
  const results = await db.batch([
    db.prepare('SELECT id FROM buildings WHERE id = ?').bind(buildingId),
    db.prepare(`${SENSOR_SELECT} WHERE s.building_id = ? ORDER BY s.sort_order`).bind(buildingId),
  ]);
  if ((results[0]?.results.length ?? 0) === 0) return null;
  return ((results[1]?.results ?? []) as unknown as SensorRow[]).map(toRecord);
}

// ---------- Оролтын шалгалт (хэрэглэгчийн JSON-д хэзээ ч итгэхгүй) ----------

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** `{x, y, z}` тоонууд эсэх; бусад тохиолдолд null */
export function parsePosition(value: unknown): Vec3 | null {
  if (typeof value !== 'object' || value === null) return null;
  const { x, y, z } = value as Record<string, unknown>;
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(z)) return null;
  return { x, y, z };
}

export function parseMetric(value: unknown): MetricType | null {
  return typeof value === 'string' && (METRICS as readonly string[]).includes(value)
    ? (value as MetricType)
    : null;
}

/** Байрлал бүсийн хүрээ дотор (x, z) ба шал–таазны хооронд (y) эсэх. Хүрээний ирмэг зөвшөөрөгдөнө. */
export function isInsideArea(position: Vec3, bounds: Rect2D, floorHeight: number): boolean {
  return (
    position.x >= bounds.x &&
    position.x <= bounds.x + bounds.width &&
    position.z >= bounds.z &&
    position.z <= bounds.z + bounds.depth &&
    position.y >= 0 &&
    position.y <= floorHeight
  );
}

/** Байрлалыг см хүртэл бөөрөнхийлнө — JSON-д урт бутархай хадгалахгүй */
const roundCm = (value: number): number => Math.round(value * 100) / 100;
const roundPosition = (p: Vec3): Vec3 => ({ x: roundCm(p.x), y: roundCm(p.y), z: roundCm(p.z) });

interface AreaInfo {
  id: number;
  bounds: string;
  floor_height: number;
}

async function findArea(
  db: D1Database,
  buildingId: number,
  areaCode: string,
): Promise<AreaInfo | null> {
  return db
    .prepare(
      `SELECT a.id, a.bounds, b.floor_height
         FROM areas a
         JOIN floors f ON f.id = a.floor_id
         JOIN buildings b ON b.id = f.building_id
        WHERE f.building_id = ? AND a.code = ?`,
    )
    .bind(buildingId, areaCode)
    .first<AreaInfo>();
}

/**
 * Trigger-гүй өгөгдлийн санд (migration 0005 хэрэгжээгүй) л хувилбарыг нэмэгдүүлнэ (D119). Өмнө нь зөвхөн trigger-т
 * найдсан тул migration-гүй remote D1 дээр мэдрэгч хадгалагдсан ч хувилбар өөрчлөгдөөгүй → `/config` хуучин cache-ийг
 * буцааж, хуудас дахин ачаалагдсан ч өөрчлөлт харагдахгүй байв.
 */
const bumpVersionWithoutTriggers = (db: D1Database, buildingId: number) =>
  db
    .prepare(
      `UPDATE buildings SET config_version = config_version + 1
       WHERE id = ?
         AND NOT EXISTS (SELECT 1 FROM sqlite_master
                         WHERE type = 'trigger' AND name = 'trg_sensors_update_bump_config')`,
    )
    .bind(buildingId);

/** Шинэ мэдрэгч: бүс бүрт хэмжигдэхүүн тус бүрийн нэг (§5.3) — аль хэдийн байвал 409. */
export async function createSensor(
  db: D1Database,
  buildingId: number,
  input: unknown,
): Promise<SensorResult<SensorRecord>> {
  if (typeof input !== 'object' || input === null) return fail(400, 'Invalid body');
  const body = input as Record<string, unknown>;
  const metric = parseMetric(body.metric);
  const position = parsePosition(body.position);
  if (typeof body.areaCode !== 'string' || metric === null || position === null) {
    return fail(400, 'Expected { areaCode, metric, position: { x, y, z } }');
  }
  const area = await findArea(db, buildingId, body.areaCode);
  if (area === null) return fail(404, 'Area not found');
  if (!isInsideArea(position, JSON.parse(area.bounds) as Rect2D, area.floor_height)) {
    return fail(422, 'Position is outside the area');
  }

  const code = `${body.areaCode}-${metric}`;
  const existing = await db
    .prepare('SELECT id FROM sensors WHERE building_id = ? AND code = ?')
    .bind(buildingId, code)
    .first<{ id: number }>();
  if (existing !== null) return fail(409, 'Sensor already exists');

  const { x, y, z } = roundPosition(position);
  await db.batch([
    db
      .prepare(
        `INSERT INTO sensors (building_id, area_id, code, metric, unit, location, sort_order,
                              position_x, position_y, position_z)
         VALUES (?, ?, ?, ?, ?, 'indoor',
                 (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM sensors WHERE building_id = ?),
                 ?, ?, ?)`,
      )
      .bind(buildingId, area.id, code, metric, metricSpecs[metric].unit, buildingId, x, y, z),
    bumpVersionWithoutTriggers(db, buildingId),
  ]);
  const created = await db
    .prepare(`${SENSOR_SELECT} WHERE s.building_id = ? AND s.code = ?`)
    .bind(buildingId, code)
    .first<SensorRow>();
  if (created === null) return fail(500, 'Internal error');
  return { ok: true, value: toRecord(created) };
}

interface IndoorSensorInfo {
  id: number;
  location: 'indoor' | 'outdoor';
  bounds: string | null;
  floor_height: number;
}

async function findSensor(
  db: D1Database,
  buildingId: number,
  sensorId: number,
): Promise<IndoorSensorInfo | null> {
  return db
    .prepare(
      `SELECT s.id, s.location, a.bounds, b.floor_height
         FROM sensors s
         JOIN buildings b ON b.id = s.building_id
         LEFT JOIN areas a ON a.id = s.area_id
        WHERE s.building_id = ? AND s.id = ?`,
    )
    .bind(buildingId, sensorId)
    .first<IndoorSensorInfo>();
}

/** Байрлал засах (зөөх). Гадна мэдрэгч байрлалгүй (§5.3) — 400. */
export async function moveSensor(
  db: D1Database,
  buildingId: number,
  sensorId: number,
  input: unknown,
): Promise<SensorResult<SensorRecord>> {
  const position = parsePosition(
    typeof input === 'object' && input !== null
      ? (input as Record<string, unknown>).position
      : undefined,
  );
  if (position === null) return fail(400, 'Expected { position: { x, y, z } }');
  const sensor = await findSensor(db, buildingId, sensorId);
  if (sensor === null) return fail(404, 'Sensor not found');
  if (sensor.location === 'outdoor' || sensor.bounds === null) {
    return fail(400, 'Outdoor sensors have no position');
  }
  if (!isInsideArea(position, JSON.parse(sensor.bounds) as Rect2D, sensor.floor_height)) {
    return fail(422, 'Position is outside the area');
  }

  const { x, y, z } = roundPosition(position);
  await db.batch([
    db
      .prepare('UPDATE sensors SET position_x = ?, position_y = ?, position_z = ? WHERE id = ?')
      .bind(x, y, z, sensorId),
    bumpVersionWithoutTriggers(db, buildingId),
  ]);
  const updated = await db
    .prepare(`${SENSOR_SELECT} WHERE s.id = ?`)
    .bind(sensorId)
    .first<SensorRow>();
  if (updated === null) return fail(500, 'Internal error');
  return { ok: true, value: toRecord(updated) };
}

/** Устгах. Гадна станцын мэдрэгчийг editor-оор устгахгүй (агааржуулалтын удирдлага түүнд тулгуурлана, §5.3). */
export async function deleteSensor(
  db: D1Database,
  buildingId: number,
  sensorId: number,
): Promise<SensorResult<null>> {
  const sensor = await findSensor(db, buildingId, sensorId);
  if (sensor === null) return fail(404, 'Sensor not found');
  if (sensor.location === 'outdoor') return fail(400, 'Outdoor sensors cannot be deleted');
  await db.batch([
    db.prepare('DELETE FROM sensors WHERE id = ?').bind(sensorId),
    bumpVersionWithoutTriggers(db, buildingId),
  ]);
  return { ok: true, value: null };
}
