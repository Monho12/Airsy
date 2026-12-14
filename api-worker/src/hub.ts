// Барилга бүрийн шууд холболтын төв (D110): WebSocket-ийн клиентүүдэд service event (тохиргоо өөрчлөгдсөн) ба
// удирдлагын командыг тараана. `HubCore` нь цэвэр логик (Cloudflare-гүй, Node-д тестлэнэ); `BuildingHub` нь Durable
// Object — WebSocket Hibernation API-аар (`ctx.acceptWebSocket`) холболтыг хадгалж, логикийг `HubCore`-д даалгана.
// Value импорт харьцангуй замаар — Worker-ийн bundler `@/` alias-ыг мэдэхгүй.
import { parseClientMessage, type ServerMessage } from '../../src/domain/realtime/protocol';

/** Нэг холболт: id ба мессеж илгээх */
export interface HubPeer {
  id: string;
  send(text: string): void;
}

/** Нэг клиентийн хурдны хязгаар: `RATE_WINDOW_MS` дотор `RATE_LIMIT` мессеж */
export const RATE_LIMIT = 20;
export const RATE_WINDOW_MS = 10_000;

const encode = (message: ServerMessage) => JSON.stringify(message);

export class HubCore {
  private readonly rate = new Map<string, { windowStart: number; count: number }>();

  /**
   * @param peers одоо холбогдсон бүх клиент (Durable Object-д `ctx.getWebSockets()`-оос — hibernation-ы дараа ч
   * зөв жагсаалт)
   * @param now цаг (тестэд тогтмол)
   */
  constructor(
    private readonly peers: () => HubPeer[],
    private readonly now: () => number = Date.now,
  ) {}

  private broadcast(message: ServerMessage, exceptId?: string): void {
    const text = encode(message);
    for (const peer of this.peers()) {
      if (peer.id === exceptId) continue;
      try {
        peer.send(text);
      } catch {
        // Хаагдаж буй холболт — close event-ээр цэвэрлэгдэнэ
      }
    }
  }

  /** Шинэ клиент: өөрт нь hello, бусдад presence */
  join(peer: HubPeer, configVersion: number): void {
    const clients = this.peers().length;
    peer.send(encode({ type: 'hello', clientId: peer.id, clients, configVersion }));
    this.broadcast({ type: 'presence', clients }, peer.id);
  }

  /** Клиент гарсан. Durable Object-д хаагдаж буй socket жагсаалтад хэвээр байж болох тул id-аар хасч тоолно. */
  leave(peerId: string): void {
    this.rate.delete(peerId);
    const clients = this.peers().filter((peer) => peer.id !== peerId).length;
    this.broadcast({ type: 'presence', clients }, peerId);
  }

  /** Клиентийн мессеж: шалгаад бусад руу дамжуулна; буруу эсвэл хэт олон бол зөвхөн илгээгчид алдаа */
  message(peer: HubPeer, text: string): void {
    if (!this.allow(peer.id)) {
      peer.send(encode({ type: 'error', error: 'Rate limit exceeded' }));
      return;
    }
    const parsed = parseClientMessage(text);
    if (parsed === null) {
      peer.send(encode({ type: 'error', error: 'Invalid message' }));
      return;
    }
    this.broadcast({ type: 'control', from: peer.id, command: parsed.command }, peer.id);
  }

  /** Service event: мэдрэгчийн editor тохиргоог өөрчилсөн. Өөрчлөлт хийсэн клиент өөрөө аль хэдийн ачаалсан. */
  configChanged(configVersion: number, exceptId?: string): void {
    this.broadcast({ type: 'config-changed', configVersion }, exceptId);
  }

  private allow(peerId: string): boolean {
    const now = this.now();
    const entry = this.rate.get(peerId);
    if (entry === undefined || now - entry.windowStart >= RATE_WINDOW_MS) {
      this.rate.set(peerId, { windowStart: now, count: 1 });
      return true;
    }
    entry.count += 1;
    return entry.count <= RATE_LIMIT;
  }
}

// ---------- Durable Object (Cloudflare) ----------

/** Durable Object-ийн бидний хэрэглэдэг хэсэг (`@cloudflare/workers-types`-гүй, db.ts-тэй ижил арга) */
export interface HubSocket {
  send(text: string): void;
  close(code?: number, reason?: string): void;
  serializeAttachment(value: unknown): void;
  deserializeAttachment(): unknown;
}

export interface HubState {
  acceptWebSocket(socket: HubSocket): void;
  getWebSockets(): HubSocket[];
}

/** Cloudflare-ийн WebSocketPair (тестэд орлуулна) */
export type SocketPairFactory = () => { client: unknown; server: HubSocket };

const defaultPair: SocketPairFactory = () => {
  const pair = new (
    globalThis as unknown as { WebSocketPair: new () => Record<0 | 1, unknown> }
  ).WebSocketPair();
  return { client: pair[0], server: pair[1] as HubSocket };
};

const peerId = (socket: HubSocket): string =>
  ((socket.deserializeAttachment() as { id?: string } | null)?.id ?? '') as string;

/**
 * Барилга бүрт нэг instance (`idFromName(buildingId)`). Worker-ээс хоёр төрлийн дотоод хүсэлт:
 * `GET /connect?configVersion=N` (WebSocket upgrade) ба `POST /notify` (`{ configVersion, exceptClientId? }`).
 */
export class BuildingHub {
  private readonly core: HubCore;

  constructor(
    private readonly ctx: HubState,
    _env?: unknown,
    private readonly makePair: SocketPairFactory = defaultPair,
  ) {
    this.core = new HubCore(() =>
      this.ctx.getWebSockets().map((socket) => ({
        id: peerId(socket),
        send: (text: string) => socket.send(text),
      })),
    );
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/connect') {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('Expected WebSocket', { status: 426 });
      }
      const configVersion = Number(url.searchParams.get('configVersion') ?? '0');
      const { client, server } = this.makePair();
      const id = crypto.randomUUID();
      server.serializeAttachment({ id });
      this.ctx.acceptWebSocket(server);
      this.core.join({ id, send: (text) => server.send(text) }, configVersion);
      return new Response(null, { status: 101, webSocket: client } as ResponseInit);
    }
    if (url.pathname === '/notify' && request.method === 'POST') {
      const body = (await request.json()) as { configVersion?: unknown; exceptClientId?: unknown };
      const version = typeof body.configVersion === 'number' ? body.configVersion : 0;
      const except = typeof body.exceptClientId === 'string' ? body.exceptClientId : undefined;
      this.core.configChanged(version, except);
      return new Response(null, { status: 204 });
    }
    return new Response('Not found', { status: 404 });
  }

  webSocketMessage(socket: HubSocket, message: string | ArrayBuffer): void {
    const text = typeof message === 'string' ? message : new TextDecoder().decode(message);
    this.core.message({ id: peerId(socket), send: (reply) => socket.send(reply) }, text);
  }

  webSocketClose(socket: HubSocket, code: number): void {
    const id = peerId(socket);
    try {
      socket.close(code === 1005 ? 1000 : code, 'closed');
    } catch {
      // аль хэдийн хаагдсан
    }
    this.core.leave(id);
  }

  webSocketError(socket: HubSocket): void {
    this.core.leave(peerId(socket));
  }
}
