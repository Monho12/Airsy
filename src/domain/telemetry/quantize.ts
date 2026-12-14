// Мэдрэгчийн утгыг 1 байтад шахах (D112, хөгжүүлэгчийн хүсэлт: «шахах = 1 byte дотор датанууд шахах арга»).
// Утга бүрийг 0…254 код болгоно, 255 — утга байхгүй (холболтгүй, null). Муж нь хэд хэдэн шугаман хэсэгтэй: хэвийн мужид
// нарийн алхам, ховор өндөр утгад том алхам — ингэснээр 255 кодоор CO₂ 300…10000 ppm-ийг бүхэлд нь хамарна.
// Цэвэр TS: React, store, IO байхгүй (§9.3).
import type { MetricType } from '../types';

/** Утга байхгүйг илэрхийлэх код */
export const NULL_CODE = 255;

/** Нэг шугаман хэсэг: `from`-оос эхлэн `count` ширхэг код, алхам `step` */
export interface QuantizeSegment {
  from: number;
  step: number;
  count: number;
}

/**
 * Хэмжигдэхүүн бүрийн хэсгүүд. Нийт код ≤ 255 (0…254). Алдааны дээд хэмжээ = алхмын хагас:
 * - temperature: −40…9 °C алхам 1 (±0.5), 10…39.8 °C алхам 0.2 (±0.1 — өрөөний хэвийн муж), 40…85 °C алхам 1
 * - co2: 300…2290 ppm алхам 10 (±5), 2300…9950 ppm алхам 150
 * - humidity: 0…100 %RH алхам 0.5 (±0.25)
 * - pm25: 0…149 µg/m³ алхам 1 (±0.5), 150…1000 алхам 10
 * - voc: 1…499 алхам 2 (±1)
 */
export const quantizeSegments: Record<MetricType, readonly QuantizeSegment[]> = {
  temperature: [
    { from: -40, step: 1, count: 50 },
    { from: 10, step: 0.2, count: 150 },
    { from: 40, step: 1, count: 46 },
  ],
  co2: [
    { from: 300, step: 10, count: 200 },
    { from: 2300, step: 150, count: 52 },
  ],
  humidity: [{ from: 0, step: 0.5, count: 201 }],
  pm25: [
    { from: 0, step: 1, count: 150 },
    { from: 150, step: 10, count: 86 },
  ],
  voc: [{ from: 1, step: 2, count: 250 }],
};

/** Хөвөгч таслалын алдааг арилгана (0.2-ын үржвэр 10.600000000000001 болохгүй) */
const tidy = (value: number) => Math.round(value * 1e6) / 1e6;

/** Утгыг 1 байтын код болгоно. Мужаас гадуурх утга хамгийн ойрын хязгаарт наалдана; null/NaN → `NULL_CODE`. */
export function quantize(metric: MetricType, value: number | null): number {
  if (value === null || !Number.isFinite(value)) return NULL_CODE;
  const segments = quantizeSegments[metric];
  let offset = 0;
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index] as QuantizeSegment;
    const next = segments[index + 1];
    // Энэ хэсэг эсвэл дараагийн хэсгийн эхлэлээс өмнө (хоорондох зайг ойрын кодоор)
    const isLast = next === undefined;
    const segmentEnd = segment.from + (segment.count - 1) * segment.step;
    const boundary = isLast ? Infinity : (segmentEnd + next.from) / 2;
    if (value < boundary) {
      const step = Math.round((value - segment.from) / segment.step);
      return offset + Math.min(segment.count - 1, Math.max(0, step));
    }
    offset += segment.count;
  }
  return offset - 1;
}

/** Кодыг утга руу буцаана; `NULL_CODE` эсвэл тодорхойгүй код → null */
export function dequantize(metric: MetricType, code: number): number | null {
  if (code === NULL_CODE || !Number.isInteger(code) || code < 0) return null;
  let offset = 0;
  for (const segment of quantizeSegments[metric]) {
    if (code < offset + segment.count) return tidy(segment.from + (code - offset) * segment.step);
    offset += segment.count;
  }
  return null;
}

/** Хэмжигдэхүүний ашигласан кодын тоо (тест ба баримтад) */
export function codeCount(metric: MetricType): number {
  return quantizeSegments[metric].reduce((sum, segment) => sum + segment.count, 0);
}
