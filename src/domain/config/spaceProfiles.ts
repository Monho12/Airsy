// Өрөөний зориулалтын бодит мэт профайл (D125): агааржуулалтын норм, агаар солилт, хүний ачааллын өдрийн хуваарь,
// давхрын байрлалын нөлөө. ⚠️ Бүгд СИМУЛЯЦИЙН ТААМАГ — тухайн барилгын хэмжилт биш; UI-д «симуляци» гэж тэмдэглэнэ.
// Эх сурвалж, таамгийн тайлбар: docs/simulation-realism.md. Барилгын өгөгдөл (backend, D106) өөрчлөгдөхгүй —
// профайл нь давхрын `usage`, бүсийн үсэг ба `roomKind`-оос тодорхойлогдоно (ижил тохиргоо → ижил профайл).
import type { BuildingConfig } from './building';
import type { Area, AreaId, Floor, SimTimeMs } from '@/domain/types';

/** Бүсийн зориулалт (давхрын үндсэн бүс A/B ба өрөөний төрөл нийлсэн) */
export type SpaceType =
  | 'office'
  | 'lobby'
  | 'cafe'
  | 'conference'
  | 'lab'
  | 'lounge'
  | 'meeting'
  | 'director'
  | 'workroom'
  | 'storage'
  | 'server'
  | 'restroom'
  | 'kitchen';

/** Хүний ачааллын өдрийн хуваарийн төрөл */
export type ScheduleId = 'office' | 'lobby' | 'cafe' | 'conference' | 'lab' | 'lounge' | 'kitchen';

export interface SpaceProfile {
  /** ASHRAE 62.1 Table 6.2.2.1-ийн Rp — нэг хүнд гадна агаар, л/с (гаргах сэнстэй өрөөнд 0) */
  outdoorAirPerPersonLs: number;
  /** ASHRAE 62.1 Table 6.2.2.1-ийн Ra — 1 м² талбайд гадна агаар, л/с */
  outdoorAirPerAreaLs: number;
  /** Зураг төслийн оруулах агаарын солилт, удаа/цаг (инженерийн ердийн муж; давхрын системд холбогдоогүй бол 0) */
  designAirChangesPerHour: number;
  /**
   * Тусдаа гаргах сэнсний зураг төслийн урсгал (ариун цэврийн өрөө, гал тогоо; ASHRAE 62.1 Table 6.5), л/с.
   * Давхрын оруулах/гаргах сэнсэнд хамаарахгүй.
   */
  dedicatedExhaustLs: ((area: Area) => number) | null;
  /** Симуляцийн шингэлэлтийн хурдны коэффициент (оффис = 1): агаар солилт өндөр өрөө хурдан сэргэнэ */
  dilutionScale: number;
  schedule: ScheduleId;
}

/** Оффисын агаар солилт — симуляцийн шингэлэлтийн лавлах (D68-ийн тааруулга энэ дээр хийгдсэн) */
export const REFERENCE_AIR_CHANGES_PER_HOUR = 6;

const ach = (value: number) => ({
  designAirChangesPerHour: value,
  dilutionScale: value / REFERENCE_AIR_CHANGES_PER_HOUR,
});

const areaM2 = (area: Area) => area.bounds.width * area.bounds.depth;

/**
 * Зориулалт бүрийн утга. Rp/Ra — ASHRAE 62.1 (2019/2022) Table 6.2.2.1-ийн SI утга (ойролцоо); солилт — ASHRAE
 * Handbook ба инженерийн лавлахын ердийн муж (оффис 4–6, хурлын 6–10, кафе 8–12, лаборатори 6–12 удаа/ц).
 */
