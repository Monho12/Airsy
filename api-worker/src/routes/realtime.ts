// Шууд холболт (D110): /api/buildings/:id/ws — WebSocket upgrade-ийг барилгын Durable Object руу дамжуулна.
import { ApiError } from '../errors';
import type { Route } from '../http/router';
import { connectToHub } from '../services/realtime';

export const realtimeRoutes: Route[] = [
  {
    path: '/api/buildings/:buildingId/ws',
    handlers: {
      GET: ({ request, env, origin, params }) => {
        if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
          throw new ApiError(426, 'Expected WebSocket upgrade');
        }
        // WebSocket-д CORS үйлчлэхгүй тул Origin-ийг өөрсдөө шалгана (бусад сайтаас холбогдохыг хориглоно)
        if (origin === null) throw new ApiError(403, 'Origin not allowed');
        return connectToHub(env, params.buildingId!, request);
      },
    },
  },
];
