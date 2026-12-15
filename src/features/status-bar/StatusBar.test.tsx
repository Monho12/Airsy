// Төлөвийн мөр ба симуляцийн удирдлага (FR-S1, §8.2, §8.5, §8.7, §9.4, D74).
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mn } from '@/domain/i18n/mn';
import type { AerisCommand, AerisRuntime, CommandResult } from '@/domain/runtime/AerisRuntime';
import type { LiveSnapshot } from '@/domain/types';
import { applySnapshot } from '@/store/adapter';
import { initialLiveState, useLiveStore } from '@/store/liveStore';
import { createMockSnapshot } from '@/store/mockSnapshot';
import { registerRuntime } from '@/store/runtime';
import { initialUiState, useUiStore } from '@/store/uiStore';

import { SimulationTransport } from './SimulationControls';
import { StatusBar } from './StatusBar';

const text = mn.common.simulation;

function fakeRuntime(result: CommandResult = { ok: true }) {
  const dispatch = vi.fn<(command: AerisCommand) => Promise<CommandResult>>(async () => result);
  const runtime: AerisRuntime = {
    start: vi.fn(),
    stop: vi.fn(),
    getSnapshot: vi.fn(),
    subscribe: vi.fn(() => () => {}),
    dispatch,
  };
  return { runtime, dispatch };
}

const snapshotWith = (simulation: Partial<LiveSnapshot['simulation']>): LiveSnapshot => {
  const base = createMockSnapshot();
  return { ...base, simulation: { ...base.simulation, ...simulation } };
};

beforeEach(() => {
  useLiveStore.setState(initialLiveState);
  useUiStore.setState(initialUiState);
});

afterEach(() => registerRuntime(null));

describe('StatusBar — симуляцийн удирдлага', () => {
  it('runtime бүртгэгдээгүй бол удирдлага огт байхгүй (§8.7)', () => {
    applySnapshot(snapshotWith({ running: true }));
    render(
      <>
        <StatusBar />
        <SimulationTransport />
      </>,
    );
    expect(screen.queryByRole('group', { name: text.controlsLabel })).toBeNull();
    expect(screen.getByText(mn.control.autoModeLabel)).toBeInTheDocument();
  });

  it('ажиллаж байхад: «Түр зогсоох» товч, ШУУД тэмдэг лугшилттай; товч дарахад pause илгээнэ', async () => {
    const { runtime, dispatch } = fakeRuntime();
    registerRuntime(runtime);
    applySnapshot(snapshotWith({ running: true, speed: 1 }));
    render(<SimulationTransport />);

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent(text.live);
    expect(status).toHaveClass('sim-live--pulse');

    await userEvent.click(screen.getByRole('button', { name: text.pause }));
    expect(dispatch).toHaveBeenCalledWith({ type: 'simulation/pause' });
  });

  it('түр зогссон үед: «Үргэлжлүүлэх» товч, ТҮР ЗОГССОН тэмдэг лугшилтгүй; play илгээнэ', async () => {
    const { runtime, dispatch } = fakeRuntime();
    registerRuntime(runtime);
    applySnapshot(snapshotWith({ running: false }));
    render(<SimulationTransport />);

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent(text.paused);
    expect(status).not.toHaveClass('sim-live--pulse');

    await userEvent.click(screen.getByRole('button', { name: text.play }));
    expect(dispatch).toHaveBeenCalledWith({ type: 'simulation/play' });
  });

  it('хөдөлгөөн багасгах үед ШУУД лугшихгүй (§8.5)', () => {
    registerRuntime(fakeRuntime().runtime);
    useUiStore.setState({ reducedMotion: true });
    applySnapshot(snapshotWith({ running: true }));
    render(<SimulationTransport />);
    expect(screen.getByRole('status')).toHaveTextContent(text.live);
    expect(screen.getByRole('status')).not.toHaveClass('sim-live--pulse');
  });

  it('хурдны сегмент сонголт: 1×, 2×, 5×, 10×; дарахад setSpeed илгээнэ', async () => {
    const { runtime, dispatch } = fakeRuntime();
    registerRuntime(runtime);
    applySnapshot(snapshotWith({ running: true, speed: 1 }));
    render(<SimulationTransport />);

    const group = screen.getByRole('radiogroup', { name: text.speed });
    const radios = within(group).getAllByRole('radio');
    expect(radios.map((r) => r.textContent)).toEqual(['1×', '2×', '5×', '10×']);
    expect(within(group).getByRole('radio', { name: '1×' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await userEvent.click(within(group).getByRole('radio', { name: '5×' }));
    expect(dispatch).toHaveBeenCalledWith({ type: 'simulation/setSpeed', speed: 5 });
  });

  it('snapshot-ийн хурд өөрчлөгдөхөд сонголт дагана (шинэ төлөв subscribe-аар ирнэ)', () => {
    registerRuntime(fakeRuntime().runtime);
    applySnapshot(snapshotWith({ running: true, speed: 1 }));
    render(<SimulationTransport />);
    act(() => applySnapshot(snapshotWith({ running: true, speed: 10 })));
    expect(screen.getByRole('radio', { name: '10×' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: '1×' })).toHaveAttribute('aria-checked', 'false');
  });

  it('татгалзсан командын Монгол шалтгааныг харуулна (§9.4)', async () => {
    const reason = mn.common.runtime.notRunning;
    registerRuntime(fakeRuntime({ ok: false, reason }).runtime);
    applySnapshot(snapshotWith({ running: true }));
    render(<SimulationTransport />);
    await userEvent.click(screen.getByRole('button', { name: text.pause }));
    expect(await screen.findByRole('alert')).toHaveTextContent(reason);
  });
});

describe('StatusBar — автомат горимын товч (FR-C6, D78)', () => {
  it('aria-pressed-тэй; дарахад control/setAutoMode илгээнэ', async () => {
    const { runtime, dispatch } = fakeRuntime();
    registerRuntime(runtime);
    applySnapshot(createMockSnapshot());
    render(<StatusBar />);
    const toggle = screen.getByRole('button', { name: mn.control.autoModeLabel });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(toggle).toHaveTextContent(mn.control.autoModeOn);
    await userEvent.setup().click(toggle);
    expect(dispatch).toHaveBeenCalledWith({ type: 'control/setAutoMode', enabled: false });
  });

  it('татгалзвал Монгол шалтгааныг харуулна', async () => {
    const { runtime } = fakeRuntime({ ok: false, reason: 'Шалтгаан' });
    registerRuntime(runtime);
    applySnapshot(createMockSnapshot());
    render(<StatusBar />);
    await userEvent.setup().click(screen.getByRole('button', { name: mn.control.autoModeLabel }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Шалтгаан');
  });
});

describe('StatusBar — утасны богино шошго (D124)', () => {
  it('богино шошго зөвхөн харагдацад; дэлгэц уншигч бүтэн шошгыг уншина', () => {
    applySnapshot(createMockSnapshot());
    const { container } = render(<StatusBar />);
    const terms = [...container.querySelectorAll('dt')];
    expect(terms.map((term) => term.querySelector('.status-bar__label')?.textContent)).toEqual([
      mn.common.buildingStatus,
      mn.common.regions.alerts,
      mn.control.autoModeLabel,
    ]);
    const shorts = [...container.querySelectorAll('.status-bar__label-short')];
    expect(shorts.map((node) => node.textContent)).toEqual([
      mn.common.statusBarShort.alerts,
      mn.common.statusBarShort.autoMode,
    ]);
    shorts.forEach((node) => expect(node).toHaveAttribute('aria-hidden', 'true'));
  });
});
