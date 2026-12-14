// LocalSimulationRuntime (§9.4, §9.4.1, §9.5, §11.1, §12.2 «Runtime-ийн гэрээ», D69–D73). Дэлгэцгүй; timer-ийг
// `vi`-ийн fake timer-ээр (§9.3-ын 3-р дүрэм).
import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildingConfig } from '@/test/domain/building';
import { baselineDeviceStates } from '@/domain/config/control';
import { bufferLimits, sensorNoiseAmplitude, simulationConfig } from '@/domain/config/simulation';
import { timingThresholds } from '@/domain/config/thresholds';
import { mn } from '@/domain/i18n/mn';
import { realisticBaseline } from '@/domain/simulation/profiles';
import type { LiveSnapshot, MetricType } from '@/domain/types';

import { LocalSimulationRuntime } from './LocalSimulationRuntime';

const N = timingThresholds.alertDebounceSteps;
const STEP = simulationConfig.stepMs;

afterEach(() => {
  vi.useRealTimers();
});

/** Эхэлсэн runtime ба publish-ийн бүртгэл */
function started(options?: Partial<ConstructorParameters<typeof LocalSimulationRuntime>[0]>) {
  const runtime = new LocalSimulationRuntime({ config: buildingConfig, ...options });
  const published: LiveSnapshot[] = [];
  runtime.subscribe((snapshot) => published.push(snapshot));
  runtime.start();
  return { runtime, published };
}

const eventTypes = (snapshot: LiveSnapshot) => snapshot.events.map((e) => e.type);

describe('эхлэл (D73, §12.4)', () => {
  const snapshot = new LocalSimulationRuntime({ config: buildingConfig }).getSnapshot();

  it('schemaVersion 1, startTime, ажиллаж буй, 1×, анхдагч seed, идэвхтэй сценаригүй', () => {
    expect(snapshot.schemaVersion).toBe(1);
    expect(snapshot.simTime).toBe(simulationConfig.startTime);
    expect(snapshot.simulation).toEqual({
      running: true,
      speed: 1,
      seed: simulationConfig.defaultSeed,
      activeScenario: null,
    });
  });

  it('бүх мэдрэгч (120 дотоод + 3 гадна) online, хэвийн; төхөөрөмж суурь төлөвт; дохио ба шийдвэргүй', () => {
    const readings = Object.values(snapshot.readings);
    expect(readings).toHaveLength(Object.keys(buildingConfig.sensors).length);
    expect(readings.every((r) => r.connection === 'online' && r.status === 'normal')).toBe(true);
    const devices = Object.values(snapshot.devices);
    expect(devices).toHaveLength(36);
    expect(
      devices.every((d) => d.state === baselineDeviceStates[d.kind] && d.mode === 'auto'),
    ).toBe(true);
    expect(snapshot.alerts).toEqual({ active: [], recentResolved: [] });
    expect(snapshot.decisions).toEqual({});
    expect(eventTypes(snapshot)).toEqual(['SIMULATION_STARTED']);
  });

  it('хандлагын цуваа бүр эхлэх агшны нэг цэгтэй', () => {
    for (const series of Object.values(snapshot.history)) {
      for (const points of Object.values(series)) expect(points).toHaveLength(1);
    }
  });
});

describe('S1-ийн суурь ажиллагаа (§7.2)', () => {
  it('10 минутын (600 алхам) дараа дохио, шинэ үйл явдалгүй; утга S1-ийн мужид (± шуугиан)', () => {
    const runtime = new LocalSimulationRuntime({ config: buildingConfig });
    runtime.advance(600);
    const snapshot = runtime.getSnapshot();
    expect(snapshot.simTime).toBe(simulationConfig.startTime + 600 * STEP);
    expect(snapshot.alerts.active).toEqual([]);
    expect(eventTypes(snapshot)).toEqual(['SIMULATION_STARTED']);
    // §7.2 S1: температур 21–24, CO₂ 500–800, RH 40–50, PM2.5 3–8, VOC 80–120 (лабораторийн RH суурь нь 40 тул шуугиан)
    const ranges: Record<MetricType, [number, number]> = {
      temperature: [21, 24],
      co2: [500, 800],
      humidity: [40, 50],
      pm25: [3, 8],
      voc: [80, 120],
    };
    for (const sensor of Object.values(buildingConfig.sensors)) {
      if (sensor.location !== 'indoor') continue;
      const value = snapshot.readings[sensor.id]!.value!;
      const [min, max] = ranges[sensor.metric];
      const noise = sensorNoiseAmplitude[sensor.metric];
      expect(value).toBeGreaterThanOrEqual(min - noise);
      expect(value).toBeLessThanOrEqual(max + noise);
    }
  });
});

