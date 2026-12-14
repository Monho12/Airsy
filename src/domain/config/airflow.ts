// Синтетик агаарын урсгал (м³/ц) — D120, D125. Өгөгдлийн санд хэмжсэн урсгал БАЙХГҮЙ тул симуляцид бодит мэт утга
// үүсгэнэ; UI ба 3D-д үргэлж «симуляци» гэж тэмдэглэнэ (хуурамч хэмжилт мэт харуулахгүй, §8.7).
// Загвар (D125): өрөө бүрийн зураг төслийн урсгал = эзэлхүүн × зориулалтын агаар солилт (оффис 6, хурлын 8, кафе ба
// лаборатори 10, лобби 4 удаа/ц — `spaceProfiles.ts`). Давхрын сэнсний нэрлэсэн (BOOST) урсгал = давхрын өрөөнүүдийн
// нийлбэр × тэнцвэржүүлэлтийн зөрүү (давхар бүрт тогтмол ±6%, бодит барилгад TAB-ийн ердийн хүлцэл ±10%). Ажиллаж буй
// урсгал = нэрлэсэн × түвшний коэффициент (§5.7) × бага зэргийн хэлбэлзэл (±3–4%; симуляцийн цагаар, давтагдана).
import type { BuildingConfig } from './building';
import { fanAirflow } from './control';
import { SPACE_PROFILES, spaceTypeOf, stableHash, stableJitter } from './spaceProfiles';
import type { Area, AreaId, DeviceId, FloorId, SimTimeMs, VentilationDevice } from '@/domain/types';

/** Гаргах сэнс оруулахаас бага — барилга бага зэрэг эерэг даралттай (ердийн зураг төслийн шийдэл) */
export const EXHAUST_TO_SUPPLY_RATIO = 0.9;
/** Давхрын тэнцвэржүүлэлтийн зөрүүний хүрээ (±) */
export const FLOOR_BALANCE_TOLERANCE = 0.06;

const roundTo = (value: number, step: number) => Math.round(value / step) * step;

/** Давхрын агааржуулдаг бүсийн нийт эзэлхүүн, м³ (техникийн өрөө оролцохгүй, D89) */
export function floorVentilatedVolumeM3(config: BuildingConfig, floorId: FloorId): number {
  let volume = 0;
  for (const areaId of config.floors[floorId]?.areaIds ?? []) {
    const area = config.areas[areaId];
    if (area !== undefined && area.controlRole === 'ventilation') volume += area.volumeM3;
  }
  return volume;
}

/** Бүсийн зураг төслийн оруулах урсгал, м³/ц: эзэлхүүн × агаар солилт. Давхрын системд оролцохгүй бүс → 0. */
export function areaDesignSupplyM3h(config: BuildingConfig, area: Area): number {
  if (area.controlRole !== 'ventilation') return 0;
  return area.volumeM3 * SPACE_PROFILES[spaceTypeOf(config, area)].designAirChangesPerHour;
}

/** Давхрын тэнцвэржүүлэлтийн коэффициент (1 ± 0.06, давхрын ID-аар тогтмол) */
export const floorBalanceFactor = (floorId: FloorId) =>
  1 + stableJitter(`balance:${floorId}`, FLOOR_BALANCE_TOLERANCE);

/** Давхрын зураг төслийн оруулах урсгал, м³/ц (өрөөнүүдийн нийлбэр × тэнцвэржүүлэлт) */
export function floorDesignSupplyM3h(config: BuildingConfig, floorId: FloorId): number {
  let supply = 0;
  for (const areaId of config.floors[floorId]?.areaIds ?? []) {
    const area = config.areas[areaId];
    if (area !== undefined) supply += areaDesignSupplyM3h(config, area);
  }
  return supply * floorBalanceFactor(floorId);
}

/** Сэнсний нэрлэсэн (BOOST) урсгал, м³/ц; хаалт (damper) эсвэл мэдэгдэхгүй төхөөрөмж → null */
export function ratedAirflowM3h(config: BuildingConfig, deviceId: DeviceId): number | null {
  const device = config.devices[deviceId];
  if (device === undefined || device.kind === 'outdoor_air_damper') return null;
  const supply = floorDesignSupplyM3h(config, device.floorId);
  const rated = device.kind === 'supply_fan' ? supply : supply * EXHAUST_TO_SUPPLY_RATIO;
  return roundTo(rated, 50);
}

/** Хэмжилтийн мэт хэлбэлзэл (1 ± ~0.04): хоёр удаан синусын нийлбэр, симуляцийн цагаар */
export function airflowVariation(deviceId: DeviceId, simTime: SimTimeMs): number {
  const phase = stableHash(deviceId) * Math.PI * 2;
  const minutes = simTime / 60_000;
  return 1 + 0.03 * Math.sin(minutes / 7 + phase) + 0.012 * Math.sin(minutes / 1.3 + phase * 3);
}

