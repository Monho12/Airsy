import { describe, expect, it } from 'vitest';

import { buildingConfig, createBuildingConfig } from '@/test/domain/building';
import { fanAirflow } from '@/domain/config/control';
import { createMockSnapshot } from '@/store/mockSnapshot';

import {
  areaPathFlow,
  bundleOffset,
  bundleSpread,
  createAirflowLayout,
  createStreamlineData,
  fanAngularSpeed,
  FAN_MAX_ANGULAR_SPEED,
  floorAirflow,
  floorEmphasis,
  PATH_SPEED_RANGE,
  PATH_SPEED_STEP,
  pathArea,
  pathLength,
  pathStreamlineCount,
  STREAMLINE_EMPHASIS,
  STREAMLINE_PHASE_PERIOD,
  STREAMLINE_SEGMENTS,
  STREAMLINE_SPREAD,
  streamlineCount,
  streamlineSeed,
  streamlineStreakSpeed,
  STREAMLINE_STREAK_MAX_SPEED,
  STREAMLINE_STREAK_MIN_SPEED,
  STREAMLINE_STREAKS,
  STREAMLINES_PER_PATH,
} from './animationData';
import { createBuildingLayout } from './layout';

describe('сэнсний эргэлт (FR-B8, §5.7)', () => {
  it('урсгалын коэффициенттой пропорциональ; OFF үед 0', () => {
    expect(fanAngularSpeed('OFF')).toBe(0);
    expect(fanAngularSpeed('BOOST')).toBe(FAN_MAX_ANGULAR_SPEED);
    expect(fanAngularSpeed('LOW')).toBeCloseTo(FAN_MAX_ANGULAR_SPEED * fanAirflow.LOW);
    expect(fanAngularSpeed('HIGH')).toBeGreaterThan(fanAngularSpeed('MEDIUM'));
  });
});

describe('урсгалын шугамын тоо ба тодрол (D85)', () => {
  it('урсгалтай өснө: OFF 0 · LOW 4 · MEDIUM 5 · HIGH 7 · BOOST 8', () => {
    expect(streamlineCount(fanAirflow.OFF)).toBe(0);
    expect(streamlineCount(fanAirflow.LOW)).toBe(4);
    expect(streamlineCount(fanAirflow.MEDIUM)).toBe(5);
    expect(streamlineCount(fanAirflow.HIGH)).toBe(7);
    expect(streamlineCount(fanAirflow.BOOST)).toBe(STREAMLINES_PER_PATH);
    // Бага ч гэсэн урсгал байвал багцын ~25%
    expect(streamlineCount(0.01)).toBe(2);
    expect(streamlineCount(Number.NaN)).toBe(0);
  });

  it('зураасны хурд: OFF 0, LOW-д ч хөдөлнө, урсгалтай хурдасна', () => {
    expect(streamlineStreakSpeed(fanAirflow.OFF)).toBe(0);
    expect(streamlineStreakSpeed(Number.NaN)).toBe(0);
    expect(streamlineStreakSpeed(fanAirflow.LOW)).toBeGreaterThan(STREAMLINE_STREAK_MIN_SPEED);
    expect(streamlineStreakSpeed(fanAirflow.HIGH)).toBeGreaterThan(
      streamlineStreakSpeed(fanAirflow.MEDIUM),
    );
    expect(streamlineStreakSpeed(fanAirflow.BOOST)).toBeCloseTo(STREAMLINE_STREAK_MAX_SPEED);
  });

  it('сонгосон давхар бүрэн, бусад ~30%, сонголтгүй үед дунд зэрэг', () => {
    expect(floorEmphasis('F07', 'F07')).toBe(STREAMLINE_EMPHASIS.selected);
    expect(floorEmphasis('F06', 'F07')).toBe(STREAMLINE_EMPHASIS.other);
    expect(floorEmphasis('F06', null)).toBe(STREAMLINE_EMPHASIS.none);
    expect(STREAMLINE_EMPHASIS.other).toBeLessThan(STREAMLINE_EMPHASIS.none);
  });

  it('шугамын фаз [0, 1) мужид, давхцахгүй', () => {
    const seeds = Array.from({ length: 200 }, (_, i) => streamlineSeed(i));
    expect(seeds.every((p) => p >= 0 && p < 1)).toBe(true);
    expect(new Set(seeds.map((p) => p.toFixed(6))).size).toBe(200);
  });
});

