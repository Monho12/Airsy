// AERIS API Worker — Cloudflare Worker дээрх энгийн REST API (D105).
// Static frontend өгөгдлөө эндээс `fetch`-ээр авна. Worker зөвхөн JSON буцаана, HTML хэзээ ч биш.
// Барилгын өгөгдөл D1 өгөгдлийн санд (D107) — frontend өөрөө барилгын өгөгдөлгүй (D106).
// SQL нь `repository.ts`-д; энд зөвхөн маршрут, CORS, хариуны хэлбэр.
import type { D1Database } from './db';
import { BuildingHub } from './hub';
import { lookupBuildingConfig } from './configCache';
import { getBuildingSummary, getConfigVersion, listBuildings } from './repository';
import {
  MAX_COMPRESSED_BYTES,
  getReadingBatch,
  listReadingBatches,
  saveReadingBatch,
} from './readings';
import { createSensor, deleteSensor, listSensors, moveSensor, type SensorResult } from './sensors';

export interface Env {
  /** Зөвшөөрсөн frontend-ийн origin-ууд, таслалаар тусгаарласан (wrangler.jsonc → vars) */
  FRONTEND_ORIGINS: string;
  /** D1 өгөгдлийн сан (wrangler.jsonc → d1_databases, binding "DB") */
  DB: D1Database;
  /**
   * Мэдрэгчийн editor-ын нууц түлхүүр (D109; `wrangler secret put EDITOR_TOKEN`). Тавиагүй бол бичих хүсэлт бүгд 403 —
   * өгөгдлийн санг нийтэд өөрчлүүлэхгүй. Хүсэлт `Authorization: Bearer <түлхүүр>` толгойтой ирнэ.
   */
  EDITOR_TOKEN?: string;
  /** Шууд холболтын төв (D110; wrangler.jsonc → durable_objects). Тестэд байхгүй байж болно. */
  HUB?: HubNamespace;
}

/** Durable Object namespace-ийн бидний хэрэглэдэг хэсэг */
export interface HubNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(input: Request | string, init?: RequestInit): Promise<Response> };
}

// Wrangler Durable Object-ийн классыг main модулиас экспортлохыг шаардана
export { BuildingHub };

/** Бичих хүсэлтийн биеийн дээд хэмжээ (байт) — мэдрэгчийн JSON хэдхэн арван байт */
const MAX_BODY_BYTES = 4096;

/** Хүсэлтийн Origin зөвшөөрөгдсөн бол түүнийг буцаана, үгүй бол null */
function allowedOrigin(request: Request, env: Env): string | null {
  const origin = request.headers.get('Origin');
  if (origin === null) return null;
  const allowed = env.FRONTEND_ORIGINS.split(',').map((item) => item.trim());
  return allowed.includes(origin) ? origin : null;
}

/** CORS толгой: зөвшөөрөгдсөн origin-д л. Бусад тохиолдолд браузер хариуг уншуулахгүй. */
function corsHeaders(origin: string | null): Headers {
  const headers = new Headers();
  if (origin !== null) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    // `If-None-Match`: хуудас тохиргоо өөрчлөгдсөн эсэхийг 304-өөр шалгана (D118, D119) — preflight-д зөвшөөрөхгүй бол
    // браузер хүсэлтийг бүхэлд нь хориглоно
    headers.set(
      'Access-Control-Allow-Headers',
      'Accept, Content-Type, Authorization, X-Client-Id, If-None-Match',
    );
    // Браузер JS-ээс ETag-ийг уншиж болно (D111; HTTP cache өөрөө уншихад шаардлагагүй)
    headers.set('Access-Control-Expose-Headers', 'ETag');
    headers.set('Vary', 'Origin');
  }
  return headers;
}

function json(body: unknown, status: number, origin: string | null): Response {
  return jsonText(JSON.stringify(body), status, origin);
}

/** Аль хэдийн JSON бичвэр болсон биеийг буцаана (cache-аас ирсэн тохиргоог дахин serialize хийхгүй, D111) */
function jsonText(
  body: string,
  status: number,
  origin: string | null,
  extra: Record<string, string> = {},
): Response {
  const headers = corsHeaders(origin);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  for (const [name, value] of Object.entries(extra)) headers.set(name, value);
  return new Response(body, { status, headers });
}

/**
 * Тохиргооны cache-ийн толгой (D111): браузер хариуг хадгална, гэхдээ ашиглах бүрдээ `If-None-Match`-аар шалгуулна
 * (`no-cache`) — editor өөрчилсний дараа хуучин тохиргоо хэзээ ч харагдахгүй.
 */
const CONFIG_CACHE_CONTROL = 'no-cache';

/** `/api/buildings/:id…` замаас тоон id-г задлана. Эерэг бүхэл тоо биш бол null. */
function parseId(text: string): number | null {
  if (!/^[1-9]\d{0,9}$/.test(text)) return null;
  return Number(text);
}

