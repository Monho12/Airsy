// Ажиллаж буй мэдрэгчийн зөөлөн ногоон анивчилт (D122; хөгжүүлэгчийн хүсэлт: «хэвийн ажиллаж буй мэдрэгч удаан,
// зөөлөн ногоон анивчина — анхаарал сарниулахгүй»). Зангилааны эргэн тойронд хагас тунгалаг бөмбөлөг (halo) —
// тунгалаг байдал нь синусоор аажмаар өсөж буурна. Хөдөлгөөн багасгах үед тогтмол бүдэг гэрэл. Цэвэр функц.
import type { SensorNodeStatus } from './sensorNodeData';

/** Нэг бүтэн амьсгалын хугацаа, секунд — удаан, тайван */
export const SENSOR_PULSE_PERIOD_S = 3.2;
/** Halo-ийн хэмжээ зангилааны радиустай харьцуулахад */
export const SENSOR_PULSE_HALO_SCALE = 1.9;
/** Тунгалаг байдлын хязгаар — хамгийн тод үед ч зангилаанаас бүдэг */
export const SENSOR_PULSE_MIN_OPACITY = 0.06;
export const SENSOR_PULSE_MAX_OPACITY = 0.3;
/** Хөдөлгөөн багасгах үеийн тогтмол тунгалаг байдал */
export const SENSOR_PULSE_STATIC_OPACITY = 0.16;

/** `timeS` секунд дахь halo-ийн тунгалаг байдал. 0-ээс эхэлж (хамгийн бүдэг) хагас хугацаанд хамгийн тод. */
export function sensorPulseOpacity(timeS: number, reducedMotion: boolean): number {
  if (reducedMotion) return SENSOR_PULSE_STATIC_OPACITY;
  const phase = (2 * Math.PI * timeS) / SENSOR_PULSE_PERIOD_S;
  const wave = 0.5 - 0.5 * Math.cos(phase); // 0 → 1 → 0, эхлэл ба төгсгөлд налуу нь 0 (огцом биш)
  return SENSOR_PULSE_MIN_OPACITY + (SENSOR_PULSE_MAX_OPACITY - SENSOR_PULSE_MIN_OPACITY) * wave;
}

/**
 * Аль зангилаа анивчих вэ: зөвхөн бүх утга хэвийн, өгөгдлийн асуудалгүй (холболтгүй/хуучирсан/буруу мэдрэгчгүй)
 * бүс. Анхааруулга, ноцтой, холболтгүй зангилаа анивчихгүй — «ажиллаж байна» гэсэн дохиог буруу өгөхгүй.
 */
export function sensorPulseMask(statuses: readonly SensorNodeStatus[]): boolean[] {
  return statuses.map(({ status, dataIssue }) => status === 'normal' && !dataIssue);
}
