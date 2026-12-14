// Сервертэй холболтын тэмдэг ба REST API adapter (D105).
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { mn } from '@/domain/i18n/mn';

import { buildingConfig } from '@/test/domain/building';

import {
  API_URL,
  BUILDING_ID,
  fetchBuildingConfig,
  fetchBuildingInfo,
  type BuildingInfo,
} from './api';
import { ServerStatus } from './ServerStatus';

const text = mn.common.server;

const INFO: BuildingInfo = {
  id: 1,
  code: 'aeris-tower',
  name: 'AERIS Tower',
  floorCount: 12,
  floors: [],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ServerStatus', () => {
  it('эхлээд «шалгаж байна» гэж харуулна', () => {
    render(<ServerStatus load={() => new Promise(() => {})} />);
    expect(screen.getByText(text.loading)).toBeInTheDocument();
  });

  it('серверээс ирсэн давхрын тоог харуулна', async () => {
    render(<ServerStatus load={async () => INFO} />);
    expect(await screen.findByText(text.online(12))).toHaveAttribute(
      'title',
      text.onlineTitle('AERIS Tower'),
    );
  });

  it('сервер ажиллахгүй бол «холболтгүй» гэж харуулна', async () => {
    render(<ServerStatus load={() => Promise.reject(new Error('down'))} />);
    expect(await screen.findByText(text.offline)).toBeInTheDocument();
  });
});

describe('fetchBuildingInfo', () => {
  it('GET /api/buildings/:id хийж JSON буцаана (D107)', async () => {
    const fetchMock = vi.fn(async () => Response.json(INFO));
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchBuildingInfo()).resolves.toEqual(INFO);
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_URL}/api/buildings/${BUILDING_ID}`,
      expect.anything(),
    );
  });

  it('HTTP алдааг throw хийнэ', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 500 })),
    );
    await expect(fetchBuildingInfo()).rejects.toThrow('HTTP 500');
  });
});

describe('fetchBuildingConfig (D106, D107)', () => {
  it('GET /api/buildings/:id/config-оос барилгын бүтэн тохиргоог авна', async () => {
    // Worker-ийн хариутай яг ижил: JSON болгоод буцааж задална
    const fetchMock = vi.fn(async () => Response.json(JSON.parse(JSON.stringify(buildingConfig))));
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchBuildingConfig()).resolves.toEqual(buildingConfig);
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_URL}/api/buildings/${BUILDING_ID}/config`,
      expect.anything(),
    );
  });

  it('буруу хэлбэртэй хариуг хүлээж авахгүй (симуляци буруу өгөгдлөөр эхлэхгүй)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ building: { floorIds: [] } })),
    );
    await expect(fetchBuildingConfig()).rejects.toThrow();
  });

  it('сервер ажиллахгүй бол throw хийнэ', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    await expect(fetchBuildingConfig()).rejects.toThrow('Failed to fetch');
  });
});
