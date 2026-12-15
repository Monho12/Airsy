// Шууд холболтын төв (D110): HubCore-ийн логик, Durable Object adapter ба Worker-ийн /ws маршрут — Cloudflare-гүй.
import { beforeEach, describe, expect, it } from 'vitest';

import worker, { type Env, type HubNamespace } from '../src/index';
import { BuildingHub, type HubSocket, type HubState } from '../src/realtime/buildingHub';
import { HubCore, RATE_LIMIT, RATE_WINDOW_MS, type HubPeer } from '../src/realtime/hubCore';

import { createTestDb, type TestDb } from './sqliteD1';

const ORIGIN = 'http://localhost:5173';

function fakePeer(id: string): HubPeer & { inbox: unknown[] } {
  const inbox: unknown[] = [];
  return { id, inbox, send: (text) => inbox.push(JSON.parse(text)) };
}

const control = (command: unknown) => JSON.stringify({ type: 'control', command });

describe('HubCore (D110)', () => {
  let peers: ReturnType<typeof fakePeer>[];
  let time: number;
  let hub: HubCore;

  beforeEach(() => {
    peers = [];
    time = 0;
    hub = new HubCore(
      () => peers,
      () => time,
    );
  });

  const connect = (id: string, version = 1) => {
    const peer = fakePeer(id);
    peers.push(peer);
    hub.join(peer, version);
    return peer;
  };

  it('холбогдмогц hello (өөрийн id, тоо, хувилбар), бусдад presence', () => {
    const a = connect('a', 3);
    expect(a.inbox).toEqual([{ type: 'hello', clientId: 'a', clients: 1, configVersion: 3 }]);
    const b = connect('b', 3);
    expect(b.inbox[0]).toMatchObject({ type: 'hello', clients: 2 });
    expect(a.inbox.at(-1)).toEqual({ type: 'presence', clients: 2 });
  });

  it('удирдлагын команд бусад руу дамжина, илгээгч рүү буцахгүй; илүү талбар хаягдана', () => {
    const a = connect('a');
    const b = connect('b');
    const c = connect('c');
    hub.message(a, control({ type: 'device/returnToAuto', deviceId: 'F07-SF', extra: 'x' }));
    const expected = {
      type: 'control',
      from: 'a',
      command: { type: 'device/returnToAuto', deviceId: 'F07-SF' },
    };
    expect(b.inbox.at(-1)).toEqual(expected);
    expect(c.inbox.at(-1)).toEqual(expected);
    expect(a.inbox.at(-1)).toMatchObject({ type: 'presence' });
  });

  it('буруу мессеж ба дамжуулахгүй команд → зөвхөн илгээгчид алдаа', () => {
    const a = connect('a');
    const b = connect('b');
    const before = b.inbox.length;
    hub.message(a, '{oops');
    hub.message(a, control({ type: 'alert/acknowledge', alertId: 'x' }));
    hub.message(a, control({ type: 'simulation/reset' }));
    hub.message(a, control({ type: 'simulation/setSpeed', speed: 3 }));
    hub.message(a, 'x'.repeat(5000));
    expect(a.inbox.slice(-5)).toEqual(Array(5).fill({ type: 'error', error: 'Invalid message' }));
    expect(b.inbox).toHaveLength(before);
  });

  it('хурдны хязгаар: цонх дотор хэт олон бол алдаа, дараагийн цонхонд дахин зөвшөөрнө', () => {
    const a = connect('a');
    const b = connect('b');
    const pause = control({ type: 'simulation/pause' });
    for (let index = 0; index < RATE_LIMIT; index += 1) hub.message(a, pause);
    hub.message(a, pause);
    expect(a.inbox.at(-1)).toEqual({ type: 'error', error: 'Rate limit exceeded' });
    time += RATE_WINDOW_MS;
    const count = b.inbox.length;
    hub.message(a, pause);
    expect(b.inbox).toHaveLength(count + 1);
  });

  it('service event: тохиргоо өөрчлөгдсөн — өөрчилсөн клиентээс бусдад', () => {
    const a = connect('a');
    const b = connect('b');
    hub.configChanged(7, 'a');
    expect(b.inbox.at(-1)).toEqual({ type: 'config-changed', configVersion: 7 });
    expect(a.inbox.at(-1)).not.toMatchObject({ type: 'config-changed' });
  });

  it('гарахад үлдсэн клиентэд шинэ тоо (хаагдаж буй socket жагсаалтад байсан ч)', () => {
    const a = connect('a');
    connect('b');
    hub.leave('b'); // peers-д b хэвээр байгаа (Durable Object-ийн close event-ийн дотор шиг)
    expect(a.inbox.at(-1)).toEqual({ type: 'presence', clients: 1 });
  });
});

