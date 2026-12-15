// API-ийн бүх маршрут нэг жагсаалтад — «ямар URL байдаг вэ?» гэдгийг энэ файлаас л харна.
import type { Route } from '../http/router';
import { buildingRoutes } from './buildings';
import { floorPlanRoutes } from './floorPlans';
import { readingRoutes } from './readings';
import { realtimeRoutes } from './realtime';
import { sensorRoutes } from './sensors';
import { systemRoutes } from './system';

export const routes: Route[] = [
  ...systemRoutes,
  ...buildingRoutes,
  ...floorPlanRoutes,
  ...sensorRoutes,
  ...readingRoutes,
  ...realtimeRoutes,
];
