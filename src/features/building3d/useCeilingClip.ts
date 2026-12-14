// Сонгосон давхрын таазаас дээш хэсгийг тайрах clipping plane (CLAUDE.md §8.6, D88); «Зөвхөн энэ давхар» (D108) үед
// давхрын шалнаас доош хэсгийг ч тайрна. Зөвхөн handler-гүй, ирмэггүй материалд (агааржуулалтын төхөөрөмж) — raycast
// нь clipping-ийг тооцдоггүй тул сонгогддог объектод хэрэглэхгүй. Сонголт өөрчлөгдөхөд шинэ plane үүснэ; тоо нь
// үргэлж 2 тул материал дахин эмхэтгэгдэхгүй (зөвхөн uniform).
import { useMemo } from 'react';
import { Plane, Vector3 } from 'three';

import { useUiStore } from '@/store/uiStore';

import { selectedCeilingY } from './focusView';
import type { BuildingLayout } from './layout';

/** Сонголтгүй үед тайрахгүй — хангалттай өндөр тогтмол (барилга ≤ 20 × 3.6 м) */
const NO_CLIP = 1e5;

/** «Зөвхөн энэ давхар» үед сонгосон давхрын шалны өндөр; бусад үед тайрахгүй (−NO_CLIP) */
export function selectedFloorBottomY(
  layout: BuildingLayout,
  selectedFloorId: string | null,
  onlySelectedFloor: boolean,
): number {
  if (!onlySelectedFloor || selectedFloorId === null) return -NO_CLIP;
  return layout.floors.find((floor) => floor.id === selectedFloorId)?.elevation ?? -NO_CLIP;
}

export function useCeilingClipPlanes(layout: BuildingLayout): Plane[] {
  const selectedFloorId = useUiStore((state) => state.selectedFloorId);
  const onlySelectedFloor = useUiStore((state) => state.onlySelectedFloor);
  const ceiling = selectedCeilingY(layout, selectedFloorId) ?? NO_CLIP;
  const bottom = selectedFloorBottomY(layout, selectedFloorId, onlySelectedFloor);
  // Хадгалагдах цэг: −y + ceiling ≥ 0 (y ≤ тааз) ба y − bottom ≥ 0 (y ≥ шал)
  return useMemo(
    () => [new Plane(new Vector3(0, -1, 0), ceiling), new Plane(new Vector3(0, 1, 0), -bottom)],
    [ceiling, bottom],
  );
}
