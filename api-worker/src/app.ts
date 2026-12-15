// Хүсэлт бүрийн нэг зам (pipeline):
//   1) CORS: Origin зөвшөөрөгдсөн эсэх; OPTIONS (preflight) бол шууд 204
//   2) Router: зам → id шалгалт (400) → method (405) → handler
//   3) Handler: эрх (401/403) → бие (400/413) → service (бизнес логик) → db (SQL)
//   4) Алдаа: `ApiError` → `{ error }` өөрийн статустай; бусад бүх алдаа → 500, дотоод мэдээлэлгүй (лог-д бүтнээр)
import type { Env } from './env';
import { ApiError } from './errors';
import { allowedOrigin, corsHeaders } from './http/cors';
import { errorJson } from './http/responses';
import { Router } from './http/router';
import { routes } from './routes';

const router = new Router(routes);

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const origin = allowedOrigin(request, env);

  // Браузерын урьдчилсан (preflight) хүсэлт
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }

  try {
    const url = new URL(request.url);
    const match = router.match(request.method, url.pathname);
    if (match.kind === 'no-route') {
      // Мэдэгдэхгүй зам: унших бол 404, бусад method бол 405 (API зөвхөн доорх замуудад бичихийг зөвшөөрнө)
      return request.method === 'GET'
        ? errorJson(404, 'Not found', origin)
        : errorJson(405, 'Method not allowed', origin);
    }
    return await match.handler({ request, env, url, origin, params: match.params });
  } catch (error) {
    if (error instanceof ApiError) return errorJson(error.status, error.message, origin);
    console.error(error);
    return errorJson(500, 'Internal error', origin);
  }
}
