// Барилгын хүснэгтүүдтэй ажиллах SQL (D107). Маршрут, HTTP энд байхгүй — зөвхөн өгөгдлийн сангаас унших ба мөрийг
// frontend-ийн `BuildingConfig` хэлбэрт хувиргах.
// Хүснэгт тоон id-тай; frontend-д очих `BuildingConfig` нь §5.2-ын `code`-оор (жишээ нь 'F07-A') угсарна.
// Value импорт харьцангуй замаар — Worker-ийн bundler `@/` alias-ыг мэдэхгүй (type импорт устдаг тул болно).
import type {
  Area,
  AreaControlRole,
  Building,
  DeviceKind,
  Floor,
  InteriorRoomKind,
  MetricType,
  MetricUnit,
  Sensor,
} from '@/domain/types';

import type { BuildingConfig } from '../../../src/domain/config/building';
import type { D1Database } from './d1';

// ---------- Мөрийн төрөл (хүснэгтийн баганатай яг ижил) ----------
interface BuildingRow {
  id: number;
  code: string;
  name: string;
  footprint_width: number;
  footprint_depth: number;
  floor_height: number;
  layout: string;
  config_version: number;
}

interface FloorRow {
  id: number;
  code: string;
  level: number;
  name: string;
  usage: Floor['usage'];
  ventilation: string;
  interior: string;
}

interface AreaRow {
  id: number;
  floor_code: string;
  code: string;
  name: string;
  bounds: string;
  marker_x: number;
  marker_y: number;
  marker_z: number;
  volume_m3: number;
  occupancy_capacity: number;
  baseline_occupancy: number;
  baseline: string;
  room_kind: InteriorRoomKind | null;
  control_role: AreaControlRole;
}

interface SensorRow {
  id: number;
  code: string;
  floor_code: string | null;
  area_code: string | null;
  metric: MetricType;
  unit: MetricUnit;
  location: Sensor['location'];
  position_x: number | null;
  position_y: number | null;
  position_z: number | null;
}

interface DeviceRow {
  floor_code: string;
  code: string;
  kind: DeviceKind;
}

/** `buildings.layout` JSON-ийн хэлбэр */
type BuildingLayout = Pick<Building, 'shafts' | 'core' | 'coreLayout' | 'evacuationStairs'>;

// ---------- Нийтийн хариуны хэлбэр (frontend `features/server-status/api.ts`-тэй ижил) ----------
export interface BuildingListItem {
  id: number;
  code: string;
  name: string;
  floorCount: number;
}

export interface BuildingSummary extends BuildingListItem {
  floors: {
    id: number;
    code: string;
    level: number;
    name: string;
    usage: string;
    areaCount: number;
  }[];
}

/** GET /api/buildings — бүх барилга (давхрын тоотой) */
export async function listBuildings(db: D1Database): Promise<BuildingListItem[]> {
  const { results } = await db
    .prepare(
      `SELECT b.id, b.code, b.name,
              (SELECT COUNT(*) FROM floors f WHERE f.building_id = b.id) AS floorCount
         FROM buildings b
        ORDER BY b.id`,
    )
    .all<BuildingListItem>();
  return results;
}

/** GET /api/buildings/:id — товч мэдээлэл. Барилга байхгүй бол null. */
export async function getBuildingSummary(
  db: D1Database,
  buildingId: number,
): Promise<BuildingSummary | null> {
  const [buildingResult, floorResult] = await db.batch([
    db.prepare('SELECT id, code, name FROM buildings WHERE id = ?').bind(buildingId),
    db
      .prepare(
        `SELECT f.id, f.code, f.level, f.name, f.usage,
                (SELECT COUNT(*) FROM areas a WHERE a.floor_id = f.id) AS areaCount
           FROM floors f
          WHERE f.building_id = ?
          ORDER BY f.level`,
      )
      .bind(buildingId),
  ]);
  const building = buildingResult?.results[0] as
    { id: number; code: string; name: string } | undefined;
  if (building === undefined) return null;
  const floors = (floorResult?.results ?? []) as unknown as BuildingSummary['floors'];
  return { ...building, floorCount: floors.length, floors };
}

/**
 * Тохиргооны хувилбар (D111) — нэг мөр, анхдагч түлхүүрээр уншина (хамгийн хямд query). Тохиргоо өөрчлөгдөөгүй бол
 * 5 SELECT-тэй бүтэн угсралтыг алгасахад хэрэглэнэ. Барилга байхгүй бол null.
 */