describe('багцын хэлбэр (D85)', () => {
  it('дэлгэрэлт замын урттай пропорциональ, дээд хязгаартай', () => {
    expect(bundleSpread(28)).toBe(STREAMLINE_SPREAD);
    expect(bundleSpread(8)).toBeCloseTo(0.96);
    expect(bundleSpread(4)).toBeLessThan(bundleSpread(8));
    expect(Math.abs(bundleOffset(0.5, 0, STREAMLINES_PER_PATH, 0.5).lateral)).toBeLessThanOrEqual(
      0.5,
    );
  });

  it('хоёр үзүүрт нийлж, дунд хэсэгт дэлгэрнэ; зай хязгаартай', () => {
    const last = STREAMLINES_PER_PATH - 1;
    const width = (t: number) => bundleOffset(t, last).lateral - bundleOffset(t, 0).lateral;
    expect(width(0.5)).toBeGreaterThan(width(0) * 2);
    expect(width(0.5)).toBeGreaterThan(width(1) * 2);
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      for (let slot = 0; slot <= last; slot += 1) {
        const { lateral, vertical } = bundleOffset(t, slot);
        expect(Math.abs(lateral)).toBeLessThanOrEqual(STREAMLINE_SPREAD + 1e-9);
        // Давхрын өндөр (3.6 м) дотор үлдэнэ: зам 1.5–2.8 м
        expect(Math.abs(vertical)).toBeLessThan(0.4);
      }
    }
  });
});

describe('агаарын урсгалын зам (§5.1.1)', () => {
  it('замын урт', () => {
    const path = [
      { x: -14, y: 2.8, z: -6 },
      { x: 0, y: 1.5, z: -6 },
      { x: 14, y: 2.8, z: -6 },
    ];
    expect(pathLength(path)).toBeCloseTo(2 * Math.hypot(14, 1.3));
  });

  it('давхар бүрийн замыг шалны өндрөөр шилжүүлнэ', () => {
    const config = createBuildingConfig(12);
    const airflow = createAirflowLayout(config, createBuildingLayout(config));
    expect(airflow).toHaveLength(12);
    const f3 = airflow.find((f) => f.floorId === 'F03')!;
    // 2 бүсийн зам + 6 өрөөний зам (D87); лоббид зөвхөн бүсийн зам
    expect(f3.paths).toHaveLength(8);
    expect(airflow.find((f) => f.floorId === 'F01')!.paths).toHaveLength(2);
    expect(f3.paths[0]!.points[0]!.y).toBeCloseTo(2 * config.building.floorHeight + 2.8);
  });
});

describe('урсгалын шугамын geometry (D85)', () => {
  const config = createBuildingConfig(12);
  const floors = createAirflowLayout(config, createBuildingLayout(config));
  const data = createStreamlineData(floors);
  const paths = floors.reduce((sum, f) => sum + f.paths.length, 0);

  it('зам бүрт 8 шугам + 2 далавчтай сум; нэг geometry', () => {
    expect(data.lineCount).toBe(paths * STREAMLINES_PER_PATH);
    expect(data.arrowCount).toBe(paths * 2);
    const vertices = data.lineCount * (STREAMLINE_SEGMENTS + 1) * 2 + data.arrowCount * 2 * 2;
    expect(data.side.length).toBe(vertices);
    expect(data.position.length).toBe(vertices * 3);
    expect(data.index.length).toBe((data.lineCount * STREAMLINE_SEGMENTS + data.arrowCount) * 6);
    expect(data.index.reduce((m, v) => Math.max(m, v), 0)).toBe(vertices - 1);
  });

  it('атрибутын муж: along [0, 1], тал ±1, давхрын индекс, нэгж шүргэгч', () => {
    expect(data.along.every((a) => a >= 0 && a <= 1)).toBe(true);
    expect(data.side.every((s) => s === 1 || s === -1)).toBe(true);
    expect(data.floor.reduce((m, v) => Math.min(m, v), Infinity)).toBe(0);
    expect(data.floor.reduce((m, v) => Math.max(m, v), 0)).toBe(floors.length - 1);
    for (let v = 0; v < data.side.length; v += 97) {
      const t = data.tangent.subarray(v * 3, v * 3 + 3);
      expect(Math.hypot(t[0]!, t[1]!, t[2]!)).toBeCloseTo(1, 5);
    }
  });

  it('шугам supply-аас эхэлж exhaust-д дуусна; давхрын шал ба таазны хооронд', () => {
    const lastVertex = (STREAMLINE_SEGMENTS + 1) * 2 - 1;
    expect(data.position[0]).toBeCloseTo(-14, 0);
    expect(data.position[lastVertex * 3]).toBeCloseTo(14, 0);
    expect(data.along[0]).toBe(0);
    expect(data.along[lastVertex]).toBe(1);
    const f3 = floors.findIndex((f) => f.floorId === 'F03');
    const floorY = 2 * config.building.floorHeight;
    for (let v = 0; v < data.floor.length; v += 1) {
      if (data.floor[v] !== f3) continue;
      const y = data.position[v * 3 + 1]!;
      expect(y).toBeGreaterThan(floorY);
      expect(y).toBeLessThan(floorY + config.building.floorHeight);
    }
  });

  it('20 давхарт ч нэг geometry (давхрын индекс 0–19)', () => {
    const c20 = createBuildingConfig(20);
    const d20 = createStreamlineData(createAirflowLayout(c20, createBuildingLayout(c20)));
    expect(d20.floor.reduce((m, v) => Math.max(m, v), 0)).toBe(19);
  });
});

