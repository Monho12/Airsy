// Тохиргоо дахин ачаалагдахад (мэдрэгч нэмэх/зөөх/устгах, D109, D118) симуляци шинэ runtime-аар эхэлдэг. Өмнө нь
// хэрэглэгч түр зогсоосон эсвэл хурдыг 5× болгосон байсан ч өөр хүн мэдрэгч нэмэхэд симуляци 1×-ээр, ажиллаж буй
// төлөвтэй дахин эхэлдэг байв — шалтгаангүй мэт санагдана (D123). Түүх ба сценари шинээр эхэлнэ (тохиргоо өөр),
// харин «тоглуулах/түр зогсоох» ба хурд нь хэрэглэгчийн сонголт тул шинэ runtime-д шилжинэ.
import type { AerisRuntime } from '@/domain/runtime/AerisRuntime';
import type { LiveSnapshot } from '@/domain/types';

export type TransportState = Pick<LiveSnapshot['simulation'], 'running' | 'speed'>;

/**
 * Өмнөх runtime-ийн тоглуулах төлөв ба хурдыг шинэ (эхэлсэн) runtime-д хэрэгжүүлнэ. Шинэ runtime-ийн өөрийн
 * `dispatch`-аар (бусад клиент рүү ДАМЖУУЛАХГҮЙ — тэд өөрсдийн сонголтыг хадгална).
 */
export async function carryOverTransport(
  previous: TransportState | null,
  runtime: Pick<AerisRuntime, 'dispatch'>,
): Promise<void> {
  if (previous === null) return;
  if (previous.speed !== 1)
    await runtime.dispatch({ type: 'simulation/setSpeed', speed: previous.speed });
  if (!previous.running) await runtime.dispatch({ type: 'simulation/pause' });
}
