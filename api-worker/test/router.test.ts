// Router ба хүсэлтийн pipeline (app.ts): шалгалтын дараалал бүх маршрутад нэг — id (400) → method (405) → handler.
import { describe, expect, it } from 'vitest';

import { ApiError } from '../src/errors';
import { Router, parseId } from '../src/http/router';
import worker, { type Env } from '../src/index';

import { createTestDb } from './sqliteD1';

const ORIGIN = 'http://localhost:5173';
const env: Env = { FRONTEND_ORIGINS: ORIGIN, DB: createTestDb() };

const call = (method: string, path: string) =>
  worker.fetch(
    new Request(`https://api.test${path}`, { method, headers: { Origin: ORIGIN } }),
    env,
  );

describe('parseId', () => {
  it('эерэг бүхэл тоо л (10 оронгоос ихгүй)', () => {
    expect(parseId('1')).toBe(1);
    expect(parseId('4294967295')).toBe(4294967295);
    for (const bad of ['0', '-1', '1.5', 'abc', '01', '12345678901', '']) {
      expect(parseId(bad)).toBeNull();
    }
  });
});

describe('Router', () => {
  const router = new Router([
    { path: '/api/things/:thingId', handlers: { GET: () => new Response('ok') } },
  ]);

  it('замын параметрийг тоо болгоно', () => {
    const match = router.match('GET', '/api/things/7');
    expect(match.kind === 'found' && match.params).toEqual({ thingId: 7 });
  });

  it('буруу id → 400 (method-оос өмнө), буруу method → 405, мэдэгдэхгүй зам → no-route', () => {
    const errorOf = (method: string, path: string) => {
      try {
        router.match(method, path);
        return null;
      } catch (error) {
        return error instanceof ApiError ? [error.status, error.message] : error;
      }
    };
    expect(errorOf('GET', '/api/things/x')).toEqual([400, 'Invalid thing id']);
    expect(errorOf('POST', '/api/things/x')).toEqual([400, 'Invalid thing id']);
    expect(errorOf('POST', '/api/things/7')).toEqual([405, 'Method not allowed']);
    expect(router.match('GET', '/api/nothing')).toEqual({ kind: 'no-route' });
  });
});

describe('Хүсэлтийн pipeline (app.ts)', () => {
  it('алдаа бүр ижил хэлбэртэй: { error } + CORS толгой', async () => {
    for (const [method, path, status] of [
      ['GET', '/api/nope', 404],
      ['POST', '/api/nope', 405],
      ['GET', '/api/buildings/abc', 400],
      ['DELETE', '/api/buildings/1', 405],
      ['GET', '/api/buildings/999', 404],
    ] as const) {
      const response = await call(method, path);
      expect(response.status).toBe(status);
      expect(response.headers.get('Content-Type')).toContain('application/json');
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
      expect(Object.keys((await response.json()) as object)).toEqual(['error']);
    }
  });

  it('бүх маршрутад id-г method-оос өмнө шалгана', async () => {
    expect((await call('POST', '/api/buildings/abc')).status).toBe(400);
    expect((await call('PUT', '/api/buildings/1/readings/abc')).status).toBe(400);
    expect((await call('PATCH', '/api/buildings/1/sensors/abc')).status).toBe(400);
    expect((await call('PUT', '/api/buildings/1/readings/1')).status).toBe(405);
  });

  it('OPTIONS (preflight) → 204, мэдэгдэхгүй замд ч', async () => {
    const response = await call('OPTIONS', '/api/anything');
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
  });
});
