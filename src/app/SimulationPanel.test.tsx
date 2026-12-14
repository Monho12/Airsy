import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mn } from '@/domain/i18n/mn';
import { applySnapshot } from '@/store/adapter';
import { initialLiveState, useLiveStore } from '@/store/liveStore';
import { createMockSnapshot } from '@/store/mockSnapshot';
import { initialUiState, useUiStore } from '@/store/uiStore';

import { App } from './App';

beforeEach(() => {
  useLiveStore.setState(initialLiveState, true);
  useUiStore.setState(initialUiState);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  return () => vi.restoreAllMocks();
});

function renderApp() {
  applySnapshot(createMockSnapshot());
  const user = userEvent.setup();
  render(<App />);
  const toggle = screen.getByRole('button', {
    name: new RegExp(`^${mn.common.simulationButton}`),
  });
  const drawer = document.getElementById(toggle.getAttribute('aria-controls')!)!;
  return { user, toggle, drawer };
}

describe('Симуляцийн самбар (D116)', () => {
  it('анхдагчаар хаалттай: агуулга inert, сценарийн жагсаалт самбар дотор', () => {
    const { toggle, drawer } = renderApp();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(drawer).toHaveAttribute('data-open', 'false');
    expect(drawer).toHaveAttribute('inert');
    // Сценари доод хэсэгт давхардахгүй — зөвхөн самбар дотор
    expect(within(drawer).getByRole('region', { name: mn.scenarios.panel.title })).toBeTruthy();
    expect(screen.getAllByRole('region', { name: mn.scenarios.panel.title })).toHaveLength(1);
  });

  it('товч дарахад нээгдэж, дахин дарахад хаагдана', async () => {
    const { user, toggle, drawer } = renderApp();
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(drawer).toHaveAttribute('data-open', 'true');
    expect(drawer).not.toHaveAttribute('inert');
    await user.click(toggle);
    expect(drawer).toHaveAttribute('data-open', 'false');
  });

  it('Esc хааж, focus-ийг товч руу буцаана', async () => {
    const { user, toggle, drawer } = renderApp();
    await user.click(toggle);
    await user.keyboard('{Escape}');
    expect(drawer).toHaveAttribute('data-open', 'false');
    expect(toggle).toHaveFocus();
  });

  it('товчны төлөв: ажиллаж байвал «ШУУД», зогссон бол «ТҮР ЗОГССОН» (FR-M6)', () => {
    const { toggle } = renderApp();
    const running = useLiveStore.getState().snapshot!.simulation.running;
    expect(toggle).toHaveTextContent(
      running ? mn.common.simulation.live : mn.common.simulation.paused,
    );
  });
});