export async function getConfigVersion(db: D1Database, buildingId: number): Promise<number | null> {
  const row = await db
    .prepare('SELECT config_version FROM buildings WHERE id = ?')
    .bind(buildingId)
    .first<{ config_version: number }>();
  return row?.config_version ?? null;
}

/**
 * GET /api/buildings/:id/config — `BuildingConfig`-ийг 5 SELECT-ээр, нэг `batch` хүсэлтээр угсарна.
 * Барилга байхгүй бол null. Дараалал (давхар → бүс → мэдрэгч) нь хүснэгтийн `level`/`sort_order`-оор.
 */
export async function loadBuildingConfig(
  db: D1Database,
  buildingId: number,
): Promise<{ config: BuildingConfig; version: number } | null> {
  const results = await db.batch([
    db.prepare('SELECT * FROM buildings WHERE id = ?').bind(buildingId),
    db
      .prepare(
        `SELECT id, code, level, name, usage, ventilation, interior
           FROM floors WHERE building_id = ? ORDER BY level`,
      )
      .bind(buildingId),
    db
      .prepare(
        `SELECT a.*, f.code AS floor_code
           FROM areas a JOIN floors f ON f.id = a.floor_id
          WHERE f.building_id = ?
          ORDER BY f.level, a.sort_order`,
      )
      .bind(buildingId),
    db
      .prepare(
        `SELECT s.id, s.code, s.metric, s.unit, s.location, s.position_x, s.position_y, s.position_z,
                a.code AS area_code, f.code AS floor_code
           FROM sensors s
           LEFT JOIN areas a ON a.id = s.area_id
           LEFT JOIN floors f ON f.id = a.floor_id
          WHERE s.building_id = ?
          ORDER BY s.sort_order`,
      )
      .bind(buildingId),
    db
      .prepare(
        `SELECT d.code, d.kind, f.code AS floor_code
           FROM devices d JOIN floors f ON f.id = d.floor_id
          WHERE f.building_id = ?
          ORDER BY f.level, d.sort_order`,
      )
      .bind(buildingId),
  ]);

  const buildingRow = results[0]?.results[0] as BuildingRow | undefined;
  if (buildingRow === undefined) return null;
  const floorRows = (results[1]?.results ?? []) as unknown as FloorRow[];
  const areaRows = (results[2]?.results ?? []) as unknown as AreaRow[];
  const sensorRows = (results[3]?.results ?? []) as unknown as SensorRow[];
  const deviceRows = (results[4]?.results ?? []) as unknown as DeviceRow[];

  return {
    config: assembleBuildingConfig(buildingRow, floorRows, areaRows, sensorRows, deviceRows),
    version: buildingRow.config_version,
  };
}

