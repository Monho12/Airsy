// Тохиргооны store (D119): дахин тавихад үе өсөж, сонсогч шинэ тохиргоог авна — App-ыг бүхэлд нь дахин mount хийхгүй.
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { buildingConfig } from '@/test/domain/building';

import {
  getBuildingConfig,
  getConfigGeneration,
  setBuildingConfig,
  useBuildingConfig,
  useConfigGeneration,
} from './buildingConfig';

afterEach(() => setBuildingConfig(buildingConfig));

describe('buildingConfig store (D119)', () => {
  it('дахин тавихад hook шинэ тохиргоо ба өссөн үеийг буцаана', () => {
    const { result } = renderHook(() => ({
      config: useBuildingConfig(),
      generation: useConfigGeneration(),
    }));
    const before = result.current.generation;
    const next = { ...buildingConfig, sensors: {} };
    act(() => setBuildingConfig(next));
    expect(result.current.config).toBe(next);
    expect(result.current.generation).toBe(before + 1);
    expect(getBuildingConfig()).toBe(next);
    expect(getConfigGeneration()).toBe(before + 1);
  });
});
