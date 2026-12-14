// Синтетик агаарын урсгал (D120): эзэлхүүн × агаар солилтоос нэрлэсэн урсгал, түвшин × хэлбэлзлээр одоогийн урсгал.
import { describe, expect, it } from 'vitest';

import type { DeviceId, VentilationDevice } from '@/domain/types';
import { buildingConfig } from '@/test/domain/building';

import {
  airflowVariation,
  areaAirflowM3h,
  areaDesignSupplyM3h,
  deviceAirflowM3h,
  EXHAUST_TO_SUPPLY_RATIO,
  floorAirflowM3h,
  floorBalanceFactor,
  floorDesignSupplyM3h,
  floorVentilatedVolumeM3,
  floorAirflowFraction,
  FLOOR_BALANCE_TOLERANCE,
  ratedAirflowM3h,
} from './airflow';
import { baselineDeviceStates } from './control';

/** Суурь төлөвтэй (SF/EF LOW) бүх төхөөрөмж */
function baselineDevices(): Record<DeviceId, VentilationDevice> {
  return Object.fromEntries(
    Object.values(buildingConfig.devices).map((device) => [
      device.id,
      {
        ...device,
        name: device.id,
        state: baselineDeviceStates[device.kind],
        mode: 'auto',
        manualOverride: null,
        lastChangedAt: 0,
        lastChangeReason: '',
        lastRuleId: null,
      } satisfies VentilationDevice,
    ]),
  );
}

