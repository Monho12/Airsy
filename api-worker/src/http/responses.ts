// Хариу үүсгэгчид — бүх хариу эндээс гарна, тиймээс хэлбэр нь нэг: JSON, CORS толгойтой, алдаа нь `{ error }`.
import { corsHeaders } from './cors';

/** Нэмэлт толгойтой хоосон биш хариу */
type ExtraHeaders = Record<string, string>;

function withHeaders(origin: string | null, extra: ExtraHeaders): Headers {
  const headers = corsHeaders(origin);
  for (const [name, value] of Object.entries(extra)) headers.set(name, value);
  return headers;
}

/** Аль хэдийн JSON бичвэр болсон биеийг буцаана (cache-аас ирсэн тохиргоог дахин serialize хийхгүй, D111) */
export function jsonText(
  body: string,
  status: number,
  origin: string | null,
  extra: ExtraHeaders = {},
): Response {
  const headers = withHeaders(origin, extra);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(body, { status, headers });
}

/** Объектыг JSON болгож буцаана */
export function json(body: unknown, status: number, origin: string | null): Response {
  return jsonText(JSON.stringify(body), status, origin);
}

/** Алдааны нэгдсэн хэлбэр: `{ "error": "..." }` */
export function errorJson(status: number, message: string, origin: string | null): Response {
  return json({ error: message }, status, origin);
}

/** Биегүй хариу (204 — устгасан, 304 — өөрчлөгдөөгүй) */
export function empty(
  status: 204 | 304,
  origin: string | null,
  extra: ExtraHeaders = {},
): Response {
  return new Response(null, { status, headers: withHeaders(origin, extra) });
}

/** Файлын хариу (давхрын зураг гэх мэт, D133): бие нь stream, төрөл нь `Content-Type` */
export function file(
  body: ReadableStream<Uint8Array>,
  contentType: string,
  origin: string | null,
  extra: ExtraHeaders = {},
): Response {
  const headers = withHeaders(origin, extra);
  headers.set('Content-Type', contentType);
  // Браузер төрлийг өөрөө таамаглахгүй (зургийг HTML гэж уншихгүй)
  headers.set('X-Content-Type-Options', 'nosniff');
  return new Response(body, { status: 200, headers });
}
