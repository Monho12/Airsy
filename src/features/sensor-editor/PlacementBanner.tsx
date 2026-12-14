// Байрлуулах горимын тайзны мөр (D124). Баруун самбар хаалттай үед (утсан дээр самбар дэлгэцийг бараг бүрэн халхалдаг
// тул байрлуулах эхлэхэд автоматаар хаагдана) «өрөөний шалан дээр дарна уу» гэсэн заавар ба «Болих» товч 3D-ийн дээр
// харагдана. Өмнө нь утсан дээр самбар 3D-ийг халхалж, хаавал горим цуцлагддаг тул мэдрэгч байрлуулах боломжгүй байв.
import { Button } from '@/components/ui';
import { mn } from '@/domain/i18n/mn';
import { getBuildingConfig } from '@/store/buildingConfig';
import { useSensorEditorStore, type SensorPlacement } from '@/store/sensorEditorStore';

import './SensorEditor.css';

const t = mn.sensorEditor;

/** Байрлуулж буй мэдрэгчийн богино нэр (CO₂, Температур …) */
export function placementLabel(placement: SensorPlacement): string {
  const metric =
    placement.kind === 'add'
      ? placement.metric
      : (getBuildingConfig().sensors[placement.sensorId]?.metric ?? 'co2');
  return mn.metrics.shortLabel[metric];
}

export function PlacementBanner({ visible }: { visible: boolean }) {
  const placement = useSensorEditorStore((state) => state.placement);
  const cancelPlacement = useSensorEditorStore((state) => state.cancelPlacement);
  if (placement === null || !visible) return null;
  return (
    <div className="placement-banner" role="status">
      <p className="placement-banner__text">{t.placingHint(placementLabel(placement))}</p>
      <Button className="ui-button--secondary" onClick={cancelPlacement}>
        {t.cancel}
      </Button>
    </div>
  );
}
