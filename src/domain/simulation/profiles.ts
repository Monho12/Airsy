// Бүс бүрийн бодит мэт суурь утга (D125). Backend-ийн `Area.baseline` нь зориулалтын «ердийн» утга (бүх оффис ижил);
// энд түүн дээр бодит барилгад ажиглагддаг ялгааг тогтмол (хэшээр, санамсаргүй биш) нэмнэ:
//  • CO₂ — хүний нягт ÷ гадна агаарын норм (ASHRAE 62.1): нягт өрөөнд өндөр, сайн агааржуулсан өрөөнд бага;
//  • температур — давхрын байрлал (1-р давхарт үүдний хүйтэн агаар, дээд давхарт дээврийн дулаан, дээшлэх тусам
//    бага зэрэг дулаан) ба фасад (урд тал наранд, хойд тал сэрүүн);
//  • PM2.5 — доод давхарт гудамжны тоосонцор их нэвчинэ;
//  • бүс бүрт жижиг тогтмол зөрүү (мэдрэгчийн байрлал, тэнцвэржүүлэлтийн ±).
// Үр дүн S1-ийн хэвийн мужид хавчигдана (дохио суурь нөхцөлд асахгүй, D89). Эх сурвалж: docs/simulation-realism.md.
import type { BuildingConfig } from '@/domain/config/building';
import { outdoorAirThresholds } from '@/domain/config/thresholds';
import {
  SPACE_PROFILES,
  areaFloorM2,
  spaceTypeOf,
  stableJitter,
} from '@/domain/config/spaceProfiles';
import type { Area, AreaId, MetricType } from '@/domain/types';

type Baseline = Record<MetricType, number>;

/** S1-ийн дотоод хэвийн муж (D89) — суурь утга үүнээс гарахгүй */
export const S1_NORMAL_RANGE: Record<MetricType, readonly [number, number]> = {
  temperature: [21, 24],
  co2: [500, 800],
  humidity: [40, 50],
  pm25: [3, 8],
  voc: [80, 120],
};

/**
 * Нягтын лавлах: ердийн нээлттэй оффис (багтаамж 48, ачаалал 0.6, ~255 м²) — хүн ÷ (Rp + Ra·м²/хүн).
 * Энэ утгатай бүсийн CO₂ өсөлт яг зориулалтын ердийн утга.
 */
const REFERENCE_DENSITY = 0.6 / (2.5 + (0.3 * 255) / 48);
/** CO₂-ийн өсөлтийг нягтаар хэр өөрчлөх хязгаар (хэт туйлширсан утга гаргахгүй) */
const CO2_FACTOR_RANGE = [0.75, 1.2] as const;

const clamp = (value: number, [min, max]: readonly [number, number]) =>
  Math.min(max, Math.max(min, value));
/** Алхмаар бүхэлчилнэ (хөвөгч таслалын үлдэгдэлгүй: 22.900000000000002 → 22.9) */
const roundTo = (value: number, step: number) =>
  Number((Math.round(value / step) * step).toFixed(2));

/** Хүний нягт ба гадна агаарын нормын харьцаа (зориулалтын лавлахтай харьцуулсан) */
function densityFactor(config: BuildingConfig, area: Area): number {
  const profile = SPACE_PROFILES[spaceTypeOf(config, area)];
  // Гаргах сэнстэй өрөөнд Rp, Ra байхгүй — оффисын нормоор
  const rp = profile.outdoorAirPerPersonLs || 2.5;
  const ra = profile.outdoorAirPerAreaLs || 0.3;
  const perPerson = area.occupancyCapacity > 0 ? areaFloorM2(area) / area.occupancyCapacity : 0;
  const density = area.baselineOccupancy / (rp + ra * perPerson);
  return clamp(Math.sqrt(density / REFERENCE_DENSITY), CO2_FACTOR_RANGE);
}

/** Давхрын байрлалын температурын нөлөө, °C */
function floorTemperatureOffset(level: number, floorCount: number): number {
  if (level === 1) return -0.6; // үүдний хаалга, хүйтэн агаар нэвчих (хүйтэн уур амьсгалын stack effect)
  if (level === floorCount && floorCount > 1) return 0.5; // дээвэр, нарны дулаан
  return 0.03 * (level - 2); // дулаан агаар дээш хөөрнө
}

/** Фасадын нөлөө: урд (z > 0) наранд +, хойд − */
const facadeTemperatureOffset = (area: Area) =>
  area.bounds.z + area.bounds.depth / 2 > 0 ? 0.3 : -0.2;

/** Доод давхарт гудамжны PM2.5 нэвчилт, µg/m³ */
const FLOOR_PM_OFFSET: Record<number, number> = { 1: 1.5, 2: 0.8, 3: 0.3 };

/** Бүсийн бодит мэт суурь утга (тогтмол — ижил тохиргоо → ижил утга) */
export function realisticBaseline(config: BuildingConfig, area: Area): Baseline {
  const base = area.baseline;
  const floor = config.floors[area.floorId];
  const level = floor?.level ?? 1;
  const floorCount = config.building.floorIds.length;
  const jitter = (metric: MetricType, amplitude: number) =>
    stableJitter(`${area.id}:${metric}`, amplitude);
  const outdoorCo2 = outdoorAirThresholds.outdoorCo2Ppm;

  const temperature =
    base.temperature +
    floorTemperatureOffset(level, floorCount) +
    facadeTemperatureOffset(area) +
    jitter('temperature', 0.25);
  const co2 =
    outdoorCo2 + (base.co2 - outdoorCo2) * densityFactor(config, area) + jitter('co2', 20);
  const humidity = base.humidity + jitter('humidity', 1.5);
  const pm25 = base.pm25 + (FLOOR_PM_OFFSET[level] ?? 0) + jitter('pm25', 0.6);
  const voc = base.voc + jitter('voc', 8);

  return {
    temperature: roundTo(clamp(temperature, S1_NORMAL_RANGE.temperature), 0.1),
    co2: roundTo(clamp(co2, S1_NORMAL_RANGE.co2), 5),
    humidity: roundTo(clamp(humidity, S1_NORMAL_RANGE.humidity), 0.5),
    pm25: roundTo(clamp(pm25, S1_NORMAL_RANGE.pm25), 0.1),
    voc: Math.round(clamp(voc, S1_NORMAL_RANGE.voc)),
  };
}

/**
 * Симуляцид хэрэглэх тохиргоо: бүсийн `baseline`-ийг бодит мэт утгаар солино (бусад нь хэвээр). Цэвэр функц —
 * backend-ийн өгөгдлийг өөрчлөхгүй, зөвхөн симуляцийн эхлэх ба тэнцвэрийн утгад (D68).
 */
export function withRealisticBaselines(config: BuildingConfig): BuildingConfig {
  const areas: Record<AreaId, Area> = {};
  for (const area of Object.values(config.areas)) {
    areas[area.id] = { ...area, baseline: realisticBaseline(config, area) };
  }
  return { ...config, areas };
}

/** Бүсийн шингэлэлтийн хурдны коэффициент (оффис = 1; агаар солилт өндөр өрөө хурдан сэргэнэ) */
export const dilutionScaleOf = (config: BuildingConfig, area: Area) =>
  SPACE_PROFILES[spaceTypeOf(config, area)].dilutionScale;
