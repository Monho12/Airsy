import { describe, expect, it } from 'vitest';

import { LocalSimulationRuntime } from '@/domain/runtime/LocalSimulationRuntime';
import type { MetricType } from '@/domain/types';
import { buildingConfig } from '@/test/domain/building';

import {
  HEADER_BYTES,
  MAX_FRAMES,
  TelemetryFormatError,
  decodeBatch,
  encodeBatch,
  layoutHash,
  readBatchHeader,
  sensorLayout,
} from './batch';
import { NULL_CODE, codeCount, dequantize, quantize, quantizeSegments } from './quantize';

const METRICS: MetricType[] = ['temperature', 'co2', 'humidity', 'pm25', 'voc'];
/** Хэмжигдэхүүн бүрийн хэвийн мужид зөвшөөрөх алдаа (алхмын хагас) */
const NORMAL_RANGE: Record<MetricType, { min: number; max: number; maxError: number }> = {
  temperature: { min: 10, max: 39.8, maxError: 0.1 },
  co2: { min: 300, max: 2290, maxError: 5 },
  humidity: { min: 0, max: 100, maxError: 0.25 },
  pm25: { min: 0, max: 149, maxError: 0.5 },
  voc: { min: 1, max: 499, maxError: 1 },
};

describe('quantize (D112)', () => {
  it('хэмжигдэхүүн бүр 255-аас бага код ашиглана (255 = утга байхгүй)', () => {
    for (const metric of METRICS) expect(codeCount(metric)).toBeLessThan(NULL_CODE + 1);
  });

  it('null, NaN, Infinity → NULL_CODE → null', () => {
    for (const metric of METRICS) {
      expect(quantize(metric, null)).toBe(NULL_CODE);
      expect(quantize(metric, Number.NaN)).toBe(NULL_CODE);
      expect(dequantize(metric, NULL_CODE)).toBeNull();
    }
  });

  it('хэвийн мужид алдаа ≤ алхмын хагас', () => {
    for (const metric of METRICS) {
      const { min, max, maxError } = NORMAL_RANGE[metric];
      for (let value = min; value <= max; value += (max - min) / 997) {
        const back = dequantize(metric, quantize(metric, value));
        expect(back).not.toBeNull();
        expect(Math.abs((back as number) - value)).toBeLessThanOrEqual(maxError + 1e-9);
      }
    }
  });

  it('код өсөхөд утга өснө (дараалал хадгалагдана), хэсгүүд давхцахгүй', () => {
    for (const metric of METRICS) {
      let previous = -Infinity;
      for (let code = 0; code < codeCount(metric); code += 1) {
        const value = dequantize(metric, code) as number;
        expect(value).toBeGreaterThan(previous);
        expect(quantize(metric, value)).toBe(code);
        previous = value;
      }
    }
  });

  it('мужаас гадуурх утга хязгаартаа наалдана', () => {
    expect(dequantize('co2', quantize('co2', 50_000))).toBe(
      quantizeSegments.co2.at(-1)!.from + (quantizeSegments.co2.at(-1)!.count - 1) * 150,
    );
    expect(dequantize('co2', quantize('co2', 0))).toBe(300);
    expect(dequantize('temperature', quantize('temperature', -100))).toBe(-40);
  });

  it('хэсэг хоорондын зайд ойрын код руу (CO₂ 2295 → 2290 эсвэл 2300)', () => {
    expect([2290, 2300]).toContain(dequantize('co2', quantize('co2', 2295)));
    expect(dequantize('co2', quantize('co2', 2296))).toBe(2300);
  });
});

