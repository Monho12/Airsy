// Синтетик агаарын урсгал (D120): эзэлхүүн × агаар солилтоос нэрлэсэн урсгал, түвшин × хэлбэлзлээр одоогийн урсгал.
import { describe, expect, it } from 'vitest';

import type { DeviceId, VentilationDevice } from '@/domain/types';
import { buildingConfig } from '@/test/domain/building';

import {
  airflowVariation,
  DESIGN_AIR_CHANGES_PER_HOUR,
  deviceAirflowM3h,
  EXHAUST_TO_SUPPLY_RATIO,
  floorAirflowM3h,
  floorVentilatedVolumeM3,
  floorAirflowFraction,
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
  it('нэрлэсэн урсгал = агааржуулдаг эзэлхүүн × 6 удаа/ц; гаргах нь 90%; хаалт → null', () => {
    const volume = floorVentilatedVolumeM3(buildingConfig, 'F07');
    expect(volume).toBeGreaterThan(0);
    const supply = ratedAirflowM3h(buildingConfig, 'F07-SF')!;
    const exhaust = ratedAirflowM3h(buildingConfig, 'F07-EF')!;
    expect(supply).toBeCloseTo(volume * DESIGN_AIR_CHANGES_PER_HOUR, -2);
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
});
