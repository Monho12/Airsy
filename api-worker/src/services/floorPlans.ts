// Давхрын зураг (D133): давхар бүрт нэг PNG/JPEG/WebP. Файл нь R2-д, D1-д нэг жижиг мөр. SQL — `db/floorPlans.ts`,
// HTTP — `routes/floorPlans.ts`.
import type { D1Database } from '../db/d1';
import {
  deleteFloorPlanRow,
  floorBelongsToBuilding,
  selectFloorPlan,
  upsertFloorPlan,
  type FloorPlanRow,
} from '../db/floorPlans';
import { ApiError } from '../errors';
import { deleteObjects, uniqueSuffix, type R2Bucket } from '../storage/r2';

/** Зургийн дээд хэмжээ — давхрын план 5 MB-аас том байх шаардлагагүй */
export const MAX_PLAN_BYTES = 5 * 1024 * 1024;

/** Хариунд буцаах мэдээлэл (файлын түлхүүргүй — дотоод зүйл) */
export type FloorPlanInfo = Omit<FloorPlanRow, 'objectKey'>;

const IMAGE_TYPES = [
  { type: 'image/png', ext: 'png', magic: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { type: 'image/jpeg', ext: 'jpg', magic: [0xff, 0xd8, 0xff] },
] as const;

/**
 * Файлын төрлийг эхний байтаар (magic bytes) таньна — клиентийн `Content-Type`-д итгэхгүй.
 * PNG, JPEG, WebP («RIFF….WEBP») л зөвшөөрнө; бусад (SVG гэх мэт скрипттэй байж болох) бол null.
 */
export function detectImageType(bytes: Uint8Array): { type: string; ext: string } | null {
  for (const image of IMAGE_TYPES) {
    if (image.magic.every((value, index) => bytes[index] === value)) return image;
  }
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') {
    return { type: 'image/webp', ext: 'webp' };
  }
  return null;
}

function requireFiles(files: R2Bucket | undefined): R2Bucket {
  if (files === undefined) throw new ApiError(503, 'File storage is not configured');
  return files;
}

async function requireFloor(db: D1Database, buildingId: number, floorId: number): Promise<void> {
  if (!(await floorBelongsToBuilding(db, buildingId, floorId))) {
    throw new ApiError(404, 'Floor not found');
  }
}

function toInfo(row: FloorPlanRow): FloorPlanInfo {
  const { floorId, contentType, bytes, etag, updatedAt } = row;
  return { floorId, contentType, bytes, etag, updatedAt };
}

/** PUT …/floors/:floorId/plan — зургийг хадгална эсвэл солино */
export async function saveFloorPlan(
  db: D1Database,
  files: R2Bucket | undefined,
  buildingId: number,
  floorId: number,
  bytes: Uint8Array,
): Promise<FloorPlanInfo> {
  const bucket = requireFiles(files);
  if (bytes.length === 0) throw new ApiError(400, 'Empty body');
  if (bytes.length > MAX_PLAN_BYTES) throw new ApiError(413, 'Body too large');
  const image = detectImageType(bytes);
  if (image === null) throw new ApiError(415, 'Only PNG, JPEG or WebP images are allowed');
  await requireFloor(db, buildingId, floorId);

  // Солих бүрт шинэ түлхүүр: хуучин файлыг шинэ мөр хадгалагдсаны дараа л устгана
  const key = `floor-plans/${buildingId}/${floorId}/${uniqueSuffix()}.${image.ext}`;
  const object = await bucket.put(key, bytes, { httpMetadata: { contentType: image.type } });
  let saved;
  try {
    saved = await upsertFloorPlan(db, {
      floorId,
      objectKey: key,
      contentType: image.type,
      bytes: bytes.length,
      etag: object.httpEtag,
    });
  } catch (error) {
    await deleteObjects(bucket, [key]);
    throw error;
  }
  if (saved.previousKey !== null) await deleteObjects(bucket, [saved.previousKey]);
  return toInfo(saved.row);
}

/** GET-ийн үр дүн: өөрчлөгдөөгүй (304) эсвэл файл */
export type FloorPlanFile =
  | { kind: 'not-modified'; etag: string }
  | {
      kind: 'file';
      etag: string;
      contentType: string;
      bytes: number;
      body: ReadableStream<Uint8Array>;
    };

/**
 * GET …/floors/:floorId/plan. `If-None-Match` нь ETag-тэй таарвал R2-д огт хандахгүй (зөвхөн D1-ийн нэг мөр) —
 * хуудас дахин ачаалахад зураг дахин татагдахгүй.
 */
export async function readFloorPlan(
  db: D1Database,
  files: R2Bucket | undefined,
  buildingId: number,
  floorId: number,
  ifNoneMatch: string | null,
): Promise<FloorPlanFile> {
  const bucket = requireFiles(files);
  await requireFloor(db, buildingId, floorId);
  const row = await selectFloorPlan(db, buildingId, floorId);
  if (row === null) throw new ApiError(404, 'Floor plan not found');
  if (ifNoneMatch === row.etag) return { kind: 'not-modified', etag: row.etag };
  const object = await bucket.get(row.objectKey);
  if (object === null) throw new ApiError(404, 'Floor plan not found');
  return {
    kind: 'file',
    etag: row.etag,
    contentType: row.contentType,
    bytes: row.bytes,
    body: object.body,
  };
}

/** DELETE …/floors/:floorId/plan */
export async function removeFloorPlan(
  db: D1Database,
  files: R2Bucket | undefined,
  buildingId: number,
  floorId: number,
): Promise<void> {
  const bucket = requireFiles(files);
  await requireFloor(db, buildingId, floorId);
  const key = await deleteFloorPlanRow(db, floorId);
  if (key === null) throw new ApiError(404, 'Floor plan not found');
  await deleteObjects(bucket, [key]);
}
