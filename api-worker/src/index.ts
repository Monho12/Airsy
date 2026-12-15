// AERIS API Worker — Cloudflare Worker дээрх REST API (D105). Энэ файл зөвхөн эхлэх цэг:
// хүсэлтийг `app.ts`-ийн pipeline руу өгч, Durable Object-ийн классыг экспортлоно.
// Хавтасны бүтэц ба давхаргын тайлбар: api-worker/README.md.
import { handleRequest } from './app';
import type { Env } from './env';

export type { Env, HubNamespace } from './env';

// Wrangler Durable Object-ийн классыг main модулиас экспортлохыг шаардана
export { BuildingHub } from './realtime/buildingHub';

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(request, env);
  },
};