export const SPACE_PROFILES: Record<SpaceType, SpaceProfile> = {
  office: {
    outdoorAirPerPersonLs: 2.5,
    outdoorAirPerAreaLs: 0.3,
    ...ach(6),
    dedicatedExhaustLs: null,
    schedule: 'office',
  },
  lobby: {
    outdoorAirPerPersonLs: 2.5,
    outdoorAirPerAreaLs: 0.3,
    ...ach(4),
    dedicatedExhaustLs: null,
    schedule: 'lobby',
  },
  cafe: {
    outdoorAirPerPersonLs: 3.8,
    outdoorAirPerAreaLs: 0.9,
    ...ach(10),
    dedicatedExhaustLs: null,
    schedule: 'cafe',
  },
  conference: {
    outdoorAirPerPersonLs: 2.5,
    outdoorAirPerAreaLs: 0.3,
    ...ach(8),
    dedicatedExhaustLs: null,
    schedule: 'conference',
  },
  lab: {
    outdoorAirPerPersonLs: 5.0,
    outdoorAirPerAreaLs: 0.9,
    ...ach(10),
    dedicatedExhaustLs: null,
    schedule: 'lab',
  },
  lounge: {
    outdoorAirPerPersonLs: 2.5,
    outdoorAirPerAreaLs: 0.6,
    ...ach(6),
    dedicatedExhaustLs: null,
    schedule: 'lounge',
  },
  meeting: {
    outdoorAirPerPersonLs: 2.5,
    outdoorAirPerAreaLs: 0.3,
    ...ach(8),
    dedicatedExhaustLs: null,
    schedule: 'conference',
  },
  director: {
    outdoorAirPerPersonLs: 2.5,
    outdoorAirPerAreaLs: 0.3,
    ...ach(6),
    dedicatedExhaustLs: null,
    schedule: 'office',
  },
  workroom: {
    outdoorAirPerPersonLs: 2.5,
    outdoorAirPerAreaLs: 0.3,
    ...ach(6),
    dedicatedExhaustLs: null,
    schedule: 'office',
  },
  // Агуулах: хүн бараг ордоггүй, бага солилт
  storage: {
    outdoorAirPerPersonLs: 0,
    outdoorAirPerAreaLs: 0.6,
    ...ach(2),
    dedicatedExhaustLs: null,
    schedule: 'office',
  },
  // Сервер өрөө: тусдаа хөргөлтийн төхөөрөмж (CRAC) — давхрын системд холбогдоогүй (D89)
  server: {
    outdoorAirPerPersonLs: 2.5,
    outdoorAirPerAreaLs: 0.3,
    designAirChangesPerHour: 0,
    dilutionScale: 1,
    dedicatedExhaustLs: null,
    schedule: 'office',
  },
  // Ариун цэврийн өрөө: нэг суултуур/писсуарт ~35 л/с (нийтийн, Table 6.5); ~4 хүнд 3 хэрэгсэл гэж тооцно
  restroom: {
    outdoorAirPerPersonLs: 0,
    outdoorAirPerAreaLs: 0,
    designAirChangesPerHour: 0,
    dilutionScale: 1,
    dedicatedExhaustLs: (area) => 35 * Math.max(1, Math.round(area.occupancyCapacity * 0.75)),
    schedule: 'office',
  },
  // Гал тогоо (kitchenette): ~1.5 л/с·м² гаргах (Table 6.5)
  kitchen: {
    outdoorAirPerPersonLs: 0,
    outdoorAirPerAreaLs: 0,
    designAirChangesPerHour: 0,
    dilutionScale: 1,
    dedicatedExhaustLs: (area) => 1.5 * areaM2(area),
    schedule: 'kitchen',
  },
};

/** Давхрын үндсэн бүс A/B-ийн зориулалт (`Floor.usage`-ээр; backend-ийн §5.1 хүснэгттэй ижил) */
const MAIN_AREA_TYPES: Record<Floor['usage'], readonly [SpaceType, SpaceType]> = {
  office: ['office', 'office'],
  lobby: ['lobby', 'cafe'],
  conference: ['conference', 'conference'],
  lab: ['lab', 'lab'],
  lounge: ['lounge', 'cafe'],
};

/** Бүсийн зориулалт: өрөө бол `roomKind`, үгүй бол давхрын хэрэглээ ба үсэг (A — хойд, B — урд) */
export function spaceTypeOf(config: BuildingConfig, area: Area): SpaceType {
  if (area.roomKind !== null) return area.roomKind;
  const usage = config.floors[area.floorId]?.usage ?? 'office';
  return MAIN_AREA_TYPES[usage][area.id.endsWith('-B') ? 1 : 0];
}

/** Бүсийн талбай, м² */
export const areaFloorM2 = areaM2;

/** ASHRAE 62.1-ийн амьсгалын бүсийн гадна агаарын доод хэмжээ Vbz = Rp·Pz + Ra·Az, л/с (Pz — багтаамж) */
export function designOutdoorAirLs(config: BuildingConfig, area: Area): number {
  const profile = SPACE_PROFILES[spaceTypeOf(config, area)];
  return (
    profile.outdoorAirPerPersonLs * area.occupancyCapacity +
    profile.outdoorAirPerAreaLs * areaM2(area)
  );
}

// ---------- Тогтмол хэш (санамсаргүй биш — ижил ID → ижил утга, дахин ачаалахад өөрчлөгдөхгүй) ----------

/** FNV-1a + murmur3-ийн fmix32 (ойролцоо ID — `F04`, `F05` — ч тэс өөр утгатай болно) → [0, 1] */
export function stableHash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

/** [−amplitude, +amplitude] мужийн тогтмол утга (`key`-ээр) */
export const stableJitter = (key: string, amplitude: number) =>
  (stableHash(key) * 2 - 1) * amplitude;

// ---------- Хүний ачааллын өдрийн хуваарь ----------

