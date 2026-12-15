// Тохиргооны cache ба query-ийн зардлын тест (D111): ETag/304, isolate-ийн санах ой, индексийн төлөвлөгөө.
import { beforeEach, describe, expect, it } from 'vitest';

import { buildingConfig } from '../src/seed/buildingData';
import { configEtag, etagMatches } from '../src/services/buildingConfig';
import worker, { type Env } from '../src/index';

import { createTestDb, type TestDb } from './sqliteD1';

const ORIGIN = 'http://localhost:5173';
const TOKEN = 'test-token';
let db: TestDb;
let env: Env;

beforeEach(() => {
  db = createTestDb();
  env = { FRONTEND_ORIGINS: ORIGIN, DB: db, EDITOR_TOKEN: TOKEN };
});

function getConfig(headers: Record<string, string> = {}): Promise<Response> {
  return worker.fetch(
    new Request('https://api.test/api/buildings/1/config', {
      headers: { Origin: ORIGIN, ...headers },
    }),
    env,
  );
}

describe('etagMatches (D111)', () => {
  const etag = configEtag(1, 3);

  it('ETag-д барилгын id ба хувилбар орно', () => {
    expect(etag).toBe('"cfg-1-3"');
  });

  it('яг ижил, сул (W/), жагсаалт, * — бүгд таарна', () => {
    expect(etagMatches('"cfg-1-3"', etag)).toBe(true);
    expect(etagMatches('W/"cfg-1-3"', etag)).toBe(true);
    expect(etagMatches('"other", "cfg-1-3"', etag)).toBe(true);
    expect(etagMatches('*', etag)).toBe(true);
  });

  it('өөр хувилбар, өөр барилга, толгой байхгүй — таарахгүй', () => {
    expect(etagMatches('"cfg-1-2"', etag)).toBe(false);
    expect(etagMatches('"cfg-2-3"', etag)).toBe(false);
    expect(etagMatches(null, etag)).toBe(false);
  });
});

