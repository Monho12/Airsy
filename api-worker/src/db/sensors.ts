// Мэдрэгчийн хүснэгттэй ажиллах SQL (D109). Шалгалт ба дүрэм `services/sensors.ts`-д — энд зөвхөн query.
import type { MetricType } from '@/domain/types';

import type { D1Database } from './d1';

/** `sensors` мөр + бүс ба давхрын код (JOIN) */
export interface SensorRow {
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

/** Мэдрэгч байрлах бүс: хүрээ (JSON) ба давхрын өндөр — байрлалыг шалгахад */
export interface AreaBoundsRow {
  id: number;
  bounds: string;
  floor_height: number;
}

/** Засах/устгах гэж буй мэдрэгч: гадна эсэх ба бүсийн хүрээ (гадна бол null) */
export interface EditableSensorRow {
  id: number;
  location: 'indoor' | 'outdoor';
  bounds: string | null;
  floor_height: number;
}

const SENSOR_SELECT = `SELECT s.id, s.code, s.metric, s.unit, s.location, s.position_x, s.position_y, s.position_z,
       a.code AS area_code, f.code AS floor_code
  FROM sensors s
  LEFT JOIN areas a ON a.id = s.area_id
  LEFT JOIN floors f ON f.id = a.floor_id`;

/** Барилгын бүх мэдрэгч (нэг хүсэлтээр барилга байгаа эсэхийг хамт). Барилга байхгүй бол null. */
export async function selectSensors(
  db: D1Database,
  buildingId: number,
): Promise<SensorRow[] | null> {
  const results = await db.batch([
    db.prepare('SELECT id FROM buildings WHERE id = ?').bind(buildingId),
    db.prepare(`${SENSOR_SELECT} WHERE s.building_id = ? ORDER BY s.sort_order`).bind(buildingId),
  ]);
  if ((results[0]?.results.length ?? 0) === 0) return null;
  return (results[1]?.results ?? []) as unknown as SensorRow[];
}

export function selectSensorByCode(db: D1Database, buildingId: number, code: string) {
  return db
    .prepare(`${SENSOR_SELECT} WHERE s.building_id = ? AND s.code = ?`)
    .bind(buildingId, code)
    .first<SensorRow>();
}

export function selectSensorById(db: D1Database, sensorId: number) {
  return db.prepare(`${SENSOR_SELECT} WHERE s.id = ?`).bind(sensorId).first<SensorRow>();
}

export async function sensorCodeExists(
  db: D1Database,
  buildingId: number,
  code: string,
): Promise<boolean> {
  const row = await db
    .prepare('SELECT id FROM sensors WHERE building_id = ? AND code = ?')
    .bind(buildingId, code)
    .first<{ id: number }>();
  return row !== null;
}

export function selectAreaBounds(db: D1Database, buildingId: number, areaCode: string) {
  return db
    .prepare(
      `SELECT a.id, a.bounds, b.floor_height
         FROM areas a
         JOIN floors f ON f.id = a.floor_id
         JOIN buildings b ON b.id = f.building_id
        WHERE f.building_id = ? AND a.code = ?`,
    )
    .bind(buildingId, areaCode)
    .first<AreaBoundsRow>();
}

export function selectEditableSensor(db: D1Database, buildingId: number, sensorId: number) {
  return db
    .prepare(
      `SELECT s.id, s.location, a.bounds, b.floor_height
         FROM sensors s
         JOIN buildings b ON b.id = s.building_id
         LEFT JOIN areas a ON a.id = s.area_id
        WHERE s.building_id = ? AND s.id = ?`,
    )
    .bind(buildingId, sensorId)
    .first<EditableSensorRow>();
}

/**
 * Trigger-гүй өгөгдлийн санд (migration 0005 хэрэгжээгүй) л хувилбарыг нэмэгдүүлнэ (D119). Өмнө нь зөвхөн trigger-т
 * найдсан тул migration-гүй remote D1 дээр мэдрэгч хадгалагдсан ч хувилбар өөрчлөгдөөгүй → `/config` хуучин cache-ийг
 * буцааж, хуудас дахин ачаалагдсан ч өөрчлөлт харагдахгүй байв. Өөрчлөлтийн statement-тэй нэг batch-д явна.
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

export interface NewSensor {
  buildingId: number;
  areaId: number;
  code: string;
  metric: MetricType;
  unit: string;
  position: { x: number; y: number; z: number };
}

/** Шинэ дотоод мэдрэгч — дараалал хамгийн сүүлд; хувилбар +1 (нэг transaction) */
export async function insertSensor(db: D1Database, sensor: NewSensor): Promise<void> {
  const { buildingId, areaId, code, metric, unit, position } = sensor;
  await db.batch([
    db
      .prepare(
        `INSERT INTO sensors (building_id, area_id, code, metric, unit, location, sort_order,
                              position_x, position_y, position_z)
         VALUES (?, ?, ?, ?, ?, 'indoor',
                 (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM sensors WHERE building_id = ?),
                 ?, ?, ?)`,
      )
      .bind(buildingId, areaId, code, metric, unit, buildingId, position.x, position.y, position.z),
    bumpVersionWithoutTriggers(db, buildingId),
  ]);
}

/** Байрлал солих; хувилбар +1 (нэг transaction) */
export async function updateSensorPosition(
  db: D1Database,
  buildingId: number,
  sensorId: number,
  position: { x: number; y: number; z: number },
): Promise<void> {
  await db.batch([
    db
      .prepare('UPDATE sensors SET position_x = ?, position_y = ?, position_z = ? WHERE id = ?')
      .bind(position.x, position.y, position.z, sensorId),
    bumpVersionWithoutTriggers(db, buildingId),
  ]);
}

/** Устгах; хувилбар +1 (нэг transaction) */
export async function deleteSensorRow(
  db: D1Database,
  buildingId: number,
  sensorId: number,
): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM sensors WHERE id = ?').bind(sensorId),
    bumpVersionWithoutTriggers(db, buildingId),
  ]);
}
