import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildingConfig } from '@/test/domain/building';
import { formatTimeMn, mn } from '@/domain/i18n/mn';
import type { AerisCommand, AerisRuntime, CommandResult } from '@/domain/runtime/AerisRuntime';
import type { LiveSnapshot, SensorReading } from '@/domain/types';
import { applySnapshot } from '@/store/adapter';
import { initialLiveState, useLiveStore } from '@/store/liveStore';
import { createMockSnapshot } from '@/store/mockSnapshot';
import { registerRuntime } from '@/store/runtime';
import { initialUiState, useUiStore } from '@/store/uiStore';

import { FloorDetails } from './FloorDetails';

beforeEach(() => {
  useLiveStore.setState(initialLiveState, true);
  useUiStore.setState(initialUiState);
});

function renderFloor(floorId: string, snapshot: LiveSnapshot = createMockSnapshot()) {
  applySnapshot(snapshot);
  useUiStore.getState().selectFloor(floorId);
  render(<FloorDetails />);
  return snapshot;
}

/** Бүсийн мөрийн товч (хүснэгтийн мөрийн гарчиг) */
function areaButton(areaId: string): HTMLElement {
  const name = buildingConfig.areas[areaId]!.name;
  return screen.getByRole('button', { name: (accessible) => accessible === name });
}

/** Бүсийг сонгоод (3D-д тодруулахтай ижил) доорх «Хэмжсэн: … · …» мөрийг буцаана */
function areaMeta(areaId: string): HTMLElement {
  act(() => useUiStore.getState().selectArea(areaId));
  const area = screen.getByRole('region', { name: buildingConfig.areas[areaId]!.name });
  const meta = area.querySelector<HTMLElement>('[data-connection]');
  if (meta === null) throw new Error(`${areaId}: хэмжилтийн мөр олдсонгүй`);
  return meta;
}

function withAreaReadings(
  areaId: string,
  change: (reading: SensorReading, index: number) => SensorReading,
): LiveSnapshot {
  const snapshot = createMockSnapshot();
  const readings = { ...snapshot.readings };
  Object.values(buildingConfig.sensors)
    .filter((sensor) => sensor.areaId === areaId)
    .forEach((sensor, index) => {
      readings[sensor.id] = change(readings[sensor.id]!, index);
    });
  return { ...snapshot, readings };
}

describe('FloorDetails — нягт харагдац (D121)', () => {
  it('давхрын төлөв нэг удаа, бүс бүр хүснэгтийн мөр; нүдэнд зөвхөн тоо', () => {
    renderFloor('F07');
    const table = screen.getByRole('table');
    const roomIds = ['A', 'C', 'D', 'E', 'F', 'G', 'H'].map((l) => `F07-${l}`);
    for (const id of roomIds) expect(areaButton(id)).toHaveAttribute('aria-pressed', 'false');
    // Баганын гарчиг богино, бүтэн нэр нь title-д
    const header = within(table).getByRole('columnheader', { name: mn.metrics.columnLabel.co2 });
    expect(header.querySelector('abbr')).toHaveAttribute('title', mn.metrics.label.co2);
    // Хэвийн нүдэнд төлөвийн үг байхгүй — «Хэвийн» гэж нэг ч удаа давтагдахгүй
    expect(within(table).queryByText(new RegExp(mn.classification.statusLabel.normal))).toBeNull();
    // Сонгоогүй үед бүсийн дэлгэрэнгүй хэсэг байхгүй
    expect(screen.getAllByRole('region')).toHaveLength(1);
  });

  it('синтетик агаарын урсгал м³/ц-ээр, «симуляци» гэж тэмдэглэгдэнэ (D120)', () => {
    renderFloor('F07');
    const line = screen.getAllByText(mn.common.floorView.airflow)[0]!.closest('p')!;
    expect(line).toHaveTextContent(/оруулах \d[\d,\s ]* · гаргах \d[\d,\s ]* м³\/ц/);
    expect(within(line).getByText(mn.common.floorView.simulated)).toBeInTheDocument();
  });

  it('сонгосон өрөөнд ногдох урсгал (D125): хурлын өрөө солилттой, гал тогоо тусдаа сэнстэй, агуулахад мөргүй', () => {
    renderFloor('F07');
    const lineIn = (areaId: string) => {
      act(() => useUiStore.getState().selectArea(areaId));
      const region = screen.getByRole('region', { name: buildingConfig.areas[areaId]!.name });
      return within(region).queryByText(mn.common.floorView.airflow)?.closest('p') ?? null;
    };
    const meeting = lineIn('F07-C')!;
    expect(meeting).toHaveTextContent(/оруулах \d[\d,\s ]* м³\/ц · \d+([.,]\d)? удаа\/ц/);
    expect(within(meeting).getByText(mn.common.floorView.simulated)).toBeInTheDocument();
    expect(lineIn('F07-H')).toHaveTextContent(/тусдаа гаргах сэнс \d[\d,\s ]* м³\/ц/);
    expect(lineIn('F07-F')).toBeNull();
  });

  it('холболтгүй мэдрэгчийн нүд «—» ба дэлгэц уншигчид «Өгөгдөлгүй», хэзээ ч 0 биш (FR-M5)', () => {
    renderFloor(
      'F04',
      withAreaReadings('F04-B', (reading) => ({
        ...reading,
        connection: 'offline',
        status: 'offline',
        value: null,
        levels: null,
        condition: null,
      })),
    );
    const row = areaButton('F04-B').closest('tr')!;
    const cells = within(row).getAllByRole('cell');
    expect(cells).toHaveLength(5);
    for (const cell of cells) {
      expect(cell).toHaveTextContent(mn.common.floorView.unknown);
      expect(cell).toHaveTextContent(mn.common.noData);
      expect(cell).not.toHaveTextContent(/^0/);
      expect(cell).toHaveAttribute('data-status', 'offline');
    }
  });

  it('мөрийг дарахад бүс сонгогдож (3D-д тодорно), дахин дарахад цуцлагдана', async () => {
    const user = userEvent.setup();
    renderFloor('F07');
    const kitchen = buildingConfig.areas['F07-H']!;
    await user.click(areaButton('F07-H'));
    expect(useUiStore.getState().selectedAreaId).toBe('F07-H');
    expect(areaButton('F07-H')).toHaveAttribute('aria-pressed', 'true');
    const region = screen.getByRole('region', { name: kitchen.name });
    expect(region.querySelector('[data-connection]')).not.toBeNull();
    await user.click(areaButton('F07-H'));
    expect(useUiStore.getState().selectedAreaId).toBeNull();
    expect(screen.queryByRole('region', { name: kitchen.name })).toBeNull();
  });

  it('давхар сонгоогүй үед зааварчилгаа ба гадна станц', () => {
    applySnapshot(createMockSnapshot());
    render(<FloorDetails />);
    expect(screen.getByText(mn.common.noFloorSelected)).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: mn.common.outdoorStation })).toBeInTheDocument();
  });
});

