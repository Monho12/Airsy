import { beforeEach, describe, expect, it } from 'vitest';

import { floorIdOfArea, initialUiState, useUiStore } from './uiStore';

beforeEach(() => {
  useUiStore.setState(initialUiState);
});

describe('uiStore (§10.3)', () => {
  it('бүс сонгоход давхрыг хамт сонгоно', () => {
    useUiStore.getState().selectArea('F07-A');
    expect(useUiStore.getState()).toMatchObject({
      selectedFloorId: 'F07',
      selectedAreaId: 'F07-A',
    });
  });

  it('өөр давхар сонгоход бүсийн сонголт цэвэрлэгдэнэ', () => {
    useUiStore.getState().selectArea('F07-A');
    useUiStore.getState().selectFloor('F02');
    expect(useUiStore.getState()).toMatchObject({ selectedFloorId: 'F02', selectedAreaId: null });
  });

  it('selectArea(null) нь бүсийн сонголтыг цуцлаад давхрын сонголтыг хадгална', () => {
    useUiStore.getState().selectArea('F07-A');
    useUiStore.getState().selectArea(null);
    expect(useUiStore.getState()).toMatchObject({ selectedFloorId: 'F07', selectedAreaId: null });
  });

  it('ижил давхрыг дахин сонгоход бүсийн сонголт хадгалагдана', () => {
    useUiStore.getState().selectArea('F07-A');
    useUiStore.getState().selectFloor('F07');
    expect(useUiStore.getState().selectedAreaId).toBe('F07-A');
  });

  it('reducedMotion = override ?? системийн тохиргоо', () => {
    const { setSystemReducedMotion, setReducedMotionOverride } = useUiStore.getState();
    setSystemReducedMotion(true);
    expect(useUiStore.getState().reducedMotion).toBe(true);
    setReducedMotionOverride(false);
    expect(useUiStore.getState().reducedMotion).toBe(false);
    setReducedMotionOverride(null);
    expect(useUiStore.getState().reducedMotion).toBe(true);
  });

  it('«Харагдацыг сэргээх» бүрт token нэмэгдэнэ', () => {
    useUiStore.getState().requestCameraReset();
    useUiStore.getState().requestCameraReset();
    expect(useUiStore.getState().cameraResetToken).toBe(2);
  });

  it('floorIdOfArea нь §5.2-ын ID дүрмийг дагана', () => {
    expect(floorIdOfArea('F12-B')).toBe('F12');
    expect(() => floorIdOfArea('F12')).toThrow();
  });
});

describe('uiStore — өрөөний hover ба давхар тусгаарлах (D108)', () => {
  beforeEach(() => {
    useUiStore.setState(initialUiState);
  });

  it('hoverArea нь hover хийсэн өрөөг хадгалж, null-аар цэвэрлэнэ', () => {
    useUiStore.getState().hoverArea('F07-A');
    expect(useUiStore.getState().hoveredAreaId).toBe('F07-A');
    useUiStore.getState().hoverArea(null);
    expect(useUiStore.getState().hoveredAreaId).toBeNull();
  });

  it('setOnlySelectedFloor асаах/унтраах', () => {
    expect(useUiStore.getState().onlySelectedFloor).toBe(false);
    useUiStore.getState().setOnlySelectedFloor(true);
    expect(useUiStore.getState().onlySelectedFloor).toBe(true);
  });
});

describe('uiStore — устсан давхрыг мартах (D118)', () => {
  const existsExcept = (floor: string) => ({
    floor: (id: string) => id !== floor,
    area: (id: string) => !id.startsWith(`${floor}-`),
  });

  it('сонгосон давхар устсан бол сонголт, тусгаарлалт, шүүлт, хүлээгдэж буй сценари цэвэрлэгдэнэ', () => {
    const store = useUiStore.getState();
    store.selectArea('F12-A');
    store.setOnlySelectedFloor(true);
    store.hoverFloor('F12');
    store.setAlertFilter({ floor: 'F12' });
    store.setEventFilter({ floor: 'F12' });
    store.setPendingRoomScenario({ scenarioId: 'R1', areaId: 'F12-C' } as never);

    useUiStore.getState().forgetMissing(existsExcept('F12'));
    const state = useUiStore.getState();
    expect(state.selectedFloorId).toBeNull();
    expect(state.selectedAreaId).toBeNull();
    expect(state.onlySelectedFloor).toBe(false);
    expect(state.hoveredFloorId).toBeNull();
    expect(state.alertFilter.floor).toBe('all');
    expect(state.eventFilter.floor).toBe('all');
    expect(state.pendingRoomScenario).toBeNull();
  });

  it('бусад давхар устсан бол сонголт хэвээр', () => {
    useUiStore.getState().selectArea('F03-A');
    useUiStore.getState().setAlertFilter({ floor: 'building' });
    useUiStore.getState().forgetMissing(existsExcept('F12'));
    const state = useUiStore.getState();
    expect(state.selectedFloorId).toBe('F03');
    expect(state.selectedAreaId).toBe('F03-A');
    expect(state.alertFilter.floor).toBe('building');
  });
});