describe('давхрын урсгал (синтетик м³/ц, D120)', () => {
  it('суурь LOW үед ~0.25 орчим, м³/ц хэлбэлзэхэд өөрчлөгдөнө; төхөөрөмж байхгүй бол 0', () => {
    const snapshot = createMockSnapshot();
    const low = floorAirflow(snapshot.devices, buildingConfig, 'F07', 0);
    expect(low).toBeGreaterThan(fanAirflow.LOW * 0.9);
    expect(low).toBeLessThan(fanAirflow.LOW * 1.1);
    // Өөр цагт өөр утга — анимаци өгөгдлөөр шинэчлэгдэнэ (урьдчилан тогтоосон биш)
    const later = floorAirflow(snapshot.devices, buildingConfig, 'F07', 40 * 60_000);
    expect(later).not.toBe(low);
    expect(floorAirflow(null, buildingConfig, 'F07')).toBe(0);
  });

  it('SF OFF, EF BOOST үед гаргах урсгалаар өндөр; хоёулаа OFF бол 0', () => {
    const snapshot = createMockSnapshot();
    const set = (sf: 'OFF' | 'BOOST', ef: 'OFF' | 'BOOST') => ({
      ...snapshot.devices,
      'F07-SF': {
        ...snapshot.devices['F07-SF']!,
        state: { kind: 'supply_fan' as const, level: sf },
      },
      'F07-EF': {
        ...snapshot.devices['F07-EF']!,
        state: { kind: 'exhaust_fan' as const, level: ef },
      },
    });
    const boost = floorAirflow(set('OFF', 'BOOST'), buildingConfig, 'F07');
    expect(boost).toBeGreaterThan(0.9);
    expect(boost).toBeLessThanOrEqual(1);
    expect(floorAirflow(set('OFF', 'OFF'), buildingConfig, 'F07')).toBe(0);
  });
});