/**
 * Цаг бүрийн коэффициент (0–23 цаг, Улаанбаатарын цагаар), бүсийн суурь ачаалалд үржинэ. 09:00–11:44-д үргэлж 1 —
 * симуляци 09:00-оос эхэлдэг тул сценари ба тохируулга (D68) суурь ачаалал дээрээ хэвээр (11:45-аас үдийн утга руу шилжинэ). Оффисын хуваарь — ASHRAE
 * 90.1 Appendix G / User's Manual-ын оффисын хуваарийг 0.95-д хуваасан; бусад нь түүн дээр суурилсан таамаг.
 */
const WEEKDAY: Record<ScheduleId, readonly number[]> = {
  // Массивын индекс = цаг (0 = 00:00–00:59, 12 = 12:00–12:59)
  office: [
    0, 0, 0, 0, 0, 0, 0.105, 0.21, 1, 1, 1, 1, 0.53, 1, 1, 1, 1, 0.32, 0.105, 0.105, 0.105, 0.105,
    0.053, 0.053,
  ],
  lobby: [
    0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.2, 0.6, 1.3, 1, 1, 1, 1.3, 0.8, 0.8, 0.8, 0.8, 1.3, 0.5,
    0.2, 0.2, 0.2, 0.05, 0.05,
  ],
  cafe: [
    0, 0, 0, 0, 0, 0, 0, 0.3, 0.8, 1, 1, 1, 1.7, 1.2, 0.6, 0.6, 0.6, 0.4, 0.2, 0.2, 0, 0, 0, 0,
  ],
  conference: [0, 0, 0, 0, 0, 0, 0, 0, 0.3, 1, 1, 1, 0.2, 1, 1, 1, 1, 0.3, 0.1, 0, 0, 0, 0, 0],
  lab: [
    0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.1, 0.6, 1, 1, 1, 0.6, 1, 1, 1, 1, 0.7, 0.4, 0.4,
    0.4, 0.1, 0.1, 0.1,
  ],
  lounge: [
    0, 0, 0, 0, 0, 0, 0, 0, 0.4, 1, 1, 1, 1.5, 0.8, 0.8, 0.8, 0.8, 1.4, 1.4, 1.4, 0.6, 0.6, 0.2, 0,
  ],
  kitchen: [
    0, 0, 0, 0, 0, 0, 0, 0.3, 0.8, 1, 1, 1, 2.5, 1.5, 0.8, 0.8, 0.8, 0.4, 0.05, 0.05, 0.05, 0.05, 0,
    0,
  ],
};

/** Бямба гараг (ASHRAE 90.1-ийн оффисын амралтын өдрийн хуваарь ~0.3 оргил); Ням — бараг хоосон */
const SATURDAY_SCALE = 0.3;
const SUNDAY_SCALE = 0.05;
/** Улаанбаатарын цагийн бүс (UTC+8) — симуляцийн эхлэл ч үүгээр (D45) */
const LOCAL_OFFSET_MS = 8 * 3_600_000;
/** Цагийн сүүлийн 15 минутад дараагийн цагийн утга руу шугамаар шилжинэ (үсрэлтгүй) */
const BLEND_MS = 15 * 60_000;
const HOUR_MS = 3_600_000;

function hourValue(schedule: ScheduleId, day: number, hour: number): number {
  const base = WEEKDAY[schedule][hour] ?? 0;
  if (day === 6) return base * SATURDAY_SCALE;
  if (day === 0) return base * SUNDAY_SCALE;
  return base;
}

/** Энэ агшны хуваарийн коэффициент (симуляцийн цагаар) */
export function occupancyScheduleFactor(schedule: ScheduleId, simTime: SimTimeMs): number {
  const local = simTime + LOCAL_OFFSET_MS;
  const date = new Date(local);
  const day = date.getUTCDay();
  const hour = date.getUTCHours();
  const intoHour = local - Math.floor(local / HOUR_MS) * HOUR_MS;
  const current = hourValue(schedule, day, hour);
  const untilNext = HOUR_MS - intoHour;
  if (untilNext > BLEND_MS) return current;
  const nextDate = new Date(local + untilNext);
  const next = hourValue(schedule, nextDate.getUTCDay(), nextDate.getUTCHours());
  return current + (next - current) * (1 - untilNext / BLEND_MS);
}

/** Бүсийн хуваарь (зориулалтаар) */
export const scheduleOfArea = (config: BuildingConfig, area: Area): ScheduleId =>
  SPACE_PROFILES[spaceTypeOf(config, area)].schedule;

/** Бүс бүрийн хуваарь (оролт үүсгэхэд) */
export function areaSchedules(config: BuildingConfig): Record<AreaId, ScheduleId> {
  const result: Record<AreaId, ScheduleId> = {};
  for (const area of Object.values(config.areas)) result[area.id] = scheduleOfArea(config, area);
  return result;
}