describe('FloorDetails — бүсийн хэмжилтийн хугацаа ба холболт (FR-M1)', () => {
  it('бүх мэдрэгч холбогдсон бүс: «Хэмжсэн: ЦЦ:ММ:СС · Холбогдсон»', () => {
    const snapshot = renderFloor('F02');
    const expected = `${mn.common.measuredAt}: ${formatTimeMn(snapshot.simTime)} · ${mn.common.connection.online}`;
    for (const areaId of ['F02-A', 'F02-B']) {
      const meta = areaMeta(areaId);
      expect(meta).toHaveTextContent(expected);
      expect(meta).toHaveAttribute('data-connection', 'online');
      expect(within(meta).getByText(formatTimeMn(snapshot.simTime))).toHaveAttribute(
        'dateTime',
        new Date(snapshot.simTime).toISOString(),
      );
    }
  });

  it('нэг мэдрэгч салсан бүс «Холбогдсон» биш, холболтгүй мэдрэгчийн тоог харуулна', () => {
    const snapshot = renderFloor('F04');
    const meta = areaMeta('F04-A');
    expect(meta).toHaveTextContent(
      `${mn.common.measuredAt}: ${formatTimeMn(snapshot.simTime)} · ${mn.common.sensorsOffline(1)}`,
    );
    expect(meta).not.toHaveTextContent(mn.common.connection.online);
    expect(meta).toHaveAttribute('data-connection', 'offline');
    // Хөрш бүс бүрэн холбогдсон хэвээр
    expect(areaMeta('F04-B')).toHaveTextContent(mn.common.connection.online);
  });

  it('бүгд салсан бүс: «Холболтгүй», хэмжилтийн хугацааг зохиохгүй', () => {
    renderFloor(
      'F04',
      withAreaReadings('F04-B', (reading) => ({
        ...reading,
        connection: 'offline',
        status: 'offline',
        value: null,
        levels: null,
        condition: null,
      })),
    );
    const meta = areaMeta('F04-B');
    expect(meta).toHaveTextContent(mn.common.connection.offline);
    expect(meta).not.toHaveTextContent(mn.common.measuredAt);
    expect(meta).not.toHaveTextContent(mn.common.connection.online);
    expect(meta.querySelector('time')).toBeNull();
  });

  it('хуучирсан мэдрэгчтэй бүс «Холбогдсон» биш', () => {
    renderFloor(
      'F03',
      withAreaReadings('F03-A', (reading, index) =>
        index === 0 ? { ...reading, connection: 'stale' } : reading,
      ),
    );
    const meta = areaMeta('F03-A');
    expect(meta).toHaveTextContent(mn.common.sensorsStale(1));
    expect(meta).not.toHaveTextContent(mn.common.connection.online);
    expect(meta).toHaveAttribute('data-connection', 'stale');
  });
});

