// CORS: зөвшөөрсөн frontend-ийн origin-д л хариуг браузер уншина. Бусад сайт API-г дуудаж чадна, гэхдээ хариуг нь
// браузер JS-д өгөхгүй.
// Monolith (D132): production-д frontend ба API нэг хаягтай (same-origin) тул CORS огт хэрэггүй. Гэхдээ браузер
// WebSocket болон бичих хүсэлтэд ч өөрийн `Origin`-оо илгээдэг — тиймээс Worker-ийн өөрийн хаягийг үргэлж зөвшөөрнө.
// `FRONTEND_ORIGINS` нь зөвхөн өөр хаягаас (локал Vite 5173, хуучин Pages) дуудахад.
import type { Env } from '../env';

/** Хүсэлтийн Origin зөвшөөрөгдсөн бол түүнийг буцаана, үгүй бол null */
export function allowedOrigin(request: Request, env: Env): string | null {
  const origin = request.headers.get('Origin');
  if (origin === null) return null;
  if (origin === new URL(request.url).origin) return origin;
  const allowed = env.FRONTEND_ORIGINS.split(',').map((item) => item.trim());
  return allowed.includes(origin) ? origin : null;
}

/** CORS толгой: зөвшөөрөгдсөн origin-д л. Бусад тохиолдолд хоосон. */
export function corsHeaders(origin: string | null): Headers {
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
