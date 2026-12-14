// Мэдрэгчийн editor (D109): нээх, зөөх (3D-д дарсан цэг → PUT), устгах (баталгаажуулалт → DELETE), алдааны мессеж.
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mn } from '@/domain/i18n/mn';
import { API_URL, BUILDING_ID } from '@/store/apiEndpoint';
import { registerBuildingReloader } from '@/store/buildingReload';
import { initialRealtimeState, useRealtimeStore } from '@/store/realtime';
import { initialSensorEditorState, useSensorEditorStore } from '@/store/sensorEditorStore';
import { initialTelemetryState, useTelemetryStore } from '@/store/telemetry';
import { initialUiState, useUiStore } from '@/store/uiStore';
import { buildingConfig } from '@/test/domain/building';

import { errorMessage, TelemetryLine, TOKEN_STORAGE_KEY } from './SensorEditor';
import { SensorApiError } from './api';
import { SensorEditor } from './SensorEditor';

const t = mn.sensorEditor;
const BASE = `${API_URL}/api/buildings/${BUILDING_ID}/sensors`;

/** Серверийн жагсаалт: тохиргооны мэдрэгч бүрт тоон id (1-ээс) */
const LIST = Object.keys(buildingConfig.sensors).map((code, index) => ({ code, id: index + 1 }));
const idOf = (code: string) => LIST.find((item) => item.code === code)!.id;

let fetchMock: ReturnType<typeof vi.fn<(url: string, init?: RequestInit) => Promise<Response>>>;
let reload: ReturnType<typeof vi.fn<() => Promise<void>>>;

function respond(status: number, body?: unknown) {
  return new Response(body === undefined ? null : JSON.stringify(body), { status });
}

beforeEach(() => {
  useUiStore.setState(initialUiState);
  useSensorEditorStore.setState(initialSensorEditorState);
  useRealtimeStore.setState(initialRealtimeState);
  sessionStorage.clear();
  fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
    if ((init?.method ?? 'GET') === 'GET') return respond(200, LIST);
    if (init?.method === 'DELETE') return respond(204);
    return respond(200, {});
  });
  vi.stubGlobal('fetch', fetchMock);
  reload = vi.fn(async () => {});
  registerBuildingReloader(reload);
});

afterEach(() => {
  vi.unstubAllGlobals();
  registerBuildingReloader(null);
});

async function openEditor() {
  const user = userEvent.setup();
  render(<SensorEditor />);
  await waitFor(() => expect(useSensorEditorStore.getState().dbIds['F07-A-co2']).toBeDefined());
  return user;
}

