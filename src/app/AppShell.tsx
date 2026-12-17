// App shell (CLAUDE.md §8.2, D121): дээд мөр + бүтэн дэлгэцийн 3D барилга. 3D бол мэдээллийн гол эх сурвалж —
// давхрын өнгө, агаарын урсгал барилгын төлөвийг харуулна. Давхрын товч зүүн ирмэгээс, дэлгэрэнгүй ба удирдлага
// баруун ирмэгээс гулсуулахад (эсвэл ирмэгийн товчоор) гарна. Бүх дэлгэцийн хэмжээнд ижил бүтэц.
// Хэрэгжээгүй хэсэг гарвал зөвхөн шошготой орлуулагч — хуурамч удирдлагагүй (§8.7).
import { Building2, PanelRight } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { mn } from '@/domain/i18n/mn';
import { CriticalAlertAnnouncer } from '@/features/alerts';
import { BuildingPicker } from '@/features/building-picker';
import { FloorList } from '@/features/floor-list';
import { RealtimeStatus } from '@/features/realtime-status';
import { EmergencyBar, ScenarioPanel } from '@/features/scenarios';
import { PlacementBanner } from '@/features/sensor-editor';
import { SimulationTransport, StatusBar } from '@/features/status-bar';
import { useConfigGeneration } from '@/store/buildingConfig';
import { useLiveStore } from '@/store/liveStore';
import { selectFloorList } from '@/store/selectors';
import { useUiStore } from '@/store/uiStore';

import { Building3DRegion } from './Building3DRegion';
import { DetailPanel } from './DetailPanel';
import { PanelErrorBoundary } from './PanelErrorBoundary';
import { SideDrawer } from './SideDrawer';
import { SimulationDrawer, SimulationToggle } from './SimulationPanel';
import { useFollowScenarioFloor } from './useFollowScenarioFloor';
import { useMediaQuery } from './useMediaQuery';
import { usePlacementPeek } from './usePlacementPeek';

import './AppShell.css';

const { common } = mn;

/** Утсан дээр (< 768 px) 3D-ийг анхдагчаар ачаалахгүй — «3D харагдац ачаалах» товч (§8.2, D52) */
const PHONE_QUERY = '(max-width: 767px)';

/** Асуудалтай (анхааруулга, ноцтой, өгөгдлийн асуудал) давхрын тоо — зүүн ирмэгийн тэмдэгт */
function useIssueFloorCount(): number {
  return useLiveStore((state) => {
    if (state.snapshot === null) return 0;
    return selectFloorList(state.snapshot).filter(
      ({ health }) => health.worst !== 'normal' || health.hasDataIssue,
    ).length;
  });
}

/** Давхар сонгогдоход (3D эсвэл давхрын товчоор) баруун самбар «Давхар» табаар нээгдэнэ */
function useOpenDetailsOnSelect() {
  const selectedFloorId = useUiStore((state) => state.selectedFloorId);
  const previous = useRef(selectedFloorId);
  useEffect(() => {
    if (selectedFloorId !== null && selectedFloorId !== previous.current) {
      useUiStore.getState().openDetailDrawer('floor');
    }
    previous.current = selectedFloorId;
  }, [selectedFloorId]);
}

export function AppShell() {
  const isPhone = useMediaQuery(PHONE_QUERY);
  // Тохиргоо шинэчлэгдэхэд (D119) давхрын товч шинэ тохиргоогоор — 3D өөрөө canvas-аа хадгалж шинэчлэгдэнэ
  const generation = useConfigGeneration();
  useFollowScenarioFloor();
  useOpenDetailsOnSelect();
  usePlacementPeek(isPhone);
  const drawerId = useId();
  const floorsId = useId();
  const detailsId = useId();
  const [simOpen, setSimOpen] = useState(false);
  const toggleRef = useRef<HTMLDivElement>(null);
  const closeSim = useCallback(() => {
    setSimOpen(false);
    // Самбар дотор focus байсан бол товч руу буцаана (хаагдсан самбар inert болно)
    toggleRef.current?.querySelector('button')?.focus();
  }, []);
  const floorsOpen = useUiStore((state) => state.floorDrawerOpen);
  const detailsOpen = useUiStore((state) => state.detailDrawerOpen);
  const setFloorsOpen = useUiStore((state) => state.setFloorDrawerOpen);
  const openDetails = useUiStore((state) => state.openDetailDrawer);
  const closeDetails = useUiStore((state) => state.closeDetailDrawer);
  const issueFloors = useIssueFloorCount();

  return (
    <div className="shell">
      <div className="shell-top">
        <header className="shell-header">
          <h1 className="shell-header__brand">
            <span className="shell-header__app">{common.appName}</span>
            <span className="shell-header__separator" aria-hidden="true">
              ·
            </span>
            {/* Барилгын нэр — дарахад өөр барилга нээх эсвэл шинээр үүсгэх (D136) */}
            <BuildingPicker />
          </h1>
          <StatusBar />
          {/* Шууд холболт (WebSocket, D110) — бусад дэлгэцийн удирдлага ба тохиргооны өөрчлөлт */}
          <RealtimeStatus />
          <div className="shell-header__sim" ref={toggleRef}>
            <SimulationToggle
              open={simOpen}
              controlsId={drawerId}
              onToggle={() => setSimOpen((value) => !value)}
            />
          </div>
        </header>
        <SimulationDrawer id={drawerId} open={simOpen} onClose={closeSim}>
          <SimulationTransport />
          <PanelErrorBoundary title={common.regions.scenarios}>
            <ScenarioPanel />
          </PanelErrorBoundary>
        </SimulationDrawer>
        {/* Яаралтай байдлын симуляци идэвхтэй үед л зурагдана (§6.9, §8.7) */}
        <EmergencyBar />
      </div>
      {/* Шинэ ноцтой дохиог дэлгэц уншигчид мэдэгдэнэ (FR-A5, §8.8) */}
      <CriticalAlertAnnouncer />

      <main className="shell-stage">
        <div className="shell-stage__scene">
          <PanelErrorBoundary title={common.regions.building3d}>
            <Building3DRegion deferred={isPhone} />
          </PanelErrorBoundary>
        </div>
        <PlacementBanner visible={!detailsOpen} />

        <SideDrawer
          side="left"
          id={floorsId}
          label={common.drawer.floors}
          open={floorsOpen}
          onOpen={() => setFloorsOpen(true)}
          onClose={() => setFloorsOpen(false)}
          icon={<Building2 size={18} aria-hidden="true" focusable="false" />}
          badge={
            issueFloors > 0 ? (
              <span
                className="side-drawer__badge"
                aria-label={common.drawer.floorsIssue(issueFloors)}
              >
                {issueFloors}
              </span>
            ) : undefined
          }
        >
          <PanelErrorBoundary key={generation} title={common.regions.floorList}>
            <FloorList />
          </PanelErrorBoundary>
        </SideDrawer>

        <SideDrawer
          side="right"
          id={detailsId}
          label={common.drawer.details}
          open={detailsOpen}
          onOpen={() => openDetails()}
          onClose={closeDetails}
          icon={<PanelRight size={18} aria-hidden="true" focusable="false" />}
        >
          <DetailPanel open={detailsOpen} />
        </SideDrawer>
      </main>
    </div>
  );
}
