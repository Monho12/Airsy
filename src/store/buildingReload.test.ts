import { afterEach, describe, expect, it, vi } from 'vitest';

import { registerBuildingReloader, reloadBuilding } from './buildingReload';

afterEach(() => registerBuildingReloader(null));

/** Гараар дуусгадаг ачаалалт */
function deferredReloader() {
  const pending: { resolve: () => void; reject: (error: Error) => void }[] = [];
  const fn = vi.fn(
    () =>
      new Promise<void>((resolve, reject) => {
        pending.push({ resolve, reject });
      }),
  );
  return { fn, pending };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('reloadBuilding — давхцсан дуудлага (D123)', () => {
  it('бүртгээгүй бол юу ч хийхгүй', async () => {
    await expect(reloadBuilding()).resolves.toBeUndefined();
  });

  it('явж байх үед ирсэн олон хүсэлтийг дараа нь НЭГ ачаалалтаар хангана, хоёр ачаалалт зэрэг явахгүй', async () => {
    const { fn, pending } = deferredReloader();
    registerBuildingReloader(fn);

    const first = reloadBuilding();
    const second = reloadBuilding();
    const third = reloadBuilding();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(second).toBe(third);

    pending[0]!.resolve();
    await first;
    await flush();
    // Эхнийх дууссаны дараа л хоёр дахь нь эхэлнэ
    expect(fn).toHaveBeenCalledTimes(2);
    let done = false;
    void second.then(() => {
      done = true;
    });
    await flush();
    expect(done).toBe(false);
    pending[1]!.resolve();
    await second;
    expect(fn).toHaveBeenCalledTimes(2);

    // Бүгд дууссаны дараах дуудлага шинээр ачаална
    const later = reloadBuilding();
    expect(fn).toHaveBeenCalledTimes(3);
    pending[2]!.resolve();
    await later;
  });

  it('алдаа нь тухайн дуудагч руу; дараалсан ачаалалт алдааны дараа ч хийгдэнэ', async () => {
    const { fn, pending } = deferredReloader();
    registerBuildingReloader(fn);

    const first = reloadBuilding();
    const second = reloadBuilding();
    pending[0]!.reject(new Error('offline'));
    await expect(first).rejects.toThrow('offline');
    await flush();
    expect(fn).toHaveBeenCalledTimes(2);
    pending[1]!.resolve();
    await expect(second).resolves.toBeUndefined();
  });
});
