// Вэбээс шинэ барилга үүсгэх (D136): POST /api/buildings — жинхэнэ SQLite дээр.
import { beforeEach, describe, expect, it } from 'vitest';

import worker, { type Env } from '../src/index';
import { createBuildingConfig } from '../src/seed/buildingData';
import { parseNewBuilding } from '../src/services/buildings';

import { createTestDb, type TestDb } from './sqliteD1';

const ORIGIN = 'http://localhost:5173';
const TOKEN = 'test-editor-token';
let db: TestDb;
let env: Env;

beforeEach(() => {
  db = createTestDb();
  env = { FRONTEND_ORIGINS: ORIGIN, DB: db, EDITOR_TOKEN: TOKEN };
});

function call(
  method: string,
  path: string,
  body?: unknown,
  token: string | null = TOKEN,
): Promise<Response> {
  const headers: Record<string, string> = { Origin: ORIGIN, 'Content-Type': 'application/json' };
  if (token !== null) headers.Authorization = `Bearer ${token}`;
  return worker.fetch(
    new Request(`https://api.test${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env,
  );
}

interface Created {
  id: number;
  code: string;
  name: string;
  floorCount: number;
}

describe('POST /api/buildings (D136)', () => {
  it('201: шинэ id, код, нэр, давхрын тоо; жагсаалтад гарна, seed-ийн барилга өөрчлөгдөхгүй', async () => {
    const before = await (await call('GET', '/api/buildings/1/config')).text();
    const response = await call('POST', '/api/buildings', { name: '  Шинэ төв  ', floorCount: 5 });
    expect(response.status).toBe(201);
    const created = (await response.json()) as Created;
    expect(created).toMatchObject({ id: 2, name: 'Шинэ төв', floorCount: 5 });
    expect(created.code).toMatch(/^building-[0-9a-f]{8}$/);

    const list = (await (await call('GET', '/api/buildings')).json()) as Created[];
    expect(list.map((item) => item.id)).toEqual([1, 2]);
    expect(await (await call('GET', '/api/buildings/1/config')).text()).toBe(before);
  });

  it('шинэ барилгын тохиргоо загвартай (createBuildingConfig) ЯГ ижил, хувилбар 1', async () => {
    const created = (await (
      await call('POST', '/api/buildings', { name: 'Туршилт', floorCount: 12 })
    ).json()) as Created;
    const response = await call('GET', `/api/buildings/${created.id}/config`);
    expect(response.status).toBe(200);
    expect(response.headers.get('ETag')).toBe(`"cfg-${created.id}-1"`);
    const expected = createBuildingConfig(12, { code: created.code, name: 'Туршилт' });
    expect(await response.text()).toBe(JSON.stringify(expected));
  });

  it('20 давхар (дээд хязгаар) — бүх мэдрэгч өрөөндөө холбогдоно', async () => {
    const created = (await (
      await call('POST', '/api/buildings', { name: 'Өндөр', floorCount: 20 })
    ).json()) as Created;
    expect(created.floorCount).toBe(20);
    const orphans = db.raw
      .prepare(
        "SELECT COUNT(*) AS n FROM sensors WHERE building_id = ? AND location = 'indoor' AND area_id IS NULL",
      )
      .get(created.id) as { n: number };
    expect(orphans.n).toBe(0);
    const expected = createBuildingConfig(20, { code: created.code, name: 'Өндөр' });
    const sensors = db.raw
      .prepare('SELECT COUNT(*) AS n FROM sensors WHERE building_id = ?')
      .get(created.id) as { n: number };
    expect(sensors.n).toBe(Object.keys(expected.sensors).length);
  });

  it('5 statement-ийн бичилт ба 2 query (код давхцах шалгалт) — мөр бүрт query хийхгүй', async () => {
    db.queryCount = 0;
    await call('POST', '/api/buildings', { name: 'Хурд', floorCount: 12 });
    expect(db.queryCount).toBeLessThanOrEqual(8);
  });

  it('буруу оролт → 400, юу ч бичигдэхгүй', async () => {
    for (const body of [
      {},
      { name: '', floorCount: 5 },
      { name: '   ', floorCount: 5 },
      { name: 'x'.repeat(61), floorCount: 5 },
      { name: 'Мөр\nшилжсэн', floorCount: 5 },
      { name: 'Барилга', floorCount: 0 },
      { name: 'Барилга', floorCount: 21 },
      { name: 'Барилга', floorCount: 2.5 },
      { name: 'Барилга', floorCount: '5' },
    ]) {
      expect((await call('POST', '/api/buildings', body)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await (await call('GET', '/api/buildings')).json()) as unknown[]).toHaveLength(1);
  });

  it('эрх: түлхүүргүй/буруу → 401, серверт түлхүүр тавиагүй → 403', async () => {
    const body = { name: 'Барилга', floorCount: 3 };
    expect((await call('POST', '/api/buildings', body, null)).status).toBe(401);
    expect((await call('POST', '/api/buildings', body, 'wrong')).status).toBe(401);
    env = { FRONTEND_ORIGINS: ORIGIN, DB: db };
    expect((await call('POST', '/api/buildings', body)).status).toBe(403);
  });
});

describe('parseNewBuilding', () => {
  it('60 тэмдэгт (Кирилл ч) зөвшөөрнө, 61 — үгүй', () => {
    expect(parseNewBuilding({ name: 'ө'.repeat(60), floorCount: 1 })).toEqual({
      name: 'ө'.repeat(60),
      floorCount: 1,
    });
    expect(parseNewBuilding({ name: 'ө'.repeat(61), floorCount: 1 })).toBeNull();
    expect(parseNewBuilding(null)).toBeNull();
  });
});
