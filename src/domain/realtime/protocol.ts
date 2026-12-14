// Шууд холболтын (WebSocket) протокол (D110; хөгжүүлэгчийн хүсэлт: «service event, удирдлага websocket»).
// Frontend (store/realtime) ба Worker-ийн Durable Object (api-worker/src/hub.ts) хоёулаа энэ файлыг хэрэглэнэ —
// цэвэр TypeScript, React ба Cloudflare-гүй. Сүлжээгээр ирсэн JSON-д хэзээ ч итгэхгүй: бүгд `parse*`-аар шалгагдана.
//
// Сервер → клиент:
//   hello          — холбогдмогц: өөрийн clientId, холбогдсон клиентийн тоо, тохиргооны хувилбар
//   presence       — клиентийн тоо өөрчлөгдөхөд
//   config-changed — мэдрэгчийн editor тохиргоог өөрчилсөн (service event): клиент тохиргоог дахин ачаална
//   control        — өөр клиентийн удирдлагын команд: клиент өөрийн симуляцид хэрэгжүүлнэ
//   error          — буруу мессеж ба хурдны хязгаар
// Клиент → сервер:
//   control        — удирдлагын команд (бусад клиент рүү дамжина, илгээгч рүү буцахгүй)
import type { AerisCommand } from '@/domain/runtime/AerisRuntime';

export type ServerMessage =
  | { type: 'hello'; clientId: string; clients: number; configVersion: number }
  | { type: 'presence'; clients: number }
  | { type: 'config-changed'; configVersion: number }
  | { type: 'control'; from: string; command: SharedCommand }
  | { type: 'error'; error: string };

export type ClientMessage = { type: 'control'; command: SharedCommand };

/**
 * Клиент хооронд дамжих команд. Симуляци клиент бүрт тусдаа ажилладаг тул (§1.3) дотоод id-д тулгуурласан
 * `alert/acknowledge` (дохионы id клиент бүрт өөр) ба бүх түүхийг устгах `simulation/reset`-ийг дамжуулахгүй.
 */
export type SharedCommand = Exclude<
  AerisCommand,
  { type: 'alert/acknowledge' } | { type: 'simulation/reset' }
>;

/** Нэг мессежийн дээд хэмжээ (байт) — команд хэдхэн арван байт */
export const MAX_MESSAGE_BYTES = 2048;

const SPEEDS = new Set([1, 2, 5, 10]);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 64;

function isDeviceState(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (value.kind === 'supply_fan' || value.kind === 'exhaust_fan') {
    return typeof value.level === 'number' && Number.isFinite(value.level);
  }
  if (value.kind === 'outdoor_air_damper') {
    return typeof value.position === 'number' && Number.isFinite(value.position);
  }
  return false;
}

/**
 * Дамжих командын бүтцийг шалгана; илүү талбарыг хаяж зөвхөн мэдэгдэх талбаруудтай шинэ объект буцаана.
 * Утгын утга учрыг (байгаа төхөөрөмж эсэх г.м.) runtime өөрөө шалгаж `{ ok: false }` буцаана.
 */
export function parseSharedCommand(value: unknown): SharedCommand | null {
  if (!isRecord(value) || typeof value.type !== 'string') return null;
  switch (value.type) {
    case 'simulation/play':
    case 'simulation/pause':
    case 'scenario/stop':
    case 'emergency/end':
      return { type: value.type };
    case 'simulation/setSpeed':
      return typeof value.speed === 'number' && SPEEDS.has(value.speed)
        ? { type: value.type, speed: value.speed as 1 | 2 | 5 | 10 }
        : null;
    case 'scenario/start':
      return isId(value.scenarioId)
        ? ({ type: value.type, scenarioId: value.scenarioId } as SharedCommand)
        : null;
    case 'scenario/startRoom':
      return isId(value.scenarioId) && isId(value.areaId)
        ? ({
            type: value.type,
            scenarioId: value.scenarioId,
            areaId: value.areaId,
          } as SharedCommand)
        : null;
    case 'control/setAutoMode':
      return typeof value.enabled === 'boolean'
        ? { type: value.type, enabled: value.enabled }
        : null;
    case 'device/setManual':
      return isId(value.deviceId) && isDeviceState(value.state)
        ? ({ type: value.type, deviceId: value.deviceId, state: value.state } as SharedCommand)
        : null;
    case 'device/returnToAuto':
      return isId(value.deviceId) ? { type: value.type, deviceId: value.deviceId } : null;
    case 'sensor/disconnect':
      return isId(value.sensorId) ? { type: value.type, sensorId: value.sensorId } : null;
    case 'sensor/reconnect':
      return isId(value.sensorId) ? { type: value.type, sensorId: value.sensorId } : null;
    case 'sensor/injectInvalid':
      return isId(value.sensorId) && typeof value.value === 'number' && Number.isFinite(value.value)
        ? { type: value.type, sensorId: value.sensorId, value: value.value }
        : null;
    default:
      return null;
  }
}

/** Дотоод командыг дамжуулах эсэх (`parseSharedCommand`-тэй ижил шүүлт) */
export function toSharedCommand(command: AerisCommand): SharedCommand | null {
  return parseSharedCommand(command);
}

function parseJson(text: string): unknown {
  if (text.length > MAX_MESSAGE_BYTES) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** Сервер клиентийн мессежийг шалгана */
export function parseClientMessage(text: string): ClientMessage | null {
  const value = parseJson(text);
  if (!isRecord(value) || value.type !== 'control') return null;
  const command = parseSharedCommand(value.command);
  return command === null ? null : { type: 'control', command };
}

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

/** Клиент серверийн мессежийг шалгана */
export function parseServerMessage(text: string): ServerMessage | null {
  const value = parseJson(text);
  if (!isRecord(value)) return null;
  switch (value.type) {
    case 'hello':
      return isId(value.clientId) && isCount(value.clients) && isCount(value.configVersion)
        ? {
            type: 'hello',
            clientId: value.clientId,
            clients: value.clients,
            configVersion: value.configVersion,
          }
        : null;
    case 'presence':
      return isCount(value.clients) ? { type: 'presence', clients: value.clients } : null;
    case 'config-changed':
      return isCount(value.configVersion)
        ? { type: 'config-changed', configVersion: value.configVersion }
        : null;
    case 'control': {
      const command = parseSharedCommand(value.command);
      return isId(value.from) && command !== null
        ? { type: 'control', from: value.from, command }
        : null;
    }
    case 'error':
      return typeof value.error === 'string' ? { type: 'error', error: value.error } : null;
    default:
      return null;
  }
}