describe('FloorDetails — өрөөний сценари (С7, D93)', () => {
  const room = mn.scenarios.room;
  function withRuntime() {
    const dispatch = vi.fn<(command: AerisCommand) => Promise<CommandResult>>(async () => ({
      ok: true,
    }));
    const runtime: AerisRuntime = {
      start: vi.fn(),
      stop: vi.fn(),
      getSnapshot: vi.fn(),
      subscribe: vi.fn(() => () => {}),
      dispatch,
    };
    registerRuntime(runtime);
    return dispatch;
  }
  afterEach(() => registerRuntime(null));

  it('гал тогооны мөрийг сонгоход загварууд гарч, дарахад scenario/startRoom илгээнэ', async () => {
    const dispatch = withRuntime();
    const user = userEvent.setup();
    renderFloor('F07');
    const kitchen = buildingConfig.areas['F07-H']!;
    await user.click(areaButton('F07-H'));
    const cooking = screen.getByRole('button', {
      name: room.panel.startLabel(room.name['room-kitchen-cooking'], kitchen.name),
    });
    expect(
      screen.getByRole('button', {
        name: room.panel.startLabel(room.name['room-sensor-disconnect'], kitchen.name),
      }),
    ).toBeInTheDocument();
    // Гал/утааны сценари өрөөнөөс байхгүй (§6.9)
    expect(screen.queryByText(mn.scenarios.name['fire-emergency'])).toBeNull();
    await user.click(cooking);
    expect(dispatch).toHaveBeenCalledWith({
      type: 'scenario/startRoom',
      scenarioId: 'room-kitchen-cooking',
      areaId: 'F07-H',
    });
  });

  it('өөр сценари идэвхтэй бол баталгаажуулалт асууна; «Болих» юу ч илгээхгүй', async () => {
    const dispatch = withRuntime();
    const user = userEvent.setup();
    const base = createMockSnapshot();
    renderFloor('F07', {
      ...base,
      simulation: {
        ...base.simulation,
        activeScenario: {
          id: 'high-co2',
          targetAreaId: null,
          startedAt: base.simTime,
          progress: 0.2,
        },
      },
    });
    const meeting = buildingConfig.areas['F07-C']!;
    await user.click(areaButton('F07-C'));
    await user.click(
      screen.getByRole('button', {
        name: room.panel.startLabel(room.name['room-meeting'], meeting.name),
      }),
    );
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(mn.scenarios.name['high-co2']);
    await user.click(within(dialog).getByRole('button', { name: mn.scenarios.confirm.cancel }));
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('3D шошгоноос тавьсан баталгаажуулалт (pendingRoomScenario) самбарт dialog нээж, «Эхлүүлэх» илгээнэ (D99)', async () => {
    const dispatch = withRuntime();
    const user = userEvent.setup();
    renderFloor('F12');
    act(() =>
      useUiStore
        .getState()
        .setPendingRoomScenario({ scenarioId: 'room-restroom-humidity', areaId: 'F12-G' }),
    );
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(room.name['room-restroom-humidity']);
    await user.click(
      within(dialog).getByRole('button', { name: mn.scenarios.confirm.confirmStart }),
    );
    expect(dispatch).toHaveBeenCalledWith({
      type: 'scenario/startRoom',
      scenarioId: 'room-restroom-humidity',
      areaId: 'F12-G',
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(useUiStore.getState().pendingRoomScenario).toBeNull();
  });

  it('3D-д өрөө сонгогдоход (selectArea) мөр тодорч сценари гарна; нээлттэй оффист сценари товч байхгүй', () => {
    withRuntime();
    renderFloor('F07');
    act(() => useUiStore.getState().selectArea('F07-G'));
    const restroom = buildingConfig.areas['F07-G']!;
    expect(areaButton('F07-G')).toHaveAttribute('aria-pressed', 'true');
    expect(
      within(screen.getByRole('region', { name: restroom.name })).getByText(room.panel.heading),
    ).toBeInTheDocument();
    act(() => useUiStore.getState().selectArea('F07-A'));
    const office = screen.getByRole('region', { name: buildingConfig.areas['F07-A']!.name });
    expect(within(office).queryByText(room.panel.heading)).toBeNull();
  });
});
