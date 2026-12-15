// Мэдрэгчийн editor-ын API (D109): жагсаах, нэмэх, байрлал засах, устгах — жинхэнэ SQLite дээр.
import { beforeEach, describe, expect, it } from 'vitest';

import worker, { type Env } from '../src/index';
import { isInsideArea, parsePosition, type SensorRecord } from '../src/services/sensors';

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

/** F07-A бүсийн хүрээний төв — үргэлж хүрээ дотор */
function centerOf(areaCode: string): { x: number; y: number; z: number } {
  const row = db.raw.prepare('SELECT bounds FROM areas WHERE code = ?').get(areaCode) as {
    bounds: string;
  };
  const bounds = JSON.parse(row.bounds) as { x: number; z: number; width: number; depth: number };
  return { x: bounds.x + bounds.width / 2, y: 1.2, z: bounds.z + bounds.depth / 2 };
}

const configVersion = () =>
  (db.raw.prepare('SELECT config_version AS v FROM buildings WHERE id = 1').get() as { v: number })
    .v;

async function sensorByCode(code: string): Promise<SensorRecord> {
  const list = (await (await call('GET', '/api/buildings/1/sensors')).json()) as SensorRecord[];
  const sensor = list.find((item) => item.code === code);
  if (sensor === undefined) throw new Error(`мэдрэгч алга: ${code}`);
  return sensor;
}

describe('GET /api/buildings/:id/sensors (D109)', () => {
  it('бүх мэдрэгч тоон id-тай, байрлуулаагүй нь position: null', async () => {
    const response = await call('GET', '/api/buildings/1/sensors');
    expect(response.status).toBe(200);
    const list = (await response.json()) as SensorRecord[];
    expect(list).toHaveLength(453);
    expect(list.every((sensor) => Number.isInteger(sensor.id))).toBe(true);
    expect(list.every((sensor) => sensor.position === null)).toBe(true);
    expect(list.find((sensor) => sensor.code === 'F07-A-co2')).toMatchObject({
      areaCode: 'F07-A',
      floorCode: 'F07',
      metric: 'co2',
      location: 'indoor',
    });
  });

  it('байхгүй барилга → 404, уншихад түлхүүр хэрэггүй', async () => {
    expect((await call('GET', '/api/buildings/9/sensors')).status).toBe(404);
    expect((await call('GET', '/api/buildings/1/sensors', undefined, null)).status).toBe(200);
  });
});

describe('мэдрэгч засах (D109)', () => {
  it('байрлал зөөхөд хадгалагдаж, тохиргоонд `position` гарна, хувилбар +1', async () => {
    const sensor = await sensorByCode('F07-A-co2');
    const position = centerOf('F07-A');
    const before = configVersion();
    const response = await call('PUT', `/api/buildings/1/sensors/${sensor.id}`, { position });
    expect(response.status).toBe(200);
    expect(((await response.json()) as SensorRecord).position).toEqual(position);
    expect(configVersion()).toBe(before + 1);

    const config = (await (await call('GET', '/api/buildings/1/config')).json()) as {
      sensors: Record<string, { position?: unknown }>;
    };
    expect(config.sensors['F07-A-co2']?.position).toEqual(position);
    expect(config.sensors['F07-A-voc']?.position).toBeUndefined();
  });

  it('бүсийн хүрээнээс гадуур эсвэл таазнаас дээш → 422', async () => {
    const sensor = await sensorByCode('F07-A-co2');
    const center = centerOf('F07-A');
    const outside = { ...center, x: center.x + 1000 };
    expect(
      (await call('PUT', `/api/buildings/1/sensors/${sensor.id}`, { position: outside })).status,
    ).toBe(422);
    const tooHigh = { ...center, y: 99 };
    expect(
      (await call('PUT', `/api/buildings/1/sensors/${sensor.id}`, { position: tooHigh })).status,
    ).toBe(422);
  });

  it('устгаад дахин нэмэх; давхардсан хэмжигдэхүүн → 409', async () => {
    const sensor = await sensorByCode('F07-A-pm25');
    expect((await call('DELETE', `/api/buildings/1/sensors/${sensor.id}`)).status).toBe(204);
    expect((await call('DELETE', `/api/buildings/1/sensors/${sensor.id}`)).status).toBe(404);

    const position = centerOf('F07-A');
    const created = await call('POST', '/api/buildings/1/sensors', {
      areaCode: 'F07-A',
      metric: 'pm25',
      position,
    });
    expect(created.status).toBe(201);
    const record = (await created.json()) as SensorRecord;
    expect(record).toMatchObject({ code: 'F07-A-pm25', unit: 'µg/m³', position });
    expect(Number.isInteger(record.id)).toBe(true);

    const duplicate = await call('POST', '/api/buildings/1/sensors', {
      areaCode: 'F07-A',
      metric: 'pm25',
      position,
    });
    expect(duplicate.status).toBe(409);
  });

  it('буруу оролт → 400/404, гадна мэдрэгчийг устгах/зөөх → 400', async () => {
    const position = centerOf('F07-A');
    expect(
      (await call('POST', '/api/buildings/1/sensors', { areaCode: 'F07-A', metric: 'x', position }))
        .status,
    ).toBe(400);
    expect(
      (
        await call('POST', '/api/buildings/1/sensors', {
          areaCode: 'F99-Z',
          metric: 'co2',
          position,
        })
      ).status,
    ).toBe(404);
    expect((await call('PUT', '/api/buildings/1/sensors/abc', { position })).status).toBe(400);

    const outdoor = await sensorByCode('OUT-pm25');
    expect((await call('DELETE', `/api/buildings/1/sensors/${outdoor.id}`)).status).toBe(400);
    expect((await call('PUT', `/api/buildings/1/sensors/${outdoor.id}`, { position })).status).toBe(
      400,
    );
  });

  it('эрх: түлхүүр тавиагүй — 403, буруу/байхгүй — 401; юу ч өөрчлөгдөхгүй', async () => {
    const sensor = await sensorByCode('F07-A-co2');
    expect(
      (await call('DELETE', `/api/buildings/1/sensors/${sensor.id}`, undefined, null)).status,
    ).toBe(401);
    expect(
      (await call('DELETE', `/api/buildings/1/sensors/${sensor.id}`, undefined, 'nope')).status,
    ).toBe(401);
    env = { FRONTEND_ORIGINS: ORIGIN, DB: db };
    expect((await call('DELETE', `/api/buildings/1/sensors/${sensor.id}`)).status).toBe(403);
    expect((await sensorByCode('F07-A-co2')).id).toBe(sensor.id);
  });

  it('буруу JSON → 400, хэт том бие → 413, бусад method → 405', async () => {
    const sensor = await sensorByCode('F07-A-co2');
    const raw = (body: string) =>
      worker.fetch(
        new Request(`https://api.test/api/buildings/1/sensors/${sensor.id}`, {
          method: 'PUT',
          headers: { Origin: ORIGIN, Authorization: `Bearer ${TOKEN}` },
          body,
        }),
        env,
      );
    expect((await raw('{oops')).status).toBe(400);
    expect((await raw(JSON.stringify({ pad: 'x'.repeat(5000) }))).status).toBe(413);
    expect((await call('PATCH', `/api/buildings/1/sensors/${sensor.id}`, {})).status).toBe(405);
    expect((await call('POST', '/api/buildings/1/config', {})).status).toBe(405);
  });

  it('CORS preflight бичих method ба Authorization толгойг зөвшөөрнө', async () => {
    const response = await call('OPTIONS', '/api/buildings/1/sensors');
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Methods')).toContain('DELETE');
    expect(response.headers.get('Access-Control-Allow-Headers')).toContain('Authorization');
  });

  it('CORS preflight `If-None-Match`-ийг зөвшөөрнө — хуудасны өөрчлөлтийн шалгалт хориглогдохгүй (D119)', async () => {
    const response = await call('OPTIONS', '/api/buildings/1/config');
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Headers')).toContain('If-None-Match');
  });
});

