// 3D-ийн давхар ба өрөөний төлөвийн өнгө (D108; хөгжүүлэгчийн хүсэлт «өнгөөр ялгаж харуулах: хэвийн, анхааруулга,
// ноцтой»). Төлөвийн дүрэм 2D-тэй ижил (§5.6): хамгийн муу *зөв* төлөв, зөв утга огт байхгүй бол хамгийн муу.
// Snapshot алхам бүрт шинэчлэгддэг тул төлөвийг нэг богино мөр («nnwc…») болгож zustand-аар сонгоно — төлөв
// өөрчлөгдөөгүй алхамд 3D дахин зурагдахгүй (§11.3).
import { Color } from 'three';

import type { BuildingConfig } from '@/domain/config/building';
import type { AreaId, FloorId, HealthStatus, LiveSnapshot } from '@/domain/types';
import { selectAreaSummary, selectFloorSummary } from '@/store/selectors';

import type { EmergencyFloorRole } from './emergencyData';
import type { SceneColors } from './sceneColors';
import type { FloorVisualState } from './selection';

export interface StatusMaps {
  floors: Record<FloorId, HealthStatus>;
  areas: Record<AreaId, HealthStatus>;
}

const CODE: Record<HealthStatus, string> = {
  normal: 'n',
  warning: 'w',
  critical: 'c',
  offline: 'o',
  invalid: 'i',
};
const STATUS_BY_CODE = Object.fromEntries(
  Object.entries(CODE).map(([status, code]) => [code, status as HealthStatus]),
) as Record<string, HealthStatus>;

/** Давхрын төлөв — давхрын жагсаалттай ижил (`worstValid ?? worst`) */
export function floorStatusOf(
  snapshot: LiveSnapshot,
  floorId: FloorId,
  config: BuildingConfig,
): HealthStatus {
  const summary = selectFloorSummary(snapshot, floorId, config);
  if (summary === undefined) return 'offline';
  return summary.health.worstValid ?? summary.health.worst;
}

/** Бүсийн (өрөөний) төлөв — мэдрэгчийн зангилаатай ижил дүрэм; утгагүй бол `offline` */
export function areaStatusOf(
  snapshot: LiveSnapshot,
  areaId: AreaId,
  config: BuildingConfig,
): HealthStatus {
  const summary = selectAreaSummary(snapshot, areaId, config);
  if (summary === undefined || Object.keys(summary.readings).length === 0) return 'offline';
  return summary.health.worstValid ?? summary.health.worst;
}

/** Давхар (доороос дээш), дараа нь бүс (давхрын дарааллаар) бүрийн төлөвийн нэг үсэгт код. Snapshot-гүй бол ''. */
export function statusKey(snapshot: LiveSnapshot | null, config: BuildingConfig): string {
  if (snapshot === null) return '';
  const { floorIds } = config.building;
  let key = '';
  for (const floorId of floorIds) key += CODE[floorStatusOf(snapshot, floorId, config)];
  for (const floorId of floorIds) {
    for (const areaId of config.floors[floorId]?.areaIds ?? []) {
      key += CODE[areaStatusOf(snapshot, areaId, config)];
    }
  }
  return key;
}

/** `statusKey`-ийн урвуу. Хоосон эсвэл тохиргоотой таарахгүй түлхүүр → null (өнгөгүй, саармаг). */
export function parseStatusKey(key: string, config: BuildingConfig): StatusMaps | null {
  const { floorIds } = config.building;
  const areaIds = floorIds.flatMap((floorId) => config.floors[floorId]?.areaIds ?? []);
  if (key.length !== floorIds.length + areaIds.length) return null;
  const floors: StatusMaps['floors'] = {};
  const areas: StatusMaps['areas'] = {};
  floorIds.forEach((floorId, index) => {
    floors[floorId] = STATUS_BY_CODE[key[index]!] ?? 'offline';
  });
  areaIds.forEach((areaId, index) => {
    areas[areaId] = STATUS_BY_CODE[key[floorIds.length + index]!] ?? 'offline';
  });
  return { floors, areas };
}

/**
 * Өрөөний хавтгайд төлөвийн өнгийг хэр холих вэ (0 — саармаг). Хэвийн нь зөөлөн ногоон, анхааруулга ба ноцтой нь
 * тод. Холболтгүй/буруу нь саармаг — саарал цагираг (мэдрэгчийн зангилаа) аль хэдийн харуулдаг, хоёр дахин тэмдэглэхгүй.
 */
export const ZONE_TINT_AMOUNT: Record<HealthStatus, number> = {
  normal: 0.22,
  warning: 0.5,
  critical: 0.6,
  offline: 0,
  invalid: 0,
};

/** Хоёр өнгийг `amount` (0–1) харьцаагаар холино → '#rrggbb' */
export function mixColor(base: string, tint: string, amount: number): string {
  return `#${new Color(base).lerp(new Color(tint), Math.min(1, Math.max(0, amount))).getHexString()}`;
}

/**
 * Бүсийн (өрөөний) хавтгайн өнгө (D108): сонгосон давхарт анхааруулга/ноцтой өрөө төлөвийн өнгөөрөө, хэвийн нь
 * сонголтын accent; бусад давхарт саармаг өнгө төлөвийн өнгөөр бага зэрэг холигдоно (`ZONE_TINT_AMOUNT`).
 */
export function zoneColor(
  colors: SceneColors,
  status: HealthStatus | undefined,
  highlighted: boolean,
): string {
  if (highlighted) {
    return status === 'warning' || status === 'critical' ? colors.status[status] : colors.selected;
  }
  if (status === undefined) return colors.zone;
  return mixColor(colors.zone, colors.status[status], ZONE_TINT_AMOUNT[status]);
}

/**
 * Давхрын хавтангийн хүрээний өнгө: сонголт (accent) > яаралтай байдал > hover > давхрын төлөв (D108: хэвийн —
 * ногоон, анхааруулга — шар, ноцтой — улаан). Сүүдэр давхар ба мэдэгдэхгүй төлөвт саармаг.
 */
export function slabEdgeColor(
  colors: SceneColors,
  visual: FloorVisualState,
  emergencyRole: EmergencyFloorRole,
  status: HealthStatus | undefined,
): string {
  if (visual === 'selected') return colors.selected;
  if (emergencyRole === 'fire') return colors.status.critical;
  if (emergencyRole === 'neighbor') return colors.status.warning;
  if (visual === 'hovered') return colors.hovered;
  if (visual === 'ghost' || status === undefined) return colors.slabEdge;
  return status === 'offline' || status === 'invalid' ? colors.slabEdge : colors.status[status];
}
