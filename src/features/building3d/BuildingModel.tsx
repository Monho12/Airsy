// Тохиргооноос зурсан барилга (CLAUDE.md §8.6, FR-B1, FR-B2, FR-B4): давхрын хавтан, бүсийн хавтгай,
// лифт/шатны хонгил (D59), урд-баруун cutaway-тай хагас тунгалаг нүүр, дээврийн хавтан ба тоног төхөөрөмж.
// Зөвхөн дүрсэлнэ — domain логикгүй (§9.3-ын 5). Мэдрэгчийн зангилаа `SensorNodes.tsx`-д, төхөөрөмж
// `DeviceModels.tsx`-д.
import { Edges } from '@react-three/drei';
import { useEffect, useMemo, useState } from 'react';
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Mesh,
  type MeshBasicMaterial,
  type MeshStandardMaterial,
} from 'three';

import type { BuildingConfig } from '@/domain/config/building';
import type { FloorId, HealthStatus, Vec3 } from '@/domain/types';
import { useLiveStore } from '@/store/liveStore';
import { getBuildingConfig } from '@/store/buildingConfig';
import { useSensorEditorStore } from '@/store/sensorEditorStore';
import { useUiStore } from '@/store/uiStore';

import type {
  BuildingLayout,
  FacadePanel,
  FloorLayout,
  RoofEquipmentLayout,
  ZoneLayout,
} from './layout';
import { useEmergencyFloorRole } from './emergencyData';
import { useOpacityFade } from './fade';
import type { SceneColors } from './sceneColors';
import { selectedCeilingY, splitShaftBoxes } from './focusView';
import { placementPosition } from './sensorEditorPlacement';
import { parseStatusKey, slabEdgeColor, statusKey, zoneColor, type StatusMaps } from './statusMap';
import {
  CEILING_SLAB_OPACITY,
  CLICK_DRAG_TOLERANCE_PX,
  GHOST_SLAB_OPACITY,
  slabOverlayOpacity,
  useFloorInteraction,
  useIsCeilingOfSelected,
  useZoneSelected,
  type FloorVisualState,
} from './selection';

/** Нүүр нь raycast-д оролцохгүй — ард байгаа давхрыг сонгоход саад болохгүй */
const ignoreRaycast = () => null;

/** Сонгосон давхрын таазны бүсийн хавтгай — хавтантай хамт тунгалаг (FR-B6) */
const CEILING_ZONE_OPACITY = 0.06;
/** Сүүдэр давхрын бүс (D88) */
const GHOST_ZONE_OPACITY = 0.02;

/**
 * Хавтангийн тунгалаг давхарга (бүдэгрүүлсэн давхар, сонгосон давхрын тааз). three нь `transparent: false`
 * материалыг `OPAQUE` (alpha = 1) шейдерээр эмхэтгэж, дараа нь `transparent`-ийг сольсон ч програмыг дахин
 * эмхэтгэдэггүй. Тиймээс үндсэн хавтангийн материал үргэлж тунгалаг бус хэвээр (зөвхөн `visible={false}`), харин
 * энэ давхарга анхнаасаа тунгалаг — opacity-г нь л сольж болно. Сонгогдохгүй (raycast-гүй) — давхрын click/hover
 * үндсэн хавтангаар хэвээр. `depthWrite: false` — ард байгаа тунгалаг объект (бүс, нүүр)-ийг далдлахгүй.
 */
function SlabOverlay({
  center,
  size,
  target,
  colors,
  onSettled,
}: {
  center: Vec3;
  size: [number, number, number];
  /** Зорилтот opacity; давхарга тунгалаг бус хавтангаас (1) эхэлж зөөлөн шилжинэ (D94) */
  target: number;
  colors: SceneColors;
  onSettled?: () => void;
}) {
  const fadeRef = useOpacityFade<MeshStandardMaterial>(target, onSettled, 1);
  return (
    <mesh position={[center.x, center.y, center.z]} raycast={ignoreRaycast}>
      <boxGeometry args={size} />
      <meshStandardMaterial
        ref={fadeRef}
        color={colors.slab}
        roughness={1}
        transparent
        depthWrite={false}
      />
    </mesh>
  );
}

/**
 * Хавтан + хүрээ + тунгалаг давхарга (D66, D94). `overlay === null` — тунгалаг бус. Тунгалаг бус руу буцахад давхарга
 * opacity 1 хүртэл зөөлөн өсч, дараа нь л үндсэн (тунгалаг бус) материал гарна — «пид» гэж солигдохгүй.
 */