describe('migration 0005-гүй өгөгдлийн сан (D119)', () => {
  it('trigger байхгүй ч мэдрэгч нэмэх, зөөх, устгахад хувилбар яг +1 — хуучин тохиргоо буцахгүй', async () => {
    const triggers = db.raw
      .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger'")
      .all() as { name: string }[];
    expect(triggers.length).toBeGreaterThan(0);
    for (const { name } of triggers) db.raw.exec(`DROP TRIGGER ${name}`);

    const sensor = await sensorByCode('F07-A-co2');
    const before = configVersion();
    expect(
      (await call('PUT', `/api/buildings/1/sensors/${sensor.id}`, { position: centerOf('F07-A') }))
        .status,
    ).toBe(200);
    expect(configVersion()).toBe(before + 1);
    expect((await call('DELETE', `/api/buildings/1/sensors/${sensor.id}`)).status).toBe(204);
    expect(configVersion()).toBe(before + 2);
    const created = await call('POST', '/api/buildings/1/sensors', {
      areaCode: 'F07-A',
      metric: 'co2',
      position: centerOf('F07-A'),
    });
    expect(created.status).toBe(201);
    expect(configVersion()).toBe(before + 3);

    const config = await worker.fetch(
      new Request('https://api.test/api/buildings/1/config', { headers: { Origin: ORIGIN } }),
      env,
    );
    expect(config.headers.get('ETag')).toBe(`"cfg-1-${before + 3}"`);
  });
});

describe('оролтын шалгалт (D109)', () => {
  it('parsePosition зөвхөн төгсгөлөг тоонуудыг хүлээн авна', () => {
    expect(parsePosition({ x: 1, y: 2, z: 3 })).toEqual({ x: 1, y: 2, z: 3 });
    expect(parsePosition({ x: 1, y: '2', z: 3 })).toBeNull();
    expect(parsePosition({ x: 1, y: Number.NaN, z: 3 })).toBeNull();
    expect(parsePosition(null)).toBeNull();
  });

  it('isInsideArea: хүрээний ирмэг зөвшөөрөгдөнө', () => {
    const bounds = { x: 0, z: 0, width: 10, depth: 5 };
    expect(isInsideArea({ x: 10, y: 0, z: 5 }, bounds, 3)).toBe(true);
    expect(isInsideArea({ x: 10.01, y: 0, z: 5 }, bounds, 3)).toBe(false);
    expect(isInsideArea({ x: 5, y: -0.1, z: 2 }, bounds, 3)).toBe(false);
  });
});
