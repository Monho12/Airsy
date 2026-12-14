import { describe, expect, it, vi } from 'vitest';

import { startConfigWatch } from './configWatcher';

function fakeDoc(initial: DocumentVisibilityState = 'visible') {
  const listeners = new Set<() => void>();
  const doc = {
    visibilityState: initial,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  return {
    doc: doc as unknown as Pick<
      Document,
      'visibilityState' | 'addEventListener' | 'removeEventListener'
    >,
    show: () => {
      doc.visibilityState = 'visible';
      for (const fn of listeners) fn();
    },
    hide: () => {
      doc.visibilityState = 'hidden';
    },
    listenerCount: () => listeners.size,
  };
}

function setup(check: () => Promise<boolean>, visibility: DocumentVisibilityState = 'visible') {
  let tick: () => void = () => {};
  const onChanged = vi.fn();
  const page = fakeDoc(visibility);
  const clearTimer = vi.fn();
  const stop = startConfigWatch({
    check,
    onChanged,
    doc: page.doc,
    setTimer: (fn) => {
      tick = fn;
      return 1;
    },
    clearTimer,
  });
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  return { tick: () => tick(), onChanged, page, stop, clearTimer, flush };
}

describe('startConfigWatch (D118)', () => {
  it('өөрчлөгдөөгүй бол дахин ачаалахгүй, өөрчлөгдвөл нэг удаа ачаална', async () => {
    const check = vi
      .fn<() => Promise<boolean>>()
      .mockResolvedValueOnce(false)
      .mockResolvedValue(true);
    const { tick, onChanged, flush } = setup(check);
    tick();
    await flush();
    expect(onChanged).not.toHaveBeenCalled();
    tick();
    await flush();
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('нуугдсан табд шалгахгүй; харагдахад нэн даруй шалгана', async () => {
    const check = vi.fn<() => Promise<boolean>>().mockResolvedValue(false);
    const { tick, page, flush } = setup(check, 'hidden');
    tick();
    await flush();
    expect(check).not.toHaveBeenCalled();
    page.show();
    await flush();
    expect(check).toHaveBeenCalledTimes(1);
  });

  it('өмнөх шалгалт дуусаагүй бол давхцуулахгүй; сүлжээний алдаа дараагийн удаа дахин', async () => {
    let resolve: (value: boolean) => void = () => {};
    const check = vi
      .fn<() => Promise<boolean>>()
      .mockImplementationOnce(() => new Promise((r) => (resolve = r)))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(true);
    const { tick, onChanged, flush } = setup(check);
    tick();
    tick();
    expect(check).toHaveBeenCalledTimes(1);
    resolve(false);
    await flush();
    tick();
    await flush();
    expect(onChanged).not.toHaveBeenCalled();
    tick();
    await flush();
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('зогсоосны дараа timer ба сонсогч цэвэрлэгдэнэ', () => {
    const { stop, clearTimer, page } = setup(vi.fn().mockResolvedValue(false));
    expect(page.listenerCount()).toBe(1);
    stop();
    expect(clearTimer).toHaveBeenCalledWith(1);
    expect(page.listenerCount()).toBe(0);
  });
});