/** Мөрүүдээс `BuildingConfig` угсарна. Талбарын дараалал `buildingData.ts`-тэй ижил (JSON тэнцүү байхын тулд). */
function assembleBuildingConfig(
  buildingRow: BuildingRow,
  floorRows: FloorRow[],
  areaRows: AreaRow[],
  sensorRows: SensorRow[],
  deviceRows: DeviceRow[],
): BuildingConfig {
  const layout = JSON.parse(buildingRow.layout) as BuildingLayout;

  // Давхар бүрийн бүс ба төхөөрөмжийн ID-г эхлээд цуглуулна
  const areaIdsByFloor = new Map<string, string[]>();
  const deviceIdsByFloor = new Map<string, string[]>();
  const push = (map: Map<string, string[]>, key: string, value: string) => {
    const list = map.get(key);
    if (list === undefined) map.set(key, [value]);
    else list.push(value);
  };
  for (const row of areaRows) push(areaIdsByFloor, row.floor_code, row.code);
  for (const row of deviceRows) push(deviceIdsByFloor, row.floor_code, row.code);

  const floors: BuildingConfig['floors'] = {};
  for (const row of floorRows) {
    floors[row.code] = {
      id: row.code,
      buildingId: buildingRow.code,
      level: row.level,
      name: row.name,
      usage: row.usage,
      areaIds: areaIdsByFloor.get(row.code) ?? [],
      deviceIds: deviceIdsByFloor.get(row.code) ?? [],
      ventilation: JSON.parse(row.ventilation) as Floor['ventilation'],
      interior: JSON.parse(row.interior) as Floor['interior'],
    };
  }

  const areas: BuildingConfig['areas'] = {};
  for (const row of areaRows) {
    const area: Area = {
      id: row.code,
      floorId: row.floor_code,
      name: row.name,
      bounds: JSON.parse(row.bounds) as Area['bounds'],
      markerPosition: { x: row.marker_x, y: row.marker_y, z: row.marker_z },
      volumeM3: row.volume_m3,
      occupancyCapacity: row.occupancy_capacity,
      baselineOccupancy: row.baseline_occupancy,
      baseline: JSON.parse(row.baseline) as Area['baseline'],
      roomKind: row.room_kind,
      controlRole: row.control_role,
    };
    areas[row.code] = area;
  }

  const sensors: BuildingConfig['sensors'] = {};
  const outdoorSensorIds: string[] = [];
  for (const row of sensorRows) {
    const sensor: Sensor = {
      id: row.code,
      floorId: row.floor_code,
      areaId: row.area_code,
      metric: row.metric,
      unit: row.unit,
      location: row.location,
    };
    // Байрлуулаагүй (NULL) мэдрэгчид талбар огт байхгүй — seed-ийн тохиргоо buildingData-тай JSON-оор тэнцүү хэвээр
    if (row.position_x !== null && row.position_y !== null && row.position_z !== null) {
      sensor.position = { x: row.position_x, y: row.position_y, z: row.position_z };
    }
    sensors[row.code] = sensor;
    if (row.location === 'outdoor') outdoorSensorIds.push(row.code);
  }

  const devices: BuildingConfig['devices'] = {};
  for (const row of deviceRows) {
    devices[row.code] = { id: row.code, floorId: row.floor_code, kind: row.kind };
  }

  const building: Building = {
    id: buildingRow.code,
    name: buildingRow.name,
    floorIds: floorRows.map((row) => row.code),
    footprint: { width: buildingRow.footprint_width, depth: buildingRow.footprint_depth },
    floorHeight: buildingRow.floor_height,
    outdoorSensorIds,
    shafts: layout.shafts,
    core: layout.core,
    coreLayout: layout.coreLayout,
    evacuationStairs: layout.evacuationStairs,
  };

  return { building, floors, areas, sensors, devices };
}

// ---------- Шинэ барилга бичих (D136) ----------

/**
 * Үүсгэсэн `BuildingConfig`-ийг D1-д нэг `batch` (нэг transaction)-аар бичнэ — хагас бичигдсэн барилга үлдэхгүй.
 * Хүснэгт бүрт ганц INSERT: мөрүүдийг JSON массив болгож нэг параметрээр илгээж, SQLite-ийн `json_each`-ээр задлана.
 * Ингэснээр ~600 мөр 5 statement болно (D1 нэг statement-д 100-аас олон параметр зөвшөөрдөггүй).
 * Тоон id-г SQLite өөрөө олгоно (хамгийн ихээс +1) — seed-ийн 1, 2, 3 … id-тай давхцахгүй.
 * Шинэ барилгын товч мэдээллийг буцаана.
 */
