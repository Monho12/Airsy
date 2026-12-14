// Барилгын тохиргоог серверээс дахин ачаалах (D109): мэдрэгчийн editor өөрчлөлт хийсний дараа, WebSocket-ийн
// «тохиргоо өөрчлөгдсөн» мэдэгдлээр (D110), ETag-ийн ажиглагчаар (D118). Ачаалах ба симуляцийг дахин эхлүүлэх нь
// `main.tsx`-д (runtime-ийг үүсгэх цорын ганц газар, §9.3); feature-ууд зөвхөн энэ функцийг дуудна.
//
// Дуудлагууд давхцаж болно (editor хадгалж байхад ажиглагч эсвэл өөр клиентийн мэдэгдэл ирэх). Өмнө нь хоёр ачаалалт
// зэрэг явж, хариу нь урвуу дарааллаар ирвэл ХУУЧИН тохиргоо сүүлд тавигдаж, симуляци хоёр дахин эхэлдэг байв (D123).
// Одоо нэг удаад нэг л ачаалалт: явж байх үед ирсэн бүх хүсэлтийг дараа нь НЭГ удаагийн ачаалалт хангана.

type Reloader = () => Promise<void>;

let reloader: Reloader | null = null;
/** Одоо явж буй ачаалалт */
let inFlight: Promise<void> | null = null;
/** Явж буй ачаалалтын дараа хийх ганц ачаалалт (тэр хооронд ирсэн бүх хүсэлтэд нэг) */
let queued: Promise<void> | null = null;

/** `main.tsx` эхлэхдээ бүртгэнэ (тестэд mock) */
export function registerBuildingReloader(fn: Reloader | null): void {
  reloader = fn;
  inFlight = null;
  queued = null;
}

function run(fn: Reloader): Promise<void> {
  const current: Promise<void> = fn().finally(() => {
    if (inFlight === current) inFlight = null;
  });
  inFlight = current;
  return current;
}

/**
 * Тохиргоог дахин ачаална. Бүртгээгүй бол (тест, storybook) юу ч хийхгүй. Сүлжээний алдааг дуудагч руу дамжуулна.
 * Буцаасан promise нь дуудлагын ДАРААХ серверийн төлөвийг ачаалж дуусахад биелнэ.
 */
export function reloadBuilding(): Promise<void> {
  const fn = reloader;
  if (fn === null) return Promise.resolve();
  if (inFlight === null) return run(fn);
  queued ??= inFlight
    .catch(() => undefined)
    .then(() => {
      queued = null;
      return run(fn);
    });
  return queued;
}
