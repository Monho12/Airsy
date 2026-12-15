// Мэдрэгчийн өгөгдлийн шахсан багцын тест (D112): 1 байтын код + delta + deflate-raw, D1-д BLOB, буцааж задлах.
import { beforeEach, describe, expect, it } from 'vitest';

import { LocalSimulationRuntime } from '../../src/domain/runtime/LocalSimulationRuntime';
import {
  MAX_FRAMES,
  dequantize,
  encodeBatch,
  quantize,
  sensorLayout,
} from '../../src/domain/telemetry';
import { buildingConfig } from '../src/seed/buildingData';
import { deflateRaw, inflateRaw } from '../src/lib/compression';
import worker, { type Env } from '../src/index';
import { KEEP_BATCHES } from '../src/services/readings';

import { createTestDb, type TestDb } from './sqliteD1';

const ORIGIN = 'http://localhost:5173';
const TOKEN = 'test-token';
const layout = sensorLayout(buildingConfig);
let db: TestDb;
let env: Env;

beforeEach(() => {
  db = createTestDb();
  env = { FRONTEND_ORIGINS: ORIGIN, DB: db, EDITOR_TOKEN: TOKEN };
});

/** Симуляцийн жинхэнэ 100 snapshot (бүх 453 мэдрэгч) */
function simulate(count = MAX_FRAMES) {
  const runtime = new LocalSimulationRuntime({ config: buildingConfig });
  const startedAt = runtime.getSnapshot().simTime;
  const frames: (number | null)[][] = [];
  for (let index = 0; index < count; index += 1) {
    const { readings } = runtime.getSnapshot();
    frames.push(layout.map((entry) => readings[entry.id]?.value ?? null));
    runtime.advance(1);
  }
  return { startedAt, frames };
}

const recorded = simulate();
const rawRecord = encodeBatch(layout, { ...recorded, intervalMs: 1000 });
let compressedRecord: Uint8Array;

function post(body: Uint8Array, token = TOKEN): Promise<Response> {
  return worker.fetch(
    new Request('https://api.test/api/buildings/1/readings', {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/octet-stream',
      },
      body: body as Uint8Array<ArrayBuffer>,
    }),
    env,
  );
}

const get = (path: string) =>
  worker.fetch(new Request(`https://api.test${path}`, { headers: { Origin: ORIGIN } }), env);

describe('шахалтын хэмжээ (D112)', () => {
  it('100 snapshot × 453 мэдрэгч: JSON ~1 MB → 1 байт 45 KB → deflate хэдэн KB', async () => {
    compressedRecord = await deflateRaw(rawRecord);
    const json = new TextEncoder().encode(JSON.stringify(recorded.frames)).length;
    // Үр дүнг баримтад бичсэн тоотой тулгахад (CLAUDE.md D112)
    console.info(
      `[D112] JSON ${json} B · 1 байт ${rawRecord.length} B · deflate ${compressedRecord.length} B`,
    );
    expect(rawRecord.length).toBe(24 + 453 * 100);
    expect(compressedRecord.length).toBeLessThan(rawRecord.length / 3);
    expect(compressedRecord.length).toBeLessThan(json / 50);
  });

  it('inflateRaw: хязгаараас том бол null (zip bomb), буруу өгөгдөл null', async () => {
    const compressed = await deflateRaw(rawRecord);
    expect(await inflateRaw(compressed, 1000)).toBeNull();
    expect(await inflateRaw(new Uint8Array([1, 2, 3, 4, 5]), 100_000)).toBeNull();
    expect(await inflateRaw(compressed, rawRecord.length)).toEqual(rawRecord);
  });
});