/** Тогтмол хугацааны харьцуулалт — түлхүүрийг тэмдэгт тэмдэгтээр таахад хугацаа ялгарахгүй */
function sameSecret(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    diff |= (a.charCodeAt(index) || 0) ^ (b.charCodeAt(index) || 0);
  }
  return diff === 0;
}

/** Editor-ын эрх: түлхүүр тавиагүй — 403 (editor унтраалттай), буруу/байхгүй — 401, зөв — null */
function editorAuthError(request: Request, env: Env, origin: string | null): Response | null {
  const secret = env.EDITOR_TOKEN;
  if (secret === undefined || secret === '') {
    return json({ error: 'Editing is disabled' }, 403, origin);
  }
  const header = request.headers.get('Authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
  return sameSecret(token, secret) ? null : json({ error: 'Unauthorized' }, 401, origin);
}

/** JSON биеийг уншина; хэт том эсвэл буруу JSON бол алдааны хариу */
async function readJson(
  request: Request,
  origin: string | null,
): Promise<{ ok: true; body: unknown } | { ok: false; response: Response }> {
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
    return { ok: false, response: json({ error: 'Body too large' }, 413, origin) };
  }
  try {
    return { ok: true, body: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, response: json({ error: 'Invalid JSON' }, 400, origin) };
  }
}

const hubStub = (env: Env, buildingId: number) => {
  if (env.HUB === undefined) return null;
  return env.HUB.get(env.HUB.idFromName(String(buildingId)));
};

/**
 * Service event (D110): editor тохиргоог өөрчилсний дараа бусад клиентэд мэдэгдэнэ. Өөрчлөлт хийсэн клиент
 * (`X-Client-Id`) өөрөө аль хэдийн дахин ачаалсан тул түүнд илгээхгүй. Мэдэгдэл амжилтгүй болсон ч өөрчлөлт хадгалагдсан —
 * алдааг хариунд нөлөөлүүлэхгүй.
 */
async function notifyConfigChanged(request: Request, env: Env, buildingId: number): Promise<void> {
  const stub = hubStub(env, buildingId);
  if (stub === null) return;
  try {
    const version = await getConfigVersion(env.DB, buildingId);
    await stub.fetch('https://hub/notify', {
      method: 'POST',
      body: JSON.stringify({
        configVersion: version ?? 0,
        exceptClientId: request.headers.get('X-Client-Id') ?? undefined,
      }),
    });
  } catch (error) {
    console.error(error);
  }
}

function fromResult<T>(result: SensorResult<T>, successStatus: number, origin: string | null) {
  if (!result.ok) return json({ error: result.error }, result.status, origin);
  if (successStatus === 204)
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  return json(result.value, successStatus, origin);
}

const methodNotAllowed = (origin: string | null) =>
  json({ error: 'Method not allowed' }, 405, origin);

