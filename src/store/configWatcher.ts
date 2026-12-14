// Барилгын тохиргооны өөрчлөлтийг ажиглана (D118). Editor-ын API-аар хийсэн өөрчлөлт WebSocket-ээр шууд ирдэг (D110),
// харин өгөгдлийн санд шууд хийсэн өөрчлөлт (жишээ нь `wrangler d1 execute`-ээр давхар устгах) Worker-т мэдэгддэггүй.
// Тиймээс хуудас харагдаж байх үед тогтмол хугацаанд `If-None-Match`-тай GET хийнэ: хувилбар ижил бол 304 (бие
// хоосон, D1-ээс 1 мөр — D111), өөрчлөгдсөн бол тохиргоог дахин ачаална. Таб нуугдсан үед шалгахгүй; буцаж харагдахад
// нэн даруй шалгана.

export interface ConfigWatcherOptions {
  /** Хувилбар өөрчлөгдсөн эсэх (сүлжээний алдаа бол throw — дараагийн удаа дахин оролдоно) */
  check: () => Promise<boolean>;
  /** Өөрчлөгдсөн үед (дахин ачаалах) */
  onChanged: () => Promise<void> | void;
  /** Шалгах хугацаа, мс */
  intervalMs?: number;
  /** Тестэд солино */
  doc?: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export const CONFIG_WATCH_INTERVAL_MS = 15_000;

/** Ажиглалтыг эхлүүлж, зогсоох функцийг буцаана */
export function startConfigWatch({
  check,
  onChanged,
  intervalMs = CONFIG_WATCH_INTERVAL_MS,
  doc = document,
  setTimer = (fn, ms) => setInterval(fn, ms),
  clearTimer = (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
}: ConfigWatcherOptions): () => void {
  let busy = false;
  let stopped = false;

  const tick = async () => {
    // Давхцсан хүсэлтгүй; нуугдсан табд сүлжээ ашиглахгүй
    if (busy || stopped || doc.visibilityState !== 'visible') return;
    busy = true;
    try {
      if (await check()) await onChanged();
    } catch {
      // Сүлжээгүй үед апп ажилласаар (§1.3) — дараагийн удаа дахин
    } finally {
      busy = false;
    }
  };

  const onVisibility = () => void tick();
  const handle = setTimer(() => void tick(), intervalMs);
  doc.addEventListener('visibilitychange', onVisibility);
  return () => {
    stopped = true;
    clearTimer(handle);
    doc.removeEventListener('visibilitychange', onVisibility);
  };
}