function SlabBody({
  center,
  size,
  overlay,
  colors,
  edgeColor,
  raycast,
}: {
  center: Vec3;
  size: [number, number, number];
  overlay: number | null;
  colors: SceneColors;
  edgeColor: string;
  raycast?: Mesh['raycast'];
}) {
  const reducedMotion = useUiStore((state) => state.reducedMotion);
  const [opaqueShown, setOpaqueShown] = useState(overlay === null);
  // Render-ийн үеийн төлөвийн засвар (React-ийн зөвшөөрсөн хэв маяг): тунгалаг болоход тэр даруй давхарга руу
  if (overlay !== null && opaqueShown) setOpaqueShown(false);
  if (overlay === null && reducedMotion && !opaqueShown) setOpaqueShown(true);
  return (
    <>
      <mesh position={[center.x, center.y, center.z]} raycast={raycast}>
        <boxGeometry args={size} />
        {/* Үргэлж тунгалаг бус; тунгалаг үед материалыг нууна (raycast ба хүрээ хэвээр) — оронд нь SlabOverlay */}
        <meshStandardMaterial color={colors.slab} roughness={1} visible={opaqueShown} />
        <Edges color={edgeColor} />
      </mesh>
      {!opaqueShown && (
        <SlabOverlay
          center={center}
          size={size}
          target={overlay ?? 1}
          colors={colors}
          onSettled={overlay === null ? () => setOpaqueShown(true) : undefined}
        />
      )}
    </>
  );
}

function Zone({
  zone,
  colors,
  floorVisual,
  ceiling,
  status,
}: {
  zone: ZoneLayout;
  colors: SceneColors;
  floorVisual: FloorVisualState;
  ceiling: boolean;
  status: HealthStatus | undefined;
}) {
  const selected = useZoneSelected(zone.id);
  const hovered = useUiStore((state) => state.hoveredAreaId === zone.id);
  const hoverArea = useUiStore((state) => state.hoverArea);
  const highlighted = selected || floorVisual === 'selected';
  const ghost = floorVisual === 'ghost';
  const target = selected
    ? 0.4
    : highlighted
      ? 0.16
      : ghost
        ? GHOST_ZONE_OPACITY
        : ceiling
          ? CEILING_ZONE_OPACITY
          : floorVisual === 'dimmed'
            ? 0.3
            : 0.85;
  const fadeRef = useOpacityFade<MeshBasicMaterial>(target);
  return (
    <mesh
      position={[zone.center.x, zone.center.y, zone.center.z]}
      rotation-x={-Math.PI / 2}
      raycast={ghost ? ignoreRaycast : Mesh.prototype.raycast}
      // Өрөөн дээр hover хийхэд дэлгэрэнгүй шошго (D108; шошгыг SensorNodes зурна). Event-ийг зогсоохгүй —
      // давхрын hover (группийн handler) хэвээр ажиллана.
      onPointerMove={() => {
        if (useUiStore.getState().hoveredAreaId !== zone.id) hoverArea(zone.id);
      }}
      onPointerOut={() => {
        if (useUiStore.getState().hoveredAreaId === zone.id) hoverArea(null);
      }}
      // Мэдрэгчийн editor-ын байрлуулах горим (D109): зөвхөн тухайн өрөөний шалан дээр дарахад байрлал бичнэ;
      // бусад үед event давхрын группт хүрч давхрыг сонгоно
      onClick={(event) => {
        const { placement, placeAt } = useSensorEditorStore.getState();
        if (placement === null || placement.areaId !== zone.id) return;
        if (event.delta > CLICK_DRAG_TOLERANCE_PX) return;
        event.stopPropagation();
        const markerHeight = getBuildingConfig().areas[zone.id]?.markerPosition.y ?? 0;
        placeAt(zone.id, placementPosition(event.point, markerHeight));
      }}
    >
      <planeGeometry args={zone.size} />
      <meshBasicMaterial
        ref={fadeRef}
        color={zoneColor(colors, status, highlighted)}
        transparent
        depthWrite={false}
      />
      {/* Бүс бүрийн хүрээ — хөрш бүсээс тод тусгаарлана; hover хийсэн өрөө тодорно */}
      <Edges
        color={
          selected || hovered ? colors.hovered : highlighted ? colors.selected : colors.slabEdge
        }
      />
    </mesh>
  );
}