describe('encodeBatch / decodeBatch (D112)', () => {
  const layout = sensorLayout(buildingConfig);

  function recordFrames(count: number): { frames: (number | null)[][]; startedAt: number } {
    const runtime = new LocalSimulationRuntime({ config: buildingConfig });
    const frames: (number | null)[][] = [];
    const startedAt = runtime.getSnapshot().simTime;
    for (let index = 0; index < count; index += 1) {
      const { readings } = runtime.getSnapshot();
      frames.push(layout.map((entry) => readings[entry.id]?.value ?? null));
      runtime.advance(1);
    }
    return { frames, startedAt };
  }

  it('тохиргооны бүх мэдрэгч дарааллаараа (453)', () => {
    expect(layout).toHaveLength(Object.keys(buildingConfig.sensors).length);
    expect(layout[0]).toEqual({
      id: Object.keys(buildingConfig.sensors)[0],
      metric: expect.any(String),
    });
  });

  it('100 snapshot → 1 record: 24 байт толгой + мэдрэгч × 100 байт', () => {
    const { frames, startedAt } = recordFrames(MAX_FRAMES);
    const bytes = encodeBatch(layout, { startedAt, intervalMs: 1000, frames });
    expect(bytes.length).toBe(HEADER_BYTES + layout.length * MAX_FRAMES);
    expect(readBatchHeader(bytes)).toEqual({
      version: 1,
      layoutHash: layoutHash(layout),
      sensorCount: layout.length,
      frameCount: MAX_FRAMES,
      intervalMs: 1000,
      startedAt,
    });
  });

  it('буцааж задлахад утга бүр 1 байтын нарийвчлалд таарна (симуляцийн жинхэнэ өгөгдөл)', () => {
    const { frames, startedAt } = recordFrames(40);
    const { series } = decodeBatch(
      layout,
      encodeBatch(layout, { startedAt, intervalMs: 1000, frames }),
    );
    layout.forEach((entry, sensor) => {
      frames.forEach((frame, index) => {
        const expected = dequantize(entry.metric, quantize(entry.metric, frame[sensor] ?? null));
        expect(series[sensor]?.[index]).toBe(expected);
      });
    });
  });

  it('delta: удаан өөрчлөгдөх цувааны байтууд ихэнхдээ 0 эсвэл ±1', () => {
    const { frames, startedAt } = recordFrames(MAX_FRAMES);
    const bytes = encodeBatch(layout, { startedAt, intervalMs: 1000, frames });
    let small = 0;
    let total = 0;
    for (let sensor = 0; sensor < layout.length; sensor += 1) {
      for (let frame = 1; frame < MAX_FRAMES; frame += 1) {
        const byte = bytes[HEADER_BYTES + sensor * MAX_FRAMES + frame] as number;
        if (byte <= 1 || byte === 255) small += 1;
        total += 1;
      }
    }
    expect(small / total).toBeGreaterThan(0.6);
  });

  it('null (холболтгүй) утга хадгалагдана', () => {
    const tiny = [
      { id: 'a', metric: 'co2' as const },
      { id: 'b', metric: 'temperature' as const },
    ];
    const frames = [
      [800, 21.4],
      [null, 21.6],
      [820, null],
    ];
    const { series } = decodeBatch(
      tiny,
      encodeBatch(tiny, { startedAt: 5000, intervalMs: 1000, frames }),
    );
    expect(series).toEqual([
      [800, null, 820],
      [21.4, 21.6, null],
    ]);
  });

  it('буруу толгой, урт, дараалал → TelemetryFormatError', () => {
    const tiny = [{ id: 'a', metric: 'co2' as const }];
    const bytes = encodeBatch(tiny, { startedAt: 0, intervalMs: 1000, frames: [[500], [510]] });
    expect(() => readBatchHeader(bytes.slice(0, 10))).toThrow(TelemetryFormatError);
    expect(() => readBatchHeader(bytes.slice(0, bytes.length - 1))).toThrow(TelemetryFormatError);
    const badMagic = bytes.slice();
    badMagic[0] = 0;
    expect(() => readBatchHeader(badMagic)).toThrow(TelemetryFormatError);
    expect(() => decodeBatch([{ id: 'b', metric: 'co2' }], bytes)).toThrow(TelemetryFormatError);
    expect(() => encodeBatch(tiny, { startedAt: 0, intervalMs: 1000, frames: [] })).toThrow(
      TelemetryFormatError,
    );
    expect(() => encodeBatch(tiny, { startedAt: 0, intervalMs: 1000, frames: [[1, 2]] })).toThrow(
      TelemetryFormatError,
    );
  });

  it('дараалал өөр бол хэш өөр', () => {
    const a = [
      { id: 'x', metric: 'co2' as const },
      { id: 'y', metric: 'voc' as const },
    ];
    expect(layoutHash(a)).not.toBe(layoutHash([...a].reverse()));
  });
});
