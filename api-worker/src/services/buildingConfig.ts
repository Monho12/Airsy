// Барилгын тохиргооны cache (D111). `/config` бол хамгийн их хугацаа, D1-ийн мөр унших зардал иддэг query:
// 5 SELECT, ~600 мөр, 453 мэдрэгчийн JSON угсралт. Тохиргоо зөвхөн editor-оор өөрчлөгдөх бөгөөд өөрчлөлт бүр
// `config_version`-ийг нэмэгдүүлдэг тул хувилбар нь cache-ийн түлхүүр болно:
//   1) Браузер өмнөх хариугаа хадгалж, `If-None-Match`-аар асууна → хувилбар ижил бол 304, бие байхгүй (1 мөр уншина).
//   2) Isolate-ийн санах ойд сүүлд угсарсан JSON бичвэр → өөр браузер ижил хувилбар асуувал дахин угсрахгүй.
//   3) Аль нь ч таарахгүй бол л бүтэн угсралт.
import type { D1Database } from '../db/d1';
import { getConfigVersion, loadBuildingConfig } from '../db/buildings';

export type ConfigLookup =
  | { kind: 'missing' }
  | { kind: 'not-modified'; etag: string }
  | { kind: 'body'; etag: string; body: string; source: 'memory' | 'database' };

interface CacheEntry {
  version: number;
  body: string;
}

/**
 * Өгөгдлийн сангийн binding бүрт тусдаа cache. Worker-ийн isolate хүсэлтүүдийн хооронд модулийн хувьсагчийг хадгалдаг;
 * WeakMap тул binding солигдвол (эсвэл тест бүр шинэ өгөгдлийн сантай бол) хуучин cache хэзээ ч холилдохгүй.
 */
const cacheByDb = new WeakMap<D1Database, Map<number, CacheEntry>>();

/** Хувилбараас ETag — барилгын id ба хувилбар хоёулаа орно (өөр барилгын ETag таарахгүй) */
export function configEtag(buildingId: number, version: number): string {
  return `"cfg-${buildingId}-${version}"`;
}

/** `If-None-Match` толгойд энэ ETag байгаа эсэх (жагсаалт, сул `W/` угтвар, `*`-ийг ойлгоно) */
export function etagMatches(header: string | null, etag: string): boolean {
  if (header === null) return false;
  return header
    .split(',')
    .map((item) => item.trim().replace(/^W\//, ''))
    .some((item) => item === '*' || item === etag);
}

export async function lookupBuildingConfig(
  db: D1Database,
  buildingId: number,
  ifNoneMatch: string | null,
): Promise<ConfigLookup> {
  const version = await getConfigVersion(db, buildingId);
  if (version === null) return { kind: 'missing' };

  const etag = configEtag(buildingId, version);
  if (etagMatches(ifNoneMatch, etag)) return { kind: 'not-modified', etag };

  let cache = cacheByDb.get(db);
  if (cache === undefined) {
    cache = new Map();
    cacheByDb.set(db, cache);
  }
  const cached = cache.get(buildingId);
  if (cached !== undefined && cached.version === version) {
    return { kind: 'body', etag, body: cached.body, source: 'memory' };
  }

  const loaded = await loadBuildingConfig(db, buildingId);
  if (loaded === null) return { kind: 'missing' };
  // Хувилбарыг batch-ийн өөрийн мөрөөс авна: хоёр query-ийн хооронд editor өөрчилсөн бол шинэ өгөгдөл хуучин
  // хувилбарын нэрээр хадгалагдахгүй
  const body = JSON.stringify(loaded.config);
  cache.set(buildingId, { version: loaded.version, body });
  return {
    kind: 'body',
    etag: configEtag(buildingId, loaded.version),
    body,
    source: 'database',
  };
}
