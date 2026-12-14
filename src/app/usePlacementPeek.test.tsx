// Мэдрэгч байрлуулах үеийн самбарын зан төлөв (D124): утсан дээр байрлуулах эхлэхэд самбар хаагдаж, дуусахад
// «Мэдрэгч» табаар буцаж нээгдэнэ.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { initialSensorEditorState, useSensorEditorStore } from '@/store/sensorEditorStore';
import { initialUiState, useUiStore } from '@/store/uiStore';

import { usePlacementPeek } from './usePlacementPeek';

const placement = { kind: 'add', areaId: 'F02-A', metric: 'co2' } as const;

beforeEach(() => {
  useUiStore.setState(initialUiState);
  useSensorEditorStore.setState(initialSensorEditorState);
  useUiStore.getState().openDetailDrawer('sensors');
});

describe('usePlacementPeek', () => {
  it('утсан дээр: эхлэхэд самбар хаагдана, байрлуулсны дараа «Мэдрэгч» табаар нээгдэнэ', () => {
    renderHook(() => usePlacementPeek(true));
    act(() => useSensorEditorStore.getState().startPlacement(placement));
    expect(useUiStore.getState().detailDrawerOpen).toBe(false);
    act(() => useUiStore.getState().setDetailTab('floor'));
    act(() => {
      useSensorEditorStore.getState().placeAt('F02-A', { x: 1, y: 0, z: 1 });
    });
    expect(useUiStore.getState().detailDrawerOpen).toBe(true);
    expect(useUiStore.getState().detailTab).toBe('sensors');
  });

  it('утсан дээр болиулахад ч самбар буцаж нээгдэнэ', () => {
    renderHook(() => usePlacementPeek(true));
    act(() => useSensorEditorStore.getState().startPlacement(placement));
    act(() => useSensorEditorStore.getState().cancelPlacement());
    expect(useUiStore.getState().detailDrawerOpen).toBe(true);
  });

  it('том дэлгэцэд самбар нээлттэй хэвээр (3D-д дарах зай хангалттай)', () => {
    renderHook(() => usePlacementPeek(false));
    act(() => useSensorEditorStore.getState().startPlacement(placement));
    expect(useUiStore.getState().detailDrawerOpen).toBe(true);
  });
});
