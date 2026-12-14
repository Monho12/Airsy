// Синтетик агаарын урсгал (м³/ц) — D120. Өгөгдлийн санд хэмжсэн урсгал БАЙХГҮЙ тул симуляцид бодит мэт утга үүсгэнэ;
// UI ба 3D-д үргэлж «симуляци» гэж тэмдэглэнэ (хуурамч хэмжилт мэт харуулахгүй, §8.7).
// Загвар: давхрын агааржуулдаг бүсийн эзэлхүүн × агаар солилтын давтамж (оффисын зураг төслийн ердийн ~6 удаа/ц)
// → сэнсний нэрлэсэн (BOOST) урсгал. Ажиллаж буй урсгал = нэрлэсэн × түвшний коэффициент (§5.7) × бага зэргийн
// хэлбэлзэл (бодит хэмжилт шиг ±3–4%; симуляцийн цагаас тодорхойлогдсон — санамсаргүй биш, давтагдана).
import type { BuildingConfig } from './building';
import { fanAirflow } from './control';
import type { DeviceId, FloorId, SimTimeMs, VentilationDevice } from '@/domain/types';

/** Зураг төслийн агаар солилт, удаа/цаг (синтетик; оффисын ердийн 4–6) */
export const DESIGN_AIR_CHANGES_PER_HOUR = 6;
/** Гаргах сэнс оруулахаас бага — барилга бага зэрэг эерэг даралттай (ердийн зураг төслийн шийдэл) */
export const EXHAUST_TO_SUPPLY_RATIO = 0.9;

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

/** Сэнсний нэрлэсэн (BOOST) урсгал, м³/ц; хаалт (damper) эсвэл мэдэгдэхгүй төхөөрөмж → null */
export function ratedAirflowM3h(config: BuildingConfig, deviceId: DeviceId): number | null {
  const device = config.devices[deviceId];
  if (device === undefined || device.kind === 'outdoor_air_damper') return null;
  const supply = floorVentilatedVolumeM3(config, device.floorId) * DESIGN_AIR_CHANGES_PER_HOUR;
  const rated = device.kind === 'supply_fan' ? supply : supply * EXHAUST_TO_SUPPLY_RATIO;
  return roundTo(rated, 50);
}

/** Тогтмол хэш (төхөөрөмж бүр өөр фазтай хэлбэлзэнэ) */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

/** Хэмжилтийн мэт хэлбэлзэл (1 ± ~0.04): хоёр удаан синусын нийлбэр, симуляцийн цагаар */
export function airflowVariation(deviceId: DeviceId, simTime: SimTimeMs): number {
  const phase = hash(deviceId) * Math.PI * 2;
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
