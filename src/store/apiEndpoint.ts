// Backend (Cloudflare Worker, D105)-ийн хаяг ба харуулах барилга — бүх feature-ийн REST adapter нэг газраас уншина
// (feature хооронд импорт хориотой, §9.3). Локал `wrangler dev`-ээр турших бол `.env.local`-д
// `VITE_API_URL=http://127.0.0.1:8787` гэж бичнэ.

/** Deploy хийсэн API Worker (D105) */
export const DEFAULT_API_URL = 'https://aeris-api.oorgilmojo.workers.dev';
export const API_URL = import.meta.env.VITE_API_URL ?? DEFAULT_API_URL;

/**
 * Харуулах барилгын тоон id (D107; өгөгдлийн сангийн `buildings.id`). Одоогоор нэг барилга (seed-ийн 1);
 * өөр барилга харуулах бол `.env.local`-д `VITE_BUILDING_ID=2` гэж бичнэ.
 */
export const BUILDING_ID = Number(import.meta.env.VITE_BUILDING_ID ?? '1');
