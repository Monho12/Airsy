// Backend (Cloudflare Worker, D105)-ийн хаяг ба харуулах барилга — бүх feature-ийн REST adapter нэг газраас уншина
// (feature хооронд импорт хориотой, §9.3).
//
// Monolith (D132): frontend-ийг API-тай нэг Worker буцаадаг тул анхдагч хаяг нь хоосон — `/api/...` гэж хуудасныхаа
// хаяг руу (same-origin) дуудна, CORS хэрэггүй. Локал `npm run dev` (Vite)-д `/api`-г Vite өөрөө Worker руу дамжуулна
// (vite.config.ts → server.proxy). Өөр хаягтай backend руу шууд дуудах бол `.env.local`-д `VITE_API_URL=...`.

export const API_URL = import.meta.env.VITE_API_URL ?? '';

/** URL-ийн параметр: `?building=2` — аль барилгыг харуулахыг заана (D136) */
export const BUILDING_QUERY_PARAM = 'building';

/** Анхдагч барилга: `.env.local`-ийн `VITE_BUILDING_ID` (D107), байхгүй бол seed-ийн 1 */
const DEFAULT_BUILDING_ID = Number(import.meta.env.VITE_BUILDING_ID ?? '1');

/**
 * Хаягийн `?building=` параметрээс барилгын тоон id (өгөгдлийн сангийн `buildings.id`). Эерэг бүхэл тоо биш бол
 * анхдагч. Цэвэр функц — тестлэхэд хялбар.
 */
export function parseBuildingId(search: string, fallback = DEFAULT_BUILDING_ID): number {
  const text = new URLSearchParams(search).get(BUILDING_QUERY_PARAM);
  return text !== null && /^[1-9]\d{0,9}$/.test(text) ? Number(text) : fallback;
}

/**
 * Харуулах барилгын тоон id (D107, D136). Хаягаас нэг удаа уншина: барилга солиход хуудас шинэ хаягаар дахин
 * ачаалагдана (`buildingHref`) — симуляци, шууд холболт, өгөгдөл бичигч бүгд шинэ барилгаар цэвэрхэн эхэлнэ.
 * Хаяг хадгалагдана: хуудсыг refresh хийсэн ч, хаягийг хуваалцсан ч ижил барилга нээгдэнэ.
 */
export const BUILDING_ID = parseBuildingId(
  typeof window === 'undefined' ? '' : window.location.search,
);

/** Тухайн барилгыг нээх хаяг: одоогийн хаягийн бусад параметрийг хэвээр, зөвхөн `building`-ийг солино */
export function buildingHref(buildingId: number, current = window.location.href): string {
  const url = new URL(current);
  url.searchParams.set(BUILDING_QUERY_PARAM, String(buildingId));
  return `${url.pathname}${url.search}${url.hash}`;
}
