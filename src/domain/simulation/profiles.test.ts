// Бүс бүрийн бодит мэт суурь утга (D125): давхар, өрөөгөөр ялгаатай, тогтмол, S1-ийн хэвийн мужид.
import { describe, expect, it } from 'vitest';

import { METRICS } from '@/domain/config/building';
import { indoorThresholds } from '@/domain/config/thresholds';
import { buildingConfig } from '@/test/domain/building';

import {
  dilutionScaleOf,
  realisticBaseline,
  S1_NORMAL_RANGE,
  withRealisticBaselines,
} from './profiles';

const areas = Object.values(buildingConfig.areas);
const baselineOf = (id: string) => realisticBaseline(buildingConfig, buildingConfig.areas[id]!);

describe('бодит мэт суурь утга (D125)', () => {
  it('бүх бүс S1-ийн хэвийн мужид, анхааруулгын босгоос доош (суурь нөхцөлд дохио асахгүй)', () => {
    for (const area of areas) {
      const baseline = realisticBaseline(buildingConfig, area);
      for (const metric of METRICS) {
        const [min, max] = S1_NORMAL_RANGE[metric];
        expect(baseline[metric]).toBeGreaterThanOrEqual(min);
        expect(baseline[metric]).toBeLessThanOrEqual(max);
      }
      expect(baseline.co2).toBeLessThan(indoorThresholds.co2.warningEnter);
      expect(baseline.pm25).toBeLessThan(indoorThresholds.pm25.warningEnter);
      expect(baseline.temperature).toBeLessThan(indoorThresholds['temperature-high'].warningEnter);
    }
  });

  it('тогтмол: дахин тооцоход (хуудас дахин ачаалахад) яг ижил утга', () => {
    for (const area of areas) {
      expect(realisticBaseline(buildingConfig, area)).toEqual(
        realisticBaseline(buildingConfig, area),
      );
    }
  });

  it('ижил зориулалттай оффис давхрууд ч ялгаатай (бүх давхар ижил биш)', () => {
    const officeA = ['F03', 'F04', 'F05', 'F06', 'F07', 'F08', 'F09', 'F10'].map((floorId) =>
      baselineOf(`${floorId}-A`),
    );
    const distinct = new Set(officeA.map((b) => `${b.temperature}|${b.co2}|${b.humidity}`));
    expect(distinct.size).toBeGreaterThan(5);
  });

  it('давхрын байрлал: 1-р давхар сэрүүн ба PM2.5 их (гудамж), дээд давхар дулаан (дээвэр)', () => {
    const mid = baselineOf('F07-A');
    expect(baselineOf('F01-A').temperature).toBeLessThan(mid.temperature);
    expect(baselineOf('F01-A').pm25).toBeGreaterThan(mid.pm25);
    expect(baselineOf('F12-A').temperature).toBeGreaterThan(mid.temperature);
    // Урд (B) тал хойд (A) талаас дулаан — оффисын давхар бүрт
    for (const floorId of ['F03', 'F05', 'F07', 'F09']) {
      expect(baselineOf(`${floorId}-B`).temperature).toBeGreaterThan(
        baselineOf(`${floorId}-A`).temperature,
      );
    }
  });

  it('CO₂: нягт танхим сайн агааржуулсан лабораториос өндөр; агуулах хамгийн бага', () => {
    expect(baselineOf('F02-A').co2).toBeGreaterThan(baselineOf('F11-A').co2);
    expect(baselineOf('F02-A').co2).toBeGreaterThan(baselineOf('F07-A').co2);
    for (const area of areas) {
      if (area.roomKind === 'storage') {
        expect(realisticBaseline(buildingConfig, area).co2).toBeLessThan(600);
      }
    }
  });

  it('withRealisticBaselines зөвхөн baseline-ийг солино, оролтыг өөрчлөхгүй', () => {
    const before = JSON.stringify(buildingConfig);
    const profiled = withRealisticBaselines(buildingConfig);
    expect(JSON.stringify(buildingConfig)).toBe(before);
    const area = profiled.areas['F07-A']!;
    expect(area.baseline).toEqual(baselineOf('F07-A'));
    expect({ ...area, baseline: null }).toEqual({
      ...buildingConfig.areas['F07-A']!,
      baseline: null,
    });
    expect(profiled.sensors).toBe(buildingConfig.sensors);
  });

  it('агаар солилтын коэффициент: хурлын өрөө > оффис (1) > агуулах', () => {
    const scale = (id: string) => dilutionScaleOf(buildingConfig, buildingConfig.areas[id]!);
    expect(scale('F07-A')).toBe(1);
    expect(scale('F07-C')).toBeGreaterThan(1);
    expect(scale('F07-F')).toBeLessThan(1);
  });
});
