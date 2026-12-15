import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AerisRuntime } from '@/domain/runtime/AerisRuntime';

import {
  initialRealtimeState,
  RealtimeClient,
  realtimeUrl,
  RECONNECT_DELAYS_MS,
  useRealtimeStore,
  type SocketLike,
} from './realtime';
import { createSyncedRuntime } from './syncedRuntime';

class FakeSocket implements SocketLike {
  readyState = 0;
  sent: unknown[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  send(text: string) {
    this.sent.push(JSON.parse(text));
  }
  close() {
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  receive(message: unknown) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
  drop() {
    this.readyState = 3;
    this.onclose?.();
  }
}

function setup() {
  const sockets: FakeSocket[] = [];
  const timers: { callback: () => void; ms: number }[] = [];
  const onConfigChanged = vi.fn();
  const onControl = vi.fn();
  const client = new RealtimeClient({
    url: 'wss://api.test/api/buildings/1/ws',
    onConfigChanged,
    onControl,
    createSocket: () => {
      const socket = new FakeSocket();
      sockets.push(socket);
      return socket;
    },
    setTimer: (callback, ms) => timers.push({ callback, ms }),
    clearTimer: () => {},
  });
  return { client, sockets, timers, onConfigChanged, onControl };
}

const hello = (configVersion: number, clientId = 'me') => ({
  type: 'hello',
  clientId,
  clients: 2,
  configVersion,
});

beforeEach(() => {
  useRealtimeStore.setState(initialRealtimeState);
});

describe('realtimeUrl (D110)', () => {
  it('http → ws, https → wss', () => {
    expect(realtimeUrl('https://aeris-api.example.dev', 1)).toBe(
      'wss://aeris-api.example.dev/api/buildings/1/ws',
    );
    expect(realtimeUrl('http://127.0.0.1:8787/', 2)).toBe('ws://127.0.0.1:8787/api/buildings/2/ws');
  });

  it('хоосон API хаяг (monolith, D132) → хуудасны өөрийн хаяг', () => {
    expect(realtimeUrl('', 1, 'https://aeris-api.example.dev')).toBe(
      'wss://aeris-api.example.dev/api/buildings/1/ws',
    );
    expect(realtimeUrl('', 3, 'http://localhost:5173')).toBe(
      'ws://localhost:5173/api/buildings/3/ws',
    );
  });
});

describe('RealtimeClient (D110)', () => {
  it('hello → online, clientId ба клиентийн тоо; presence тоог шинэчилнэ', () => {
    const { client, sockets } = setup();
    client.start();
    expect(useRealtimeStore.getState().status).toBe('connecting');
    sockets[0]!.open();
    sockets[0]!.receive(hello(1));
    expect(useRealtimeStore.getState()).toEqual({ status: 'online', clientId: 'me', clients: 2 });
    sockets[0]!.receive({ type: 'presence', clients: 3 });
    expect(useRealtimeStore.getState().clients).toBe(3);
  });

  it('тохиргооны шинэ хувилбар ирэхэд л дахин ачаална (хуучин/ижил бол үгүй)', () => {
    const { client, sockets, onConfigChanged } = setup();
    client.start();
    sockets[0]!.open();
    sockets[0]!.receive(hello(3));
    expect(onConfigChanged).not.toHaveBeenCalled();
    sockets[0]!.receive({ type: 'config-changed', configVersion: 3 });
    expect(onConfigChanged).not.toHaveBeenCalled();
    sockets[0]!.receive({ type: 'config-changed', configVersion: 4 });
    expect(onConfigChanged).toHaveBeenCalledTimes(1);
  });

  it('тасарвал хүлээлт нэмэгдэж дахин холбогдоно; тасарсан хооронд өөрчлөгдсөн бол hello-оор ачаална', () => {
    const { client, sockets, timers, onConfigChanged } = setup();
    client.start();
    sockets[0]!.open();
    sockets[0]!.receive(hello(1));
    sockets[0]!.drop();
    expect(useRealtimeStore.getState().status).toBe('offline');
    expect(timers[0]?.ms).toBe(RECONNECT_DELAYS_MS[0]);

    timers[0]!.callback();
    expect(sockets).toHaveLength(2);
    sockets[1]!.drop(); // нээгдэхээс өмнө тасарсан
    expect(timers[1]?.ms).toBe(RECONNECT_DELAYS_MS[1]);

    timers[1]!.callback();
    sockets[2]!.open();
    sockets[2]!.receive(hello(2, 'me2'));
    expect(onConfigChanged).toHaveBeenCalledTimes(1);
    expect(useRealtimeStore.getState().clientId).toBe('me2');
  });

  it('өөрөө ачаалсан хувилбарыг мэдвэл дахин холбогдоход дахин ачаалахгүй (D123)', () => {
    const { client, sockets, timers, onConfigChanged } = setup();
    client.start();
    sockets[0]!.open();
    sockets[0]!.receive(hello(1));
    // Editor өөрөө өөрчилж хувилбар 2-ыг ачаалсан — сервер түүнд config-changed илгээдэггүй
    client.noteConfigVersion(2);
    client.noteConfigVersion(1); // хуучин хувилбар буцаахгүй
    sockets[0]!.drop();
    timers[0]!.callback();
    sockets[1]!.open();
    sockets[1]!.receive(hello(2));
    expect(onConfigChanged).not.toHaveBeenCalled();
    // Тэр хооронд өөр хүн 3 болгосон бол ачаална
    sockets[1]!.receive({ type: 'config-changed', configVersion: 3 });
    expect(onConfigChanged).toHaveBeenCalledTimes(1);
  });

  it('өөр клиентийн команд дамжина; буруу мессеж үл тоомсорлогдоно', () => {
    const { client, sockets, onControl } = setup();
    client.start();
    sockets[0]!.open();
    sockets[0]!.receive({ type: 'control', from: 'x', command: { type: 'simulation/pause' } });
    sockets[0]!.receive({ type: 'control', from: 'x', command: { type: 'rm -rf' } });
    sockets[0]!.onmessage?.({ data: '{oops' });
    expect(onControl).toHaveBeenCalledTimes(1);
    expect(onControl).toHaveBeenCalledWith({ type: 'simulation/pause' });
  });

  it('sendControl зөвхөн нээлттэй үед; stop нь дахин холбогдохгүй', () => {
    const { client, sockets, timers } = setup();
    client.start();
    client.sendControl({ type: 'scenario/stop' });
    sockets[0]!.open();
    client.sendControl({ type: 'scenario/stop' });
    expect(sockets[0]!.sent).toEqual([{ type: 'control', command: { type: 'scenario/stop' } }]);
    client.stop();
    expect(useRealtimeStore.getState().status).toBe('off');
    sockets[0]!.drop();
    expect(timers).toHaveLength(0);
  });
});

describe('createSyncedRuntime (D110)', () => {
  function fakeRuntime(ok = true) {
    const dispatch = vi.fn(async () =>
      ok ? { ok: true as const } : { ok: false as const, reason: 'x' },
    );
    const runtime = { dispatch } as unknown as AerisRuntime;
    return { runtime, dispatch };
  }

  it('амжилттай дамжих командыг илгээнэ; acknowledge/reset ба амжилтгүйг илгээхгүй', async () => {
    const send = vi.fn();
    const { runtime } = fakeRuntime();
    const synced = createSyncedRuntime(runtime, send);
    await synced.dispatch({ type: 'device/returnToAuto', deviceId: 'F07-SF' });
    await synced.dispatch({ type: 'alert/acknowledge', alertId: 'a' });
    await synced.dispatch({ type: 'simulation/reset' });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({ type: 'device/returnToAuto', deviceId: 'F07-SF' });

    const failing = createSyncedRuntime(fakeRuntime(false).runtime, send);
    await failing.dispatch({ type: 'scenario/stop' });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('өөр клиентийн командыг хэрэгжүүлэхдээ дахин илгээхгүй', async () => {
    const send = vi.fn();
    const { runtime, dispatch } = fakeRuntime();
    await createSyncedRuntime(runtime, send).applyRemote({ type: 'simulation/pause' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'simulation/pause' });
    expect(send).not.toHaveBeenCalled();
  });
});