describe('синтетик агаарын урсгал (D120)', () => {
  it('нэрлэсэн урсгал = өрөөнүүдийн зураг төслийн урсгал × тэнцвэржүүлэлт; гаргах нь 90%; хаалт → null', () => {
    const volume = floorVentilatedVolumeM3(buildingConfig, 'F07');
    expect(volume).toBeGreaterThan(0);
    const supply = ratedAirflowM3h(buildingConfig, 'F07-SF')!;
    const exhaust = ratedAirflowM3h(buildingConfig, 'F07-EF')!;
    expect(supply).toBeCloseTo(floorDesignSupplyM3h(buildingConfig, 'F07'), -2);
    // Оффисын давхар: ~6 удаа/ц, хурлын өрөө 8 тул бага зэрэг их; тэнцвэржүүлэлт ±6%
    expect(supply / volume).toBeGreaterThan(6 * (1 - FLOOR_BALANCE_TOLERANCE));
    expect(supply / volume).toBeLessThan(7 * (1 + FLOOR_BALANCE_TOLERANCE));
    expect(exhaust).toBeCloseTo(supply * EXHAUST_TO_SUPPLY_RATIO, -2);
    expect(supply % 50).toBe(0);
    expect(ratedAirflowM3h(buildingConfig, 'F07-OAD')).toBeNull();
    expect(ratedAirflowM3h(buildingConfig, 'NOPE')).toBeNull();
  });

  it('хэлбэлзэл ±5%-иас бага, тодорхойлогдсон (ижил оролт → ижил гаралт)', () => {
    for (let minute = 0; minute < 600; minute += 7) {
      const v = airflowVariation('F07-SF', minute * 60_000);
      expect(Math.abs(v - 1)).toBeLessThan(0.05);
      expect(airflowVariation('F07-SF', minute * 60_000)).toBe(v);
    }
  });

  it('одоогийн урсгал түвшинтэй өснө; OFF → 0; давхрын нийлбэрт оруулах/гаргах тусдаа', () => {
    const devices = baselineDevices();
    const sf = devices['F07-SF']!;
    const at = (level: 'OFF' | 'LOW' | 'HIGH') =>
      deviceAirflowM3h(buildingConfig, { id: sf.id, state: { kind: 'supply_fan', level } }, 0);
    expect(at('OFF')).toBe(0);
    expect(at('HIGH')!).toBeGreaterThan(at('LOW')!);
    expect(at('LOW')! % 10).toBe(0);
    const floor = floorAirflowM3h(buildingConfig, devices, 'F07', 0);
    expect(floor.supply).toBe(deviceAirflowM3h(buildingConfig, sf, 0));
    expect(floor.exhaust).toBeGreaterThan(0);
    const fraction = floorAirflowFraction(buildingConfig, devices, 'F07', 0);
    expect(fraction).toBeGreaterThan(0.23);
    expect(fraction).toBeLessThan(0.27);
    expect(floorAirflowFraction(buildingConfig, null, 'F07', 0)).toBe(0);
    expect(floorAirflowM3h(buildingConfig, null, 'F07', 0)).toEqual({
      supply: null,
      exhaust: null,
    });
  });

  it('давхар бүр өөр (D125): зориулалт ба тэнцвэржүүлэлтээр; тогтмол — дахин тооцоход ижил', () => {
    const floorIds = buildingConfig.building.floorIds;
    const rated = floorIds.map((id) => ratedAirflowM3h(buildingConfig, `${id}-SF`)!);
    // Ижил оффис давхар ч тэнцвэржүүлэлтээр ялгаатай — бүх давхрын утга давтагдахгүй
    expect(new Set(rated).size).toBeGreaterThan(floorIds.length / 2);
    expect(floorIds.map((id) => ratedAirflowM3h(buildingConfig, `${id}-SF`)!)).toEqual(rated);
    for (const id of floorIds) {
      const factor = floorBalanceFactor(id);
      expect(Math.abs(factor - 1)).toBeLessThanOrEqual(FLOOR_BALANCE_TOLERANCE);
    }
    // Лобби+кафе ба лабораторийн давхар оффисоос их урсгалтай (кафе, лаборатори 10 удаа/ц)
    const office = floorDesignSupplyM3h(buildingConfig, 'F07') / floorBalanceFactor('F07');
    expect(floorDesignSupplyM3h(buildingConfig, 'F01') / floorBalanceFactor('F01')).toBeGreaterThan(
      office,
    );
    expect(floorDesignSupplyM3h(buildingConfig, 'F11') / floorBalanceFactor('F11')).toBeGreaterThan(
      office,
    );
  });

  it('өрөөнд ногдох урсгал: нийлбэр нь давхрын урсгал; хурлын өрөө оффисоос их солилттой; техникийн өрөө тусдаа', () => {
    const devices = baselineDevices();
    const floor = floorAirflowM3h(buildingConfig, devices, 'F07', 0).supply!;
    let sum = 0;
    for (const areaId of buildingConfig.floors['F07']!.areaIds) {
      const flow = areaAirflowM3h(buildingConfig, devices, areaId, 0);
      if (flow?.kind === 'supply') sum += flow.m3h;
    }
    expect(Math.abs(sum - floor)).toBeLessThanOrEqual(40); // 10-аар бүхэлчилсэн
    const meeting = areaAirflowM3h(buildingConfig, devices, 'F07-C', 0);
    const open = areaAirflowM3h(buildingConfig, devices, 'F07-A', 0);
    expect(meeting?.kind).toBe('supply');
    expect(open?.kind).toBe('supply');
    if (meeting?.kind === 'supply' && open?.kind === 'supply') {
      expect(meeting.airChangesPerHour).toBeGreaterThan(open.airChangesPerHour);
    }
    // Ариун цэврийн өрөө (G), гал тогоо (H) — тусдаа гаргах сэнс, сэнсний түвшнээс үл хамаарна
    expect(areaAirflowM3h(buildingConfig, devices, 'F07-G', 0)?.kind).toBe('dedicatedExhaust');
    expect(areaAirflowM3h(buildingConfig, null, 'F07-H', 0)?.kind).toBe('dedicatedExhaust');
    // Агуулах — давхрын системд оролцохгүй
    expect(areaAirflowM3h(buildingConfig, devices, 'F07-F', 0)).toBeNull();
    expect(areaDesignSupplyM3h(buildingConfig, buildingConfig.areas['F07-F']!)).toBe(0);
    expect(areaAirflowM3h(buildingConfig, null, 'F07-A', 0)).toBeNull();
    expect(areaAirflowM3h(buildingConfig, devices, 'NOPE', 0)).toBeNull();
  });
});
