import { beforeEach, describe, expect, it } from 'vitest';

import { initialSensorEditorState, useSensorEditorStore } from './sensorEditorStore';

beforeEach(() => {
  useSensorEditorStore.setState(initialSensorEditorState);
});

describe('sensorEditorStore (D109)', () => {
  it('байрлуулах горимын бүсэд л цэг хүлээн авч, горимыг дуусгана', () => {
    const store = useSensorEditorStore.getState();
    expect(store.placeAt('F07-A', { x: 1, y: 1, z: 1 })).toBe(false); // горимгүй
    store.startPlacement({ kind: 'add', areaId: 'F07-A', metric: 'co2' });
    expect(useSensorEditorStore.getState().placeAt('F07-B', { x: 1, y: 1, z: 1 })).toBe(false);
    expect(useSensorEditorStore.getState().placeAt('F07-A', { x: 2, y: 1, z: 3 })).toBe(true);
    const state = useSensorEditorStore.getState();
    expect(state.placement).toBeNull();
    expect(state.placed?.position).toEqual({ x: 2, y: 1, z: 3 });
  });

  it('хаахад горим ба дарсан цэг цуцлагдана', () => {
    const store = useSensorEditorStore.getState();
    store.setOpen(true);
    store.startPlacement({ kind: 'add', areaId: 'F07-A', metric: 'co2' });
    useSensorEditorStore.getState().setOpen(false);
    expect(useSensorEditorStore.getState()).toMatchObject({ open: false, placement: null });
  });
});
