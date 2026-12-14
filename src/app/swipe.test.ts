import { describe, expect, it } from 'vitest';

import { SWIPE_MIN_DISTANCE, swipeIntent } from './swipe';

describe('swipeIntent (D121)', () => {
  it('зүүн самбар: баруун тийш нээх, зүүн тийш хаах', () => {
    expect(swipeIntent(80, 5, 'left')).toBe('open');
    expect(swipeIntent(-80, 5, 'left')).toBe('close');
  });

  it('баруун самбар: зүүн тийш нээх, баруун тийш хаах', () => {
    expect(swipeIntent(-80, 5, 'right')).toBe('open');
    expect(swipeIntent(80, 5, 'right')).toBe('close');
  });

  it('богино эсвэл голдуу босоо хөдөлгөөн гулсуулалт биш', () => {
    expect(swipeIntent(SWIPE_MIN_DISTANCE - 1, 0, 'left')).toBeNull();
    expect(swipeIntent(60, 50, 'left')).toBeNull();
    expect(swipeIntent(0, 200, 'right')).toBeNull();
  });
});