describe('давтагдах байдал (§11.1, D69)', () => {
  it('ижил seed + ижил командыг ижил алхмын хооронд → яг ижил snapshot', async () => {
    const run = async () => {
      const { runtime } = started();
      runtime.advance(30);
      await runtime.dispatch({ type: 'sensor/disconnect', sensorId: 'F04-A-co2' });
      runtime.advance(30);
      await runtime.dispatch({
        type: 'sensor/injectInvalid',
        sensorId: 'F04-A-humidity',
        value: 140,
      });
      runtime.advance(30);
      runtime.stop();
      return runtime.getSnapshot();
    };
    expect(await run()).toEqual(await run());
  });

  it('өөр seed → өөр шуугиан', () => {
    const a = new LocalSimulationRuntime({ config: buildingConfig });
    const b = new LocalSimulationRuntime({ config: buildingConfig, seed: 1 });
    a.advance(5);
    b.advance(5);
    expect(a.getSnapshot().readings['F07-A-co2']!.value).not.toBe(
      b.getSnapshot().readings['F07-A-co2']!.value,
    );
  });
});

describe('structural sharing (§11.2)', () => {
  it('төхөөрөмж, удирдлага, дохио, үйл явдал өөрчлөгдөөгүй бол ижил лавлагаа; шийдвэр алхам бүрт шинэ', () => {
    const runtime = new LocalSimulationRuntime({ config: buildingConfig });
    runtime.advance(1);
    const a = runtime.getSnapshot();
    runtime.advance(1);
    const b = runtime.getSnapshot();
    expect(b).not.toBe(a);
    expect(b.devices).toBe(a.devices);
    expect(b.control).toBe(a.control);
    // Шийдвэрийн мөр алхам бүрт үнэлэгдэнэ (`evaluatedAt`, §6.8) — шинэ лавлагаа
    expect(b.decisions).not.toBe(a.decisions);
    expect(b.decisions['F07-SF']!.evaluatedAt).toBe(b.simTime);
    expect(b.alerts).toBe(a.alerts);
    expect(b.events).toBe(a.events);
    expect(b.simulation).toBe(a.simulation);
    expect(b.readings).not.toBe(a.readings);
  });

  it(`хандлагын цуваа ${bufferLimits.trendPointsPerSeries} цэгээр хязгаартай`, () => {
    const runtime = new LocalSimulationRuntime({ config: buildingConfig });
    runtime.advance(bufferLimits.trendPointsPerSeries + 20);
    expect(runtime.getSnapshot().history['F07']!.co2).toHaveLength(
      bufferLimits.trendPointsPerSeries,
    );
  });
});

