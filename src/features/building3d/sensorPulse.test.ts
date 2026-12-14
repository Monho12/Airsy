import { describe, expect, it } from 'vitest';

import {
  SENSOR_PULSE_MAX_OPACITY,
  SENSOR_PULSE_MIN_OPACITY,
  SENSOR_PULSE_PERIOD_S,
  SENSOR_PULSE_STATIC_OPACITY,
  sensorPulseMask,
  sensorPulseOpacity,
} from './sensorPulse';

describe('sensorPulse (D122)', () => {
  it('удаан, зөөлөн долгион: эхлэлд бүдэг, хагас хугацаанд хамгийн тод, давтагдана', () => {
    expect(sensorPulseOpacity(0, false)).toBeCloseTo(SENSOR_PULSE_MIN_OPACITY);
    expect(sensorPulseOpacity(SENSOR_PULSE_PERIOD_S / 2, false)).toBeCloseTo(
      SENSOR_PULSE_MAX_OPACITY,
    );
    expect(sensorPulseOpacity(SENSOR_PULSE_PERIOD_S * 3.25, false)).toBeCloseTo(
      sensorPulseOpacity(SENSOR_PULSE_PERIOD_S / 4, false),
    );
    expect(SENSOR_PULSE_PERIOD_S).toBeGreaterThanOrEqual(2.5);
    // 30 fps-ийн хоёр frame-ийн хооронд огцом үсрэхгүй
    for (let t = 0; t < SENSOR_PULSE_PERIOD_S; t += 1 / 30) {
      expect(
        Math.abs(sensorPulseOpacity(t + 1 / 30, false) - sensorPulseOpacity(t, false)),
      ).toBeLessThan(0.01);
    }
  });

  it('хөдөлгөөн багасгах үед тогтмол', () => {
    expect(sensorPulseOpacity(0, true)).toBe(SENSOR_PULSE_STATIC_OPACITY);
    expect(sensorPulseOpacity(1.3, true)).toBe(SENSOR_PULSE_STATIC_OPACITY);
  });

  it('зөвхөн хэвийн, өгөгдлийн асуудалгүй зангилаа анивчина', () => {
    expect(
      sensorPulseMask([
        { status: 'normal', dataIssue: false },
        { status: 'normal', dataIssue: true },
        { status: 'warning', dataIssue: false },
        { status: 'critical', dataIssue: false },
        { status: 'offline', dataIssue: false },
        { status: 'invalid', dataIssue: false },
      ]),
    ).toEqual([true, false, false, false, false, false]);
  });
});
