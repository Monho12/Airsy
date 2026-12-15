// Worker ↔ барилгын Durable Object (`BuildingHub`, D110) хоорондын дотоод дуудлага: WebSocket холбох ба
// «тохиргоо өөрчлөгдсөн» мэдэгдэл.
import { getConfigVersion } from '../db/buildings';
import type { Env } from '../env';
import { ApiError } from '../errors';

/** Барилгын Durable Object (барилга бүрт нэг, `idFromName(id)`). HUB binding байхгүй (тест) бол null. */
function hubFor(env: Env, buildingId: number) {
  if (env.HUB === undefined) return null;
  return env.HUB.get(env.HUB.idFromName(String(buildingId)));
}

/** WebSocket upgrade хүсэлтийг барилгын Durable Object руу дамжуулна (одоогийн тохиргооны хувилбартай) */
export async function connectToHub(
  env: Env,
  buildingId: number,
  request: Request,
): Promise<Response> {
  const hub = hubFor(env, buildingId);
  if (hub === null) throw new ApiError(503, 'Realtime is not configured');
  const version = await getConfigVersion(env.DB, buildingId);
  if (version === null) throw new ApiError(404, 'Building not found');
  return hub.fetch(new Request(`https://hub/connect?configVersion=${version}`, request));
}

/**
 * Service event (D110): editor тохиргоог өөрчилсний дараа бусад клиентэд мэдэгдэнэ. Өөрчлөлт хийсэн клиент
 * (`exceptClientId`) өөрөө аль хэдийн дахин ачаалсан тул түүнд илгээхгүй. Мэдэгдэл амжилтгүй болсон ч өөрчлөлт
 * хадгалагдсан — алдааг хариунд нөлөөлүүлэхгүй (зөвхөн лог).
 */
export async function notifyConfigChanged(
  env: Env,
  buildingId: number,
  exceptClientId: string | undefined,
): Promise<void> {
  const hub = hubFor(env, buildingId);
  if (hub === null) return;
  try {
    const version = await getConfigVersion(env.DB, buildingId);
    await hub.fetch('https://hub/notify', {
      method: 'POST',
      body: JSON.stringify({ configVersion: version ?? 0, exceptClientId }),
    });
  } catch (error) {
    console.error(error);
  }
}
