// Барилгын жагсаалт ба товч мэдээлэл (D107). SQL — `db/buildings.ts`; бүтэн тохиргоо (cache-тэй) — `buildingConfig.ts`.
import {
  getBuildingSummary as selectBuildingSummary,
  listBuildings as selectBuildings,
  type BuildingListItem,
  type BuildingSummary,
} from '../db/buildings';
import type { D1Database } from '../db/d1';
import { ApiError } from '../errors';

export function listBuildings(db: D1Database): Promise<BuildingListItem[]> {
  return selectBuildings(db);
}

/** Барилга байхгүй бол 404 */
export async function getBuildingSummary(
  db: D1Database,
  buildingId: number,
): Promise<BuildingSummary> {
  const summary = await selectBuildingSummary(db, buildingId);
  if (summary === null) throw new ApiError(404, 'Building not found');
  return summary;
}
