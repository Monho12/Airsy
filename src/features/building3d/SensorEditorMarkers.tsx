// Мэдрэгчийн editor нээлттэй үед сонгосон давхрын мэдрэгчүүд (D109). Байрлуулж/зөөж буй мэдрэгч accent өнгөтэй.
import { useMemo } from 'react';

import type { BuildingConfig } from '@/domain/config/building';
import { useSensorEditorStore } from '@/store/sensorEditorStore';
import { useUiStore } from '@/store/uiStore';

import type { BuildingLayout } from './layout';
import type { SceneColors } from './sceneColors';
import { editorMarkers } from './sensorEditorPlacement';

const MARKER_RADIUS = 0.18;

export function SensorEditorMarkers({
  config,
  layout,
  colors,
}: {
  config: BuildingConfig;
  layout: BuildingLayout;
  colors: SceneColors;
}) {
  const open = useSensorEditorStore((state) => state.open);
  const placement = useSensorEditorStore((state) => state.placement);
  const selectedFloorId = useUiStore((state) => state.selectedFloorId);
  const markers = useMemo(
    () => (open ? editorMarkers(config, layout, selectedFloorId) : []),
    [open, config, layout, selectedFloorId],
  );
  if (markers.length === 0) return null;

  const moving = placement?.kind === 'move' ? placement.sensorId : null;
  return (
    <group name="sensor-editor-markers">
      {markers.map((marker) => (
        <mesh
          key={marker.sensorId}
          position={[marker.position.x, marker.position.y, marker.position.z]}
          // Тэмдэг дээр дарах нь өрөөний шалан дээр дарахад саад болохгүй
          raycast={() => null}
        >
          <sphereGeometry args={[MARKER_RADIUS, 12, 8]} />
          <meshBasicMaterial
            color={
              marker.sensorId === moving
                ? colors.selected
                : marker.placed
                  ? colors.deviceActive
                  : colors.deviceIdle
            }
          />
        </mesh>
      ))}
    </group>
  );
}