describe('командын гэрээ (§9.4.1)', () => {
  it('start()-аас өмнө ба stop()-ийн дараа татгалзана, үйл явдалгүй', async () => {
    const runtime = new LocalSimulationRuntime({ config: buildingConfig });
    expect(await runtime.dispatch({ type: 'simulation/pause' })).toEqual({
      ok: false,
      reason: mn.common.runtime.notRunning,
    });
    runtime.start();
    runtime.stop();
    expect(await runtime.dispatch({ type: 'simulation/pause' })).toMatchObject({ ok: false });
    expect(eventTypes(runtime.getSnapshot())).toEqual(['SIMULATION_STARTED']);
  });

  it('FIFO; нэг цэвэрлэгээнд нэг publish; бүх үйл явдал одоогийн simTime-тай; дараа нь Promise шийдэгдэнэ', async () => {
    const { runtime, published } = started();
    runtime.advance(5);
    published.length = 0;
    const simTime = runtime.getSnapshot().simTime;
    const results = await Promise.all([
      runtime.dispatch({ type: 'simulation/pause' }),
      runtime.dispatch({ type: 'simulation/setSpeed', speed: 5 }),
      runtime.dispatch({ type: 'simulation/play' }),
    ]);
    expect(results).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect(published).toHaveLength(1);
    const added = published[0]!.events.slice(-3);
    expect(added.map((e) => e.type)).toEqual([
      'SIMULATION_PAUSED',
      'SPEED_CHANGED',
      'SIMULATION_STARTED',
    ]);
    expect(added.every((e) => e.timestamp === simTime && e.actor === 'operator')).toBe(true);
    expect(published[0]!.simulation).toMatchObject({ running: true, speed: 5 });
    runtime.stop();
  });

  it('төлөв өөрчлөгдөөгүй команд (давтан pause, ижил хурд) publish ба үйл явдал үүсгэхгүй', async () => {
    const { runtime, published } = started();
    await runtime.dispatch({ type: 'simulation/setSpeed', speed: 1 });
    await runtime.dispatch({ type: 'simulation/play' });
    expect(published).toHaveLength(0);
    runtime.stop();
  });

  it('дэмжигдээгүй хурд татгалзана', async () => {
    const { runtime } = started();
    const result = await runtime.dispatch({
      type: 'simulation/setSpeed',
      speed: 3 as unknown as 1,
    });
    expect(result).toEqual({ ok: false, reason: mn.common.runtime.invalidSpeed });
    runtime.stop();
  });

  it('биелэх боломжгүй Phase 6-ын командууд Монгол шалтгаантай татгалзаж, төлөв ба үйл явдал өөрчлөхгүй', async () => {
    const { runtime, published } = started();
    const before = runtime.getSnapshot();
    expect(await runtime.dispatch({ type: 'emergency/end' })).toEqual({
      ok: false,
      reason: mn.scenarios.noActiveEmergency,
    });
    expect(await runtime.dispatch({ type: 'alert/acknowledge', alertId: 'A-9999' })).toEqual({
      ok: false,
      reason: mn.scenarios.unknownAlert('A-9999'),
    });
    // Идэвхтэй сценаригүй үед зогсоох — өөрчлөлтгүй
    expect(await runtime.dispatch({ type: 'scenario/stop' })).toEqual({ ok: true });
    expect(published).toHaveLength(0);
    expect(runtime.getSnapshot()).toBe(before);
    runtime.stop();
  });

  it('listener дотроос дуудсан dispatch дараагийн цэвэрлэгээнд орно', async () => {
    const runtime = new LocalSimulationRuntime({ config: buildingConfig });
    let nested: Promise<unknown> | null = null;
    const seen: LiveSnapshot['simulation'][] = [];
    runtime.subscribe((snapshot) => {
      seen.push(snapshot.simulation);
      if (nested === null) nested = runtime.dispatch({ type: 'simulation/setSpeed', speed: 2 });
    });
    runtime.start();
    await runtime.dispatch({ type: 'simulation/pause' });
    await nested;
    // Эхний цэвэрлэгээ зөвхөн pause-ийг; дотоод команд тусдаа (дараагийн) цэвэрлэгээнд, өөрийн publish-тэй
    expect(seen).toEqual([
      { running: false, speed: 1, seed: simulationConfig.defaultSeed, activeScenario: null },
      { running: false, speed: 2, seed: simulationConfig.defaultSeed, activeScenario: null },
    ]);
    runtime.stop();
  });

  it('үл мэдэгдэх мэдрэгч татгалзана', async () => {
    const { runtime } = started();
    expect(await runtime.dispatch({ type: 'sensor/disconnect', sensorId: 'F99-A-co2' })).toEqual({
      ok: false,
      reason: mn.common.runtime.unknownSensor('F99-A-co2'),
    });
    runtime.stop();
  });
});

