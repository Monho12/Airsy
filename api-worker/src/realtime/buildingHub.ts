// Барилга бүрийн шууд холболтын төв — Durable Object (D110). WebSocket Hibernation API-аар (`ctx.acceptWebSocket`)
// холболтыг хадгалж, бүх логикийг `HubCore`-д даалгана.
import { HubCore } from './hubCore';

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
