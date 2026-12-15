// Шууд холболтын төвийн цэвэр логик (D110): WebSocket-ийн клиентүүдэд service event (тохиргоо өөрчлөгдсөн) ба
// удирдлагын командыг тараана. Cloudflare-гүй тул Node-д шууд тестлэнэ. Durable Object-ийн бүрхүүл — `buildingHub.ts`.
// Value импорт харьцангуй замаар — Worker-ийн bundler `@/` alias-ыг мэдэхгүй.
import { parseClientMessage, type ServerMessage } from '../../../src/domain/realtime/protocol';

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