describe('өрөө бүрийн урсгал (D126)', () => {
  const config = createBuildingConfig(12);
  const floors = createAirflowLayout(config, createBuildingLayout(config));
  const flowOf = (areaId: string) => areaPathFlow(config, config.areas[areaId as 'F03-A']!);

  it('шугамын тоо: нягт 1 үед өмнөхтэй ижил, нягттай өсөж дээд хязгаарт зогсоно; нягт 0 → 0', () => {
    for (const a of [0, 0.01, fanAirflow.LOW, fanAirflow.MEDIUM, fanAirflow.HIGH, 1]) {
      expect(pathStreamlineCount(a, 1)).toBe(streamlineCount(a));
    }
    expect(pathStreamlineCount(fanAirflow.LOW, 0)).toBe(0);
    expect(pathStreamlineCount(fanAirflow.LOW, 1.8)).toBeGreaterThan(
      pathStreamlineCount(fanAirflow.LOW, 1),
    );
    expect(pathStreamlineCount(fanAirflow.LOW, 0.4)).toBeGreaterThanOrEqual(1);
    expect(pathStreamlineCount(1, 2)).toBe(STREAMLINES_PER_PATH);
  });

  it('замыг өрөөтэй нь холбоно (оффисын бүс, буланд өрөө, арын өрөө)', () => {
    const f03 = config.floors.F03!;
    const ids = [...f03.ventilation.airflowPaths, ...f03.interior.airflowPaths].map(
      (path) => pathArea(config, 'F03', path)?.id,
    );
    expect(ids.slice(0, 2)).toEqual(['F03-A', 'F03-B']);
    expect(new Set(ids.slice(2, 6))).toEqual(new Set(['F03-C', 'F03-D', 'F03-E', 'F03-F']));
    expect(ids.slice(6)).toEqual(['F03-G', 'F03-H']);
    const f01 = config.floors.F01!;
    expect(f01.ventilation.airflowPaths.map((path) => pathArea(config, 'F01', path)?.id)).toEqual([
      'F01-A',
      'F01-B',
    ]);
  });

  it('шугамын тоо м³/ц-аар, хурд агаар солилтоор: кафе > оффис; лобби олон шугамтай ч удаан', () => {
    const office = flowOf('F03-B');
    const cafe = flowOf('F01-B');
    const lobby = flowOf('F01-A');
    const meeting = flowOf('F03-C');
    expect(office).toMatchObject({ kind: 'supply', speed: 1 });
    expect(cafe.density).toBeGreaterThan(office.density);
    expect(cafe.speed).toBeGreaterThan(office.speed);
    expect(lobby.density).toBeGreaterThanOrEqual(office.density);
    expect(lobby.speed).toBeLessThan(office.speed);
    // Хурлын өрөө жижиг (цөөн шугам) боловч агаар солилт өндөр (хурдан)
    expect(meeting.density).toBeLessThan(office.density);
    expect(meeting.speed).toBeGreaterThan(office.speed);
    expect(flowOf('F11-B').speed).toBeGreaterThan(office.speed);
  });

  it('сервер ба агуулах урсгалгүй; ариун цэврийн өрөө, гал тогоо тусдаа сэнстэй', () => {
    expect(flowOf('F03-F')).toMatchObject({ kind: 'none', density: 0 });
    expect(flowOf('F07-F')).toMatchObject({ kind: 'none', density: 0 });
    expect(flowOf('F03-G').kind).toBe('exhaust');
    expect(flowOf('F03-H').kind).toBe('exhaust');
    expect(flowOf('F03-G').density).toBeGreaterThan(0);
  });

  it('хурд мужид, 1/8-ийн алхамтай — фазыг тойруулахад зураас үсрэхгүй', () => {
    for (const floor of floors) {
      for (const path of floor.paths) {
        const { speed } = path.flow;
        expect(speed).toBeGreaterThanOrEqual(PATH_SPEED_RANGE.min);
        expect(speed).toBeLessThanOrEqual(PATH_SPEED_RANGE.max);
        const jump = STREAMLINE_PHASE_PERIOD * speed * STREAMLINE_STREAKS;
        expect(jump).toBeCloseTo(Math.round(jump), 9);
        expect((speed / PATH_SPEED_STEP) % 1).toBeCloseTo(0, 9);
      }
    }
  });

  it('ижил LOW түвшинд давхар бүр өөр: лобби/кафе давхар оффисоос олон шугамтай', () => {
    const low = fanAirflow.LOW;
    const ventilationLines = (floorId: string) =>
      floors
        .find((f) => f.floorId === floorId)!
        .paths.slice(0, 2)
        .reduce((sum, path) => sum + pathStreamlineCount(low, path.flow.density), 0);
    expect(ventilationLines('F01')).toBeGreaterThan(ventilationLines('F07'));
    expect(ventilationLines('F11')).toBeGreaterThan(ventilationLines('F07'));
  });

  it('geometry-д замын нягт, хурд, тусдаа сэнсний тэмдэг орой бүрт', () => {
    const data = createStreamlineData(floors);
    expect(data.density).toHaveLength(data.side.length);
    expect(data.speed).toHaveLength(data.side.length);
    expect(data.exhaust).toHaveLength(data.side.length);
    expect(data.exhaust.some((e) => e === 1)).toBe(true);
    expect(data.density.some((d) => d === 0)).toBe(true);
    expect(new Set(data.speed).size).toBeGreaterThan(2);
  });
});