describe('GET /api/buildings/:id/config cache (D111)', () => {
  it('ETag ба Cache-Control: no-cache толгойтой, ETag-ийг CORS-оор уншуулна', async () => {
    const response = await getConfig();
    expect(response.status).toBe(200);
    expect(response.headers.get('ETag')).toBe('"cfg-1-1"');
    expect(response.headers.get('Cache-Control')).toBe('no-cache');
    expect(response.headers.get('Access-Control-Expose-Headers')).toBe('ETag');
  });

  it('If-None-Match таарвал 304, бие хоосон, зөвхөн 1 query (5 SELECT-гүй)', async () => {
    const first = await getConfig();
    db.queryCount = 0;
    const second = await getConfig({ 'If-None-Match': first.headers.get('ETag') ?? '' });
    expect(second.status).toBe(304);
    expect(await second.text()).toBe('');
    expect(second.headers.get('ETag')).toBe('"cfg-1-1"');
    expect(second.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    expect(db.queryCount).toBe(1);
  });

  it('ETag-гүй хоёр дахь хүсэлт санах ойгоос — 1 query, бие нь ижил', async () => {
    const first = await (await getConfig()).text();
    db.queryCount = 0;
    const second = await (await getConfig()).text();
    expect(db.queryCount).toBe(1);
    expect(second).toBe(first);
    expect(second).toBe(JSON.stringify(buildingConfig));
  });

  it('editor мэдрэгч устгавал хувилбар өсөж, хуучин ETag-аар 200 шинэ тохиргоо ирнэ (санах ой ч шинэчлэгдэнэ)', async () => {
    const first = await getConfig();
    const oldEtag = first.headers.get('ETag') ?? '';
    const sensors = (await (
      await worker.fetch(
        new Request('https://api.test/api/buildings/1/sensors', { headers: { Origin: ORIGIN } }),
        env,
      )
    ).json()) as { id: number; code: string }[];
    const target = sensors.find((sensor) => sensor.code === 'F07-A-co2');
    const removed = await worker.fetch(
      new Request(`https://api.test/api/buildings/1/sensors/${target?.id ?? 0}`, {
        method: 'DELETE',
        headers: { Origin: ORIGIN, Authorization: `Bearer ${TOKEN}` },
      }),
      env,
    );
    expect(removed.status).toBe(204);

    const next = await getConfig({ 'If-None-Match': oldEtag });
    expect(next.status).toBe(200);
    expect(next.headers.get('ETag')).toBe('"cfg-1-2"');
    const config = (await next.json()) as { sensors: Record<string, unknown> };
    expect(config.sensors['F07-A-co2']).toBeUndefined();
  });

  it('D1-д шууд давхар устгахад (wrangler d1 execute) хувилбар өсөж, тохиргооноос давхар алга болно (D118)', async () => {
    const first = await getConfig();
    const oldEtag = first.headers.get('ETag')!;
    const before = (await first.json()) as { building: { floorIds: string[] } };
    expect(before.building.floorIds).toContain('F12');

    // API-аар биш, SQL-ээр шууд — бүс, мэдрэгч, төхөөрөмж CASCADE-ээр устана
    db.raw.exec("DELETE FROM floors WHERE building_id = 1 AND code = 'F12'");

    const next = await getConfig({ 'If-None-Match': oldEtag });
    expect(next.status).toBe(200);
    expect(next.headers.get('ETag')).not.toBe(oldEtag);
    const after = (await next.json()) as {
      building: { floorIds: string[] };
      floors: Record<string, unknown>;
      sensors: Record<string, unknown>;
    };
    expect(after.building.floorIds).not.toContain('F12');
    expect(after.floors.F12).toBeUndefined();
    expect(Object.keys(after.sensors).some((code) => code.startsWith('F12-'))).toBe(false);
  });

  it('бүс, төхөөрөмж, барилгын нэрийн шууд өөрчлөлт ч хувилбарыг өсгөнө; хувилбарын өөрчлөлт өөрөө давтагдахгүй', () => {
    const version = () =>
      (
        db.raw.prepare('SELECT config_version AS v FROM buildings WHERE id = 1').get() as {
          v: number;
        }
      ).v;
    const start = version();
    db.raw.exec("UPDATE areas SET name = 'Шинэ нэр' WHERE code = 'F01-A'");
    expect(version()).toBe(start + 1);
    db.raw.exec("UPDATE devices SET sort_order = sort_order WHERE code = 'F01-SF'");
    expect(version()).toBe(start + 2);
    db.raw.exec("UPDATE buildings SET name = 'AERIS Tower' WHERE id = 1");
    expect(version()).toBe(start + 3);
    db.raw.exec('UPDATE buildings SET config_version = config_version + 1 WHERE id = 1');
    expect(version()).toBe(start + 4);
  });

  it('байхгүй барилга → 404, cache үүсгэхгүй', async () => {
    const response = await worker.fetch(
      new Request('https://api.test/api/buildings/999/config', {
        headers: { Origin: ORIGIN, 'If-None-Match': '*' },
      }),
      env,
    );
    expect(response.status).toBe(404);
  });
});

describe('индексийн төлөвлөгөө (D111)', () => {
  const plan = (sql: string) =>
    (db.raw.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(1) as { detail: string }[])
      .map((row) => row.detail)
      .join(' | ');

  it('бүс ба төхөөрөмжийг индексээр эрэмбэлсэн дарааллаар уншина — түр B-tree, бүтэн SCAN-гүй', () => {
    const areas = plan(
      `SELECT a.*, f.code AS floor_code FROM areas a JOIN floors f ON f.id = a.floor_id
        WHERE f.building_id = ? ORDER BY f.level, a.sort_order`,
    );
    const devices = plan(
      `SELECT d.code, d.kind, f.code AS floor_code FROM devices d JOIN floors f ON f.id = d.floor_id
        WHERE f.building_id = ? ORDER BY f.level, d.sort_order`,
    );
    const sensors = plan(
      `SELECT s.id FROM sensors s LEFT JOIN areas a ON a.id = s.area_id LEFT JOIN floors f ON f.id = a.floor_id
        WHERE s.building_id = ? ORDER BY s.sort_order`,
    );
    for (const text of [areas, devices, sensors]) {
      expect(text).not.toMatch(/TEMP B-TREE/);
      expect(text).not.toMatch(/\bSCAN\b/);
    }
    expect(areas).toContain('idx_areas_floor_order');
    expect(devices).toContain('idx_devices_floor_order');
  });
});