describe('мэдрэгчийн эвдрэл → дохио (FR-S5, §9.4.1, D72)', () => {
  it('салгалт түр зогссон үед ч тэр даруй offline (бүх талбар), дохио debounce-ийн дараа', async () => {
    const { runtime } = started();
    await runtime.dispatch({ type: 'simulation/pause' });
    const simTime = runtime.getSnapshot().simTime;
    await runtime.dispatch({ type: 'sensor/disconnect', sensorId: 'F04-A-co2' });
    const snapshot = runtime.getSnapshot();
    const reading = snapshot.readings['F04-A-co2']!;
    expect(reading).toMatchObject({
      connection: 'offline',
      status: 'offline',
      value: null,
      levels: null,
      condition: null,
      explanation: mn.classification.offline,
    });
    expect(reading.lastValidValue).not.toBeNull();
    expect(snapshot.simTime).toBe(simTime); // түр зогссон — алхам ахиагүй
    expect(snapshot.events.at(-1)).toMatchObject({
      type: 'SENSOR_DISCONNECTED',
      timestamp: simTime,
      sensorId: 'F04-A-co2',
      floorId: 'F04',
    });
    expect(snapshot.alerts.active).toEqual([]); // дохио дараагийн алхмуудад

    runtime.advance(N - 1);
    expect(runtime.getSnapshot().alerts.active).toEqual([]);
    runtime.advance(1);
    const alert = runtime.getSnapshot().alerts.active[0]!;
    expect(alert).toMatchObject({
      key: 'sensor_offline:F04-A-co2',
      type: 'sensor_offline',
      severity: 'warning',
    });
    // Давхрын бусад бүсэд CO₂ байгаа тул босгын дохиогүй; харин нээлттэй оффис А харалган болсон тул нөөц горим
    // ба `control_degraded` (D89: аль нэг удирдлагад оролцох бүсэд CO₂ алга)
    expect(runtime.getSnapshot().alerts.active.map((a) => a.key)).toEqual([
      'sensor_offline:F04-A-co2',
      'control_degraded:F04',
    ]);
    runtime.stop();
  });

  it('дахин холбоход SENSOR_RECONNECTED; утга дараагийн алхамд online, дохио шийдэгдэнэ', async () => {
    const { runtime } = started();
    await runtime.dispatch({ type: 'sensor/disconnect', sensorId: 'F04-A-co2' });
    runtime.advance(N);
    await runtime.dispatch({ type: 'sensor/reconnect', sensorId: 'F04-A-co2' });
    let snapshot = runtime.getSnapshot();
    expect(snapshot.events.at(-1)!.type).toBe('SENSOR_RECONNECTED');
    expect(snapshot.readings['F04-A-co2']!.connection).toBe('offline'); // дараагийн алхам хүртэл
    runtime.advance(1);
    snapshot = runtime.getSnapshot();
    expect(snapshot.readings['F04-A-co2']!.connection).toBe('online');
    expect(snapshot.alerts.active).toEqual([]);
    expect(snapshot.alerts.recentResolved[0]).toMatchObject({
      key: 'sensor_offline:F04-A-co2',
      status: 'resolved',
    });
    expect(eventTypes(snapshot).slice(-1)).toEqual(['ALERT_RESOLVED']);
    runtime.stop();
  });

  it('буруу утга: команд publish хийхгүй; дараагийн алхамд invalid + SENSOR_INVALID_READING; debounce-ийн дараа дохио', async () => {
    const { runtime, published } = started();
    await runtime.dispatch({
      type: 'sensor/injectInvalid',
      sensorId: 'F04-A-humidity',
      value: 140,
    });
    expect(published).toHaveLength(0);
    runtime.advance(1);
    const reading = runtime.getSnapshot().readings['F04-A-humidity']!;
    expect(reading).toMatchObject({ value: 140, status: 'invalid', connection: 'online' });
    expect(reading.lastValidValue).not.toBe(140);
    expect(runtime.getSnapshot().events.at(-1)).toMatchObject({
      type: 'SENSOR_INVALID_READING',
      sensorId: 'F04-A-humidity',
    });
    runtime.advance(N - 1);
    expect(runtime.getSnapshot().alerts.active.map((a) => a.key)).toEqual([
      'sensor_invalid:F04-A-humidity',
    ]);
    runtime.stop();
  });

  it('F04-ийн нээлттэй оффисын CO₂ салвал — мэдрэгчийн ба нөөц горимын дохио; хандлага өрөөний CO₂-оор (D89)', async () => {
    const { runtime } = started();
    await runtime.dispatch({ type: 'sensor/disconnect', sensorId: 'F04-A-co2' });
    await runtime.dispatch({ type: 'sensor/disconnect', sensorId: 'F04-B-co2' });
    runtime.advance(N + 5);
    const keys = runtime.getSnapshot().alerts.active.map((a) => a.key);
    // Босгын `threshold:co2:F04` үүсэхгүй (D75); удирдлага нөөц горимд (§6.3 R-SENSOR-FALLBACK, 6b)
    expect(keys).toEqual([
      'sensor_offline:F04-A-co2',
      'sensor_offline:F04-B-co2',
      'control_degraded:F04',
    ]);
    // Хүнтэй өрөөнүүд (C–E) CO₂-оо хэмжсээр — давхрын нэгтгэл тэдгээрээс (тэг биш, хоосон ч биш)
    expect(runtime.getSnapshot().history['F04']!.co2.at(-1)!.value).not.toBeNull();
    runtime.stop();
  });

  it('удирдлагад оролцох бүх бүсийн CO₂ салвал давхрын CO₂ нэгтгэл алга (хандлага null, тэг биш)', async () => {
    const { runtime } = started();
    for (const letter of ['A', 'B', 'C', 'D', 'E']) {
      await runtime.dispatch({ type: 'sensor/disconnect', sensorId: `F04-${letter}-co2` });
    }
    runtime.advance(N + 5);
    expect(runtime.getSnapshot().history['F04']!.co2.at(-1)!.value).toBeNull();
    expect(runtime.getSnapshot().alerts.active.map((a) => a.key)).toContain('control_degraded:F04');
    runtime.stop();
  });

  it('техникийн өрөөний CO₂ салсан ч нөөц горимд орохгүй (зөвхөн хянана, D89)', async () => {
    const { runtime } = started();
    await runtime.dispatch({ type: 'sensor/disconnect', sensorId: 'F04-G-co2' });
    runtime.advance(N + 5);
    expect(runtime.getSnapshot().alerts.active.map((a) => a.key)).toEqual([
      'sensor_offline:F04-G-co2',
    ]);
    expect(runtime.getSnapshot().control.fallbackFloors).toEqual([]);
    runtime.stop();
  });

  it('reconnect "all" нь бүх эвдрэлийг цуцалж, мэдрэгч бүрт нэг үйл явдал', async () => {
    const { runtime } = started();
    await runtime.dispatch({ type: 'sensor/disconnect', sensorId: 'F04-A-co2' });
    await runtime.dispatch({ type: 'sensor/injectInvalid', sensorId: 'OUT-pm25', value: -5 });
    await runtime.dispatch({ type: 'sensor/reconnect', sensorId: 'all' });
    const reconnected = runtime
      .getSnapshot()
      .events.filter((e) => e.type === 'SENSOR_RECONNECTED')
      .map((e) => e.sensorId);
    expect(reconnected).toEqual(['F04-A-co2', 'OUT-pm25']);
    runtime.advance(1);
    expect(runtime.getSnapshot().readings['OUT-pm25']!.status).toBe('normal');
    runtime.stop();
  });
});

