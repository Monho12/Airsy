// Мэдрэгчийн editor-ын маршрут (D109). Унших нь нээлттэй, бичих нь 🔑 (`requireEditor`).
// Амжилттай өөрчлөлтийн дараа бусад клиентэд WebSocket-оор мэдэгдэнэ (D110).
import { requireEditor } from '../http/auth';
import { readJsonBody } from '../http/request';
import { empty, json } from '../http/responses';
import type { RequestContext, Route } from '../http/router';
import { notifyConfigChanged } from '../services/realtime';
import { createSensor, deleteSensor, listSensors, moveSensor } from '../services/sensors';

/** Өөрчлөлт хийсэн клиент (`X-Client-Id`) өөрөө дахин ачаалсан тул мэдэгдлээс хасна */
const notifyOthers = ({ request, env, params }: RequestContext) =>
  notifyConfigChanged(env, params.buildingId!, request.headers.get('X-Client-Id') ?? undefined);

export const sensorRoutes: Route[] = [
  {
    path: '/api/buildings/:buildingId/sensors',
    handlers: {
      GET: async ({ env, origin, params }) =>
        json(await listSensors(env.DB, params.buildingId!), 200, origin),
      POST: async (context) => {
        const { request, env, origin, params } = context;
        requireEditor(request, env);
        const created = await createSensor(env.DB, params.buildingId!, await readJsonBody(request));
        await notifyOthers(context);
        return json(created, 201, origin);
      },
    },
  },
  {
    path: '/api/buildings/:buildingId/sensors/:sensorId',
    handlers: {
      PUT: async (context) => {
        const { request, env, origin, params } = context;
        requireEditor(request, env);
        const body = await readJsonBody(request);
        const moved = await moveSensor(env.DB, params.buildingId!, params.sensorId!, body);
        await notifyOthers(context);
        return json(moved, 200, origin);
      },
      DELETE: async (context) => {
        const { request, env, origin, params } = context;
        requireEditor(request, env);
        await deleteSensor(env.DB, params.buildingId!, params.sensorId!);
        await notifyOthers(context);
        return empty(204, origin);
      },
    },
  },
];