/** Сэнсний одоогийн урсгал, м³/ц (10-аар бүхэлчилсэн); OFF → 0; хаалт → null */
export function deviceAirflowM3h(
  config: BuildingConfig,
  device: Pick<VentilationDevice, 'id' | 'state'>,
  simTime: SimTimeMs,
): number | null {
  const rated = ratedAirflowM3h(config, device.id);
  if (rated === null || device.state.kind === 'outdoor_air_damper') return null;
  const coefficient = fanAirflow[device.state.level];
  if (coefficient === 0) return 0;
  return roundTo(rated * coefficient * airflowVariation(device.id, simTime), 10);
}

export interface FloorAirflow {
  /** Оруулах урсгал, м³/ц (мэдэгдэхгүй бол null) */
  supply: number | null;
  /** Гаргах урсгал, м³/ц */
  exhaust: number | null;
}

/** Давхрын оруулах ба гаргах урсгал (м³/ц) — төхөөрөмжийн төлөв мэдэгдэхгүй бол null, таамаглахгүй */
export function floorAirflowM3h(
  config: BuildingConfig,
  devices: Record<DeviceId, VentilationDevice> | null,
  floorId: FloorId,
  simTime: SimTimeMs,
): FloorAirflow {
  const result: FloorAirflow = { supply: null, exhaust: null };
  for (const deviceId of config.floors[floorId]?.deviceIds ?? []) {
    const device = devices?.[deviceId];
    if (device === undefined) continue;
    const flow = deviceAirflowM3h(config, device, simTime);
    if (flow === null) continue;
    if (device.kind === 'supply_fan') result.supply = (result.supply ?? 0) + flow;
    if (device.kind === 'exhaust_fan') result.exhaust = (result.exhaust ?? 0) + flow;
  }
  return result;
}

/**
 * Давхрын агаарын хурдны хувь 0–1: урсгал ÷ нэрлэсэн урсгал (оруулах, гаргахын их нь). Сувгийн хэмжээ нэрлэсэн урсгалд
 * тааруулагддаг тул энэ нь сувган дахь агаарын хурдтай пропорциональ — 3D хөдөлгөөний хурд үүгээр. Мэдэгдэхгүй бол 0.
 */
export function floorAirflowFraction(
  config: BuildingConfig,
  devices: Record<DeviceId, VentilationDevice> | null,
  floorId: FloorId,
  simTime: SimTimeMs,
): number {
  let fraction = 0;
  for (const deviceId of config.floors[floorId]?.deviceIds ?? []) {
    const device = devices?.[deviceId];
    const rated = ratedAirflowM3h(config, deviceId);
    if (device === undefined || rated === null || !(rated > 0)) continue;
    const flow = deviceAirflowM3h(config, device, simTime) ?? 0;
    fraction = Math.max(fraction, flow / rated);
  }
  return Math.min(1, fraction);
}

/** Бүсийн агаарын урсгал (D125) */
export type AreaAirflow =
  /** Давхрын оруулах сэнснээс энэ өрөөнд ногдох урсгал, м³/ц ба агаар солилт, удаа/ц */
  | { kind: 'supply'; m3h: number; airChangesPerHour: number }
  /** Тусдаа гаргах сэнс (ариун цэврийн өрөө, гал тогоо) — зураг төслийн тогтмол урсгал, м³/ц */
  | { kind: 'dedicatedExhaust'; m3h: number };

/**
 * Өрөөнд ногдох урсгал: давхрын одоогийн оруулах урсгал × (өрөөний зураг төслийн урсгал ÷ давхрын нийлбэр) — сувгийн
 * сулруулагч (damper) бүрийг зураг төслийн хэмжээнд тааруулсан гэж үзнэ. Төхөөрөмжийн төлөв мэдэгдэхгүй бол null;
 * давхрын системд ч, тусдаа сэнсэнд ч холбогдоогүй бүс (агуулах, сервер) → null.
 */
export function areaAirflowM3h(
  config: BuildingConfig,
  devices: Record<DeviceId, VentilationDevice> | null,
  areaId: AreaId,
  simTime: SimTimeMs,
): AreaAirflow | null {
  const area = config.areas[areaId];
  if (area === undefined) return null;
  const exhaust = SPACE_PROFILES[spaceTypeOf(config, area)].dedicatedExhaustLs;
  if (exhaust !== null) return { kind: 'dedicatedExhaust', m3h: roundTo(exhaust(area) * 3.6, 10) };
  const design = areaDesignSupplyM3h(config, area);
  if (!(design > 0)) return null;
  const floorSupply = floorAirflowM3h(config, devices, area.floorId, simTime).supply;
  if (floorSupply === null) return null;
  let floorDesign = 0;
  for (const id of config.floors[area.floorId]?.areaIds ?? []) {
    const other = config.areas[id];
    if (other !== undefined) floorDesign += areaDesignSupplyM3h(config, other);
  }
  const m3h = floorDesign > 0 ? (floorSupply * design) / floorDesign : 0;
  return {
    kind: 'supply',
    m3h: roundTo(m3h, 10),
    airChangesPerHour: area.volumeM3 > 0 ? Math.round((m3h / area.volumeM3) * 10) / 10 : 0,
  };
}