describe('timer (D70, §11.1)', () => {
  it('start() давтан дуудахад ганц timer; stop() устгана', () => {
    vi.useFakeTimers();
    const runtime = new LocalSimulationRuntime({ config: buildingConfig });
    runtime.start();
    runtime.start();
    expect(vi.getTimerCount()).toBe(1);
    runtime.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stop() эцсийн (§9.4.1): дараа нь start() дахин эхлүүлэхгүй, dispatch татгалзсаар, алхам ахихгүй', async () => {
    vi.useFakeTimers();
    const { runtime, published } = started();
    runtime.stop();
    const before = runtime.getSnapshot();
    runtime.start();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(5000);
    expect(runtime.getSnapshot()).toBe(before);
    expect(published).toHaveLength(0);
    expect(await runtime.dispatch({ type: 'simulation/pause' })).toEqual({
      ok: false,
      reason: mn.common.runtime.notRunning,
    });
  });

  it.each([
    [1, 1, 1],
    [2, 2, 2],
    [5, 5, 5],
    [10, 10, 5], // 10×: tick бүрт 2 алхам, publish ≤ 5 Hz
  ] as const)('%i× → бодит секундэд %i алхам, %i publish', async (speed, steps, publishes) => {
    vi.useFakeTimers();
    const { runtime, published } = started();
    await runtime.dispatch({ type: 'simulation/setSpeed', speed });
    published.length = 0;
    const before = runtime.getSnapshot().simTime;
    vi.advanceTimersByTime(1000);
    expect(runtime.getSnapshot().simTime - before).toBe(steps * STEP);
    expect(published.length).toBe(speed === 1 ? 1 : publishes);
    runtime.stop();
  });

  it('түр зогссон үед алхам ахихгүй; хуримтлал түр зогсоход 0 болно (нөхөхгүй)', async () => {
    vi.useFakeTimers();
    const { runtime } = started();
    const t0 = runtime.getSnapshot().simTime;
    vi.advanceTimersByTime(600); // 3 tick → хуримтлал 3/5
    expect(runtime.getSnapshot().simTime).toBe(t0);
    await runtime.dispatch({ type: 'simulation/pause' });
    vi.advanceTimersByTime(5000);
    expect(runtime.getSnapshot().simTime).toBe(t0);
    await runtime.dispatch({ type: 'simulation/play' });
    vi.advanceTimersByTime(800); // хуримтлал 0-оос эхэлсэн тул 4 tick-д алхам байхгүй
    expect(runtime.getSnapshot().simTime).toBe(t0);
    vi.advanceTimersByTime(200);
    expect(runtime.getSnapshot().simTime).toBe(t0 + STEP);
    runtime.stop();
  });

  it('хурд солиход хуримтлал 0 болно', async () => {
    vi.useFakeTimers();
    const { runtime } = started();
    const t0 = runtime.getSnapshot().simTime;
    vi.advanceTimersByTime(800); // хуримтлал 4/5
    await runtime.dispatch({ type: 'simulation/setSpeed', speed: 2 });
    vi.advanceTimersByTime(400); // 2 tick × 2 = 4 < 5
    expect(runtime.getSnapshot().simTime).toBe(t0);
    vi.advanceTimersByTime(200);
    expect(runtime.getSnapshot().simTime).toBe(t0 + STEP);
    runtime.stop();
  });
});

