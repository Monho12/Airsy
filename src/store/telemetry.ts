// Мэдрэгчийн өгөгдлийн дараалал (D112, хөгжүүлэгчийн хүсэлт: «sensor-ийн data queue, 100, 100-аар нийлүүлээд…»).
// Snapshot бүрийн бүх мэдрэгчийн утгыг дараалалд нэмнэ; 100 болмогц 1 байтаар шахсан нэг record болгож
// (`domain/telemetry`), deflate-raw-оор жижигрүүлээд `POST /api/buildings/:id/readings` руу илгээнэ.
// Илгээж чадаагүй record-ууд хязгаартай дараалалд хүлээж, дараагийн удаа дахин оролдоно.
// Зөвхөн editor-ын түлхүүр оруулсан (оператор) хөтөч бичнэ — бусад клиент давхар өгөгдөл илгээхгүй.
import { create } from 'zustand';

import type { BuildingConfig } from '@/domain/config/building';
import { simulationConfig } from '@/domain/config/simulation';
import { MAX_FRAMES, encodeBatch, sensorLayout, type SensorLayoutEntry } from '@/domain/telemetry';
import type { LiveSnapshot } from '@/domain/types';

import { API_URL, BUILDING_ID } from './apiEndpoint';
import { readEditorToken } from './editorToken';

/** Нэг record-д орох snapshot (UI-д харуулахад; feature нь domain/telemetry-г шууд импортлохгүй, §9.3) */
export const MAX_FRAMES_PER_BATCH = MAX_FRAMES;

export type TelemetryStatus = 'off' | 'recording' | 'error';

export interface TelemetryState {
  status: TelemetryStatus;
  /** Одоогийн дараалалд буй snapshot (0…100) */
  frames: number;
  /** Илгээхийг хүлээж буй record */
  pending: number;
  /** Амжилттай хадгалсан record (энэ session-д) */
  saved: number;
  /** Сүүлийн record-ийн хэмжээ: шахсан ба шахахаас өмнөх (байт) */
  lastBytes: number | null;
  lastRawBytes: number | null;
}

export const initialTelemetryState: TelemetryState = {
  status: 'off',
  frames: 0,
  pending: 0,
  saved: 0,
  lastBytes: null,
  lastRawBytes: null,
};

export const useTelemetryStore = create<TelemetryState>()(() => initialTelemetryState);

/** Илгээлтийн алдаа: 409 (мэдрэгчийн дараалал өөрчлөгдсөн), 401/403 нь дахин оролдох утгагүй */
export class TelemetryUploadError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
  }
}

const RETRYABLE = (error: unknown) =>
  !(error instanceof TelemetryUploadError) || error.status >= 500 || error.status === 429;

export interface TelemetryRecorderOptions {
  config: Pick<BuildingConfig, 'sensors'>;
  /** Бичих эсэх (анхдагч: editor-ын түлхүүр байгаа эсэх) */
  isEnabled?: () => boolean;
  /** Шахсан record-ийг илгээнэ; алдаа бол throw */
  upload?: (body: Uint8Array) => Promise<void>;
  compress?: (bytes: Uint8Array) => Promise<Uint8Array>;
  /** Илгээгдээгүй record-ийн дээд тоо (хуучин нь хаягдана) */
  maxPending?: number;
}

/** Браузерын `CompressionStream` (deflate-raw) */
export async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  }).pipeThrough(
    new CompressionStream('deflate-raw') as unknown as TransformStream<Uint8Array, Uint8Array>,
  );
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** `POST /api/buildings/:id/readings` (editor-ын түлхүүртэй) */
export async function uploadReadings(body: Uint8Array): Promise<void> {
  const response = await fetch(`${API_URL}/api/buildings/${BUILDING_ID}/readings`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/octet-stream',
      Authorization: `Bearer ${readEditorToken()}`,
    },
    body: body as Uint8Array<ArrayBuffer>,
  });
  if (!response.ok) throw new TelemetryUploadError(response.status);
}

