import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { BuildingConfig } from '@/domain/config/building';
import { HEADER_BYTES, MAX_FRAMES, decodeBatch, sensorLayout } from '@/domain/telemetry';
import type { LiveSnapshot } from '@/domain/types';

import {
  deflateRaw,
  initialTelemetryState,
  TelemetryRecorder,
  TelemetryUploadError,
  useTelemetryStore,
} from './telemetry';

const config = {
  sensors: {
    'F01-A-co2': { id: 'F01-A-co2', metric: 'co2' },
    'OUT-pm25': { id: 'OUT-pm25', metric: 'pm25' },
  },
} as unknown as Pick<BuildingConfig, 'sensors'>;

const snapshot = (simTime: number, co2: number | null = 600 + simTime / 1000) =>
  ({
    simTime,
    readings: { 'F01-A-co2': { value: co2 }, 'OUT-pm25': { value: 12 } },
  }) as unknown as LiveSnapshot;

const identity = async (bytes: Uint8Array) => bytes;
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  useTelemetryStore.setState(initialTelemetryState);
});

function fill(recorder: TelemetryRecorder, count: number, start = 0) {
  for (let index = 0; index < count; index += 1) recorder.push(snapshot((start + index) * 1000));
}

describe('TelemetryRecorder (D112)', () => {
  it('100 snapshot → нэг record илгээнэ; задлахад утга, хугацаа таарна', async () => {
    const upload = vi.fn<(body: Uint8Array) => Promise<void>>().mockResolvedValue();
    const recorder = new TelemetryRecorder({
      config,
      isEnabled: () => true,
      upload,
      compress: identity,
    });
    fill(recorder, MAX_FRAMES - 1);
    expect(upload).not.toHaveBeenCalled();
    expect(useTelemetryStore.getState()).toMatchObject({ status: 'recording', frames: 99 });

    recorder.push(snapshot(99_000));
    await flush();
    expect(upload).toHaveBeenCalledTimes(1);
    const body = upload.mock.calls[0]![0];
    expect(body.length).toBe(HEADER_BYTES + 2 * MAX_FRAMES);
    const { header, series } = decodeBatch(sensorLayout(config), body);
    expect(header).toMatchObject({ frameCount: 100, startedAt: 0, intervalMs: 1000 });
    expect(series[0]?.[0]).toBe(600);
    expect(series[1]?.every((value) => value === 12)).toBe(true);
    expect(useTelemetryStore.getState()).toMatchObject({
      frames: 0,
      saved: 1,
      pending: 0,
      lastBytes: body.length,
      lastRawBytes: body.length,
    });
  });

  it('ижил simTime-ийг давхар тооцохгүй, хугацаа буцвал (reset) эхнээс нь', () => {
    const recorder = new TelemetryRecorder({ config, isEnabled: () => true, compress: identity });
    recorder.push(snapshot(1000));
    recorder.push(snapshot(1000));
    expect(useTelemetryStore.getState().frames).toBe(1);
    recorder.push(snapshot(2000));
    recorder.push(snapshot(0));
    expect(useTelemetryStore.getState().frames).toBe(1);
  });

  it('түлхүүргүй бол бичихгүй (status off)', () => {
    const upload = vi.fn();
    const recorder = new TelemetryRecorder({ config, isEnabled: () => false, upload });
    fill(recorder, MAX_FRAMES);
    expect(upload).not.toHaveBeenCalled();
    expect(useTelemetryStore.getState()).toMatchObject({ status: 'off', frames: 0 });
  });

  it('сүлжээний алдаа → дараалалд үлдэж, дараагийн record-той хамт дахин илгээнэ', async () => {
    const upload = vi
      .fn<(body: Uint8Array) => Promise<void>>()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValue();
    const recorder = new TelemetryRecorder({
      config,
      isEnabled: () => true,
      upload,
      compress: identity,
    });
    fill(recorder, MAX_FRAMES);
    await flush();
    expect(useTelemetryStore.getState()).toMatchObject({ status: 'error', pending: 1, saved: 0 });

    fill(recorder, MAX_FRAMES, MAX_FRAMES);
    await flush();
    expect(upload).toHaveBeenCalledTimes(3);
    expect(useTelemetryStore.getState()).toMatchObject({
      status: 'recording',
      pending: 0,
      saved: 2,
    });
  });

  it('409 (мэдрэгчийн дараалал өөрчлөгдсөн) → тэр record-ийг хаяна', async () => {
    const upload = vi
      .fn<(body: Uint8Array) => Promise<void>>()
      .mockRejectedValue(new TelemetryUploadError(409));
    const recorder = new TelemetryRecorder({
      config,
      isEnabled: () => true,
      upload,
      compress: identity,
    });
    fill(recorder, MAX_FRAMES);
    await flush();
    expect(useTelemetryStore.getState()).toMatchObject({ status: 'error', pending: 0 });
  });

  it('илгээгдээгүй record хязгаартай — хамгийн хуучин нь хаягдана', async () => {
    const upload = vi
      .fn<(body: Uint8Array) => Promise<void>>()
      .mockRejectedValue(new TelemetryUploadError(503));
    const recorder = new TelemetryRecorder({
      config,
      isEnabled: () => true,
      upload,
      compress: identity,
      maxPending: 2,
    });
    for (let batch = 0; batch < 4; batch += 1) {
      fill(recorder, MAX_FRAMES, batch * MAX_FRAMES);
      await flush();
    }
    expect(useTelemetryStore.getState().pending).toBe(2);
  });

  it('stop() хийсний дараа юу ч илгээхгүй', async () => {
    const upload = vi.fn();
    const recorder = new TelemetryRecorder({
      config,
      isEnabled: () => true,
      upload,
      compress: identity,
    });
    recorder.stop();
    fill(recorder, MAX_FRAMES);
    await flush();
    expect(upload).not.toHaveBeenCalled();
  });
});

describe('deflateRaw (D112)', () => {
  it('шахсан өгөгдлийг DecompressionStream буцааж задална', async () => {
    const bytes = new Uint8Array(4000).map((_, index) => (index % 7 === 0 ? 1 : 0));
    const compressed = await deflateRaw(bytes);
    expect(compressed.length).toBeLessThan(bytes.length / 10);
    const stream = new Response(compressed as Uint8Array<ArrayBuffer>).body!.pipeThrough(
      new DecompressionStream('deflate-raw') as unknown as TransformStream<Uint8Array, Uint8Array>,
    );
    expect(new Uint8Array(await new Response(stream).arrayBuffer())).toEqual(bytes);
  });
});
