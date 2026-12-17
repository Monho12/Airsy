// Барилга сонгох/үүсгэх REST adapter (D136): `GET /api/buildings`, `POST /api/buildings` (🔑 editor-ын түлхүүр).
// Компонент `fetch`-ийг шууд дуудахгүй — зөвхөн энэ файлаар.
import { API_URL } from '@/store/apiEndpoint';

/** Серверийн `BuildingListItem`-тэй ижил хэлбэр (api-worker/src/db/buildings.ts) */
export interface BuildingListItem {
  id: number;
  code: string;
  name: string;
  floorCount: number;
}

/** HTTP алдаа: статусаар нь хэрэглэгчид ойлгомжтой мессеж сонгоно */
export class BuildingApiError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
  }
}

export async function fetchBuildings(signal?: AbortSignal): Promise<BuildingListItem[]> {
  const response = await fetch(`${API_URL}/api/buildings`, {
    signal,
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new BuildingApiError(response.status);
  return (await response.json()) as BuildingListItem[];
}

export async function createBuilding(
  token: string,
  input: { name: string; floorCount: number },
): Promise<BuildingListItem> {
  const response = await fetch(`${API_URL}/api/buildings`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
  });
  if (!response.ok) throw new BuildingApiError(response.status);
  return (await response.json()) as BuildingListItem;
}