function FloorSlab({
  floor,
  floorBelowId,
  config,
  colors,
  statuses,
}: {
  floor: FloorLayout;
  /** Энэ хавтангийн яг доорх давхар (1-р давхарт `null`) */
  floorBelowId: FloorId | null;
  config: BuildingConfig;
  colors: SceneColors;
  statuses: StatusMaps | null;
}) {
  const { visual, onClick, onPointerOver, onPointerOut } = useFloorInteraction(floor.id);
  const ceiling = useIsCeilingOfSelected(floorBelowId);
  // Яаралтай байдлын тодруулга (§7.2 S6): галын давхар — ноцтойн өнгө, даралттай хөрш — анхааруулгын өнгө.
  // Сонголт (accent) давуу — сонгосон давхар үргэлж танигдана (§8.3).
  const emergencyRole = useEmergencyFloorRole(floor.id, config);
  const { center, size } = floor.slab;
  const edgeColor = slabEdgeColor(colors, visual, emergencyRole, statuses?.floors[floor.id]);
  const overlayOpacity = slabOverlayOpacity(visual, ceiling);

  return (
    <group
      name={floor.id}
      onClick={onClick}
      onPointerOver={onPointerOver}
      onPointerOut={onPointerOut}
    >
      {/* Сүүдэр давхар (D88) сонгогдохгүй — дээрээс доорх сонгосон давхар руу дарахад саад болохгүй */}
      <SlabBody
        center={center}
        size={size}
        overlay={overlayOpacity}
        colors={colors}
        edgeColor={edgeColor}
        raycast={visual === 'ghost' ? ignoreRaycast : Mesh.prototype.raycast}
      />
      {floor.zones.map((zone) => (
        <Zone
          key={zone.id}
          zone={zone}
          colors={colors}
          floorVisual={visual}
          ceiling={ceiling}
          status={statuses?.areas[zone.id]}
        />
      ))}
    </group>
  );
}

function Facade({ panel, colors }: { panel: FacadePanel; colors: SceneColors }) {
  return (
    <mesh
      position={[panel.center.x, panel.center.y, panel.center.z]}
      rotation-y={panel.rotationY}
      raycast={ignoreRaycast}
    >
      <planeGeometry args={[panel.width, panel.height]} />
      <meshBasicMaterial
        color={colors.facade}
        transparent
        opacity={0.06}
        side={DoubleSide}
        depthWrite={false}
      />
      <Edges color={colors.facadeEdge} raycast={ignoreRaycast} />
    </mesh>
  );
}

/** Цаг агаарын станцын шон ба толгойн радиус, м (дүрслэлийн хэмжээ) */
const MAST_RADIUS = 0.08;
const STATION_HEAD_RADIUS = 0.35;

/**
 * Дээврийн тоног төхөөрөмж (§5.1, §8.6): агааржуулалтын блок ба гадна цаг агаарын станц. Зөвхөн дүрслэл
 * (§5.7) — сонгогдохгүй, handler-гүй тул давхрын сонголтод саад болохгүй.
 */
function RoofEquipment({ roof, colors }: { roof: RoofEquipmentLayout; colors: SceneColors }) {
  const { mast, head } = roof.weatherStation;
  return (
    <group name="roof-equipment">
      {roof.units.map((unit) => (
        <mesh key={unit.id} position={[unit.center.x, unit.center.y, unit.center.z]}>
          <boxGeometry args={unit.size} />
          <meshStandardMaterial color={colors.core} roughness={1} />
          <Edges color={colors.slabEdge} />
        </mesh>
      ))}
      <mesh position={[mast.center.x, mast.center.y, mast.center.z]}>
        <cylinderGeometry args={[MAST_RADIUS, MAST_RADIUS, mast.height, 8]} />
        <meshBasicMaterial color={colors.deviceFrame} />
      </mesh>
      <mesh position={[head.x, head.y, head.z]}>
        <sphereGeometry args={[STATION_HEAD_RADIUS, 16, 12]} />
        <meshBasicMaterial color={colors.deviceFrame} />
      </mesh>
    </group>
  );
}

/** Дээврийн хавтан (давхар биш, сонгогдохгүй); хамгийн дээд давхар сонгогдсон үед түүний тааз */
function RoofSlab({
  slab,
  topFloorId,
  ghost,
  colors,
}: {
  slab: BuildingLayout['roofSlab'];
  topFloorId: FloorId | null;
  /** Сонгосон давхрын дээр (хамгийн дээд давхар биш) — сүүдэр (D88) */
  ghost: boolean;
  colors: SceneColors;
}) {
  const ceiling = useIsCeilingOfSelected(topFloorId);
  const overlay = ghost ? GHOST_SLAB_OPACITY : ceiling ? CEILING_SLAB_OPACITY : null;
  return (
    <SlabBody
      center={slab.center}
      size={slab.size}
      overlay={overlay}
      colors={colors}
      edgeColor={colors.slabEdge}
    />
  );
}

type Box = BuildingLayout['core'];