async function route(request: Request, env: Env, origin: string | null): Promise<Response> {
  const { pathname } = new URL(request.url);
  const { method } = request;

  // Мэдрэгчийн editor (D109): /api/buildings/:id/sensors ба /api/buildings/:id/sensors/:sensorId
  const sensorMatch = /^\/api\/buildings\/([^/]+)\/sensors(?:\/([^/]+))?$/.exec(pathname);
  if (sensorMatch !== null) {
    const buildingId = parseId(sensorMatch[1] ?? '');
    if (buildingId === null) return json({ error: 'Invalid building id' }, 400, origin);
    const sensorText = sensorMatch[2];

    if (sensorText === undefined) {
      if (method === 'GET') {
        const sensors = await listSensors(env.DB, buildingId);
        return sensors === null
          ? json({ error: 'Building not found' }, 404, origin)
          : json(sensors, 200, origin);
      }
      if (method !== 'POST') return methodNotAllowed(origin);
      const denied = editorAuthError(request, env, origin);
      if (denied !== null) return denied;
      const parsed = await readJson(request, origin);
      if (!parsed.ok) return parsed.response;
      const created = await createSensor(env.DB, buildingId, parsed.body);
      if (created.ok) await notifyConfigChanged(request, env, buildingId);
      return fromResult(created, 201, origin);
    }

    const sensorId = parseId(sensorText);
    if (sensorId === null) return json({ error: 'Invalid sensor id' }, 400, origin);
    if (method !== 'PUT' && method !== 'DELETE') return methodNotAllowed(origin);
    const denied = editorAuthError(request, env, origin);
    if (denied !== null) return denied;
    if (method === 'DELETE') {
      const deleted = await deleteSensor(env.DB, buildingId, sensorId);
      if (deleted.ok) await notifyConfigChanged(request, env, buildingId);
      return fromResult(deleted, 204, origin);
    }
    const parsed = await readJson(request, origin);
    if (!parsed.ok) return parsed.response;
    const moved = await moveSensor(env.DB, buildingId, sensorId, parsed.body);
    if (moved.ok) await notifyConfigChanged(request, env, buildingId);
    return fromResult(moved, 200, origin);
  }

  // Мэдрэгчийн өгөгдлийн шахсан багц (D112): /api/buildings/:id/readings[/:batchId]
  const readingMatch = /^\/api\/buildings\/([^/]+)\/readings(?:\/([^/]+))?$/.exec(pathname);
  if (readingMatch !== null) {
    const buildingId = parseId(readingMatch[1] ?? '');
    if (buildingId === null) return json({ error: 'Invalid building id' }, 400, origin);
    const batchText = readingMatch[2];
    const params = new URL(request.url).searchParams;

    if (batchText !== undefined) {
      if (method !== 'GET') return methodNotAllowed(origin);
      const batchId = parseId(batchText);
      if (batchId === null) return json({ error: 'Invalid batch id' }, 400, origin);
      return fromResult(
        await getReadingBatch(env.DB, buildingId, batchId, params.get('sensor')),
        200,
        origin,
      );
    }
    if (method === 'GET') {
      const limitText = params.get('limit') ?? '20';
      const limit = /^\d{1,3}$/.test(limitText)
        ? Math.min(100, Math.max(1, Number(limitText)))
        : 20;
      const batches = await listReadingBatches(env.DB, buildingId, limit);
      return batches === null
        ? json({ error: 'Building not found' }, 404, origin)
        : json(batches, 200, origin);
    }
    if (method !== 'POST') return methodNotAllowed(origin);
    const denied = editorAuthError(request, env, origin);
    if (denied !== null) return denied;
    // Content-Length-ээр эрт татгалзана (бүтэн биеийг уншихгүй); дараа нь бодит хэмжээгээр дахин шалгана
    const declared = Number(request.headers.get('Content-Length') ?? '0');
    if (declared > MAX_COMPRESSED_BYTES) return json({ error: 'Body too large' }, 413, origin);
    const body = new Uint8Array(await request.arrayBuffer());
    return fromResult(await saveReadingBatch(env.DB, buildingId, body), 201, origin);
  }

  // Бусад зам бүгд зөвхөн уншина
  if (method !== 'GET') return methodNotAllowed(origin);

  // Шууд холболт (D110): /api/buildings/:id/ws — WebSocket upgrade-ийг барилгын Durable Object руу дамжуулна
  const wsMatch = /^\/api\/buildings\/([^/]+)\/ws$/.exec(pathname);
  if (wsMatch !== null) {
    const buildingId = parseId(wsMatch[1] ?? '');
    if (buildingId === null) return json({ error: 'Invalid building id' }, 400, origin);
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return json({ error: 'Expected WebSocket upgrade' }, 426, origin);
    }
    // WebSocket-д CORS үйлчлэхгүй тул Origin-ийг өөрсдөө шалгана (бусад сайтаас холбогдохыг хориглоно)
    if (origin === null) return json({ error: 'Origin not allowed' }, 403, origin);
    const stub = hubStub(env, buildingId);
    if (stub === null) return json({ error: 'Realtime is not configured' }, 503, origin);
    const version = await getConfigVersion(env.DB, buildingId);
    if (version === null) return json({ error: 'Building not found' }, 404, origin);
    return stub.fetch(new Request(`https://hub/connect?configVersion=${version}`, request));
  }

  if (pathname === '/api') return json({ message: 'AERIS API Worker' }, 200, origin);
  if (pathname === '/api/health') return json({ ok: true }, 200, origin);
  if (pathname === '/api/buildings') return json(await listBuildings(env.DB), 200, origin);

  // /api/buildings/:id ба /api/buildings/:id/config
  const match = /^\/api\/buildings\/([^/]+)(\/config)?$/.exec(pathname);
  if (match !== null) {
    const buildingId = parseId(match[1] ?? '');
    if (buildingId === null) return json({ error: 'Invalid building id' }, 400, origin);

    if (match[2] === '/config') {
      const lookup = await lookupBuildingConfig(
        env.DB,
        buildingId,
        request.headers.get('If-None-Match'),
      );
      if (lookup.kind === 'missing') return json({ error: 'Building not found' }, 404, origin);
      const cacheHeaders = { ETag: lookup.etag, 'Cache-Control': CONFIG_CACHE_CONTROL };
      if (lookup.kind === 'not-modified') {
        const headers = corsHeaders(origin);
        for (const [name, value] of Object.entries(cacheHeaders)) headers.set(name, value);
        return new Response(null, { status: 304, headers });
      }
      return jsonText(lookup.body, 200, origin, cacheHeaders);
    }
    const summary = await getBuildingSummary(env.DB, buildingId);
    return summary === null
      ? json({ error: 'Building not found' }, 404, origin)
      : json(summary, 200, origin);
  }

  return json({ error: 'Not found' }, 404, origin);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = allowedOrigin(request, env);

    // Браузерын урьдчилсан (preflight) хүсэлт
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    try {
      return await route(request, env, origin);
    } catch (error) {
      // Өгөгдлийн сангийн алдааг дотоод мэдээлэлгүйгээр 500 болгоно (лог-д бүтнээр)
      console.error(error);
      return json({ error: 'Internal error' }, 500, origin);
    }
  },
};
