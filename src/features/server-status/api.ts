// Backend (Cloudflare Worker, D105)-ийн REST API-тай ярих жижиг adapter.
// Компонент `fetch`-ийг шууд дуудахгүй — зөвхөн энэ файлаар дамжина.
// Хаяг: анхдагчаар Cloudflare-д deploy хийсэн Worker. Локал `wrangler dev`-ээр турших бол `.env.local`-д
// `VITE_API_URL=http://127.0.0.1:8787` гэж бичнэ.
import type { BuildingConfig } from '@/domain/config/building';

/** Deploy хийсэн API Worker (D105) */
export const DEFAULT_API_URL = 'https://aeris-api.oorgilmojo.workers.dev';
export const API_URL = import.meta.env.VITE_API_URL ?? DEFAULT_API_URL;

/**
 * Харуулах барилгын тоон id (D107; өгөгдлийн сангийн `buildings.id`). Одоогоор нэг барилга (seed-ийн 1);
 * өөр барилга харуулах бол `.env.local`-д `VITE_BUILDING_ID=2` гэж бичнэ.
 */
export const BUILDING_ID = Number(import.meta.env.VITE_BUILDING_ID ?? '1');

/** GET /api/buildings/:id-ийн хариу (api-worker/src/repository.ts-тэй ижил хэлбэр) */
export interface BuildingInfo {
  /** Өгөгдлийн сангийн тоон id */
  id: number;
  /** §5.2-ын тогтвортой нэр, жишээ нь 'aeris-tower' */
  code: string;
  name: string;
  floorCount: number;
  floors: {
    id: number;
    code: string;
    level: number;
    name: string;
    usage: string;
    areaCount: number;
  }[];
}

/** Барилгын товч мэдээллийг серверээс авна. HTTP алдаа эсвэл сүлжээний алдаа бол throw хийнэ. */
export async function fetchBuildingInfo(signal?: AbortSignal): Promise<BuildingInfo> {
  return (await getJson(`/api/buildings/${BUILDING_ID}`, signal)) as BuildingInfo;
}

/**
 * Барилгын БҮТЭН тохиргоог серверээс авна (D106, D107: D1 өгөгдлийн сангаас) — frontend өөрөө барилгын өгөгдөлгүй.
 * Хэлбэр нь буруу бол throw хийнэ (буруу өгөгдлөөр симуляци эхлүүлэхгүй).
 */
export async function fetchBuildingConfig(signal?: AbortSignal): Promise<BuildingConfig> {
  const body = await getJson(`/api/buildings/${BUILDING_ID}/config`, signal);
  if (!isBuildingConfig(body)) throw new Error('Серверээс ирсэн барилгын тохиргоо буруу хэлбэртэй');
  return body;
}

async function getJson(path: string, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(`${API_URL}${path}`, {
    signal,
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

/** Хамгийн бага шалгалт: гол хэсгүүд байгаа эсэх (бүрэн schema шалгалт — §15.3-ын ирээдүй) */
function isBuildingConfig(value: unknown): value is BuildingConfig {
  if (typeof value !== 'object' || value === null) return false;
  const config = value as Partial<Record<keyof BuildingConfig, unknown>>;
  const building = config.building as { floorIds?: unknown } | undefined;
  return (
    typeof building === 'object' &&
    Array.isArray(building.floorIds) &&
    building.floorIds.length > 0 &&
    ['floors', 'areas', 'sensors', 'devices'].every(
      (key) => typeof config[key as keyof BuildingConfig] === 'object',
    )
  );
}