export async function insertBuilding(
  db: D1Database,
  config: BuildingConfig,
): Promise<BuildingListItem> {
  const { building, floors, areas, sensors, devices } = config;
  const code = building.id;
  const { shafts, core, coreLayout, evacuationStairs } = building;

  const floorRows = building.floorIds.map((floorCode) => {
    const floor = floors[floorCode]!;
    return {
      code: floor.id,
      level: floor.level,
      name: floor.name,
      usage: floor.usage,
      ventilation: JSON.stringify(floor.ventilation),
      interior: JSON.stringify(floor.interior),
    };
  });
  const areaRows = building.floorIds.flatMap((floorCode) =>
    floors[floorCode]!.areaIds.map((areaCode, sortOrder) => {
      const area = areas[areaCode]!;
      return {
        floorCode,
        code: area.id,
        sortOrder,
        name: area.name,
        bounds: JSON.stringify(area.bounds),
        markerX: area.markerPosition.x,
        markerY: area.markerPosition.y,
        markerZ: area.markerPosition.z,
        volumeM3: area.volumeM3,
        capacity: area.occupancyCapacity,
        baselineOccupancy: area.baselineOccupancy,
        baseline: JSON.stringify(area.baseline),
        roomKind: area.roomKind,
        controlRole: area.controlRole,
      };
    }),
  );
  const deviceRows = building.floorIds.flatMap((floorCode) =>
    floors[floorCode]!.deviceIds.map((deviceCode, sortOrder) => ({
      floorCode,
      code: deviceCode,
      kind: devices[deviceCode]!.kind,
      sortOrder,
    })),
  );
  const sensorRows = Object.values(sensors).map((sensor, sortOrder) => ({
    areaCode: sensor.areaId,
    code: sensor.id,
    metric: sensor.metric,
    unit: sensor.unit,
    location: sensor.location,
    sortOrder,
  }));

  /** JSON мөрийн талбар: `json_extract(j.value, '$.нэр')` */
  const field = (name: string) => `json_extract(j.value, '$.${name}')`;
  /** Энэ барилгын давхрууд — бүс, төхөөрөмж давхраа кодоор нь олно */
  const buildingIdOf = '(SELECT id FROM buildings WHERE code = ?)';

  const results = await db.batch([
    db
      .prepare(
        `INSERT INTO buildings (code, name, footprint_width, footprint_depth, floor_height, layout)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        code,
        building.name,
        building.footprint.width,
        building.footprint.depth,
        building.floorHeight,
        JSON.stringify({ shafts, core, coreLayout, evacuationStairs }),
      ),
    db
      .prepare(
        `INSERT INTO floors (building_id, code, level, name, usage, ventilation, interior)
         SELECT ${buildingIdOf}, ${field('code')}, ${field('level')}, ${field('name')}, ${field('usage')},
                ${field('ventilation')}, ${field('interior')}
           FROM json_each(?) j ORDER BY j.key`,
      )
      .bind(code, JSON.stringify(floorRows)),
    db
      .prepare(
        `INSERT INTO areas (floor_id, code, sort_order, name, bounds, marker_x, marker_y, marker_z, volume_m3,
                            occupancy_capacity, baseline_occupancy, baseline, room_kind, control_role)
         SELECT f.id, ${field('code')}, ${field('sortOrder')}, ${field('name')}, ${field('bounds')},
                ${field('markerX')}, ${field('markerY')}, ${field('markerZ')}, ${field('volumeM3')},
                ${field('capacity')}, ${field('baselineOccupancy')}, ${field('baseline')},
                ${field('roomKind')}, ${field('controlRole')}
           FROM json_each(?) j
           JOIN floors f ON f.building_id = ${buildingIdOf} AND f.code = ${field('floorCode')}
          ORDER BY j.key`,
      )
      .bind(JSON.stringify(areaRows), code),
    db
      .prepare(
        `INSERT INTO devices (floor_id, code, kind, sort_order)
         SELECT f.id, ${field('code')}, ${field('kind')}, ${field('sortOrder')}
           FROM json_each(?) j
           JOIN floors f ON f.building_id = ${buildingIdOf} AND f.code = ${field('floorCode')}
          ORDER BY j.key`,
      )
      .bind(JSON.stringify(deviceRows), code),
    db
      .prepare(
        `INSERT INTO sensors (building_id, area_id, code, metric, unit, location, sort_order)
         SELECT b.id, a.id, ${field('code')}, ${field('metric')}, ${field('unit')}, ${field('location')},
                ${field('sortOrder')}
           FROM json_each(?) j
           JOIN buildings b ON b.code = ?
           LEFT JOIN floors f ON f.building_id = b.id
                             AND f.code = substr(${field('areaCode')}, 1, instr(${field('areaCode')}, '-') - 1)
           LEFT JOIN areas a ON a.floor_id = f.id AND a.code = ${field('areaCode')}
          ORDER BY j.key`,
      )
      .bind(JSON.stringify(sensorRows), code),
    // Мөр бүрийн INSERT trigger-ээр хувилбарыг өсгөсөн (D118) — шинэ барилга 1-ээс эхэлнэ (seed-тэй ижил)
    db.prepare('UPDATE buildings SET config_version = 1 WHERE code = ?').bind(code),
    db
      .prepare(
        `SELECT b.id, b.code, b.name,
                (SELECT COUNT(*) FROM floors f WHERE f.building_id = b.id) AS floorCount
           FROM buildings b WHERE b.code = ?`,
      )
      .bind(code),
  ]);
  const created = results.at(-1)?.results[0] as BuildingListItem | undefined;
  if (created === undefined) throw new Error('Inserted building was not found');
  return created;
}

/** Ийм кодтой барилга байгаа эсэх (санамсаргүй код давхцахыг шалгана) */
export async function buildingCodeExists(db: D1Database, code: string): Promise<boolean> {
  const row = await db
    .prepare('SELECT id FROM buildings WHERE code = ?')
    .bind(code)
    .first<{ id: number }>();
  return row !== null;
}