describe('SensorEditor (D109)', () => {
  it('харагдахдаа серверээс тоон id-г ачаална; өрөө сонгоогүй бол засварлах товчгүй (D121)', async () => {
    await openEditor();
    expect(fetchMock).toHaveBeenCalledWith(BASE, expect.anything());
    expect(screen.queryByRole('button', { name: t.move })).toBeNull();
    expect(screen.getByLabelText(t.tokenLabel)).toBeInTheDocument();
  });

  it('өрөө сонгоогүй бол заавар; сонгосон өрөөний 5 хэмжигдэхүүн', async () => {
    await openEditor();
    expect(screen.getByText(t.selectRoom)).toBeInTheDocument();
    act(() => useUiStore.getState().selectArea('F07-A'));
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    expect(screen.getAllByRole('button', { name: t.move })).toHaveLength(5);
  });

  it('Зөөх → 3D-д дарсан цэг → PUT (түлхүүртэй) → тохиргоо дахин ачаална', async () => {
    const user = await openEditor();
    act(() => useUiStore.getState().selectArea('F07-A'));
    await user.type(screen.getByLabelText(t.tokenLabel), 'secret');
    useRealtimeStore.setState({ status: 'online', clientId: 'client-1', clients: 1 });
    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBe('secret');

    const co2Row = screen.getByText(mn.metrics.shortLabel.co2).closest('li')!;
    await user.click(within(co2Row).getByRole('button', { name: t.move }));
    expect(useSensorEditorStore.getState().placement).toMatchObject({
      kind: 'move',
      sensorId: 'F07-A-co2',
    });
    // Өөр өрөөнд дарвал хүлээж авахгүй
    expect(useSensorEditorStore.getState().placeAt('F07-B', { x: 1, y: 1, z: 1 })).toBe(false);
    act(() => {
      useSensorEditorStore.getState().placeAt('F07-A', { x: 3, y: 1.2, z: 4 });
    });

    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')!;
    expect(put[0]).toBe(`${BASE}/${idOf('F07-A-co2')}`);
    const init = put[1]!;
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer secret');
    // Шууд холболтын мэдэгдлээс өөрийгөө хасуулна (D110)
    expect((init.headers as Record<string, string>)['X-Client-Id']).toBe('client-1');
    expect(JSON.parse(init.body as string)).toEqual({ position: { x: 3, y: 1.2, z: 4 } });
    expect(await screen.findByText(t.saved)).toBeInTheDocument();
  });

  it('өөр өрөө сонгох эсвэл сонголтыг цуцлахад байрлуулах горим дуусна (D123)', async () => {
    const user = await openEditor();
    act(() => useUiStore.getState().selectArea('F07-A'));
    const co2Row = screen.getByText(mn.metrics.shortLabel.co2).closest('li')!;
    await user.click(within(co2Row).getByRole('button', { name: t.move }));
    expect(screen.getByRole('status')).toHaveTextContent(t.placingHint(mn.metrics.shortLabel.co2));

    act(() => useUiStore.getState().selectArea('F07-B'));
    expect(useSensorEditorStore.getState().placement).toBeNull();
    expect(screen.queryByRole('button', { name: t.cancel })).toBeNull();

    await user.click(
      within(screen.getByText(mn.metrics.shortLabel.co2).closest('li')!).getByRole('button', {
        name: t.move,
      }),
    );
    expect(useSensorEditorStore.getState().placement).toMatchObject({ areaId: 'F07-B' });
    act(() => useUiStore.getState().selectArea(null));
    expect(useSensorEditorStore.getState().placement).toBeNull();
  });

  it('Устгах нь баталгаажуулалтын дараа л DELETE илгээнэ', async () => {
    const user = await openEditor();
    act(() => useUiStore.getState().selectArea('F07-A'));
    const vocRow = screen.getByText(mn.metrics.shortLabel.voc).closest('li')!;
    await user.click(within(vocRow).getByRole('button', { name: t.remove }));
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);

    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: t.remove }));
    await waitFor(() => expect(reload).toHaveBeenCalled());
    const del = fetchMock.mock.calls.find(([, init]) => init?.method === 'DELETE')!;
    expect(del[0]).toBe(`${BASE}/${idOf('F07-A-voc')}`);
  });

  it('серверийн алдаа → ойлгомжтой мессеж, дахин ачаалахгүй', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      (init?.method ?? 'GET') === 'GET' ? respond(200, LIST) : respond(401, { error: 'x' }),
    );
    const user = await openEditor();
    act(() => useUiStore.getState().selectArea('F07-A'));
    const co2Row = screen.getByText(mn.metrics.shortLabel.co2).closest('li')!;
    await user.click(within(co2Row).getByRole('button', { name: t.move }));
    act(() => {
      useSensorEditorStore.getState().placeAt('F07-A', { x: 3, y: 1.2, z: 4 });
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(t.errors.unauthorized);
    expect(reload).not.toHaveBeenCalled();
  });

  it('статус бүрийн мессеж', () => {
    expect(errorMessage(new SensorApiError(403))).toBe(t.errors.disabled);
    expect(errorMessage(new SensorApiError(409))).toBe(t.errors.exists);
    expect(errorMessage(new SensorApiError(422))).toBe(t.errors.outside);
    expect(errorMessage(new SensorApiError(404))).toBe(t.errors.notFound);
    expect(errorMessage(new SensorApiError(500))).toBe(t.errors.generic);
    expect(errorMessage(new TypeError('fetch failed'))).toBe(t.errors.network);
  });
});

describe('TelemetryLine (D112)', () => {
  afterEach(() => {
    useTelemetryStore.setState(initialTelemetryState);
  });

  it('түлхүүргүй үед юу хийхийг тайлбарлана', () => {
    render(<TelemetryLine />);
    expect(screen.getByText(mn.sensorEditor.telemetry.off)).toBeInTheDocument();
  });

  it('бичиж байх үед цугласан тоо, хадгалсан багц, хэмжээ', () => {
    useTelemetryStore.setState({
      status: 'recording',
      frames: 37,
      saved: 2,
      lastBytes: 5693,
      lastRawBytes: 45324,
    });
    render(<TelemetryLine />);
    expect(screen.getByText(/37\/100/)).toHaveTextContent('хадгалсан 2 багц');
    expect(screen.getByText(/37\/100/)).toHaveTextContent('5.6 KB (шахахаас өмнө 44.3 KB)');
  });

  it('алдаа гарвал хүлээж буй тоог харуулна', () => {
    useTelemetryStore.setState({ status: 'error', pending: 2 });
    render(<TelemetryLine />);
    expect(screen.getByText(mn.sensorEditor.telemetry.error(2))).toBeInTheDocument();
  });
});
