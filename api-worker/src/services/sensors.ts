// Мэдрэгчийн editor-ын бизнес логик (D109): жагсаах, нэмэх, байрлал засах, устгах.
// Хөгжүүлэгчийн хүсэлт: «сенсоруудыг editor хүссэн газраа дарж тавьдаг болгох (add, edit, delete); database дээрээс
// түүний байрлалын хэмжээг авна». Байрлал нь давхрын локал координат (метр); бүсийн хүрээ (`areas.bounds`) ба давхрын
// өндрөөс (`buildings.floor_height`) гарахыг хориглоно — хэмжээг өгөгдлийн сангаас авч шалгана.
// Өөрчлөлт бүр `buildings.config_version`-ийг яг +1 болгоно (D119; `db/sensors.ts`).
// Энд: оролтын шалгалт ба дүрэм. SQL — `db/sensors.ts`, HTTP — `routes/sensors.ts`.
// Value импорт харьцангуй замаар — Worker-ийн bundler `@/` alias-ыг мэдэхгүй.
import type { MetricType, Rect2D, Vec3 } from '@/domain/types';

import { METRICS } from '../../../src/domain/config/building';
import { metricSpecs } from '../../../src/domain/config/thresholds';
import type { D1Database } from '../db/d1';
import {
  deleteSensorRow,
  insertSensor,
  selectAreaBounds,
  selectEditableSensor,
  selectSensorByCode,
  selectSensorById,
  selectSensors,
  sensorCodeExists,
  updateSensorPosition,
  type SensorRow,
} from '../db/sensors';
import { ApiError } from '../errors';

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

// ---------- Оролтын шалгалт (хэрэглэгчийн JSON-д хэзээ ч итгэхгүй) ----------

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const asObject = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;

/** `{x, y, z}` тоонууд эсэх; бусад тохиолдолд null */
export function parsePosition(value: unknown): Vec3 | null {
  const object = asObject(value);
  if (object === null) return null;
  const { x, y, z } = object;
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

function assertInsideArea(position: Vec3, boundsJson: string, floorHeight: number): void {
  if (!isInsideArea(position, JSON.parse(boundsJson) as Rect2D, floorHeight)) {
    throw new ApiError(422, 'Position is outside the area');
  }
}

// ---------- Үйлдлүүд ----------

/** Барилгын бүх мэдрэгч — барилга байхгүй бол 404 */
export async function listSensors(db: D1Database, buildingId: number): Promise<SensorRecord[]> {
  const rows = await selectSensors(db, buildingId);
  if (rows === null) throw new ApiError(404, 'Building not found');
  return rows.map(toRecord);
}

/** Шинэ мэдрэгч: бүс бүрт хэмжигдэхүүн тус бүрийн нэг (§5.3) — аль хэдийн байвал 409. */
export async function createSensor(
  db: D1Database,
  buildingId: number,
  input: unknown,
): Promise<SensorRecord> {
  const body = asObject(input);
  if (body === null) throw new ApiError(400, 'Invalid body');
  const metric = parseMetric(body.metric);
  const position = parsePosition(body.position);
  if (typeof body.areaCode !== 'string' || metric === null || position === null) {
    throw new ApiError(400, 'Expected { areaCode, metric, position: { x, y, z } }');
  }
  const area = await selectAreaBounds(db, buildingId, body.areaCode);
  if (area === null) throw new ApiError(404, 'Area not found');
  assertInsideArea(position, area.bounds, area.floor_height);

  const code = `${body.areaCode}-${metric}`;
  if (await sensorCodeExists(db, buildingId, code))
    throw new ApiError(409, 'Sensor already exists');

  await insertSensor(db, {
    buildingId,
    areaId: area.id,
    code,
    metric,
    unit: metricSpecs[metric].unit,
    position: roundPosition(position),
  });
  const created = await selectSensorByCode(db, buildingId, code);
  if (created === null) throw new Error('Inserted sensor was not found');
  return toRecord(created);
}

/** Байрлал засах (зөөх). Гадна мэдрэгч байрлалгүй (§5.3) — 400. */
export async function moveSensor(
  db: D1Database,
  buildingId: number,
  sensorId: number,
  input: unknown,
): Promise<SensorRecord> {
  const position = parsePosition(asObject(input)?.position);
  if (position === null) throw new ApiError(400, 'Expected { position: { x, y, z } }');
  const sensor = await selectEditableSensor(db, buildingId, sensorId);
  if (sensor === null) throw new ApiError(404, 'Sensor not found');
  if (sensor.location === 'outdoor' || sensor.bounds === null) {
    throw new ApiError(400, 'Outdoor sensors have no position');
  }
  assertInsideArea(position, sensor.bounds, sensor.floor_height);

  await updateSensorPosition(db, buildingId, sensorId, roundPosition(position));
  const updated = await selectSensorById(db, sensorId);
  if (updated === null) throw new Error('Updated sensor was not found');
  return toRecord(updated);
}

/** Устгах. Гадна станцын мэдрэгчийг editor-оор устгахгүй (агааржуулалтын удирдлага түүнд тулгуурлана, §5.3). */
export async function deleteSensor(
  db: D1Database,
  buildingId: number,
  sensorId: number,
): Promise<void> {
  const sensor = await selectEditableSensor(db, buildingId, sensorId);
  if (sensor === null) throw new ApiError(404, 'Sensor not found');
  if (sensor.location === 'outdoor') throw new ApiError(400, 'Outdoor sensors cannot be deleted');
  await deleteSensorRow(db, buildingId, sensorId);
}
