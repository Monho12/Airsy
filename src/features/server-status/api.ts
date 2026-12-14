// Backend (Cloudflare Worker, D105)-ийн REST API-тай ярих жижиг adapter.
// Компонент `fetch`-ийг шууд дуудахгүй — зөвхөн энэ файлаар дамжина.
// Хаяг ба барилгын id: `store/apiEndpoint.ts` (мэдрэгчийн editor-той хуваалцана, D109).
import type { BuildingConfig } from '@/domain/config/building';

import { API_URL, BUILDING_ID } from '@/store/apiEndpoint';

export { API_URL, BUILDING_ID, DEFAULT_API_URL } from '@/store/apiEndpoint';

/**
 * Барилгын БҮТЭН тохиргоог серверээс авна (D106, D107: D1 өгөгдлийн сангаас) — frontend өөрөө барилгын өгөгдөлгүй.
 * Хэлбэр нь буруу бол throw хийнэ (буруу өгөгдлөөр симуляци эхлүүлэхгүй). ETag-ийг өөрчлөлт ажиглахад (D118) хадгална.
 */
export async function fetchBuildingConfig(signal?: AbortSignal): Promise<BuildingConfig> {
  const response = await fetch(`${API_URL}/api/buildings/${BUILDING_ID}/config`, {
    signal,
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const body: unknown = await response.json();
  if (!isBuildingConfig(body)) throw new Error('Серверээс ирсэн барилгын тохиргоо буруу хэлбэртэй');
  lastConfigEtag = response.headers.get('ETag');
  return body;
}

/** Сүүлд ачаалсан тохиргооны ETag (D111) — сервер өгөөгүй бол null */
let lastConfigEtag: string | null = null;

/**
 * ETag (`"cfg-{барилга}-{хувилбар}"`, api-worker/src/configCache.ts)-аас тохиргооны хувилбар. Танихгүй хэлбэр бол null.
 * Шууд холболт (D110) аль хувилбарыг ачаалсныг мэдэхэд хэрэглэнэ (D123).
 */
export function configVersionFromEtag(etag: string | null): number | null {
  const match = etag === null ? null : /^(?:W\/)?"cfg-\d+-(\d+)"$/.exec(etag);
  return match === null ? null : Number(match[1]);
}

/** Сүүлд ачаалсан тохиргооны хувилбар (ETag-аас); мэдэгдэхгүй бол null */
export function loadedConfigVersion(): number | null {
  return configVersionFromEtag(lastConfigEtag);
}

/**
 * Тохиргоо сүүлд ачаалснаас хойш өөрчлөгдсөн эсэх (D118). `If-None-Match`-тай, браузерын HTTP cache-гүй (`no-store`) —
 * 304 бол ижил. ETag мэдэгдэхгүй бол өөрчлөгдөөгүй гэж үзнэ (шалгах боломжгүй).
 */
export async function hasBuildingConfigChanged(signal?: AbortSignal): Promise<boolean> {
  if (lastConfigEtag === null) return false;
  const response = await fetch(`${API_URL}/api/buildings/${BUILDING_ID}/config`, {
    signal,
    cache: 'no-store',
    headers: { Accept: 'application/json', 'If-None-Match': lastConfigEtag },
  });
  if (response.status === 304) return false;
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  // Биеийг уншихгүй — дахин ачаалах нь `fetchBuildingConfig`-оор (шалгалттай) хийгдэнэ
  await response.body?.cancel();
  return response.headers.get('ETag') !== lastConfigEtag;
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
