// `BuildingConfig`-оос D1-ийн seed SQL үүсгэнэ (D107). Үүнийг `npm run db:seed:generate` ажиллуулж
// `api-worker/seed.sql` файл болгоно; тест нь commit хийсэн файл энэ функцийн гаралттай ижил эсэхийг шалгана.
// Тоон id-г тодорхой (1, 2, 3 …) бичнэ — seed-ийг дахин ажиллуулахад id өөрчлөгдөхгүй.
import type { BuildingConfig } from '../../../src/domain/config/building';

/** SQL-ийн утга: бичвэрийг '' -ээр escape хийнэ, null → NULL, тоо → яг тэр тоо */
function sqlValue(value: string | number | null): string {
  if (value === null) return 'NULL';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new RangeError(`SQL-д тоо биш утга: ${value}`);
    return String(value);
  }
  return `'${value.replaceAll("'", "''")}'`;
}

function insert(table: string, row: Record<string, string | number | null>): string {
  const columns = Object.keys(row);
  const values = columns.map((column) => sqlValue(row[column] ?? null));
  return `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${values.join(', ')});`;
}

/**
 * Нэг барилгын seed. `buildingId` — барилгын тоон id (анхдагч 1).
 * Эхлээд тухайн барилгын хуучин мөрийг устгана (CASCADE нь давхар, бүс, мэдрэгч, төхөөрөмжийг дагуулж устгана).
 */
export function buildSeedSql(config: BuildingConfig, buildingId = 1): string {
  const { building, floors, areas, sensors, devices } = config;
  const lines: string[] = [
    '-- AERIS seed (D107) — ГАРААР БҮҮ ЗАС: `npm run db:seed:generate`-ээр үүсгэнэ.',
    '-- Эх сурвалж: api-worker/src/seed/buildingData.ts (createBuildingConfig).',
    `DELETE FROM buildings WHERE id = ${buildingId};`,
  ];

  const { shafts, core, coreLayout, evacuationStairs } = building;
  lines.push(
    insert('buildings', {
      id: buildingId,
      code: building.id,
      name: building.name,
      footprint_width: building.footprint.width,
      footprint_depth: building.footprint.depth,
      floor_height: building.floorHeight,
      layout: JSON.stringify({ shafts, core, coreLayout, evacuationStairs }),
      config_version: 1,
    }),
  );

  // Тоон id нь дарааллаар: давхар, бүс, төхөөрөмж давхрын дарааллаар; мэдрэгч `sensors`-ийн дарааллаар
  const areaRowId = new Map<string, number>();
  let nextAreaId = 1;
  let nextDeviceId = 1;

  building.floorIds.forEach((floorCode, floorIndex) => {
    const floor = floors[floorCode];
    if (floor === undefined) throw new Error(`Давхар олдсонгүй: ${floorCode}`);
    const floorId = floorIndex + 1;
    lines.push(
      insert('floors', {
        id: floorId,
        building_id: buildingId,
        code: floor.id,
        level: floor.level,
        name: floor.name,
        usage: floor.usage,
        ventilation: JSON.stringify(floor.ventilation),
        interior: JSON.stringify(floor.interior),
      }),
    );

    floor.areaIds.forEach((areaCode, sortOrder) => {
      const area = areas[areaCode];
      if (area === undefined) throw new Error(`Бүс олдсонгүй: ${areaCode}`);
      const areaId = nextAreaId++;
      areaRowId.set(areaCode, areaId);
      lines.push(
        insert('areas', {
          id: areaId,
          floor_id: floorId,
          code: area.id,
          sort_order: sortOrder,
          name: area.name,
          bounds: JSON.stringify(area.bounds),
          marker_x: area.markerPosition.x,
          marker_y: area.markerPosition.y,
          marker_z: area.markerPosition.z,
          volume_m3: area.volumeM3,
          occupancy_capacity: area.occupancyCapacity,
          baseline_occupancy: area.baselineOccupancy,
          baseline: JSON.stringify(area.baseline),
          room_kind: area.roomKind,
          control_role: area.controlRole,
        }),
      );
    });

    floor.deviceIds.forEach((deviceCode, sortOrder) => {
      const device = devices[deviceCode];
      if (device === undefined) throw new Error(`Төхөөрөмж олдсонгүй: ${deviceCode}`);
      lines.push(
        insert('devices', {
          id: nextDeviceId++,
          floor_id: floorId,
          code: device.id,
          kind: device.kind,
          sort_order: sortOrder,
        }),
      );
    });
  });

  Object.values(sensors).forEach((sensor, sortOrder) => {
    const areaId = sensor.areaId === null ? null : areaRowId.get(sensor.areaId);
    if (areaId === undefined) throw new Error(`Мэдрэгчийн бүс олдсонгүй: ${sensor.id}`);
    lines.push(
      insert('sensors', {
        id: sortOrder + 1,
        building_id: buildingId,
        area_id: areaId,
        code: sensor.id,
        metric: sensor.metric,
        unit: sensor.unit,
        location: sensor.location,
        sort_order: sortOrder,
      }),
    );
  });

  // Мөр бүрийн INSERT хувилбарыг trigger-ээр нэмэгдүүлсэн (D118) — seed-ийн дараа анхны хувилбар 1 хэвээр
  lines.push(`UPDATE buildings SET config_version = 1 WHERE id = ${buildingId};`);
  return `${lines.join('\n')}\n`;
}
