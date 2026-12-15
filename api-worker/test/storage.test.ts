// Файлын сан R2-ийн тест (D133): шахсан хэмжилтийн бие R2-д, D1-д зөвхөн жижиг мөр; давхрын зураг.
// R2-ийг санах ойн орлуулагчаар (`memoryR2.ts`), D1-ийг node:sqlite-ээр — Cloudflare хэрэггүй.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { LocalSimulationRuntime } from '../../src/domain/runtime/LocalSimulationRuntime';
import { MAX_FRAMES, encodeBatch, sensorLayout } from '../../src/domain/telemetry';
import worker, { type Env } from '../src/index';
import { deflateRaw } from '../src/lib/compression';
import { buildingConfig } from '../src/seed/buildingData';
import { MAX_PLAN_BYTES, detectImageType } from '../src/services/floorPlans';
import { KEEP_BATCHES_IN_R2 } from '../src/services/readings';

import { createMemoryR2, type MemoryR2 } from './memoryR2';
import { createTestDb, type TestDb } from './sqliteD1';

const ORIGIN = 'http://localhost:5173';
const TOKEN = 'test-token';
const layout = sensorLayout(buildingConfig);
let db: TestDb;
let files: MemoryR2;
let env: Env;
let record: Uint8Array;

beforeAll(async () => {
  const runtime = new LocalSimulationRuntime({ config: buildingConfig });
  const startedAt = runtime.getSnapshot().simTime;
  const frames: (number | null)[][] = [];
  for (let index = 0; index < MAX_FRAMES; index += 1) {
    const { readings } = runtime.getSnapshot();
    frames.push(layout.map((entry) => readings[entry.id]?.value ?? null));
    runtime.advance(1);
  }
  record = await deflateRaw(encodeBatch(layout, { startedAt, frames, intervalMs: 1000 }));
});

beforeEach(() => {
  db = createTestDb();
  files = createMemoryR2();
  env = { FRONTEND_ORIGINS: ORIGIN, DB: db, EDITOR_TOKEN: TOKEN, FILES: files };
});

function call(
  method: string,
  path: string,
  body?: Uint8Array,
  headers: Record<string, string> = {},
) {
  return worker.fetch(
    new Request(`https://api.test${path}`, {
      method,
      headers: { Origin: ORIGIN, Authorization: `Bearer ${TOKEN}`, ...headers },
      body: body as Uint8Array<ArrayBuffer> | undefined,
    }),
    env,
  );
}

