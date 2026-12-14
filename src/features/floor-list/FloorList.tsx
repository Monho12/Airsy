// Давхрын лифтний товчлуур (D115; өмнө нь нягт мөрийн жагсаалт, D100): дугаартай товч, асуудалтай давхар өнгө ба
// дүрстэй. Дэлгэрэнгүй утгыг «Сонгосон давхар» самбар нэг газар харуулна (FR-B4, CLAUDE.md §8.6, §8.8).
// Гарын удирдлага (§8.8): ↑/↓ сонголтыг шилжүүлнэ, Enter/Space сонгоно, Home/End эхлэл/төгсгөл рүү үсэрнэ.
// Дээд давхар эхэнд (§8.2 — барилгын дүрстэй адил), тиймээс ↑ нь дээд давхар руу.
// Жагсаалт өөрөө босоо гүйлгэлттэй (FloorList.css); сонгосон мөрийг үргэлж харагдах хэсэгт байлгана.
import { CircleDashed, Layers, OctagonAlert, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, type KeyboardEvent } from 'react';

import { EmptyState, Panel, Skeleton } from '@/components/ui';
import { floorLabelMn, mn } from '@/domain/i18n/mn';
import type { FloorId, HealthStatus } from '@/domain/types';
import { useLiveStore } from '@/store/liveStore';
import { selectFloorList, type FloorSummary } from '@/store/selectors';
import { useUiStore } from '@/store/uiStore';

import './FloorList.css';

/** Мөрийг жагсаалтын гүйлгэх хэсэгт харагдуулна — аль хэдийн харагдаж байвал юу ч хийхгүй ('nearest'). */
function revealOption(element: HTMLElement | undefined) {
  // jsdom-д scrollIntoView байхгүй тул нөхцөлтэй дуудна
  element?.scrollIntoView?.({ block: 'nearest' });
}

/** Товчны нэр (дэлгэц уншигч ба tooltip): «5-р давхар, Анхааруулга, Оффис, 2 дохио» — дугаараас илүү мэдээлэл */
function floorButtonName(summary: FloorSummary, statusWord: string | null): string {
  const { floor, activeAlertCount } = summary;
  return [
    floorLabelMn(floor.level),
    statusWord,
    floor.name,
    activeAlertCount > 0 ? mn.common.floorAlertCount(activeAlertCount) : null,
  ]
    .filter((part): part is string => part !== null)
    .join(', ');
}

/** Асуудалтай давхрын жижиг тэмдэг (D115) — өнгөнөөс гадна дүрсээр ч ялгана (§8.3) */
const ISSUE_ICONS: Partial<Record<HealthStatus, LucideIcon>> = {
  warning: TriangleAlert,
  critical: OctagonAlert,
  offline: CircleDashed,
};

export function FloorList() {
  const snapshot = useLiveStore((state) => state.snapshot);
  const selectedFloorId = useUiStore((state) => state.selectedFloorId);
  const selectFloor = useUiStore((state) => state.selectFloor);
  const onlySelectedFloor = useUiStore((state) => state.onlySelectedFloor);
  const setOnlySelectedFloor = useUiStore((state) => state.setOnlySelectedFloor);
  const optionRefs = useRef(new Map<FloorId, HTMLLIElement>());
  const hintId = useId();

  const floors = useMemo(
    () => (snapshot ? [...selectFloorList(snapshot)].reverse() : []),
    [snapshot],
  );

  // Сонголт өөр газраас өөрчлөгдсөн ч (Phase 3-т 3D-ээс) сонгосон давхар харагдсаар байна
  useEffect(() => {
    if (selectedFloorId !== null) revealOption(optionRefs.current.get(selectedFloorId));
  }, [selectedFloorId]);

  const title = mn.common.regions.floorList;
  if (snapshot === null) {
    return (
      <Panel title={title} busy>
        <Skeleton />
      </Panel>
    );
  }
  if (floors.length === 0) {
    return (
      <Panel title={title}>
        <EmptyState message={mn.common.noData} />
      </Panel>
    );
  }

  // Roving tabindex: сонгосон (эсвэл эхний) давхар л Tab-аар хүрнэ
  const focusableId = floors.some((f) => f.floor.id === selectedFloorId)
    ? selectedFloorId
    : floors[0]!.floor.id;

  const moveTo = (index: number) => {
    const target = floors[Math.max(0, Math.min(floors.length - 1, index))]!;
    selectFloor(target.floor.id);
    // Focus-ийн анхдагч гүйлгэлт хөтөч бүрт өөр байдаг тул өөрсдөө 'nearest'-ээр харагдуулна
    const element = optionRefs.current.get(target.floor.id);
    element?.focus({ preventScroll: true });
    revealOption(element);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLLIElement>, index: number, floorId: FloorId) => {
    switch (event.key) {
      case 'ArrowUp':
        moveTo(index - 1);
        break;
      case 'ArrowDown':
        moveTo(index + 1);
        break;
      case 'Home':
        moveTo(0);
        break;
      case 'End':
        moveTo(floors.length - 1);
        break;
      case 'Enter':
      case ' ':
        selectFloor(floorId);
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  const noSelection = selectedFloorId === null;
  return (
    <Panel title={title} className="floor-list-panel">
      <p className="visually-hidden" id={hintId}>
        {mn.common.floorListHint}
      </p>
      <ul className="floor-list" role="listbox" aria-label={title} aria-describedby={hintId}>
        {floors.map((summary, index) => {
          const { floor, health } = summary;
          const selected = floor.id === selectedFloorId;
          const shown = health.worstValid ?? health.worst;
          // Хэвийн боловч өгөгдлийн асуудалтай давхар — саарал тасархай хүрээ
          const tone: HealthStatus = shown === 'normal' && health.hasDataIssue ? 'offline' : shown;
          const statusWord =
            tone === 'normal'
              ? null
              : tone === 'offline' && shown === 'normal'
                ? mn.common.dataIssue
                : mn.classification.statusLabel[tone];
          const IssueIcon = ISSUE_ICONS[tone];
          const name = floorButtonName(summary, statusWord);
          return (
            <li
              key={floor.id}
              ref={(element) => {
                if (element) optionRefs.current.set(floor.id, element);
                else optionRefs.current.delete(floor.id);
              }}
              role="option"
              aria-selected={selected}
              aria-label={name}
              title={name}
              tabIndex={floor.id === focusableId ? 0 : -1}
              className={`floor-list__item floor-list__item--${tone}${selected ? ' floor-list__item--selected' : ''}`}
              onClick={() => selectFloor(floor.id)}
              onKeyDown={(event) => onKeyDown(event, index, floor.id)}
            >
              <span className="floor-list__number" aria-hidden="true">
                {floor.level}
              </span>
              {IssueIcon !== undefined && (
                <IssueIcon className="floor-list__issue" aria-hidden="true" focusable="false" />
              )}
            </li>
          );
        })}
      </ul>
      {/* D108: 3D-д зөвхөн сонгосон давхрыг үлдээнэ (дахин дарахад бүх давхар буцна) — лифтний самбарын доор */}
      <button
        type="button"
        className="floor-list__isolate"
        aria-pressed={onlySelectedFloor}
        aria-label={mn.common.onlySelectedFloor}
        disabled={noSelection}
        title={noSelection ? mn.common.onlySelectedFloorHint : mn.common.onlySelectedFloor}
        onClick={() => setOnlySelectedFloor(!onlySelectedFloor)}
      >
        <Layers size={16} aria-hidden="true" focusable="false" />
      </button>
    </Panel>
  );
}