describe('удирдлага ба командууд (Phase 5, §6.7, §9.5-ын 6–6b, D78)', () => {
  it('суурь төлөвт 10× хурдаар 10 минут (600 алхам) — төхөөрөмжийн өөрчлөлт ба дохио үгүй', () => {
    const runtime = new LocalSimulationRuntime({ config: buildingConfig });
    runtime.advance(600);
    const snapshot = runtime.getSnapshot();
    expect(eventTypes(snapshot)).toEqual(['SIMULATION_STARTED']);
    expect(
      Object.values(snapshot.devices).every((d) => d.state === baselineDeviceStates[d.kind]),
    ).toBe(true);
    expect(snapshot.decisions['F07-SF']).toMatchObject({
      outcome: 'unchanged',
      winningRuleId: 'R-BASELINE',
    });
  });

  it('10× хурдаар 10 бодит минут (6000 алхам): гараар өдөөсний дараа сэргээд, хэлбэлзэлгүй', async () => {
    const { runtime } = started();
    await runtime.dispatch({
      type: 'device/setManual',
      deviceId: 'F02-SF',
      state: { kind: 'supply_fan', level: 'BOOST' },
    });
    await runtime.dispatch({ type: 'device/returnToAuto', deviceId: 'F02-SF' });
    runtime.advance(6000);
    const changes = runtime.getSnapshot().events.filter((e) => e.type === 'DEVICE_STATE_CHANGED');
    // BOOST → HIGH → MEDIUM → LOW — зөвхөн 3 алхмаар буурч, дахин хэзээ ч өөрчлөгдөхгүй (§6.6)
    expect(changes.map((e) => e.deviceId)).toEqual(['F02-SF', 'F02-SF', 'F02-SF']);
    expect(runtime.getSnapshot().devices['F02-SF']!.state).toEqual({
      kind: 'supply_fan',
      level: 'LOW',
    });
    expect(runtime.getSnapshot().alerts.active).toEqual([]);
    runtime.stop();
    // 6000 алхам ачаалалтай машин дээр 5 с-ийн анхдагч хязгаараас удаан байж болох тул хязгаарыг нэмэв
  }, 30_000);

  it('control/setAutoMode: AUTO_MODE_DISABLED/ENABLED, давтан нь өөрчлөлтгүй', async () => {
    const { runtime } = started();
    expect(await runtime.dispatch({ type: 'control/setAutoMode', enabled: false })).toEqual({
      ok: true,
    });
    expect(runtime.getSnapshot().control.autoMode).toBe(false);
    await runtime.dispatch({ type: 'control/setAutoMode', enabled: false });
    await runtime.dispatch({ type: 'control/setAutoMode', enabled: true });
    const operator = runtime.getSnapshot().events.filter((e) => e.category === 'operator');
    expect(operator.map((e) => e.type)).toEqual(['AUTO_MODE_DISABLED', 'AUTO_MODE_ENABLED']);
    runtime.stop();
  });

  it('device/setManual: тэр даруй төлөв, ГАР горим, яг нэг MANUAL_OVERRIDE_SET (өмнөх/шинэ төлөвтэй)', async () => {
    const { runtime, published } = started();
    const result = await runtime.dispatch({
      type: 'device/setManual',
      deviceId: 'F07-SF',
      state: { kind: 'supply_fan', level: 'HIGH' },
    });
    expect(result).toEqual({ ok: true });
    expect(published).toHaveLength(1);
    const device = runtime.getSnapshot().devices['F07-SF']!;
    expect(device).toMatchObject({
      state: { kind: 'supply_fan', level: 'HIGH' },
      mode: 'manual',
      lastRuleId: 'R-MANUAL',
    });
    expect(device.manualOverride!.expiresAt - device.manualOverride!.setAt).toBe(10 * 60_000);
    const events = runtime.getSnapshot().events.filter((e) => e.deviceId === 'F07-SF');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: 'MANUAL_OVERRIDE_SET',
      actor: 'operator',
      previousState: { kind: 'supply_fan', level: 'LOW' },
      newState: { kind: 'supply_fan', level: 'HIGH' },
    });
    // Engine гар төхөөрөмжид хүрэхгүй
    runtime.advance(10);
    expect(runtime.getSnapshot().devices['F07-SF']!.state).toEqual({
      kind: 'supply_fan',
      level: 'HIGH',
    });
    expect(runtime.getSnapshot().decisions['F07-SF']!.outcome).toBe('manual');
    runtime.stop();
  });

  it('device/setManual: үл мэдэгдэх төхөөрөмж ба төрөл зөрсөн төлөв Монгол шалтгаантай татгалзана', async () => {
    const { runtime } = started();
    expect(
      await runtime.dispatch({
        type: 'device/setManual',
        deviceId: 'F99-SF',
        state: { kind: 'supply_fan', level: 'HIGH' },
      }),
    ).toEqual({ ok: false, reason: mn.control.unknownDevice('F99-SF') });
    expect(
      await runtime.dispatch({
        type: 'device/setManual',
        deviceId: 'F07-OAD',
        state: { kind: 'supply_fan', level: 'HIGH' },
      }),
    ).toEqual({ ok: false, reason: mn.control.stateKindMismatch });
    expect(eventTypes(runtime.getSnapshot())).toEqual(['SIMULATION_STARTED']);
    runtime.stop();
  });

  it('device/returnToAuto: MANUAL_OVERRIDE_CLEARED; дараагийн алхамд engine барих хугацааны дараа суурь руу буулгана', async () => {
    const { runtime } = started();
    await runtime.dispatch({
      type: 'device/setManual',
      deviceId: 'F07-SF',
      state: { kind: 'supply_fan', level: 'BOOST' },
    });
    await runtime.dispatch({ type: 'device/returnToAuto', deviceId: 'F07-SF' });
    let snapshot = runtime.getSnapshot();
    expect(snapshot.devices['F07-SF']!).toMatchObject({ mode: 'auto', manualOverride: null });
    expect(eventTypes(snapshot).slice(-2)).toEqual([
      'MANUAL_OVERRIDE_SET',
      'MANUAL_OVERRIDE_CLEARED',
    ]);
    runtime.advance(1);
    expect(runtime.getSnapshot().decisions['F07-SF']!.outcome).toBe('held_by_dwell');
    runtime.advance(30);
    snapshot = runtime.getSnapshot();
    expect(snapshot.devices['F07-SF']!.state).toEqual({ kind: 'supply_fan', level: 'HIGH' });
    expect(snapshot.events.at(-1)).toMatchObject({
      type: 'DEVICE_STATE_CHANGED',
      ruleId: 'R-BASELINE',
    });
    runtime.stop();
  });

  it('гар удирдлагын хугацаа (симуляцийн 10 мин) дуусахад MANUAL_OVERRIDE_EXPIRED', async () => {
    const { runtime } = started();
    await runtime.dispatch({
      type: 'device/setManual',
      deviceId: 'F03-EF',
      state: { kind: 'exhaust_fan', level: 'OFF' },
    });
    runtime.advance(600);
    const snapshot = runtime.getSnapshot();
    expect(snapshot.devices['F03-EF']!.mode).toBe('auto');
    const expired = snapshot.events.filter((e) => e.type === 'MANUAL_OVERRIDE_EXPIRED');
    expect(expired).toHaveLength(1);
    expect(expired[0]!.timestamp).toBe(simulationConfig.startTime + 600 * STEP);
    // OFF → LOW нь өсөлт тул тэр даруй
    expect(snapshot.devices['F03-EF']!.state).toEqual({ kind: 'exhaust_fan', level: 'LOW' });
    runtime.stop();
  });

  it('control_degraded нь нөөц горим идэвхжсэн ИЖИЛ алхамд (6b); R-SENSOR-FALLBACK SF → MEDIUM', async () => {
    const { runtime } = started();
    await runtime.dispatch({ type: 'sensor/disconnect', sensorId: 'F04-A-co2' });
    await runtime.dispatch({ type: 'sensor/disconnect', sensorId: 'F04-B-co2' });
    runtime.advance(N);
    const events = runtime.getSnapshot().events;
    const fallback = events.find((e) => e.type === 'CONTROL_FALLBACK_ACTIVE')!;
    const raised = events.find(
      (e) =>
        e.type === 'ALERT_RAISED' &&
        e.message.includes(mn.alerts.controlDegradedTitle('4-р давхар')),
    )!;
    expect(fallback).toBeDefined();
    expect(raised).toBeDefined();
    expect(raised.timestamp).toBe(fallback.timestamp);
    expect(raised.seq).toBeGreaterThan(fallback.seq);
    expect(runtime.getSnapshot().devices['F04-SF']!.state).toEqual({
      kind: 'supply_fan',
      level: 'MEDIUM',
    });
    // Дахин холбоход нөөц горим ба дохио тэр даруй (дараагийн уншилтаар) цуцлагдана
    await runtime.dispatch({ type: 'sensor/reconnect', sensorId: 'all' });
    runtime.advance(1);
    const after = runtime.getSnapshot();
    expect(after.control.fallbackFloors).toEqual([]);
    expect(after.alerts.active.some((a) => a.key === 'control_degraded:F04')).toBe(false);
    runtime.stop();
  });
});