describe('шахсан хэмжилт R2-д (D133)', () => {
  it('POST → бие R2-д, D1-д хоосон BLOB + түлхүүр + хэмжээ', async () => {
    const response = await call('POST', '/api/buildings/1/readings', record);
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ id: 1, bytes: record.length });

    const row = db.raw
      .prepare(
        'SELECT length(payload) AS inline, payload_key AS key, payload_bytes AS bytes FROM reading_batches',
      )
      .get() as { inline: number; key: string; bytes: number };
    expect(row.inline).toBe(0);
    expect(row.bytes).toBe(record.length);
    expect(row.key).toMatch(/^readings\/1\/.+\.bin$/);
    expect(files.objects.get(row.key)?.bytes).toEqual(record);
  });

  it('жагсаалт ба задлах нь D1-д хадгалсантай яг ижил хариу өгнө', async () => {
    await call('POST', '/api/buildings/1/readings', record);
    const list = (await (await call('GET', '/api/buildings/1/readings')).json()) as {
      bytes: number;
    }[];
    expect(list[0]?.bytes).toBe(record.length);

    const batch = (await (
      await call('GET', '/api/buildings/1/readings/1?sensor=F07-A-co2')
    ).json()) as {
      sensors: { values: unknown[] }[];
    };
    expect(batch.sensors[0]?.values).toHaveLength(100);
    expect(files.calls.get).toBe(1);
  });

  it('хуучин (D1-д хадгалсан) багц R2 холбосны дараа ч задарна', async () => {
    env = { FRONTEND_ORIGINS: ORIGIN, DB: db, EDITOR_TOKEN: TOKEN };
    expect((await call('POST', '/api/buildings/1/readings', record)).status).toBe(201);
    env = { ...env, FILES: files };
    expect((await call('GET', '/api/buildings/1/readings/1?sensor=F07-A-co2')).status).toBe(200);
    expect(files.calls.get).toBe(0);
  });

  it('R2-д байгаа багцыг R2-гүйгээр унших → 503', async () => {
    await call('POST', '/api/buildings/1/readings', record);
    env = { FRONTEND_ORIGINS: ORIGIN, DB: db };
    const response = await call('GET', '/api/buildings/1/readings/1');
    expect(response.status).toBe(503);
  });

  it('R2 унасан бол 500, D1-д мөр үлдэхгүй', async () => {
    files.failNextPut = true;
    const original = console.error;
    console.error = () => {};
    try {
      expect((await call('POST', '/api/buildings/1/readings', record)).status).toBe(500);
    } finally {
      console.error = original;
    }
    expect(db.raw.prepare('SELECT COUNT(*) AS n FROM reading_batches').get()).toEqual({ n: 0 });
  });

  it('D1 бүтэлгүйтвэл R2-д өнчин файл үлдэхгүй', async () => {
    const batch = db.batch;
    const original = console.error;
    console.error = () => {};
    try {
      // Эхний batch (мэдрэгчийн дараалал унших) ч унана — тиймээс дарааллыг уншсаны дараа л унагаана
      db.batch = async (statements) => {
        if (statements.length === 4) throw new Error('D1 is down');
        return batch(statements);
      };
      expect((await call('POST', '/api/buildings/1/readings', record)).status).toBe(500);
    } finally {
      console.error = original;
      db.batch = batch;
    }
    expect(files.calls.put).toBe(1);
    expect(files.objects.size).toBe(0);
  });

  it(`сүүлийн ${KEEP_BATCHES_IN_R2} багцыг л хадгална, хуучны R2 файлыг устгана`, async () => {
    db.raw.exec(
      `INSERT INTO sensor_layouts (id, building_id, layout_hash, sensors) VALUES (99, 1, 0, '[]')`,
    );
    const insert = db.raw.prepare(
      `INSERT INTO reading_batches
         (building_id, layout_id, started_at, interval_ms, frame_count, sensor_count, raw_bytes, payload,
          payload_key, payload_bytes)
       VALUES (1, 99, 0, 1000, 1, 1, 1, x'', ?, 1)`,
    );
    db.raw.exec('BEGIN');
    for (let index = 0; index < KEEP_BATCHES_IN_R2; index += 1) {
      const key = `readings/1/old-${index}.bin`;
      insert.run(key);
      files.objects.set(key, {
        bytes: new Uint8Array([index % 256]),
        contentType: undefined,
        etag: '"x"',
      });
    }
    db.raw.exec('COMMIT');

    expect((await call('POST', '/api/buildings/1/readings', record)).status).toBe(201);
    expect((await call('POST', '/api/buildings/1/readings', record)).status).toBe(201);
    expect(db.raw.prepare('SELECT COUNT(*) AS n FROM reading_batches').get()).toEqual({
      n: KEEP_BATCHES_IN_R2,
    });
    expect(files.objects.has('readings/1/old-0.bin')).toBe(false);
    expect(files.objects.has('readings/1/old-1.bin')).toBe(false);
    expect(files.objects.has('readings/1/old-2.bin')).toBe(true);
    expect(files.objects.size).toBe(KEEP_BATCHES_IN_R2);
  });
});

/** Хамгийн жижиг хүчинтэй PNG толгой (8 байт гарын үсэг + хэдэн байт) */
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 5, 6, 7]);
const WEBP = new TextEncoder().encode('RIFF\u0000\u0000\u0000\u0000WEBPVP8 ');

function firstFloorId(): number {
  return (
    db.raw.prepare('SELECT id FROM floors WHERE building_id = 1 ORDER BY level LIMIT 1').get() as {
      id: number;
    }
  ).id;
}

