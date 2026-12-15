import { describe, expect, it } from 'vitest';

import { createBuildingConfig } from '@/test/domain/building';
import type { Rect2D, Vec3 } from '@/domain/types';

import { createFloorRoutes, routePatternOf, type AirflowRoute } from './airflowRoutes';
import { createAirflowLayout, createStreamlineData } from './animationData';
import { createBuildingLayout } from './layout';

const config = createBuildingConfig(12);
const routesOf = (floorId: string) => createFloorRoutes(config, config.floors[floorId as 'F01']!);
const routesOfArea = (areaId: string) =>
  routesOf(areaId.slice(0, 3)).filter((route) => route.areaId === areaId);
const first = (route: AirflowRoute) => route.points[0]!;
const last = (route: AirflowRoute) => route.points.at(-1)!;
const inside = (point: Vec3, rect: Rect2D) =>
  point.x >= rect.x &&
  point.x <= rect.x + rect.width &&
  point.z >= rect.z &&
  point.z <= rect.z + rect.depth;
const corridor = config.floors.F03!.interior.corridor;
const bounds = (areaId: string) => config.areas[areaId as 'F03-A']!.bounds;

describe('өрөөний зориулалтаар урсгалын хэв маяг (D128)', () => {
  it('зориулалт бүрт хэв маяг; агуулахад урсгалгүй', () => {
    expect(routePatternOf('office')).toBe('mixing');
    expect(routePatternOf('lobby')).toBe('displacement');
    expect(routePatternOf('conference')).toBe('converging');
    expect(routePatternOf('lab')).toBe('hood');
    expect(routePatternOf('restroom')).toBe('roomInflow');
    expect(routePatternOf('meeting')).toBe('roomOutflow');
    expect(routePatternOf('server')).toBe('recirculation');
    expect(routePatternOf('storage')).toBeNull();
    expect(routesOfArea('F07-F')).toHaveLength(0);
  });

  it('оффис: таазнаас бууж, коридор руу (хоёр бүс эсрэг чиглэлд — хоёулаа коридор руу)', () => {
    for (const route of routesOfArea('F07-B')) {
      expect(first(route).y).toBeGreaterThan(2.5);
      expect(first(route).z).toBeGreaterThan(last(route).z);
      expect(Math.min(...route.points.map((p) => p.y))).toBeLessThan(1.5);
      expect(inside(last(route), corridor)).toBe(true);
    }
    // Урд бүсийн хоёр зам тус бүр өөрийн хаалга руу (x = ±8)
    expect(routesOfArea('F07-B').map((r) => last(r).x)).toEqual([-8, 8]);
    for (const route of routesOfArea('F07-A')) {
      expect(first(route).z).toBeLessThan(last(route).z);
      expect(inside(last(route), corridor)).toBe(true);
    }
  });

  it('лаборатори: оффисын эсрэг — коридороос гадна хананы татах шүүгээ рүү', () => {
    for (const route of routesOfArea('F11-B')) {
      expect(last(route).z).toBeGreaterThan(first(route).z);
      expect(last(route).z).toBeGreaterThan(bounds('F11-B').z + bounds('F11-B').depth - 1.5);
    }
  });

  it('лобби: шалнаас дээш хөөрнө; хурлын танхим: хоёр үзүүрээс төв рүү нийлж дээш', () => {
    for (const route of routesOfArea('F01-A')) {
      expect(first(route).y).toBeLessThan(0.8);
      expect(last(route).y).toBeGreaterThan(2.8);
    }
    const [left, right] = routesOfArea('F02-B');
    expect(last(left!).x).toBeGreaterThan(first(left!).x);
    expect(last(right!).x).toBeLessThan(first(right!).x);
    expect(Math.abs(last(left!).x - last(right!).x)).toBeLessThan(2);
    expect(last(left!).y).toBeGreaterThan(first(left!).y + 2);
  });

  it('кафе: хоолны хэсэг рүү (x өснө) хөндлөн татагдана', () => {
    for (const route of [...routesOfArea('F01-B'), ...routesOfArea('F12-B')]) {
      expect(last(route).x - first(route).x).toBeGreaterThan(20);
    }
  });

  it('хурлын өрөө: өрөөнөөс коридор руу гарна; ариун цэврийн өрөө, гал тогоо: эсрэгээр өрөө рүү орно', () => {
    for (const id of ['F03-C', 'F03-D', 'F03-E', 'F10-E']) {
      const [route] = routesOfArea(id);
      expect(inside(first(route!), bounds(id))).toBe(true);
      expect(inside(last(route!), bounds(id))).toBe(false);
      expect(inside(last(route!), corridor)).toBe(true);
    }
    for (const id of ['F03-G', 'F03-H']) {
      const [route] = routesOfArea(id);
      expect(inside(first(route!), bounds(id))).toBe(false);
      expect(inside(last(route!), bounds(id))).toBe(true);
      expect(last(route!).y).toBeGreaterThan(2.5);
    }
  });

  it('сервер: өрөөн доторх хаалттай эргэлт (CRAC)', () => {
    const [route] = routesOfArea('F03-F');
    expect(route!.pattern).toBe('recirculation');
    expect(route!.points.every((p) => inside(p, bounds('F03-F')))).toBe(true);
    expect(
      Math.hypot(first(route!).x - last(route!).x, first(route!).z - last(route!).z),
    ).toBeLessThan(2);
  });

  it('босоо суваг: оруулах доош, гаргах дээш (дээврийн блок)', () => {
    const down = routesOf('F05').find((r) => r.pattern === 'shaftDown')!;
    const up = routesOf('F05').find((r) => r.pattern === 'shaftUp')!;
    expect(last(down).y).toBeLessThan(first(down).y);
    expect(last(up).y).toBeGreaterThan(first(up).y);
    expect(first(down).x).toBe(config.building.shafts.supply.x);
    expect(first(up).x).toBe(config.building.shafts.exhaust.x);
  });

  it('зориулалт өөр давхрууд өөр чиглэлийн хослолтой', () => {
    const signature = (floorId: string) =>
      routesOf(floorId)
        .map((route) => route.pattern)
        .join(',');
    const signatures = ['F01', 'F02', 'F03', 'F07', 'F10', 'F11', 'F12'].map(signature);
    // F07 ба F10 ижил хэв маягтай ч (захирлын өрөө = хурлын өрөө шиг эерэг даралт) F03 нь сервертэй
    expect(new Set(signatures).size).toBeGreaterThanOrEqual(6);
  });

  it('бүх шугам ба сум давхрынхаа шал, таазны хооронд', () => {
    const floors = createAirflowLayout(config, createBuildingLayout(config));
    floors.forEach((floor, index) => {
      const data = createStreamlineData([floor]);
      const floorY = index * config.building.floorHeight;
      for (let v = 0; v < data.side.length; v += 1) {
        const y = data.position[v * 3 + 1]!;
        expect(y).toBeGreaterThan(floorY);
        expect(y).toBeLessThan(floorY + config.building.floorHeight);
      }
      for (const value of data.position) expect(Number.isFinite(value)).toBe(true);
    });
  });
});
