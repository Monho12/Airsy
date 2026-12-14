// Сценарийн оролт (CLAUDE.md §5.8, §7.1, §10 `ScenarioAction`).
import { describe, expect, it } from 'vitest';

import { simulationConfig } from '@/domain/config/simulation';
import { occupancyScheduleFactor } from '@/domain/config/spaceProfiles';
import { buildingConfig } from '@/test/domain/building';
import { baselineOutdoor } from '@/domain/simulation/environment';

import {
  applyInputAction,
  createBaselineInputs,
  occupantsAt,
  outdoorAt,
  pruneInputs,
  rampValue,
  sourcesAt,
} from './inputs';

const T0 = 1_000_000;
const base = () => createBaselineInputs(buildingConfig, baselineOutdoor, T0);
const apply = (
  inputs: ReturnType<typeof base>,
  action: Parameters<typeof applyInputAction>[1],
  now = T0,
) => applyInputAction(inputs, action, buildingConfig, baselineOutdoor, now);

describe('налуу (ramp)', () => {
  it('эхлэхээс өмнө from, дунд нь шугаман, дууссаны дараа to', () => {
    const ramp = { from: 0, to: 10, startAt: 100, endAt: 200 };
    expect(rampValue(ramp, 50)).toBe(0);
    expect(rampValue(ramp, 150)).toBe(5);
    expect(rampValue(ramp, 250)).toBe(10);
    expect(rampValue({ from: 1, to: 2, startAt: 5, endAt: 5 }, 5)).toBe(2);
  });
});

describe('суурь оролт', () => {
  it('суурь ачаалал, нэмэлт эх үүсвэргүй, S1-ийн гадна нөхцөл', () => {
    const inputs = base();
    const area = buildingConfig.areas['F07-A']!;
    expect(occupantsAt(inputs, area, T0)).toBe(area.occupancyCapacity * area.baselineOccupancy);
    expect(sourcesAt(inputs, area, T0)).toEqual({
      heatGain: 0,
      vocSource: 0,
      pmSource: 0,
      moistureSource: 0,
    });
    expect(outdoorAt(inputs, 420, T0)).toEqual(baselineOutdoor);
  });
});

