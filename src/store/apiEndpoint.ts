// Backend (Cloudflare Worker, D105)-ийн хаяг ба харуулах барилга — бүх feature-ийн REST adapter нэг газраас уншина
// (feature хооронд импорт хориотой, §9.3).
//
// Monolith (D132): frontend-ийг API-тай нэг Worker буцаадаг тул анхдагч хаяг нь хоосон — `/api/...` гэж хуудасныхаа
// хаяг руу (same-origin) дуудна, CORS хэрэггүй. Локал `npm run dev` (Vite)-д `/api`-г Vite өөрөө Worker руу дамжуулна
// (vite.config.ts → server.proxy). Өөр хаягтай backend руу шууд дуудах бол `.env.local`-д `VITE_API_URL=...`.

export const API_URL = import.meta.env.VITE_API_URL ?? '';

/**
 * Харуулах барилгын тоон id (D107; өгөгдлийн сангийн `buildings.id`). Одоогоор нэг барилга (seed-ийн 1);
 * өөр барилга харуулах бол `.env.local`-д `VITE_BUILDING_ID=2` гэж бичнэ.
 */
export const BUILDING_ID = Number(import.meta.env.VITE_BUILDING_ID ?? '1');
