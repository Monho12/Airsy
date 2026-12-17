// Барилгын маршрут (D107, D111, D136): жагсаалт, шинэ барилга (🔑), товч мэдээлэл, бүтэн тохиргоо (ETag-тэй).
import { requireEditor } from '../http/auth';
import { readJsonBody } from '../http/request';
import { empty, json, jsonText } from '../http/responses';
import type { Route } from '../http/router';
import { lookupBuildingConfig } from '../services/buildingConfig';
import { createBuilding, getBuildingSummary, listBuildings } from '../services/buildings';
import { ApiError } from '../errors';

/**
 * Тохиргооны cache-ийн толгой (D111): браузер хариуг хадгална, гэхдээ ашиглах бүрдээ `If-None-Match`-аар шалгуулна
 * (`no-cache`) — editor өөрчилсний дараа хуучин тохиргоо хэзээ ч харагдахгүй.
 */
const CONFIG_CACHE_CONTROL = 'no-cache';

export const buildingRoutes: Route[] = [
  {
    path: '/api/buildings',
    handlers: {
      GET: async ({ env, origin }) => json(await listBuildings(env.DB), 200, origin),
      // Вэбээс шинэ барилга (D136): `{ name, floorCount }` → 201 `{ id, code, name, floorCount }`
      POST: async ({ request, env, origin }) => {
        requireEditor(request, env);
        return json(await createBuilding(env.DB, await readJsonBody(request)), 201, origin);
      },
    },
  },
  {
    path: '/api/buildings/:buildingId',
    handlers: {
      GET: async ({ env, origin, params }) =>
        json(await getBuildingSummary(env.DB, params.buildingId!), 200, origin),
    },
  },
  {
    path: '/api/buildings/:buildingId/config',
    handlers: {
      GET: async ({ request, env, origin, params }) => {
        const lookup = await lookupBuildingConfig(
          env.DB,
          params.buildingId!,
          request.headers.get('If-None-Match'),
        );
        if (lookup.kind === 'missing') throw new ApiError(404, 'Building not found');
        const cacheHeaders = { ETag: lookup.etag, 'Cache-Control': CONFIG_CACHE_CONTROL };
        if (lookup.kind === 'not-modified') return empty(304, origin, cacheHeaders);
        return jsonText(lookup.body, 200, origin, cacheHeaders);
      },
    },
  },
];