// ---------- Durable Object adapter ----------

class FakeSocket implements HubSocket {
  sent: unknown[] = [];
  closed = false;
  private attachment: unknown = null;
  send(text: string) {
    if (this.closed) throw new Error('closed');
    this.sent.push(JSON.parse(text));
  }
  close() {
    this.closed = true;
  }
  serializeAttachment(value: unknown) {
    this.attachment = value;
  }
  deserializeAttachment() {
    return this.attachment;
  }
}

function fakeHub() {
  const sockets: FakeSocket[] = [];
  const state: HubState = {
    acceptWebSocket: (socket) => sockets.push(socket as FakeSocket),
    getWebSockets: () => sockets.filter((socket) => !socket.closed),
  };
  const hub = new BuildingHub(state, undefined, () => ({
    client: { fake: true },
    server: new FakeSocket(),
  }));
  return { hub, sockets };
}

const upgrade = (version = 1) =>
  new Request(`https://hub/connect?configVersion=${version}`, {
    headers: { Upgrade: 'websocket' },
  });

/** Node-ийн Response 101 статусыг зөвшөөрдөггүй — тестэд Durable Object-ийн хариуг шалгахгүй, зөвхөн дагалдах үр дүнг */
async function connectSocket(hub: BuildingHub, version = 1) {
  try {
    await hub.fetch(upgrade(version));
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
  }
}

describe('BuildingHub — Durable Object (D110)', () => {
  it('upgrade-гүй хүсэлт → 426; мэдэгдэхгүй зам → 404', async () => {
    const { hub } = fakeHub();
    expect((await hub.fetch(new Request('https://hub/connect'))).status).toBe(426);
    expect((await hub.fetch(new Request('https://hub/other'))).status).toBe(404);
  });

  it('холболт бүрт id хадгалж hello илгээнэ; мессежийг бусад руу дамжуулна; notify — бүгдэд', async () => {
    const { hub, sockets } = fakeHub();
    await connectSocket(hub, 4);
    await connectSocket(hub, 4);
    const [a, b] = sockets as [FakeSocket, FakeSocket];
    expect(a.sent[0]).toMatchObject({ type: 'hello', clients: 1, configVersion: 4 });
    const aId = (a.deserializeAttachment() as { id: string }).id;

    hub.webSocketMessage(a, control({ type: 'simulation/pause' }));
    expect(b.sent.at(-1)).toEqual({
      type: 'control',
      from: aId,
      command: { type: 'simulation/pause' },
    });

    const notify = await hub.fetch(
      new Request('https://hub/notify', {
        method: 'POST',
        body: JSON.stringify({ configVersion: 5, exceptClientId: aId }),
      }),
    );
    expect(notify.status).toBe(204);
    expect(b.sent.at(-1)).toEqual({ type: 'config-changed', configVersion: 5 });
    expect(a.sent.at(-1)).not.toMatchObject({ type: 'config-changed' });

    hub.webSocketClose(b, 1000);
    expect(a.sent.at(-1)).toEqual({ type: 'presence', clients: 1 });
  });
});

// ---------- Worker-ийн /ws маршрут ба editor-ын мэдэгдэл ----------

