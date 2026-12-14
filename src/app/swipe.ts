// Ирмэгээс гулсуулах дохио (D121): зүүн самбар зүүн ирмэгээс баруун тийш, баруун самбар баруун ирмэгээс зүүн тийш
// гулсуулахад нээгдэж, эсрэг чиглэлд гулсуулахад хаагдана. DOM-гүй цэвэр функц — тестлэгдэнэ.

export type DrawerSide = 'left' | 'right';

/** Гулсуулалт гэж тооцох хамгийн бага хэвтээ зай (CSS пиксел) */
export const SWIPE_MIN_DISTANCE = 40;
/** Хэвтээ хөдөлгөөн босоогоос хэд дахин их байх ёстой (босоо гүйлгэлтийг гулсуулалт гэж андуурахгүй) */
export const SWIPE_DIRECTION_RATIO = 1.5;

/**
 * Хөдөлгөөн (`dx`, `dy` — эхлэлээс) энэ талын самбарыг нээх эсвэл хаах дохио эсэх. Нээх: самбарын ирмэгээс дэлгэц
 * рүү (зүүн самбарт dx > 0); хаах: ирмэг рүү буцаад. Бусад тохиолдолд null.
 */
export function swipeIntent(dx: number, dy: number, side: DrawerSide): 'open' | 'close' | null {
  if (Math.abs(dx) < SWIPE_MIN_DISTANCE) return null;
  if (Math.abs(dx) < Math.abs(dy) * SWIPE_DIRECTION_RATIO) return null;
  const inward = side === 'left' ? dx > 0 : dx < 0;
  return inward ? 'open' : 'close';
}
