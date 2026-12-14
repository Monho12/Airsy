// Мэдрэгчийн editor-ын 3D тэмдэг (D109): сонгосон давхрын дотоод мэдрэгч бүрт нэг жижиг бөмбөлөг. Байрлуулсан
// мэдрэгч өөрийн `position`-д (давхрын локал, §5.1.1), байрлуулаагүй нь өрөөний тэмдгийн (markerPosition) эргэн
// тойронд хэмжигдэхүүний дарааллаар — 5 мэдрэгч давхцахгүй харагдана.
import { METRICS, type BuildingConfig } from '@/domain/config/building';
import type { AreaId, FloorId, MetricType, SensorId, Vec3 } from '@/domain/types';

import type { BuildingLayout } from './layout';

export interface EditorMarker {
  sensorId: SensorId;
  areaId: AreaId;
  metric: MetricType;
  /** Барилгын (дэлхийн) координат */
  position: Vec3;
  /** Editor-оор байрлуулсан эсэх */
  placed: boolean;
}

/** Байрлуулаагүй мэдрэгчийг тэмдгийн эргэн тойронд тавих тойргийн радиус (м) */
export const UNPLACED_RING_RADIUS = 0.7;

export function editorMarkers(
  config: BuildingConfig,
  layout: BuildingLayout,
  floorId: FloorId | null,
): EditorMarker[] {
  if (floorId === null) return [];
  const floor = layout.floors.find((item) => item.id === floorId);
  if (floor === undefined) return [];
  const markers: EditorMarker[] = [];
  for (const sensor of Object.values(config.sensors)) {
    if (sensor.location !== 'indoor' || sensor.floorId !== floorId || sensor.areaId === null) {
      continue;
    }
    const area = config.areas[sensor.areaId];
    if (area === undefined) continue;
    let local: Vec3;
    if (sensor.position !== undefined) {
      local = sensor.position;
    } else {
      const angle = (METRICS.indexOf(sensor.metric) / METRICS.length) * Math.PI * 2;
      local = {
        x: area.markerPosition.x + Math.cos(angle) * UNPLACED_RING_RADIUS,
        y: area.markerPosition.y,
        z: area.markerPosition.z + Math.sin(angle) * UNPLACED_RING_RADIUS,
      };
    }
    markers.push({
      sensorId: sensor.id,
      areaId: area.id,
      metric: sensor.metric,
      position: { x: local.x, y: floor.elevation + local.y, z: local.z },
      placed: sensor.position !== undefined,
    });
  }
  return markers;
}

/**
 * 3D-д дарсан дэлхийн цэгийг давхрын локал байрлал болгоно (D109). Өндөр нь өрөөний тэмдгийн өндөр — шалан дээр
 * дарахад мэдрэгч хананд суурилуулсан мэт ердийн өндөрт.
 */
export function placementPosition(point: Vec3, markerHeight: number): Vec3 {
  return { x: point.x, y: markerHeight, z: point.z };
}
