// D1 дээрх REST API-ийн интеграцийн тест (D107): migration + seed-ийг жинхэнэ SQLite дээр ажиллуулж,
// Worker-ийн `fetch`-ийг шууд дуудна. Cloudflare эсвэл сүлжээ хэрэггүй.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { beforeEach, describe, expect, it } from 'vitest';

import { buildingConfig, createBuildingConfig } from '../src/seed/buildingData';
import worker, { type Env } from '../src/index';
import { buildSeedSql } from '../src/seed/seedSql';

import { createTestDb, type TestDb } from './sqliteD1';

const ORIGIN = 'http://localhost:5173';
let db: TestDb;
let env: Env;

beforeEach(() => {
  db = createTestDb();
  env = { FRONTEND_ORIGINS: ORIGIN, DB: db };
});

function get(path: string, init: RequestInit = {}): Promise<Response> {
  return worker.fetch(
    new Request(`https://api.test${path}`, { ...init, headers: { Origin: ORIGIN } }),
    env,
  );
}

describe('seed.sql (D107)', () => {
  it('commit хийсэн seed.sql нь buildingData.ts-ээс үүсгэсэн гаралттай яг ижил (`npm run db:seed:generate`)', () => {
    const committed = readFileSync(join(import.meta.dirname, '..', 'seed.sql'), 'utf8');
    expect(committed).toBe(buildSeedSql(createBuildingConfig()));
  });

  it('бүх хүснэгтийн id нь бүхэл тоо (INTEGER)', () => {
    for (const table of ['buildings', 'floors', 'areas', 'sensors', 'devices']) {
      const rows = db.raw.prepare(`SELECT DISTINCT typeof(id) AS kind FROM ${table}`).all();
      expect(rows).toEqual([{ kind: 'integer' }]);
    }
  });

  it('мөрийн тоо: 1 барилга, 12 давхар, 90 бүс, 453 мэдрэгч, 36 төхөөрөмж', () => {
    const count = (table: string) =>
      (db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
    expect([
      count('buildings'),
      count('floors'),
      count('areas'),
      count('sensors'),
      count('devices'),
    ]).toEqual([1, 12, 90, 453, 36]);
  });

  it('seed-ийг дахин ажиллуулахад давхардахгүй (эхлээд устгаад дахин оруулна)', () => {
    db.raw.exec(readFileSync(join(import.meta.dirname, '..', 'seed.sql'), 'utf8'));
    const n = (db.raw.prepare('SELECT COUNT(*) AS n FROM sensors').get() as { n: number }).n;
    expect(n).toBe(453);
  });

  it('барилгыг устгахад давхар, бүс, мэдрэгч, төхөөрөмж хамт устна (ON DELETE CASCADE)', () => {
    db.raw.exec('DELETE FROM buildings WHERE id = 1');
    for (const table of ['floors', 'areas', 'sensors', 'devices']) {
      expect(db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()).toEqual({ n: 0 });
    }
  });
});

describe('GET /api/buildings (D107)', () => {
  it('барилгын жагсаалт тоон id-тай', async () => {
    const response = await get('/api/buildings');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([
      { id: 1, code: 'aeris-tower', name: 'AERIS Tower', floorCount: 12 },
    ]);
  });

  it('GET /api/buildings/1 — давхар бүрийн тоон id ба бүсийн тоо', async () => {
    const response = await get('/api/buildings/1');
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      id: number;
      floorCount: number;
      floors: { id: number; code: string; level: number; areaCount: number }[];
    };
    expect(body.id).toBe(1);
    expect(body.floorCount).toBe(12);
    expect(body.floors.map((floor) => floor.code)).toEqual(buildingConfig.building.floorIds);
    expect(body.floors.every((floor) => Number.isInteger(floor.id))).toBe(true);
    // Лобби 2 бүс, бусад давхар 8 бүс (D89)
    expect(body.floors[0]?.areaCount).toBe(2);
    expect(body.floors[6]?.areaCount).toBe(8);
  });

  it('GET /api/buildings/1/config — buildingData.ts-тэй ЯГ ижил BuildingConfig (талбарын дараалал хүртэл)', async () => {
    const response = await get('/api/buildings/1/config');
    expect(response.status).toBe(200);
    // Симуляци объектыг дарааллаар нь давтдаг тул JSON бичвэр нь яг ижил байх ёстой (deterministic, D3)
    expect(await response.text()).toBe(JSON.stringify(buildingConfig));
  });

  it('тохиргоог нэг batch-аар (5 SELECT) уншина — давхар бүрт тусдаа query хийхгүй', async () => {
    db.queryCount = 0;
    await get('/api/buildings/1/config');
    // 1 хямд хувилбарын query (D111) + 5 SELECT-тэй нэг batch
    expect(db.queryCount).toBe(6);
  });

  it('байхгүй барилга → 404, буруу id → 400', async () => {
    expect((await get('/api/buildings/999')).status).toBe(404);
    expect((await get('/api/buildings/999/config')).status).toBe(404);
    expect((await get('/api/buildings/abc')).status).toBe(400);
    expect((await get('/api/buildings/0/config')).status).toBe(400);
    expect((await get('/api/buildings/1.5')).status).toBe(400);
  });

  it('хуучин /api/config ба /api/building устсан (404)', async () => {
    expect((await get('/api/config')).status).toBe(404);
    expect((await get('/api/building')).status).toBe(404);
  });

  it('зөвшөөрсөн origin-д CORS толгой нэмнэ, бусдад үгүй', async () => {
    const allowed = await get('/api/buildings');
    expect(allowed.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    const other = await worker.fetch(
      new Request('https://api.test/api/buildings', { headers: { Origin: 'https://evil.test' } }),
      env,
    );
    expect(other.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('monolith (D132): Worker-ийн өөрийн хаягаас ирсэн хүсэлт үргэлж зөвшөөрөгдөнө', async () => {
    const same = await worker.fetch(
      new Request('https://api.test/api/buildings', { headers: { Origin: 'https://api.test' } }),
      { ...env, FRONTEND_ORIGINS: '' },
    );
    expect(same.status).toBe(200);
    expect(same.headers.get('Access-Control-Allow-Origin')).toBe('https://api.test');
    // Ижил домэйн боловч өөр протокол/порт — өөр origin
    const other = await worker.fetch(
      new Request('https://api.test/api/buildings', { headers: { Origin: 'http://api.test' } }),
      { ...env, FRONTEND_ORIGINS: '' },
    );
    expect(other.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('өгөгдлийн сангийн алдаа → 500, дотоод мэдээлэлгүй', async () => {
    db.raw.exec('DROP TABLE sensors');
    const original = console.error;
    console.error = () => {};
    try {
      const response = await get('/api/buildings/1/config');
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: 'Internal error' });
    } finally {
      console.error = original;
    }
  });
});
