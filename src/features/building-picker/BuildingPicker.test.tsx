// Барилга сонгох/үүсгэх (D136): жагсаалт, одоогийн барилгын тэмдэг, солих, үүсгэх (POST → шинэ барилга нээх), алдаа.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mn } from '@/domain/i18n/mn';
import { API_URL, BUILDING_ID } from '@/store/apiEndpoint';
import { EDITOR_TOKEN_STORAGE_KEY } from '@/store/editorToken';

import { BuildingApiError } from './api';
import { BuildingPicker, createErrorMessage, navigation } from './BuildingPicker';

const t = mn.buildingPicker;
const LIST_URL = `${API_URL}/api/buildings`;
const OTHER_ID = BUILDING_ID + 1;
const LIST = [
  { id: BUILDING_ID, code: 'aeris-tower', name: 'AERIS Tower', floorCount: 12 },
  { id: OTHER_ID, code: 'building-1a2b3c4d', name: 'Номын сан', floorCount: 4 },
];

let fetchMock: ReturnType<typeof vi.fn<(url: string, init?: RequestInit) => Promise<Response>>>;
let openMock: ReturnType<typeof vi.fn<(id: number) => void>>;
const originalOpen = navigation.open;

function respond(status: number, body?: unknown) {
  return new Response(body === undefined ? null : JSON.stringify(body), { status });
}

beforeEach(() => {
  sessionStorage.clear();
  fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
    if ((init?.method ?? 'GET') === 'GET') return respond(200, LIST);
    return respond(201, { id: 9, code: 'building-deadbeef', name: 'Шинэ', floorCount: 3 });
  });
  vi.stubGlobal('fetch', fetchMock);
  openMock = vi.fn();
  navigation.open = openMock;
});

afterEach(() => {
  vi.unstubAllGlobals();
  navigation.open = originalOpen;
});

async function openPicker() {
  const user = userEvent.setup();
  render(<BuildingPicker />);
  await user.click(screen.getByRole('button', { name: t.open('AERIS Tower') }));
  const dialog = await screen.findByRole('dialog');
  await within(dialog).findByText('Номын сан');
  return { user, dialog };
}

describe('BuildingPicker (D136)', () => {
  it('header-т одоогийн нэр; нээхэд жагсаалт, одоогийнх тэмдэглэгдсэн', async () => {
    const { dialog } = await openPicker();
    expect(fetchMock).toHaveBeenCalledWith(LIST_URL, expect.anything());
    const rows = within(dialog).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveAttribute('aria-current', 'true');
    expect(within(rows[0]!).getByText(t.current)).toBeInTheDocument();
    expect(within(rows[1]!).getByText(t.floors(4))).toBeInTheDocument();
  });

  it('өөр барилга «Нээх» → тэр id-аар хуудас ачаална', async () => {
    const { user, dialog } = await openPicker();
    await user.click(within(dialog).getByRole('button', { name: `${t.switchTo}: Номын сан` }));
    expect(openMock).toHaveBeenCalledWith(OTHER_ID);
  });

  it('нэр хоосон эсвэл давхар хязгаараас гадуур бол үүсгэх товч идэвхгүй', async () => {
    const { user, dialog } = await openPicker();
    const submit = within(dialog).getByRole('button', { name: t.create });
    expect(submit).toBeDisabled();
    await user.type(within(dialog).getByLabelText(t.nameLabel), '  ');
    expect(submit).toBeDisabled();
    await user.type(within(dialog).getByLabelText(t.nameLabel), 'Номын сан');
    expect(submit).toBeEnabled();
    const floors = within(dialog).getByLabelText(t.floorCountLabel);
    await user.clear(floors);
    await user.type(floors, '21');
    expect(submit).toBeDisabled();
  });

  it('үүсгэх → түлхүүртэй POST → шинэ барилгыг нээнэ', async () => {
    sessionStorage.setItem(EDITOR_TOKEN_STORAGE_KEY, 'secret');
    const { user, dialog } = await openPicker();
    await user.type(within(dialog).getByLabelText(t.nameLabel), '  Шинэ  ');
    const floors = within(dialog).getByLabelText(t.floorCountLabel);
    await user.clear(floors);
    await user.type(floors, '3');
    await user.click(within(dialog).getByRole('button', { name: t.create }));
    await waitFor(() => expect(openMock).toHaveBeenCalledWith(9));
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!;
    expect(post[0]).toBe(LIST_URL);
    expect(new Headers(post[1]!.headers).get('Authorization')).toBe('Bearer secret');
    expect(JSON.parse(post[1]!.body as string)).toEqual({ name: 'Шинэ', floorCount: 3 });
  });

  it('серверийн алдаа → мессеж, хуудас солигдохгүй', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      (init?.method ?? 'GET') === 'GET'
        ? respond(200, LIST)
        : respond(401, { error: 'Unauthorized' }),
    );
    const { user, dialog } = await openPicker();
    await user.type(within(dialog).getByLabelText(t.nameLabel), 'Шинэ');
    await user.click(within(dialog).getByRole('button', { name: t.create }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(t.errors.unauthorized);
    expect(openMock).not.toHaveBeenCalled();
    expect(within(dialog).getByRole('button', { name: t.create })).toBeEnabled();
  });

  it('жагсаалт ачаалж чадахгүй бол дахин оролдох товч', async () => {
    fetchMock.mockImplementationOnce(async () => respond(500));
    const user = userEvent.setup();
    render(<BuildingPicker />);
    await user.click(screen.getByRole('button', { name: t.open('AERIS Tower') }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(t.loadError, { exact: false })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: t.retry }));
    expect(await within(dialog).findByText('Номын сан')).toBeInTheDocument();
  });

  it('статус бүрийн мессеж', () => {
    expect(createErrorMessage(new BuildingApiError(400))).toBe(t.errors.invalid(60));
    expect(createErrorMessage(new BuildingApiError(401))).toBe(t.errors.unauthorized);
    expect(createErrorMessage(new BuildingApiError(403))).toBe(t.errors.disabled);
    expect(createErrorMessage(new BuildingApiError(500))).toBe(t.errors.generic);
    expect(createErrorMessage(new TypeError('fetch failed'))).toBe(t.errors.network);
  });
});