describe('мэдрэгчийн editor-ын тохиргоо (D109)', () => {
  it('устгасан мэдрэгчтэй тохиргоо алдаагүй ажиллана — тухайн мэдрэгчийн утга байхгүй, бусад хэвээр', () => {
    const config = structuredClone(buildingConfig);
    delete config.sensors['F07-A-co2'];
    config.sensors['F07-A-pm25']!.position = { x: 1, y: 1, z: 1 };
    const runtime = new LocalSimulationRuntime({ config });
    expect(() => runtime.advance(120)).not.toThrow();
    const { readings } = runtime.getSnapshot();
    expect(readings['F07-A-co2']).toBeUndefined();
    expect(readings['F07-A-pm25']).toBeDefined();
    expect(readings['F07-B-co2']).toBeDefined();
  });
});

describe('бодит мэт ялгаа (D125)', () => {
  it('эхлэх утга нь бүс бүрийн бодит мэт суурь (давхар бүр өөр), шуугианы хүрээнд', () => {
    const runtime = new LocalSimulationRuntime({ config: buildingConfig });
    const { readings } = runtime.getSnapshot();
    for (const areaId of ['F01-A', 'F02-A', 'F05-A', 'F07-A', 'F11-A', 'F12-B']) {
      const expected = realisticBaseline(buildingConfig, buildingConfig.areas[areaId]!);
      for (const metric of ['co2', 'temperature'] as const) {
        const value = readings[`${areaId}-${metric}`]!.value!;
        expect(Math.abs(value - expected[metric])).toBeLessThanOrEqual(
          sensorNoiseAmplitude[metric] + 1e-9,
        );
      }
    }
  });
});
