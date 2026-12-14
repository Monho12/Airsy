// Мэдрэгчийн editor-ын REST adapter (D109): `/api/buildings/:id/sensors`. Бичих хүсэлт editor-ын түлхүүртэй
// (`Authorization: Bearer …`; серверт `EDITOR_TOKEN`). Компонент `fetch`-ийг шууд дуудахгүй.
import type { MetricType, Vec3 } from '@/domain/types';
import { API_URL, BUILDING_ID } from '@/store/apiEndpoint';
import { useRealtimeStore } from '@/store/realtime';

/** Серверийн `SensorRecord`-той ижил хэлбэр (api-worker/src/sensors.ts) */
export interface SensorRecord {
  id: number;
  code: string;
  areaCode: string | null;
  floorCode: string | null;
  metric: MetricType;
  unit: string;
  location: 'indoor' | 'outdoor';
  position: Vec3 | null;
}

/** HTTP алдаа: статусаар нь хэрэглэгчид ойлгомжтой мессеж сонгоно (SensorEditor) */
export class SensorApiError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
  }
}

const base = () => `${API_URL}/api/buildings/${BUILDING_ID}/sensors`;

async function send(
  url: string,
  method: 'POST' | 'PUT' | 'DELETE',
  token: string,
  body?: unknown,
): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
  // Өөрчлөлт хийсэн клиент өөрөө дахин ачаалдаг тул шууд холболтын мэдэгдлээс хасуулна (D110)
  const clientId = useRealtimeStore.getState().clientId;
  if (clientId !== null) headers['X-Client-Id'] = clientId;
  const response = await fetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new SensorApiError(response.status);
  return response;
}

export async function fetchSensors(signal?: AbortSignal): Promise<SensorRecord[]> {
  const response = await fetch(base(), { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) throw new SensorApiError(response.status);
  return (await response.json()) as SensorRecord[];
}

export async function createSensor(
  token: string,
  input: { areaCode: string; metric: MetricType; position: Vec3 },
): Promise<SensorRecord> {
  return (await (await send(base(), 'POST', token, input)).json()) as SensorRecord;
}

export async function moveSensor(token: string, id: number, position: Vec3): Promise<SensorRecord> {
  return (await (await send(`${base()}/${id}`, 'PUT', token, { position })).json()) as SensorRecord;
}

export async function deleteSensor(token: string, id: number): Promise<void> {
  await send(`${base()}/${id}`, 'DELETE', token);
}
