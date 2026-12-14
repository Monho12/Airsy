import { describe, expect, it } from 'vitest';

import {
  parseClientMessage,
  parseServerMessage,
  parseSharedCommand,
  toSharedCommand,
} from './protocol';

describe('шууд холболтын протокол (D110)', () => {
  it('дамжих командууд шалгагдаж, илүү талбар хаягдана', () => {
    expect(parseSharedCommand({ type: 'simulation/pause', x: 1 })).toEqual({
      type: 'simulation/pause',
    });
    expect(parseSharedCommand({ type: 'simulation/setSpeed', speed: 5 })).toEqual({
      type: 'simulation/setSpeed',
      speed: 5,
    });
    expect(
      parseSharedCommand({
        type: 'device/setManual',
        deviceId: 'F07-SF',
        state: { kind: 'supply_fan', level: 2 },
      }),
    ).toEqual({
      type: 'device/setManual',
      deviceId: 'F07-SF',
      state: { kind: 'supply_fan', level: 2 },
    });
    expect(
      parseSharedCommand({
        type: 'scenario/startRoom',
        scenarioId: 'room-meeting',
        areaId: 'F07-A',
      }),
    ).toMatchObject({ areaId: 'F07-A' });
  });

  it('буруу эсвэл дамжуулахгүй команд → null', () => {
    expect(parseSharedCommand({ type: 'simulation/setSpeed', speed: 3 })).toBeNull();
    expect(parseSharedCommand({ type: 'alert/acknowledge', alertId: 'a' })).toBeNull();
    expect(parseSharedCommand({ type: 'simulation/reset' })).toBeNull();
    expect(parseSharedCommand({ type: 'device/setManual', deviceId: 'x', state: {} })).toBeNull();
    expect(parseSharedCommand({ type: 'sensor/disconnect', sensorId: '' })).toBeNull();
    expect(
      parseSharedCommand({ type: 'sensor/injectInvalid', sensorId: 'a', value: 'x' }),
    ).toBeNull();
    expect(parseSharedCommand(null)).toBeNull();
    expect(toSharedCommand({ type: 'simulation/reset' })).toBeNull();
    expect(toSharedCommand({ type: 'control/setAutoMode', enabled: false })).toEqual({
      type: 'control/setAutoMode',
      enabled: false,
    });
  });

  it('клиентийн мессеж: зөвхөн control, хэмжээний хязгаартай', () => {
    expect(
      parseClientMessage(JSON.stringify({ type: 'control', command: { type: 'scenario/stop' } })),
    ).toEqual({ type: 'control', command: { type: 'scenario/stop' } });
    expect(parseClientMessage(JSON.stringify({ type: 'hello' }))).toBeNull();
    expect(parseClientMessage('{')).toBeNull();
    expect(parseClientMessage(' '.repeat(3000))).toBeNull();
  });

  it('серверийн мессеж бүр төрлөөр шалгагдана', () => {
    const parse = (value: unknown) => parseServerMessage(JSON.stringify(value));
    expect(parse({ type: 'hello', clientId: 'a', clients: 2, configVersion: 1 })).toMatchObject({
      type: 'hello',
    });
    expect(parse({ type: 'hello', clientId: 'a', clients: -1, configVersion: 1 })).toBeNull();
    expect(parse({ type: 'presence', clients: 3 })).toEqual({ type: 'presence', clients: 3 });
    expect(parse({ type: 'config-changed', configVersion: 4 })).toEqual({
      type: 'config-changed',
      configVersion: 4,
    });
    expect(parse({ type: 'control', from: 'b', command: { type: 'emergency/end' } })).toMatchObject(
      { from: 'b' },
    );
    expect(parse({ type: 'control', from: 'b', command: { type: 'nope' } })).toBeNull();
    expect(parse({ type: 'error', error: 'x' })).toEqual({ type: 'error', error: 'x' });
    expect(parse({ type: 'other' })).toBeNull();
  });
});