describe('GET /api/buildings/:id/ws ба service event (D110)', () => {
  let db: TestDb;
  let calls: { url: string; body?: string; headers: Headers }[];
  let env: Env;

  beforeEach(() => {
    db = createTestDb();
    calls = [];
    const namespace: HubNamespace = {
      idFromName: (name) => name,
      get: () => ({
        fetch: async (input, init) => {
          const request = typeof input === 'string' ? new Request(input, init) : input;
          calls.push({
            url: request.url,
            body: request.method === 'POST' ? await request.text() : undefined,
            headers: request.headers,
          });
          return new Response(null, { status: 204 });
        },
      }),
    };
    env = { FRONTEND_ORIGINS: ORIGIN, DB: db, EDITOR_TOKEN: 't', HUB: namespace };
  });

  const ws = (path: string, headers: Record<string, string>) =>
    worker.fetch(new Request(`https://api.test${path}`, { headers }), env);

  it('зөвшөөрсөн origin-оос upgrade → Durable Object руу тохиргооны хувилбартай дамжина', async () => {
    const response = await ws('/api/buildings/1/ws', { Origin: ORIGIN, Upgrade: 'websocket' });
    expect(response.status).toBe(204); // fake stub-ийн хариу
    expect(calls[0]?.url).toBe('https://hub/connect?configVersion=1');
    expect(calls[0]?.headers.get('Upgrade')).toBe('websocket');
  });

  it('monolith (D132): Worker-ийн өөрийн хаягаас (FRONTEND_ORIGINS-д байхгүй ч) upgrade зөвшөөрөгдөнө', async () => {
    const response = await ws('/api/buildings/1/ws', {
      Origin: 'https://api.test',
      Upgrade: 'websocket',
    });
    expect(response.status).toBe(204);
    expect(calls).toHaveLength(1);
  });

  it('origin-гүй/өөр origin → 403, upgrade-гүй → 426, байхгүй барилга → 404', async () => {
    expect((await ws('/api/buildings/1/ws', { Upgrade: 'websocket' })).status).toBe(403);
    expect(
      (await ws('/api/buildings/1/ws', { Origin: 'https://evil.test', Upgrade: 'websocket' }))
        .status,
    ).toBe(403);
    expect((await ws('/api/buildings/1/ws', { Origin: ORIGIN })).status).toBe(426);
    expect((await ws('/api/buildings/9/ws', { Origin: ORIGIN, Upgrade: 'websocket' })).status).toBe(
      404,
    );
    expect(calls).toHaveLength(0);
  });

  it('Durable Object тохируулаагүй бол 503', async () => {
    delete env.HUB;
    expect((await ws('/api/buildings/1/ws', { Origin: ORIGIN, Upgrade: 'websocket' })).status).toBe(
      503,
    );
  });

  it('editor-ын өөрчлөлтийн дараа шинэ хувилбараар notify, өөрчилсөн клиентийг хасна', async () => {
    const id = (
      db.raw.prepare("SELECT id FROM sensors WHERE code = 'F07-A-voc'").get() as { id: number }
    ).id;
    const response = await worker.fetch(
      new Request(`https://api.test/api/buildings/1/sensors/${id}`, {
        method: 'DELETE',
        headers: { Origin: ORIGIN, Authorization: 'Bearer t', 'X-Client-Id': 'me' },
      }),
      env,
    );
    expect(response.status).toBe(204);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('https://hub/notify');
    expect(JSON.parse(calls[0]?.body ?? '{}')).toEqual({ configVersion: 2, exceptClientId: 'me' });
  });

  it('амжилтгүй өөрчлөлт мэдэгдэхгүй', async () => {
    await worker.fetch(
      new Request('https://api.test/api/buildings/1/sensors/999999', {
        method: 'DELETE',
        headers: { Origin: ORIGIN, Authorization: 'Bearer t' },
      }),
      env,
    );
    expect(calls).toHaveLength(0);
  });
});
