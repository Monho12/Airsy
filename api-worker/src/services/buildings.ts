// Барилгын жагсаалт, товч мэдээлэл ба шинэ барилга үүсгэх (D107, D136). SQL — `db/buildings.ts`; бүтэн тохиргоо
// (cache-тэй) — `buildingConfig.ts`. Шинэ барилгын бүтэц (давхар, өрөө, мэдрэгч, сэнс) seed-тэй ижил загвараас
// (`seed/buildingData.ts`) — хэрэглэгч зөвхөн нэр ба давхрын тоог сонгоно.
import {
  buildingCodeExists,
  getBuildingSummary as selectBuildingSummary,
  insertBuilding,
  listBuildings as selectBuildings,
  type BuildingListItem,
  type BuildingSummary,
} from '../db/buildings';
import type { D1Database } from '../db/d1';
import { ApiError } from '../errors';
import {
  MAX_BUILDING_NAME_LENGTH,
  MAX_FLOOR_COUNT,
  MIN_FLOOR_COUNT,
} from '../../../src/domain/config/building';
import { createBuildingConfig } from '../seed/buildingData';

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

// ---------- Оролтын шалгалт (хэрэглэгчийн JSON-д хэзээ ч итгэхгүй) ----------

export interface NewBuildingInput {
  name: string;
  floorCount: number;
}

/** Хяналтын тэмдэгт (мөр шилжүүлэх, tab г.м.) — нэрэнд зөвшөөрөхгүй */
const CONTROL_CHARACTERS = /\p{Cc}/u;

/** `{ name, floorCount }` зөв эсэх. Буруу бол null. Нэрийн хоёр талын хоосон зайг хасна. */
export function parseNewBuilding(value: unknown): NewBuildingInput | null {
  if (typeof value !== 'object' || value === null) return null;
  const { name, floorCount } = value as Record<string, unknown>;
  if (typeof name !== 'string' || typeof floorCount !== 'number') return null;
  const trimmed = name.trim();
  const length = [...trimmed].length;
  if (length === 0 || length > MAX_BUILDING_NAME_LENGTH || CONTROL_CHARACTERS.test(trimmed)) {
    return null;
  }
  if (
    !Number.isInteger(floorCount) ||
    floorCount < MIN_FLOOR_COUNT ||
    floorCount > MAX_FLOOR_COUNT
  ) {
    return null;
  }
  return { name: trimmed, floorCount };
}

/** Санамсаргүй, тогтвортой код (§5.2, kebab-case): `building-3fa2c1d0` */
const randomCode = () => `building-${crypto.randomUUID().slice(0, 8)}`;

/**
 * Шинэ барилга (D136): нэр + давхрын тоо → загвараас бүтэн тохиргоо үүсгэж D1-д нэг transaction-оор бичнэ.
 * Буруу оролт — 400. Код санамсаргүй тул давхцах нь бараг боломжгүй; давхцвал дахин сонгоно.
 */
export async function createBuilding(db: D1Database, input: unknown): Promise<BuildingListItem> {
  const parsed = parseNewBuilding(input);
  if (parsed === null) {
    throw new ApiError(
      400,
      `Expected { name: 1–${MAX_BUILDING_NAME_LENGTH} characters, floorCount: ${MIN_FLOOR_COUNT}–${MAX_FLOOR_COUNT} }`,
    );
  }
  let code = randomCode();
  for (let attempt = 0; attempt < 3 && (await buildingCodeExists(db, code)); attempt += 1) {
    code = randomCode();
  }
  const config = createBuildingConfig(parsed.floorCount, { code, name: parsed.name });
  return insertBuilding(db, config);
}
