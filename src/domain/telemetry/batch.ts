// Мэдрэгчийн өгөгдлийн багц (D112, хөгжүүлэгчийн хүсэлт: «100, 100-аар нийлүүлээд, дотор нь шахаад жижигрүүлээд,
// нэг record үүсгэнэ»). 100 хүртэлх snapshot-ийн бүх мэдрэгчийн утгыг нэг хоёртын (binary) record болгоно:
//   1) утга бүр 1 байт (`quantize.ts`);
//   2) мэдрэгч бүрийн утгууд дараалан (sensor-major) — нэг мэдрэгчийн утга удаан өөрчлөгддөг;
//   3) эхний утгаас бусад нь өмнөхөөсөө зөрүү (delta, mod 256) — ихэнх нь 0, ±1 болж deflate маш сайн шахна.
// Deflate өөрөө энд биш (async Web API) — store ба Worker хийнэ. Цэвэр TS (§9.3).
import type { BuildingConfig } from '../config/building';
import type { MetricType } from '../types';

import { dequantize, quantize } from './quantize';

/** Нэг record-д орох snapshot-ийн дээд тоо */
export const MAX_FRAMES = 100;
/** Толгойн хэмжээ (байт) */
export const HEADER_BYTES = 24;
export const FORMAT_VERSION = 1;
const MAGIC_0 = 0x41; // 'A'
const MAGIC_1 = 0x51; // 'Q'
const FLAG_DELTA = 1;

/** Мэдрэгчийн дараалал: байт бүр аль мэдрэгч, ямар хэмжигдэхүүн болохыг заана */
export interface SensorLayoutEntry {
  id: string;
  metric: MetricType;
}

export interface BatchHeader {
  version: number;
  /** Мэдрэгчийн дарааллын хэш — decode хийх тал ижил дараалал ашиглаж буйг шалгана */
  layoutHash: number;
  sensorCount: number;
  frameCount: number;
  /** Snapshot хоорондын хугацаа (симуляцийн мс) */
  intervalMs: number;
  /** Эхний snapshot-ийн хугацаа (симуляцийн мс) */
  startedAt: number;
}

export class TelemetryFormatError extends Error {}

/** Тохиргооны мэдрэгчийн дараалал (`sensors` объектын дараалал = өгөгдлийн сангийн `sort_order`) */
export function sensorLayout(config: Pick<BuildingConfig, 'sensors'>): SensorLayoutEntry[] {
  return Object.values(config.sensors).map((sensor) => ({ id: sensor.id, metric: sensor.metric }));
}

/** FNV-1a 32 бит — `id:metric` мөрүүдийн хэш. Криптограф биш, зөвхөн дараалал зөрснийг илрүүлнэ. */
export function layoutHash(layout: readonly SensorLayoutEntry[]): number {
  let hash = 0x811c9dc5;
  const text = layout.map((entry) => `${entry.id}:${entry.metric}`).join('\n');
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/**
 * Snapshot-уудыг нэг record болгоно. `frames[frame][sensor]` — утга эсвэл null (холболтгүй).
 * Мөр бүрийн урт `layout`-тай тэнцүү байх ёстой.
 */
export function encodeBatch(
  layout: readonly SensorLayoutEntry[],
  batch: { startedAt: number; intervalMs: number; frames: readonly (readonly (number | null)[])[] },
): Uint8Array {
  const sensorCount = layout.length;
  const frameCount = batch.frames.length;
  if (frameCount < 1 || frameCount > MAX_FRAMES) {
    throw new TelemetryFormatError(`frameCount ${frameCount} not in 1…${MAX_FRAMES}`);
  }
  if (sensorCount < 1 || sensorCount > 0xffff) throw new TelemetryFormatError('bad sensorCount');
  for (const frame of batch.frames) {
    if (frame.length !== sensorCount) throw new TelemetryFormatError('frame length mismatch');
  }

  const bytes = new Uint8Array(HEADER_BYTES + sensorCount * frameCount);
  const view = new DataView(bytes.buffer);
  bytes[0] = MAGIC_0;
  bytes[1] = MAGIC_1;
  bytes[2] = FORMAT_VERSION;
  bytes[3] = FLAG_DELTA;
  view.setUint32(4, layoutHash(layout), true);
  view.setUint16(8, sensorCount, true);
  view.setUint16(10, frameCount, true);
  view.setUint32(12, Math.max(0, Math.round(batch.intervalMs)), true);
  view.setFloat64(16, batch.startedAt, true);

  let cursor = HEADER_BYTES;
  for (let sensor = 0; sensor < sensorCount; sensor += 1) {
    const metric = (layout[sensor] as SensorLayoutEntry).metric;
    let previous = 0;
    for (let frame = 0; frame < frameCount; frame += 1) {
      const code = quantize(
        metric,
        (batch.frames[frame] as readonly (number | null)[])[sensor] ?? null,
      );
      bytes[cursor] = frame === 0 ? code : (code - previous) & 0xff;
      previous = code;
      cursor += 1;
    }
  }
  return bytes;
}

/** Толгойг уншиж шалгана. Буруу бол `TelemetryFormatError`. */
export function readBatchHeader(bytes: Uint8Array): BatchHeader {
  if (bytes.length < HEADER_BYTES) throw new TelemetryFormatError('too short');
  if (bytes[0] !== MAGIC_0 || bytes[1] !== MAGIC_1) throw new TelemetryFormatError('bad magic');
  if (bytes[2] !== FORMAT_VERSION) throw new TelemetryFormatError('unsupported version');
  if (bytes[3] !== FLAG_DELTA) throw new TelemetryFormatError('unsupported flags');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const header: BatchHeader = {
    version: FORMAT_VERSION,
    layoutHash: view.getUint32(4, true),
    sensorCount: view.getUint16(8, true),
    frameCount: view.getUint16(10, true),
    intervalMs: view.getUint32(12, true),
    startedAt: view.getFloat64(16, true),
  };
  if (header.sensorCount < 1) throw new TelemetryFormatError('bad sensorCount');
  if (header.frameCount < 1 || header.frameCount > MAX_FRAMES) {
    throw new TelemetryFormatError('bad frameCount');
  }
  if (!Number.isFinite(header.startedAt)) throw new TelemetryFormatError('bad startedAt');
  if (bytes.length !== HEADER_BYTES + header.sensorCount * header.frameCount) {
    throw new TelemetryFormatError('length mismatch');
  }
  return header;
}

/**
 * Record-ийг задлана. `layout` нь encode хийсэнтэй ижил байх ёстой (хэшээр шалгана).
 * Буцаах `series[sensor][frame]` — мэдрэгч бүрийн утгын цуваа (1 байтын нарийвчлалтай).
 */
export function decodeBatch(
  layout: readonly SensorLayoutEntry[],
  bytes: Uint8Array,
): { header: BatchHeader; series: (number | null)[][] } {
  const header = readBatchHeader(bytes);
  if (header.sensorCount !== layout.length || header.layoutHash !== layoutHash(layout)) {
    throw new TelemetryFormatError('layout mismatch');
  }
  const series: (number | null)[][] = [];
  let cursor = HEADER_BYTES;
  for (let sensor = 0; sensor < header.sensorCount; sensor += 1) {
    const metric = (layout[sensor] as SensorLayoutEntry).metric;
    const values: (number | null)[] = [];
    let code = 0;
    for (let frame = 0; frame < header.frameCount; frame += 1) {
      const byte = bytes[cursor] as number;
      code = frame === 0 ? byte : (code + byte) & 0xff;
      values.push(dequantize(metric, code));
      cursor += 1;
    }
    series.push(values);
  }
  return { header, series };
}
