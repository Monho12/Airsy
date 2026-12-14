// Барилгын тохиргоог серверээс дахин ачаалах (D109): мэдрэгчийн editor өөрчлөлт хийсний дараа, WebSocket-ийн
// «тохиргоо өөрчлөгдсөн» мэдэгдлээр (D110). Ачаалах ба симуляцийг дахин эхлүүлэх нь `main.tsx`-д (runtime-ийг
// үүсгэх цорын ганц газар, §9.3); feature-ууд зөвхөн энэ функцийг дуудна.

type Reloader = () => Promise<void>;

let reloader: Reloader | null = null;

/** `main.tsx` эхлэхдээ бүртгэнэ (тестэд mock) */
export function registerBuildingReloader(fn: Reloader | null): void {
  reloader = fn;
}

/** Тохиргоог дахин ачаална. Бүртгээгүй бол (тест, storybook) юу ч хийхгүй. Сүлжээний алдааг дуудагч руу дамжуулна. */
export async function reloadBuilding(): Promise<void> {
  if (reloader !== null) await reloader();
}
