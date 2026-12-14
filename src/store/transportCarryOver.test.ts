import { describe, expect, it, vi } from 'vitest';

import { carryOverTransport } from './transportCarryOver';

describe('carryOverTransport (D123)', () => {
  it('түр зогсоосон ба хурдыг шинэ runtime-д шилжүүлнэ', async () => {
    const dispatch = vi.fn().mockResolvedValue({ ok: true });
    await carryOverTransport({ running: false, speed: 5 }, { dispatch });
    expect(dispatch.mock.calls.map(([command]) => command)).toEqual([
      { type: 'simulation/setSpeed', speed: 5 },
      { type: 'simulation/pause' },
    ]);
  });

  it('анхдагч төлөв (ажиллаж буй, 1×) эсвэл өмнөх runtime байхгүй бол юу ч илгээхгүй', async () => {
    const dispatch = vi.fn().mockResolvedValue({ ok: true });
    await carryOverTransport({ running: true, speed: 1 }, { dispatch });
    await carryOverTransport(null, { dispatch });
    expect(dispatch).not.toHaveBeenCalled();
  });
});