describe('үйлдэл', () => {
  it("setOccupancy 'all' нь бүх бүсийг, налуугаар", () => {
    const inputs = apply(base(), {
      type: 'setOccupancy',
      areaIds: 'all',
      fraction: 0.1,
      rampMs: 10_000,
    });
    for (const area of Object.values(buildingConfig.areas)) {
      expect(occupantsAt(inputs, area, T0 + 10_000)).toBeCloseTo(area.occupancyCapacity * 0.1);
    }
    const f07 = buildingConfig.areas['F07-A']!;
    expect(occupantsAt(inputs, f07, T0 + 5_000)).toBeCloseTo(f07.occupancyCapacity * 0.35);
  });

  it('pulseSource зөвхөн заасан бүсэд, хугацааны турш; дууссаны дараа хасагдана', () => {
    const inputs = apply(base(), {
      type: 'pulseSource',
      areaIds: ['F06-A'],
      metric: 'voc',
      rate: 5,
      durationMs: 60_000,
    });
    const a = buildingConfig.areas['F06-A']!;
    const b = buildingConfig.areas['F06-B']!;
    expect(sourcesAt(inputs, a, T0 + 1_000).vocSource).toBe(5);
    expect(sourcesAt(inputs, b, T0 + 1_000).vocSource).toBe(0);
    expect(sourcesAt(inputs, a, T0 + 60_000).vocSource).toBe(0);
    expect(pruneInputs(inputs, T0 + 60_000).pulses).toHaveLength(0);
    expect(pruneInputs(inputs, T0 + 1_000)).toBe(inputs);
  });

  it('setHeatGain давхрын бүх бүсэд; setOutdoor заасан талбарыг л', () => {
    let inputs = apply(base(), { type: 'setHeatGain', floorIds: ['F12'], value: 0.5, rampMs: 0 });
    inputs = apply(inputs, { type: 'setOutdoor', values: { pm25: 55 }, rampMs: 30_000 });
    expect(sourcesAt(inputs, buildingConfig.areas['F12-B']!, T0).heatGain).toBe(0.5);
    expect(sourcesAt(inputs, buildingConfig.areas['F11-B']!, T0).heatGain).toBe(0);
    const outdoor = outdoorAt(inputs, 420, T0 + 15_000);
    expect(outdoor.pm25).toBeCloseTo((baselineOutdoor.pm25 + 55) / 2);
    expect(outdoor.temperature).toBe(baselineOutdoor.temperature);
  });

  it('restoreBaselineInputs одоогийн утгаас суурь руу налуугаар, импульсийг зогсооно', () => {
    let inputs = apply(base(), { type: 'setOccupancy', areaIds: ['F02-A'], fraction: 1 });
    inputs = apply(inputs, { type: 'setOutdoor', values: { pm25: 55 } });
    inputs = apply(inputs, {
      type: 'pulseSource',
      areaIds: ['F06-A'],
      metric: 'voc',
      rate: 5,
      durationMs: 1e6,
    });
    inputs = apply(inputs, { type: 'restoreBaselineInputs', rampMs: 30_000 }, T0 + 10_000);
    const f02 = buildingConfig.areas['F02-A']!;
    expect(occupantsAt(inputs, f02, T0 + 10_000)).toBeCloseTo(f02.occupancyCapacity);
    // Суурь руу буцсаны дараа өдрийн хуваарь дагана (D125; T0 нь 08:16 — хурлын танхимд өглөөний бага ачаалал)
    expect(occupantsAt(inputs, f02, T0 + 40_000)).toBeCloseTo(
      f02.occupancyCapacity *
        f02.baselineOccupancy *
        occupancyScheduleFactor('conference', T0 + 40_000),
    );
    expect(outdoorAt(inputs, 420, T0 + 40_000)).toEqual(baselineOutdoor);
    expect(inputs.pulses).toHaveLength(0);
  });

  it('өдрийн хуваарь (D125): 09:00–11:44-д суурь ачаалал; үдийн цайнд оффис буурч кафе өснө; шөнө хоосон', () => {
    const start = simulationConfig.startTime; // Даваа 09:00 (УБ)
    const inputs = createBaselineInputs(buildingConfig, baselineOutdoor, start);
    const office = buildingConfig.areas['F07-A']!;
    const cafe = buildingConfig.areas['F01-B']!;
    const at = (area: typeof office, hours: number) =>
      occupantsAt(inputs, area, start + hours * 3_600_000) / area.occupancyCapacity;
    for (const hours of [0, 1, 2.7]) {
      expect(at(office, hours)).toBeCloseTo(office.baselineOccupancy);
      expect(at(cafe, hours)).toBeCloseTo(cafe.baselineOccupancy);
    }
    // 12:30 — оффис хагас, кафе оргил (хувь 1-ээс хэтрэхгүй)
    expect(at(office, 3.5)).toBeLessThan(office.baselineOccupancy * 0.6);
    expect(at(cafe, 3.5)).toBeGreaterThan(cafe.baselineOccupancy * 1.5);
    expect(at(cafe, 3.5)).toBeLessThanOrEqual(1);
    // 03:00 (дараагийн өглөө) — оффис хоосон
    expect(at(office, 18)).toBe(0);
    // Ням гараг 10:00 — бараг хоосон
    expect(at(office, 6 * 24 + 1)).toBeLessThan(office.baselineOccupancy * 0.1);
  });

  it('хуваарь тасралтгүй (цагийн сүүлийн 15 минутад шилжинэ) ба сценарийн тодорхой хувь хуваарь дагахгүй', () => {
    const start = simulationConfig.startTime;
    let inputs = createBaselineInputs(buildingConfig, baselineOutdoor, start);
    const office = buildingConfig.areas['F07-A']!;
    const lunch = start + 3 * 3_600_000; // 12:00
    let previous = occupantsAt(inputs, office, lunch - 20 * 60_000);
    for (let minute = -19; minute <= 5; minute += 1) {
      const value = occupantsAt(inputs, office, lunch + minute * 60_000);
      expect(Math.abs(value - previous)).toBeLessThan(office.occupancyCapacity * 0.05);
      previous = value;
    }
    inputs = apply(inputs, { type: 'setOccupancy', areaIds: ['F07-A'], fraction: 0.9 }, start);
    expect(occupantsAt(inputs, office, lunch + 30 * 60_000)).toBeCloseTo(
      office.occupancyCapacity * 0.9,
    );
    // 'baseline' — суурь руу буцаж хуваарь дахин дагана
    inputs = apply(
      inputs,
      { type: 'setOccupancy', areaIds: ['F07-A'], fraction: 'baseline', rampMs: 10_000 },
      lunch + 30 * 60_000,
    );
    expect(occupantsAt(inputs, office, lunch + 30 * 60_000)).toBeCloseTo(
      office.occupancyCapacity * 0.9,
    );
    expect(occupantsAt(inputs, office, lunch + 40 * 60_000)).toBeCloseTo(
      office.occupancyCapacity *
        office.baselineOccupancy *
        occupancyScheduleFactor('office', lunch + 40 * 60_000),
    );
  });
});
