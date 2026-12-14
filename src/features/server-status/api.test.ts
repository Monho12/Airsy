import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildingConfig } from '@/test/domain/building';

import {
  configVersionFromEtag,
  fetchBuildingConfig,
  hasBuildingConfigChanged,
  loadedConfigVersion,
} from './api';

afterEach(() => vi.unstubAllGlobals());

function respond(status: number, etag: string | null, body: unknown = null) {
  return new Response(status === 304 ? null : JSON.stringify(body), {
    status,
    headers: etag === null ? {} : { ETag: etag },
  });
}

describe('тохиргооны өөрчлөлтийн шалгалт (D118)', () => {
  it('ачаалсан ETag-аар If-None-Match илгээж, 304 бол өөрчлөгдөөгүй, шинэ ETag бол өөрчлөгдсөн', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(respond(200, '"cfg-1-4"', buildingConfig))
      .mockResolvedValueOnce(respond(304, '"cfg-1-4"'))
      .mockResolvedValueOnce(respond(200, '"cfg-1-5"', buildingConfig));
    vi.stubGlobal('fetch', fetchMock);

    await fetchBuildingConfig();
    expect(await hasBuildingConfigChanged()).toBe(false);
    const init = fetchMock.mock.calls[1]![1]!;
    expect(init.cache).toBe('no-store');
    expect(new Headers(init.headers).get('If-None-Match')).toBe('"cfg-1-4"');
    expect(await hasBuildingConfigChanged()).toBe(true);
  });

  it('серверийн алдаа бол throw (ажиглагч дараа дахин оролдоно)', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(respond(200, '"cfg-1-1"', buildingConfig))
        .mockResolvedValueOnce(respond(500, null)),
    );
    await fetchBuildingConfig();
    await expect(hasBuildingConfigChanged()).rejects.toThrow('HTTP 500');
  });
});

describe('тохиргооны хувилбар ETag-аас (D123)', () => {
  it('серверийн ETag-ийн хувилбарыг уншина; танихгүй хэлбэр бол null', async () => {
    expect(configVersionFromEtag('"cfg-1-12"')).toBe(12);
    expect(configVersionFromEtag('W/"cfg-2-3"')).toBe(3);
    expect(configVersionFromEtag('"abc"')).toBeNull();
    expect(configVersionFromEtag(null)).toBeNull();

    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValueOnce(respond(200, '"cfg-1-7"', buildingConfig)),
    );
    await fetchBuildingConfig();
    expect(loadedConfigVersion()).toBe(7);
  });
});
