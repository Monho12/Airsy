// Шууд холболтын клиент (D110): Worker-ийн `/api/buildings/:id/ws` руу WebSocket, тасарвал дахин холбогдоно.
// Service event («тохиргоо өөрчлөгдсөн») ирэхэд тохиргоог дахин ачаална; өөр клиентийн удирдлагын командыг өөрийн
// симуляцид хэрэгжүүлнэ (`syncedRuntime`). Холболтын төлөв zustand-д — header-ийн тэмдэг уншина.
// WebSocket бол гадаад систем тул React-аас гадна (`main.tsx`) нэг удаа үүсгэнэ.
import { create } from 'zustand';

import {
  parseServerMessage,
  type ClientMessage,
  type SharedCommand,
} from '@/domain/realtime/protocol';

export type RealtimeStatus = 'off' | 'connecting' | 'online' | 'offline';

export interface RealtimeState {
  status: RealtimeStatus;
  /** Серверээс өгсөн энэ клиентийн id — editor-ын REST хүсэлтэд `X-Client-Id` болгон дамжуулна */
  clientId: string | null;
  /** Одоо холбогдсон клиентийн тоо (өөрийгөө оролцуулан) */
  clients: number;
}

export const initialRealtimeState: RealtimeState = { status: 'off', clientId: null, clients: 0 };

export const useRealtimeStore = create<RealtimeState>()(() => initialRealtimeState);

/** WebSocket-ийн бидний хэрэглэдэг хэсэг (тестэд орлуулна) */
export interface SocketLike {
  readyState: number;
  send(text: string): void;
  close(): void;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
}

const OPEN = 1;

export interface RealtimeOptions {
  url: string;
  /** Тохиргоо серверт өөрчлөгдсөн — дахин ачаална */
  onConfigChanged: () => Promise<void> | void;
  /** Өөр клиентийн удирдлагын команд */
  onControl: (command: SharedCommand) => void;
  createSocket?: (url: string) => SocketLike;
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

/** Дахин холбогдох хүлээлт (мс): удаан удаанаар, дээд тал нь 30 секунд */
export const RECONNECT_DELAYS_MS = [1000, 2000, 5000, 10_000, 30_000] as const;

/**
 * `https://…` → `wss://…/api/buildings/:id/ws`. API-ийн хаяг хоосон бол (monolith, D132) хуудасныхаа хаягийг
 * (`pageOrigin`) ашиглана — WebSocket-д бүтэн `ws(s)://` хаяг заавал хэрэгтэй.
 */
export function realtimeUrl(apiUrl: string, buildingId: number, pageOrigin = ''): string {
  const origin = apiUrl === '' ? pageOrigin : apiUrl;
  const base = origin.replace(/^http(s?):\/\//, (_match, secure: string) => `ws${secure}://`);
  return `${base.replace(/\/$/, '')}/api/buildings/${buildingId}/ws`;
}

export class RealtimeClient {
  private socket: SocketLike | null = null;
  private attempt = 0;
  private timer: unknown = null;
  private stopped = true;
  /** Сүүлд мэдсэн тохиргооны хувилбар — тасарсан хооронд өөрчлөгдсөн эсэхийг hello-оор мэднэ */
  private knownVersion: number | null = null;
  private readonly createSocket: (url: string) => SocketLike;
  private readonly setTimer: (callback: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;

  constructor(private readonly options: RealtimeOptions) {
    this.createSocket =
      options.createSocket ?? ((url) => new WebSocket(url) as unknown as SocketLike);
    this.setTimer = options.setTimer ?? ((callback, ms) => setTimeout(callback, ms));
    this.clearTimer =
      options.clearTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer !== null) this.clearTimer(this.timer);
    this.timer = null;
    const socket = this.socket;
    this.socket = null;
    socket?.close();
    useRealtimeStore.setState(initialRealtimeState);
  }

  /**
   * Энэ клиент тохиргоог өөрөө ачаалсан (editor-ын өөрийн өөрчлөлт, ETag-ийн ажиглагч, D118). Сервер editor-т
   * `config-changed` илгээдэггүй тул хувилбарыг энд мэдэхгүй бол дараагийн дахин холболтын `hello` хуучин хувилбартай
   * харьцуулж, аль хэдийн ачаалсан тохиргоог дахин ачаалж симуляцийг дэмий эхлүүлдэг байв (D123).
   */
  noteConfigVersion(version: number): void {
    if (this.knownVersion === null || version > this.knownVersion) this.knownVersion = version;
  }

  /** Өөрийн командыг бусад руу; холболтгүй бол хаягдана (симуляци клиент бүрт тусдаа үргэлжилнэ) */
  sendControl(command: SharedCommand): void {
    if (this.socket === null || this.socket.readyState !== OPEN) return;
    const message: ClientMessage = { type: 'control', command };
    this.socket.send(JSON.stringify(message));
  }

  private connect(): void {
    useRealtimeStore.setState({ status: 'connecting' });
    let socket: SocketLike;
    try {
      socket = this.createSocket(this.options.url);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;
    socket.onopen = () => {
      this.attempt = 0;
    };
    socket.onmessage = (event) => {
      if (typeof event.data === 'string') this.handle(event.data);
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      useRealtimeStore.setState({ status: 'offline', clientId: null, clients: 0 });
      this.scheduleReconnect();
    };
    socket.onerror = () => {
      // close event дараа нь ирнэ — тэнд дахин холбогдоно
    };
  }

  private scheduleReconnect(): void {
    if (this.stopped) return;
    useRealtimeStore.setState({ status: 'offline' });
    const delay = RECONNECT_DELAYS_MS[Math.min(this.attempt, RECONNECT_DELAYS_MS.length - 1)]!;
    this.attempt += 1;
    this.timer = this.setTimer(() => {
      this.timer = null;
      if (!this.stopped) this.connect();
    }, delay);
  }

  private handle(text: string): void {
    const message = parseServerMessage(text);
    if (message === null) return;
    switch (message.type) {
      case 'hello': {
        const missed = this.knownVersion !== null && message.configVersion > this.knownVersion;
        this.knownVersion = message.configVersion;
        useRealtimeStore.setState({
          status: 'online',
          clientId: message.clientId,
          clients: message.clients,
        });
        if (missed) void this.options.onConfigChanged();
        break;
      }
      case 'presence':
        useRealtimeStore.setState({ clients: message.clients });
        break;
      case 'config-changed':
        if (this.knownVersion === null || message.configVersion > this.knownVersion) {
          this.knownVersion = message.configVersion;
          void this.options.onConfigChanged();
        }
        break;
      case 'control':
        this.options.onControl(message.command);
        break;
      case 'error':
        // Серверийн татгалзал (хурдны хязгаар г.м.) — UI-д нөлөөлөхгүй
        break;
    }
  }
}