describe('давхрын зураг (D133)', () => {
  it('файлын төрлийг эхний байтаар таньна — SVG/HTML зөвшөөрөхгүй', () => {
    expect(detectImageType(PNG)?.type).toBe('image/png');
    expect(detectImageType(JPEG)?.type).toBe('image/jpeg');
    expect(detectImageType(WEBP)?.type).toBe('image/webp');
    expect(detectImageType(new TextEncoder().encode('<svg onload="x()">'))).toBeNull();
  });

  it('PUT → R2-д файл, D1-д нэг мөр; GET → зураг, төрөл, ETag', async () => {
    const floorId = firstFloorId();
    const path = `/api/buildings/1/floors/${floorId}/plan`;
    const put = await call('PUT', path, PNG, { 'Content-Type': 'image/png' });
    expect(put.status).toBe(200);
    const info = (await put.json()) as Record<string, unknown>;
    expect(info).toMatchObject({ floorId, contentType: 'image/png', bytes: PNG.length });
    expect(info).not.toHaveProperty('objectKey');
    expect(files.objects.size).toBe(1);

    const got = await call('GET', path);
    expect(got.status).toBe(200);
    expect(got.headers.get('Content-Type')).toBe('image/png');
    expect(got.headers.get('ETag')).toBe(info.etag);
    expect(got.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(PNG);
  });

  it('If-None-Match таарвал 304 — R2-д огт хандахгүй', async () => {
    const path = `/api/buildings/1/floors/${firstFloorId()}/plan`;
    const { etag } = (await (await call('PUT', path, PNG)).json()) as { etag: string };
    const response = await call('GET', path, undefined, { 'If-None-Match': etag });
    expect(response.status).toBe(304);
    expect(files.calls.get).toBe(0);
  });

  it('солиход хуучин файл R2-оос устгагдана, тохиргооны хувилбар өөрчлөгдөхгүй', async () => {
    const path = `/api/buildings/1/floors/${firstFloorId()}/plan`;
    const version = () =>
      db.raw.prepare('SELECT config_version AS v FROM buildings WHERE id = 1').get();
    const before = version();
    await call('PUT', path, PNG);
    await call('PUT', path, JPEG);
    expect(files.objects.size).toBe(1);
    expect([...files.objects.values()][0]?.contentType).toBe('image/jpeg');
    expect(version()).toEqual(before);
  });

  it('буруу төрөл 415, хоосон 400, хэт том 413', async () => {
    const path = `/api/buildings/1/floors/${firstFloorId()}/plan`;
    expect((await call('PUT', path, new TextEncoder().encode('<svg/>'))).status).toBe(415);
    expect((await call('PUT', path, new Uint8Array(0))).status).toBe(400);
    const huge = new Uint8Array(MAX_PLAN_BYTES + 1);
    huge.set(PNG);
    expect((await call('PUT', path, huge)).status).toBe(413);
    expect(files.objects.size).toBe(0);
  });

  it('эрхгүй 401; байхгүй давхар 404; зураггүй давхар 404; буруу id 400', async () => {
    const path = `/api/buildings/1/floors/${firstFloorId()}/plan`;
    expect((await call('PUT', path, PNG, { Authorization: 'Bearer wrong' })).status).toBe(401);
    expect((await call('PUT', '/api/buildings/1/floors/999999/plan', PNG)).status).toBe(404);
    expect((await call('GET', '/api/buildings/2/floors/1/plan')).status).toBe(404);
    const missing = await call('GET', path);
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: 'Floor plan not found' });
    expect((await call('GET', '/api/buildings/1/floors/abc/plan')).status).toBe(400);
  });

  it('DELETE → 204, R2-оос устгагдана; дахин DELETE 404', async () => {
    const path = `/api/buildings/1/floors/${firstFloorId()}/plan`;
    await call('PUT', path, WEBP);
    expect((await call('DELETE', path)).status).toBe(204);
    expect(files.objects.size).toBe(0);
    expect((await call('GET', path)).status).toBe(404);
    expect((await call('DELETE', path)).status).toBe(404);
  });

  it('R2 холбоогүй бол 503 (D1 хэвээр ажиллана)', async () => {
    env = { FRONTEND_ORIGINS: ORIGIN, DB: db, EDITOR_TOKEN: TOKEN };
    const response = await call('PUT', `/api/buildings/1/floors/${firstFloorId()}/plan`, PNG);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'File storage is not configured' });
  });
});