describe('POST /api/buildings/:id/readings (D112)', () => {
  beforeEach(async () => {
    compressedRecord ??= await deflateRaw(rawRecord);
  });

  it('хүчинтэй record → 201, D1-д нэг мөр (BLOB) хадгална', async () => {
    const response = await post(compressedRecord);
    expect(response.status).toBe(201);
    const body = (await response.json()) as Record<string, number>;
    expect(body).toMatchObject({
      id: 1,
      frameCount: 100,
      sensorCount: 453,
      bytes: compressedRecord.length,
      rawBytes: rawRecord.length,
      intervalMs: 1000,
      startedAt: recorded.startedAt,
    });
    const row = db.raw
      .prepare('SELECT length(payload) AS n, typeof(payload) AS kind FROM reading_batches')
      .get();
    expect(row).toEqual({ n: compressedRecord.length, kind: 'blob' });
  });

  it('түлхүүргүй 401, editor унтраалттай 403', async () => {
    expect((await post(compressedRecord, 'wrong')).status).toBe(401);
    env = { FRONTEND_ORIGINS: ORIGIN, DB: db };
    expect((await post(compressedRecord)).status).toBe(403);
  });

  it('буруу шахалт 400, хоосон 400, хэт том 413', async () => {
    expect((await post(new Uint8Array([9, 9, 9]))).status).toBe(400);
    expect((await post(new Uint8Array(0))).status).toBe(400);
    expect((await post(new Uint8Array(70_000))).status).toBe(413);
  });

  it('шахсан боловч буруу толгой → 400', async () => {
    const bad = rawRecord.slice();
    bad[0] = 0;
    const response = await post(await deflateRaw(bad));
    expect(response.status).toBe(400);
  });

  it('мэдрэгчийн дараалал өөрчлөгдсөн (editor устгасан) → 409', async () => {
    db.raw.exec(`DELETE FROM sensors WHERE code = 'F07-A-co2'`);
    expect((await post(compressedRecord)).status).toBe(409);
  });

  it('байхгүй барилга → 404', async () => {
    const response = await worker.fetch(
      new Request('https://api.test/api/buildings/999/readings', {
        method: 'POST',
        headers: { Origin: ORIGIN, Authorization: `Bearer ${TOKEN}` },
        body: compressedRecord as Uint8Array<ArrayBuffer>,
      }),
      env,
    );
    expect(response.status).toBe(404);
  });

  it(`сүүлийн ${KEEP_BATCHES} багцыг л хадгална, дараалал нэг л удаа хадгалагдана`, async () => {
    // Хурдан болгохын тулд хуучин мөрүүдийг шууд SQL-ээр оруулна
    db.raw.exec(
      `INSERT INTO sensor_layouts (id, building_id, layout_hash, sensors) VALUES (99, 1, 0, '[]')`,
    );
    const insert = db.raw.prepare(
      `INSERT INTO reading_batches (building_id, layout_id, started_at, interval_ms, frame_count, sensor_count, raw_bytes, payload)
       VALUES (1, 99, 0, 1000, 1, 1, 1, x'00')`,
    );
    for (let index = 0; index < KEEP_BATCHES; index += 1) insert.run();
    expect((await post(compressedRecord)).status).toBe(201);
    expect((await post(compressedRecord)).status).toBe(201);
    const count = db.raw.prepare('SELECT COUNT(*) AS n FROM reading_batches').get();
    expect(count).toEqual({ n: KEEP_BATCHES });
    const layouts = db.raw.prepare('SELECT COUNT(*) AS n FROM sensor_layouts').get();
    expect(layouts).toEqual({ n: 2 });
  });
});

describe('GET /api/buildings/:id/readings (D112)', () => {
  beforeEach(async () => {
    compressedRecord ??= await deflateRaw(rawRecord);
  });

  it('жагсаалт: шинэ нь эхэнд, биегүй, хэмжээтэй', async () => {
    await post(compressedRecord);
    await post(compressedRecord);
    const response = await get('/api/buildings/1/readings?limit=5');
    expect(response.status).toBe(200);
    const list = (await response.json()) as { id: number; bytes: number; rawBytes: number }[];
    expect(list.map((item) => item.id)).toEqual([2, 1]);
    expect(list[0]).toMatchObject({ bytes: compressedRecord.length, rawBytes: rawRecord.length });
    expect(list[0]).not.toHaveProperty('payload');
  });

  it('багцыг задлахад мэдрэгч бүрийн 100 утга 1 байтын нарийвчлалтай буцна', async () => {
    await post(compressedRecord);
    const response = await get('/api/buildings/1/readings/1?sensor=F07-A-co2');
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      frameCount: number;
      sensors: { id: string; metric: string; values: (number | null)[] }[];
    };
    expect(body.frameCount).toBe(100);
    expect(body.sensors).toHaveLength(1);
    const index = layout.findIndex((entry) => entry.id === 'F07-A-co2');
    expect(body.sensors[0]?.values).toEqual(
      recorded.frames.map((frame) => dequantize('co2', quantize('co2', frame[index] ?? null))),
    );
  });

  it('бүх мэдрэгч (sensor параметргүй) — 453 цуваа', async () => {
    await post(compressedRecord);
    const body = (await (await get('/api/buildings/1/readings/1')).json()) as {
      sensors: unknown[];
    };
    expect(body.sensors).toHaveLength(453);
  });

  it('байхгүй багц, мэдрэгч → 404; буруу id → 400; PUT → 405', async () => {
    await post(compressedRecord);
    expect((await get('/api/buildings/1/readings/9')).status).toBe(404);
    expect((await get('/api/buildings/1/readings/1?sensor=nope')).status).toBe(404);
    expect((await get('/api/buildings/1/readings/abc')).status).toBe(400);
    expect((await get('/api/buildings/999/readings')).status).toBe(404);
    const put = await worker.fetch(
      new Request('https://api.test/api/buildings/1/readings', {
        method: 'PUT',
        headers: { Origin: ORIGIN },
      }),
      env,
    );
    expect(put.status).toBe(405);
  });

  it('editor дараалал өөрчилсний дараа ч хуучин багц хуучин дарааллаараа задарна', async () => {
    await post(compressedRecord);
    db.raw.exec(`DELETE FROM sensors WHERE code = 'F07-A-co2'`);
    const response = await get('/api/buildings/1/readings/1?sensor=F07-A-co2');
    expect(response.status).toBe(200);
  });
});