export class TelemetryRecorder {
  private readonly layout: SensorLayoutEntry[];
  private readonly isEnabled: () => boolean;
  private readonly upload: (body: Uint8Array) => Promise<void>;
  private readonly compress: (bytes: Uint8Array) => Promise<Uint8Array>;
  private readonly maxPending: number;
  private frames: (number | null)[][] = [];
  private times: number[] = [];
  private queue: { body: Uint8Array; rawBytes: number }[] = [];
  private sending = false;
  private stopped = false;

  constructor(options: TelemetryRecorderOptions) {
    this.layout = sensorLayout(options.config);
    this.isEnabled = options.isEnabled ?? (() => readEditorToken() !== '');
    this.upload = options.upload ?? uploadReadings;
    this.compress = options.compress ?? deflateRaw;
    this.maxPending = options.maxPending ?? 3;
  }

  /** Snapshot нэмнэ. Ижил симуляцийн хугацааг (UI командын дахин нийтлэл) давхар тооцохгүй. */
  push(snapshot: LiveSnapshot): void {
    if (this.stopped) return;
    if (!this.isEnabled()) {
      if (this.frames.length > 0 || useTelemetryStore.getState().status !== 'off') {
        this.frames = [];
        this.times = [];
        useTelemetryStore.setState({ status: 'off', frames: 0 });
      }
      return;
    }
    const last = this.times.at(-1);
    if (last !== undefined && snapshot.simTime === last) return;
    // Симуляци дахин эхэлсэн (хугацаа буцсан) — эхнээс нь
    if (last !== undefined && snapshot.simTime < last) {
      this.frames = [];
      this.times = [];
    }
    this.frames.push(this.layout.map((entry) => snapshot.readings[entry.id]?.value ?? null));
    this.times.push(snapshot.simTime);

    if (this.frames.length >= MAX_FRAMES) {
      void this.seal();
    } else {
      useTelemetryStore.setState((state) => ({
        frames: this.frames.length,
        status: state.status === 'error' ? 'error' : 'recording',
      }));
    }
  }

  /** Дараалсан snapshot-уудыг нэг record болгож илгээх дараалалд нэмнэ */
  private async seal(): Promise<void> {
    const frames = this.frames;
    const times = this.times;
    this.frames = [];
    this.times = [];
    useTelemetryStore.setState({ frames: 0 });
    const first = times[0] as number;
    const intervalMs =
      times.length > 1
        ? ((times.at(-1) as number) - first) / (times.length - 1)
        : simulationConfig.stepMs;
    const raw = encodeBatch(this.layout, { startedAt: first, intervalMs, frames });
    const body = await this.compress(raw);
    if (this.stopped) return;
    this.queue.push({ body, rawBytes: raw.length });
    // Хязгаар хэтэрвэл хамгийн хуучныг хаяна (сервер удаан ажиллахгүй бол санах ой өсөхгүй)
    while (this.queue.length > this.maxPending) this.queue.shift();
    useTelemetryStore.setState({ pending: this.queue.length });
    await this.drain();
  }

  /** Дарааллыг эхнээс нь дараалуулан илгээнэ; дахин оролдох алдаа гарвал зогсоод дараа үргэлжлүүлнэ */
  private async drain(): Promise<void> {
    if (this.sending) return;
    this.sending = true;
    try {
      while (this.queue.length > 0 && !this.stopped) {
        const next = this.queue[0] as { body: Uint8Array; rawBytes: number };
        try {
          await this.upload(next.body);
          this.queue.shift();
          useTelemetryStore.setState((state) => ({
            status: 'recording',
            saved: state.saved + 1,
            pending: this.queue.length,
            lastBytes: next.body.length,
            lastRawBytes: next.rawBytes,
          }));
        } catch (error) {
          if (!RETRYABLE(error)) this.queue.shift();
          useTelemetryStore.setState({ status: 'error', pending: this.queue.length });
          return;
        }
      }
    } finally {
      this.sending = false;
    }
  }

  stop(): void {
    this.stopped = true;
    this.frames = [];
    this.times = [];
    this.queue = [];
    useTelemetryStore.setState({ frames: 0, pending: 0 });
  }
}
