// AERIS API Worker — Cloudflare Worker дээрх энгийн REST API (D105).
// Static frontend өгөгдлөө эндээс `fetch`-ээр авна. Worker зөвхөн JSON буцаана, HTML хэзээ ч биш.
// Барилгын өгөгдөл D1 өгөгдлийн санд (D107) — frontend өөрөө барилгын өгөгдөлгүй (D106).
// SQL нь `repository.ts`-д; энд зөвхөн маршрут, CORS, хариуны хэлбэр.
import type { D1Database } from './db';
import { getBuildingSummary, listBuildings, loadBuildingConfig } from './repository';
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
}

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
    headers.set('Access-Control-Allow-Headers', 'Accept, Content-Type, Authorization');
    headers.set('Vary', 'Origin');
  }
  return headers;
}

function json(body: unknown, status: number, origin: string | null): Response {
  const headers = corsHeaders(origin);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(body), { status, headers });
}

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
      return fromResult(await createSensor(env.DB, buildingId, parsed.body), 201, origin);
    }

    const sensorId = parseId(sensorText);
    if (sensorId === null) return json({ error: 'Invalid sensor id' }, 400, origin);
    if (method !== 'PUT' && method !== 'DELETE') return methodNotAllowed(origin);
    const denied = editorAuthError(request, env, origin);
    if (denied !== null) return denied;
    if (method === 'DELETE') {
      return fromResult(await deleteSensor(env.DB, buildingId, sensorId), 204, origin);
    }
    const parsed = await readJson(request, origin);
    if (!parsed.ok) return parsed.response;
    return fromResult(await moveSensor(env.DB, buildingId, sensorId, parsed.body), 200, origin);
  }

  // Бусад зам бүгд зөвхөн уншина
  if (method !== 'GET') return methodNotAllowed(origin);

  if (pathname === '/api') return json({ message: 'AERIS API Worker' }, 200, origin);
  if (pathname === '/api/health') return json({ ok: true }, 200, origin);
  if (pathname === '/api/buildings') return json(await listBuildings(env.DB), 200, origin);

  // /api/buildings/:id ба /api/buildings/:id/config
  const match = /^\/api\/buildings\/([^/]+)(\/config)?$/.exec(pathname);
  if (match !== null) {
    const buildingId = parseId(match[1] ?? '');
    if (buildingId === null) return json({ error: 'Invalid building id' }, 400, origin);

    if (match[2] === '/config') {
      const loaded = await loadBuildingConfig(env.DB, buildingId);
      return loaded === null
        ? json({ error: 'Building not found' }, 404, origin)
        : json(loaded.config, 200, origin);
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
