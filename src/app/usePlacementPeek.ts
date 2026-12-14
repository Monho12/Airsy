// Мэдрэгч байрлуулах үеийн баруун самбарын зан төлөв (D124)
import { useEffect, useRef } from 'react';

import { useSensorEditorStore } from '@/store/sensorEditorStore';
import { useUiStore } from '@/store/uiStore';

/**
 * Мэдрэгч байрлуулах (D124): утсан дээр баруун самбар 3D-ийг бараг бүрэн халхалдаг тул байрлуулах горим эхлэхэд самбар
 * хаагдана (заавар тайзны мөрөнд). Самбар хаалттай үед горим дуусвал (байрлуулсан эсвэл болиулсан) самбар «Мэдрэгч»
 * табаар буцаж нээгдэж, хадгалсан үр дүн харагдана.
 */
export function usePlacementPeek(isPhone: boolean) {
  const isPhoneRef = useRef(isPhone);
  useEffect(() => {
    isPhoneRef.current = isPhone;
  }, [isPhone]);
  useEffect(
    () =>
      useSensorEditorStore.subscribe((state, previous) => {
        const started = previous.placement === null && state.placement !== null;
        const ended = previous.placement !== null && state.placement === null;
        const ui = useUiStore.getState();
        if (started && isPhoneRef.current) ui.closeDetailDrawer();
        if (ended && !ui.detailDrawerOpen) ui.openDetailDrawer('sensors');
      }),
    [],
  );
}
