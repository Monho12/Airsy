// Мэдрэгчийн өгөгдлийн шахсан багцын маршрут (D112). Бичих нь 🔑, бие нь binary (deflate-raw).
import { requireEditor } from '../http/auth';
import { parseLimit, readBinaryBody } from '../http/request';
import { json } from '../http/responses';
import type { Route } from '../http/router';
import {
  MAX_COMPRESSED_BYTES,
  getReadingBatch,
  listReadingBatches,
  saveReadingBatch,
} from '../services/readings';

export const readingRoutes: Route[] = [
  {
    path: '/api/buildings/:buildingId/readings',
    handlers: {
      GET: async ({ env, origin, params, url }) => {
        const limit = parseLimit(url.searchParams.get('limit'), 20, 100);
        return json(await listReadingBatches(env.DB, params.buildingId!, limit), 200, origin);
      },
      POST: async ({ request, env, origin, params }) => {
        requireEditor(request, env);
        const body = await readBinaryBody(request, MAX_COMPRESSED_BYTES);
        return json(
          await saveReadingBatch(env.DB, env.FILES, params.buildingId!, body),
          201,
          origin,
        );
      },
    },
  },
  {
    path: '/api/buildings/:buildingId/readings/:batchId',
    handlers: {
      GET: async ({ env, origin, params, url }) => {
        const sensor = url.searchParams.get('sensor');
        const batch = await getReadingBatch(
          env.DB,
          env.FILES,
          params.buildingId!,
          params.batchId!,
          sensor,
        );
        return json(batch, 200, origin);
      },
    },
  },
];
