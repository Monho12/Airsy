// Жижиг router: маршрутыг хүснэгтээр зарлана (`/api/buildings/:buildingId/sensors`), хүсэлт бүрийг нэг дарааллаар
// шалгана — 1) зам таарах эсэх, 2) замын тоон id (буруу → 400), 3) method (буруу → 405). Үлдсэнийг handler хийнэ.
import { ApiError } from '../errors';
import type { Env } from '../env';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

/** Handler-т очих бүх зүйл нэг объектод */
export interface RequestContext {
  request: Request;
  env: Env;
  url: URL;
  /** Зөвшөөрсөн origin (CORS толгойд) эсвэл null */
  origin: string | null;
  /** Замын тоон параметрүүд: `:buildingId` → `params.buildingId` */
  params: Record<string, number>;
}

export type Handler = (context: RequestContext) => Promise<Response> | Response;

export interface Route {
  /** Жишээ нь `/api/buildings/:buildingId/sensors/:sensorId`. `:нэр` бүр эерэг бүхэл тоо байх ёстой. */
  path: string;
  handlers: Partial<Record<HttpMethod, Handler>>;
}

interface CompiledRoute extends Route {
  regex: RegExp;
  paramNames: string[];
}

/** `/api/buildings/:buildingId` → regex ба параметрийн нэрс */
function compile(route: Route): CompiledRoute {
  const paramNames: string[] = [];
  const source = route.path
    .split('/')
    .map((segment) => {
      if (!segment.startsWith(':')) return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      paramNames.push(segment.slice(1));
      return '([^/]+)';
    })
    .join('/');
  return { ...route, regex: new RegExp(`^${source}$`), paramNames };
}

/** Өгөгдлийн сангийн тоон id: эерэг бүхэл тоо, 10 оронгоос ихгүй. Биш бол null. */
export function parseId(text: string): number | null {
  if (!/^[1-9]\d{0,9}$/.test(text)) return null;
  return Number(text);
}

/** `buildingId` → «building» (алдааны мессежид: `Invalid building id`) */
const paramLabel = (name: string) => name.replace(/Id$/, '');

export type RouteMatch =
  { kind: 'found'; handler: Handler; params: Record<string, number> } | { kind: 'no-route' };

export class Router {
  private readonly routes: CompiledRoute[];

  constructor(routes: Route[]) {
    this.routes = routes.map(compile);
  }

  /** Тохирох handler-ийг олно. Буруу id → `ApiError(400)`, зам таарсан ч method буруу → `ApiError(405)`. */
  match(method: string, pathname: string): RouteMatch {
    for (const route of this.routes) {
      const found = route.regex.exec(pathname);
      if (found === null) continue;
      const params: Record<string, number> = {};
      route.paramNames.forEach((name, index) => {
        const id = parseId(found[index + 1] ?? '');
        if (id === null) throw new ApiError(400, `Invalid ${paramLabel(name)} id`);
        params[name] = id;
      });
      const handler = route.handlers[method as HttpMethod];
      if (handler === undefined) throw new ApiError(405, 'Method not allowed');
      return { kind: 'found', handler, params };
    }
    return { kind: 'no-route' };
  }
}
