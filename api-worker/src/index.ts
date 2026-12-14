// AERIS API Worker — Cloudflare Worker дээрх энгийн REST API (D105).
// Static frontend өгөгдлөө эндээс `fetch`-ээр авна. Worker зөвхөн JSON буцаана, HTML хэзээ ч биш.
// Барилгын өгөгдөл D1 өгөгдлийн санд (D107) — frontend өөрөө барилгын өгөгдөлгүй (D106).
// SQL нь `repository.ts`-д; энд зөвхөн маршрут, CORS, хариуны хэлбэр.
import type { D1Database } from './db';
import { getBuildingSummary, listBuildings, loadBuildingConfig } from './repository';

export interface Env {
  /** Зөвшөөрсөн frontend-ийн origin-ууд, таслалаар тусгаарласан (wrangler.jsonc → vars) */
  FRONTEND_ORIGINS: string;
  /** D1 өгөгдлийн сан (wrangler.jsonc → d1_databases, binding "DB") */
  DB: D1Database;
}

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
    headers.set('Access-Control-Allow-Methods', 'GET, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Accept, Content-Type');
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

async function route(pathname: string, env: Env, origin: string | null): Promise<Response> {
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
    if (request.method !== 'GET') {
      return json({ error: 'Method not allowed' }, 405, origin);
    }

    const { pathname } = new URL(request.url);
    try {
      return await route(pathname, env, origin);
    } catch (error) {
      // Өгөгдлийн сангийн алдааг дотоод мэдээлэлгүйгээр 500 болгоно (лог-д бүтнээр)
      console.error(error);
      return json({ error: 'Internal error' }, 500, origin);
    }
  },
};
