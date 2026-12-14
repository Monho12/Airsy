import { describe, expect, it } from 'vitest';

import { buildingConfig } from '@/test/domain/building';

import { createBuildingLayout } from './layout';
import { editorMarkers, placementPosition, UNPLACED_RING_RADIUS } from './sensorEditorPlacement';

const layout = createBuildingLayout(buildingConfig);

describe('editorMarkers (D109)', () => {
  it('сонгосон давхрын дотоод мэдрэгч бүрт нэг тэмдэг; давхар сонгоогүй бол хоосон', () => {
    expect(editorMarkers(buildingConfig, layout, null)).toEqual([]);
    const markers = editorMarkers(buildingConfig, layout, 'F07');
    const expected = Object.values(buildingConfig.sensors).filter(
      (sensor) => sensor.floorId === 'F07' && sensor.location === 'indoor',
    );
    expect(markers).toHaveLength(expected.length);
    expect(markers.every((marker) => !marker.placed)).toBe(true);
  });

  it('байрлуулаагүй мэдрэгч өрөөний тэмдгийн эргэн тойронд, давхрын өндрөөр шилжсэн', () => {
    const floor = layout.floors.find((item) => item.id === 'F07')!;
    const area = buildingConfig.areas['F07-A']!;
    const marker = editorMarkers(buildingConfig, layout, 'F07').find(
      (item) => item.sensorId === 'F07-A-temperature',
    )!;
    // temperature — METRICS-ийн эхнийх (өнцөг 0)
    expect(marker.position.x).toBeCloseTo(area.markerPosition.x + UNPLACED_RING_RADIUS);
    expect(marker.position.z).toBeCloseTo(area.markerPosition.z);
    expect(marker.position.y).toBeCloseTo(floor.elevation + area.markerPosition.y);
  });

  it('байрлуулсан мэдрэгч өөрийн байрлалд', () => {
    const config = structuredClone(buildingConfig);
    config.sensors['F07-A-co2']!.position = { x: 5, y: 1, z: 6 };
    const floor = layout.floors.find((item) => item.id === 'F07')!;
    const marker = editorMarkers(config, layout, 'F07').find(
      (item) => item.sensorId === 'F07-A-co2',
    )!;
    expect(marker).toMatchObject({
      placed: true,
      position: { x: 5, y: floor.elevation + 1, z: 6 },
    });
  });

  it('placementPosition: дарсан цэгийн x/z, тэмдгийн өндөр', () => {
    expect(placementPosition({ x: 1, y: 99, z: 2 }, 1.2)).toEqual({ x: 1, y: 1.2, z: 2 });
  });
});
