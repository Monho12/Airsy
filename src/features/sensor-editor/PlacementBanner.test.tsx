import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { mn } from '@/domain/i18n/mn';
import { initialSensorEditorState, useSensorEditorStore } from '@/store/sensorEditorStore';

import { PlacementBanner } from './PlacementBanner';

const t = mn.sensorEditor;

beforeEach(() => {
  useSensorEditorStore.setState(initialSensorEditorState);
});

describe('PlacementBanner (D124)', () => {
  it('байрлуулах горим ба хаалттай самбарт л заавар харагдана; «Болих» горимыг цуцална', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<PlacementBanner visible />);
    expect(screen.queryByRole('status')).toBeNull();

    act(() =>
      useSensorEditorStore
        .getState()
        .startPlacement({ kind: 'add', areaId: 'F02-A', metric: 'temperature' }),
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      t.placingHint(mn.metrics.shortLabel.temperature),
    );

    rerender(<PlacementBanner visible={false} />);
    expect(screen.queryByRole('status')).toBeNull();

    rerender(<PlacementBanner visible />);
    await user.click(screen.getByRole('button', { name: t.cancel }));
    expect(useSensorEditorStore.getState().placement).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });
});
