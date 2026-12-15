// Давхрын зургийн маршрут (D133): PUT (🔑, бие нь зургийн байтууд), GET (ETag-тэй), DELETE (🔑).
import { requireEditor } from '../http/auth';
import { readBinaryBody } from '../http/request';
import { empty, file, json } from '../http/responses';
import type { Route } from '../http/router';
import {
  MAX_PLAN_BYTES,
  readFloorPlan,
  removeFloorPlan,
  saveFloorPlan,
} from '../services/floorPlans';

export const floorPlanRoutes: Route[] = [
  {
    path: '/api/buildings/:buildingId/floors/:floorId/plan',
    handlers: {
      GET: async ({ request, env, origin, params }) => {
        const result = await readFloorPlan(
          env.DB,
          env.FILES,
          params.buildingId!,
          params.floorId!,
          request.headers.get('If-None-Match'),
        );
        // `no-cache`: браузер хадгална, гэхдээ ашиглахаасаа өмнө ETag-аар шалгуулна (зураг солигдвол шууд шинэ нь)
        const headers = { ETag: result.etag, 'Cache-Control': 'no-cache' };
        if (result.kind === 'not-modified') return empty(304, origin, headers);
        return file(result.body, result.contentType, origin, {
          ...headers,
          'Content-Length': String(result.bytes),
        });
      },
      PUT: async ({ request, env, origin, params }) => {
        requireEditor(request, env);
        const body = await readBinaryBody(request, MAX_PLAN_BYTES);
        const plan = await saveFloorPlan(
          env.DB,
          env.FILES,
          params.buildingId!,
          params.floorId!,
          body,
        );
        return json(plan, 200, origin);
      },
      DELETE: async ({ request, env, origin, params }) => {
        requireEditor(request, env);
        await removeFloorPlan(env.DB, env.FILES, params.buildingId!, params.floorId!);
        return empty(204, origin);
      },
    },
  },
];
