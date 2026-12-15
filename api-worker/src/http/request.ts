// Хүсэлтийн биеийг аюулгүй унших туслахууд — хэмжээг шалгаад, буруу бол `ApiError` шиднэ.
import { ApiError } from '../errors';

/** JSON биеийн дээд хэмжээ (байт) — мэдрэгчийн JSON хэдхэн арван байт */
export const MAX_JSON_BYTES = 4096;

/** JSON биеийг уншина: хэт том — 413, буруу JSON — 400 */
export async function readJsonBody(request: Request): Promise<unknown> {
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_JSON_BYTES) {
    throw new ApiError(413, 'Body too large');
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ApiError(400, 'Invalid JSON');
  }
}

/**
 * Binary биеийг уншина. `Content-Length`-ээр эрт татгалзана (бүтэн биеийг уншихгүй); бодит хэмжээг үйлчилгээ дахин
 * шалгана.
 */
export async function readBinaryBody(request: Request, maxBytes: number): Promise<Uint8Array> {
  const declared = Number(request.headers.get('Content-Length') ?? '0');
  if (declared > maxBytes) throw new ApiError(413, 'Body too large');
  return new Uint8Array(await request.arrayBuffer());
}

/** `?limit=` — 1…max бүхэл тоо; буруу эсвэл байхгүй бол анхдагч */
export function parseLimit(text: string | null, fallback: number, max: number): number {
  if (text === null || !/^\d{1,3}$/.test(text)) return fallback;
  return Math.min(max, Math.max(1, Number(text)));
}