/** Хэд хэдэн хайрцгийг нэг geometry болгон нэгтгэнэ — нэг mesh + нэг ирмэг (draw call хайрцгийн тоогоор өсөхгүй) */
function mergeBoxes(boxes: readonly Box[]): BufferGeometry {
  const parts = boxes.map((box) =>
    new BoxGeometry(...box.size).translate(box.center.x, box.center.y, box.center.z).toNonIndexed(),
  );
  const count = parts.reduce((sum, part) => sum + part.getAttribute('position').count, 0);
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  let offset = 0;
  for (const part of parts) {
    position.set(part.getAttribute('position').array as Float32Array, offset);
    normal.set(part.getAttribute('normal').array as Float32Array, offset);
    offset += part.getAttribute('position').count * 3;
    part.dispose();
  }
  const merged = new BufferGeometry();
  merged.setAttribute('position', new BufferAttribute(position, 3));
  merged.setAttribute('normal', new BufferAttribute(normal, 3));
  return merged;
}

/** Хонгил ба эвакуацийн шатны сүүдэр хэсгийн тунгалаг байдал (D88) — сүүдэр давхрын хавтантай ойролцоо */
const GHOST_SHAFT_OPACITY = 0.08;

/**
 * Хонгил ба эвакуацийн шат (D59, D87). Давхар сонгосон үед таазаар нь хуваана (D88): доод хэсэг тунгалаг бус +
 * ирмэг, дээд хэсэг сүүдэр (ирмэггүй, 1 нэмэлт draw call) — дээрээс харахад сонгосон давхрын арын хэсгийг халхлахгүй.
 */
function SolidShafts({
  boxes,
  cutY,
  colors,
}: {
  boxes: readonly Box[];
  cutY: number | null;
  colors: SceneColors;
}) {
  const parts = useMemo(() => splitShaftBoxes(boxes, cutY), [boxes, cutY]);
  const solid = useMemo(() => mergeBoxes(parts.solid), [parts]);
  const ghost = useMemo(() => (parts.ghost.length > 0 ? mergeBoxes(parts.ghost) : null), [parts]);
  useEffect(() => () => solid.dispose(), [solid]);
  useEffect(() => () => ghost?.dispose(), [ghost]);
  return (
    <>
      <mesh name="core" geometry={solid}>
        <meshStandardMaterial color={colors.core} roughness={1} />
        <Edges color={colors.slabEdge} />
      </mesh>
      {ghost !== null && (
        <mesh name="core-ghost" geometry={ghost} raycast={ignoreRaycast}>
          <meshStandardMaterial
            color={colors.core}
            roughness={1}
            transparent
            opacity={GHOST_SHAFT_OPACITY}
            depthWrite={false}
          />
        </mesh>
      )}
    </>
  );
}

export function BuildingModel({
  layout,
  config,
  colors,
}: {
  layout: BuildingLayout;
  config: BuildingConfig;
  colors: SceneColors;
}) {
  const { roofSlab, core, floors } = layout;
  const selectedFloorId = useUiStore((state) => state.selectedFloorId);
  const cutY = selectedCeilingY(layout, selectedFloorId);
  const topSelected = selectedFloorId !== null && selectedFloorId === floors.at(-1)?.id;
  // Төлөв өөрчлөгдсөн үед л дахин зурна (богино түлхүүр — snapshot алхам бүрт биш, §11.3)
  const key = useLiveStore((state) => statusKey(state.snapshot, config));
  const statuses = useMemo(() => parseStatusKey(key, config), [key, config]);
  // Тогтвортой лавлагаа — geometry render бүрт дахин үүсэхгүй
  const shaftBoxes = useMemo(
    () => [core, ...layout.evacuationStairs],
    [core, layout.evacuationStairs],
  );
  return (
    <group>
      {floors.map((floor, index) => (
        <FloorSlab
          key={floor.id}
          floor={floor}
          floorBelowId={floors[index - 1]?.id ?? null}
          config={config}
          colors={colors}
          statuses={statuses}
        />
      ))}
      <RoofSlab
        slab={roofSlab}
        topFloorId={floors.at(-1)?.id ?? null}
        ghost={selectedFloorId !== null && !topSelected}
        colors={colors}
      />
      {/* Дээврийн тоног төхөөрөмж — давхар сонгосон үед (дээд давхраас бусад) нуугдана (D88) */}
      {(selectedFloorId === null || topSelected) && (
        <RoofEquipment roof={layout.roofEquipment} colors={colors} />
      )}
      {/* Лифт/шатны хонгил (D59) ба эвакуацийн шат (D87) — нэг geometry (draw call нэмэгдэхгүй); сонгогдохгүй,
          event handler-гүй тул давхрын сонголтод саад болохгүй */}
      <SolidShafts boxes={shaftBoxes} cutY={cutY} colors={colors} />
      {layout.facade.map((panel) => (
        <Facade key={panel.side} panel={panel} colors={colors} />
      ))}
    </group>
  );
}
