import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { mn } from '@/domain/i18n/mn';
import { applySnapshot } from '@/store/adapter';
import { initialLiveState, useLiveStore } from '@/store/liveStore';
import { createMockSnapshot } from '@/store/mockSnapshot';
import { useSensorEditorStore } from '@/store/sensorEditorStore';
import { initialUiState, useUiStore } from '@/store/uiStore';

import { DetailPanel } from './DetailPanel';

const t = mn.common.detailTabs;

beforeEach(() => {
  useLiveStore.setState(initialLiveState, true);
  useUiStore.setState(initialUiState);
  useSensorEditorStore.getState().setOpen(false);
});

describe('DetailPanel (D121)', () => {
  it('нэг л табын агуулга зурагдана; ←/→, Home/End-ээр таб солино', async () => {
    const user = userEvent.setup();
    applySnapshot(createMockSnapshot());
    render(<DetailPanel open />);
    const floor = screen.getByRole('tab', { name: t.floor });
    expect(floor).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: mn.common.regions.devices })).toBeNull();

    floor.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: t.devices })).toHaveFocus();
    expect(useUiStore.getState().detailTab).toBe('devices');
    expect(screen.getByRole('region', { name: mn.common.regions.devices })).toBeInTheDocument();

    await user.keyboard('{End}');
    expect(useUiStore.getState().detailTab).toBe('sensors');
    await user.keyboard('{ArrowRight}');
    expect(useUiStore.getState().detailTab).toBe('floor');
    await user.keyboard('{ArrowLeft}');
    expect(useUiStore.getState().detailTab).toBe('sensors');
  });

  it('идэвхтэй дохионы тоо табын нэрэнд', () => {
    const snapshot = createMockSnapshot();
    applySnapshot(snapshot);
    render(<DetailPanel open />);
    expect(screen.getByLabelText(t.alertsCount(snapshot.alerts.active.length))).toHaveTextContent(
      String(snapshot.alerts.active.length),
    );
  });

  it('мэдрэгчийн таб нээлттэй самбарт харагдаж байхад л 3D засварлах горим идэвхжинэ (D109)', () => {
    useUiStore.getState().setDetailTab('sensors');
    const { rerender } = render(<DetailPanel open />);
    expect(useSensorEditorStore.getState().open).toBe(true);
    rerender(<DetailPanel open={false} />);
    expect(useSensorEditorStore.getState().open).toBe(false);
  });

  it('байрлуулж байх үед самбар хаагдсан ч горим үргэлжилнэ (D124)', () => {
    useUiStore.getState().setDetailTab('sensors');
    const { rerender } = render(<DetailPanel open />);
    act(() =>
      useSensorEditorStore
        .getState()
        .startPlacement({ kind: 'add', areaId: 'F02-A', metric: 'co2' }),
    );
    rerender(<DetailPanel open={false} />);
    expect(useSensorEditorStore.getState().open).toBe(true);
    expect(useSensorEditorStore.getState().placement).not.toBeNull();
    // Горим дуусмагц (самбар хаалттай) засварлах тэмдэг унтарна
    act(() => useSensorEditorStore.getState().cancelPlacement());
    expect(useSensorEditorStore.getState().open).toBe(false);
  });
});
