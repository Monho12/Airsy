import { describe, expect, it } from 'vitest';

import { buildingConfig } from '@/test/domain/building';
import { createMockSnapshot } from '@/store/mockSnapshot';

import type { SceneColors } from './sceneColors';
import { isHiddenFloor, floorVisualState } from './selection';
import {
  floorStatusOf,
  mixColor,
  parseStatusKey,
  slabEdgeColor,
  statusKey,
  zoneColor,
  ZONE_TINT_AMOUNT,
} from './statusMap';
import { createBuildingLayout } from './layout';
import { selectedFloorBottomY } from './useCeilingClip';

const colors = {
  zone: '#000000',
  slabEdge: '#111111',
  selected: '#0000ff',
  hovered: '#ffffff',
  status: {
    normal: '#00ff00',
    warning: '#ffff00',
    critical: '#ff0000',
    offline: '#888888',
    invalid: '#777777',
  },
} as unknown as SceneColors;

describe('statusKey / parseStatusKey (D108)', () => {
  const snapshot = createMockSnapshot();
  const { floorIds } = buildingConfig.building;
  const areaCount = floorIds.reduce(
    (sum, id) => sum + (buildingConfig.floors[id]?.areaIds.length ?? 0),
    0,
  );

  it('давхар ба бүс бүрт нэг тэмдэгт, урвуу нь ижил төлөв буцаана', () => {
    const key = statusKey(snapshot, buildingConfig);
    expect(key).toHaveLength(floorIds.length + areaCount);
    const maps = parseStatusKey(key, buildingConfig)!;
    for (const floorId of floorIds) {
      expect(maps.floors[floorId]).toBe(floorStatusOf(snapshot, floorId, buildingConfig));
    }
    expect(Object.keys(maps.areas)).toHaveLength(areaCount);
  });

  it('давхрын төлөв жагсаалттай ижил — F02 анхааруулга (mock)', () => {
    expect(floorStatusOf(snapshot, 'F02', buildingConfig)).toBe('warning');
  });

  it('snapshot-гүй эсвэл урт таарахгүй түлхүүр → null', () => {
    expect(statusKey(null, buildingConfig)).toBe('');
    expect(parseStatusKey('', buildingConfig)).toBeNull();
    expect(parseStatusKey('nnn', buildingConfig)).toBeNull();
  });

  it('ижил snapshot-аас ижил түлхүүр — 3D дахин зурахгүй', () => {
    expect(statusKey(snapshot, buildingConfig)).toBe(statusKey(snapshot, buildingConfig));
  });
});

describe('өнгө (D108)', () => {
  it('mixColor: 0 — суурь, 1 — төлөвийн өнгө', () => {
    expect(mixColor('#000000', '#ff0000', 0)).toBe('#000000');
    expect(mixColor('#000000', '#ff0000', 1)).toBe('#ff0000');
  });

  it('бүсийн өнгө: offline/invalid саармаг, хэвийн бага зэрэг ногоон', () => {
    expect(ZONE_TINT_AMOUNT.offline).toBe(0);
    expect(zoneColor(colors, 'offline', false)).toBe(colors.zone);
    expect(zoneColor(colors, undefined, false)).toBe(colors.zone);
    expect(zoneColor(colors, 'normal', false)).not.toBe(colors.zone);
    // Сонгосон давхарт: анхааруулга/ноцтой өрөө төлөвийн өнгөтэй, бусад нь accent
    expect(zoneColor(colors, 'critical', true)).toBe(colors.status.critical);
    expect(zoneColor(colors, 'normal', true)).toBe(colors.selected);
  });

  it('хавтангийн хүрээ: сонголт > яаралтай > hover > төлөв', () => {
    expect(slabEdgeColor(colors, 'selected', 'fire', 'normal')).toBe(colors.selected);
    expect(slabEdgeColor(colors, 'idle', 'fire', 'normal')).toBe(colors.status.critical);
    expect(slabEdgeColor(colors, 'hovered', null, 'critical')).toBe(colors.hovered);
    expect(slabEdgeColor(colors, 'idle', null, 'warning')).toBe(colors.status.warning);
    expect(slabEdgeColor(colors, 'dimmed', null, 'normal')).toBe(colors.status.normal);
    expect(slabEdgeColor(colors, 'idle', null, 'offline')).toBe(colors.slabEdge);
    expect(slabEdgeColor(colors, 'ghost', null, 'critical')).toBe(colors.slabEdge);
    expect(slabEdgeColor(colors, 'idle', null, undefined)).toBe(colors.slabEdge);
  });
});

describe('«Зөвхөн энэ давхар» — давхар тусгаарлах (D108)', () => {
  it('сонгосон давхраас бусад бүх давхар нуугдана', () => {
    expect(isHiddenFloor('F03', 'F07', true)).toBe(true);
    expect(isHiddenFloor('F10', 'F07', true)).toBe(true);
    expect(isHiddenFloor('F07', 'F07', true)).toBe(false);
    expect(floorVisualState('F03', 'F07', null, true)).toBe('ghost');
  });

  it('унтраалттай үед зөвхөн дээрх давхар сүүдэр (хуучин зан төлөв)', () => {
    expect(isHiddenFloor('F03', 'F07', false)).toBe(false);
    expect(isHiddenFloor('F10', 'F07', false)).toBe(true);
    expect(isHiddenFloor('F03', null, true)).toBe(false);
  });

  it('доод clip хавтгай зөвхөн тусгаарласан үед сонгосон давхрын шалан дээр', () => {
    const layout = createBuildingLayout(buildingConfig);
    const f07 = layout.floors.find((floor) => floor.id === 'F07')!;
    expect(selectedFloorBottomY(layout, 'F07', true)).toBe(f07.elevation);
    expect(selectedFloorBottomY(layout, 'F07', false)).toBeLessThan(-1000);
    expect(selectedFloorBottomY(layout, null, true)).toBeLessThan(-1000);
  });
});
