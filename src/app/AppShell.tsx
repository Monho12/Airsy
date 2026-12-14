// App shell: дээд төлөвийн мөр ба гол layout (CLAUDE.md §8.2). Phase 2-т dashboard самбарууд жишээ snapshot-оор;
// Phase 3-т 3D барилга (lazy, WebGL-гүй үед орлуулалттай); Phase 6-д сценарийн самбар, яаралтай мөр (§6.9) ба
// хандлагын график. Хэрэгжээгүй хэсэг гарвал зөвхөн шошготой орлуулагч — хуурамч удирдлагагүй (§8.7).
import { useCallback, useEffect, useId, useRef, useState, type ComponentType } from 'react';

import { mn } from '@/domain/i18n/mn';
import { AlertList, CriticalAlertAnnouncer } from '@/features/alerts';
import { TrendChart } from '@/features/charts';
import { DeviceList } from '@/features/devices';
import { EventTimeline } from '@/features/events';
import { FloorDetails } from '@/features/floor-details';
import { FloorList } from '@/features/floor-list';
import { RealtimeStatus } from '@/features/realtime-status';
import { EmergencyBar, ScenarioPanel } from '@/features/scenarios';
import { SensorEditor } from '@/features/sensor-editor';
import { SimulationTransport, StatusBar } from '@/features/status-bar';
import { useConfigGeneration } from '@/store/buildingConfig';

import { Building3DRegion } from './Building3DRegion';
import { PanelErrorBoundary } from './PanelErrorBoundary';
import { PhoneLayout } from './PhoneLayout';
import { SimulationDrawer, SimulationToggle } from './SimulationPanel';
import { useFollowScenarioFloor } from './useFollowScenarioFloor';
import { useMediaQuery } from './useMediaQuery';

import './AppShell.css';

const { common } = mn;

/** Утасны табтай бүтэц (< 768 px, §8.2, D52). CSS-ийн таблетын breakpoint (768 px)-тэй ижил. */
const PHONE_QUERY = '(max-width: 767px)';

type RegionKey = keyof typeof common.regions;

/**
 * §8.2-ын эрэмбээр (тодоос → бага руу), хоёр grid-д хуваасан (D85): дээд хэсэг (3D, давхрын жагсаалт, баруун
 * багана) ба доод хэсэг (график, үйл явдал, сценари). Sticky элемент grid контейнертээ хязгаарлагддаг тул
 * давхрын жагсаалт ба 3D зөвхөн дээд хэсгийн хүрээнд бэхлэгдэж, доод хэсэг рүү давхарлахгүй.
 */
const REGION_GROUPS: readonly { key: 'top' | 'bottom'; regions: readonly RegionKey[] }[] = [
  { key: 'top', regions: ['building3d', 'floorList', 'floorDetails', 'devices', 'alerts'] },
  // Сценари доод хэсгээс header-ийн симуляцийн самбар руу шилжсэн (D116)
  { key: 'bottom', regions: ['trends', 'events', 'sensorEditor'] },
];

/** Хэрэгжсэн самбарууд; байхгүй бол орлуулагч (§8.7) */
const PANELS: Partial<Record<RegionKey, ComponentType>> = {
  building3d: Building3DRegion,
  floorList: FloorList,
  floorDetails: FloorDetails,
  devices: DeviceList,
  alerts: AlertList,
  trends: TrendChart,
  events: EventTimeline,
  sensorEditor: SensorEditor,
};

function PlaceholderRegion({ region }: { region: RegionKey }) {
  const headingId = `region-${region}-title`;
  return (
    <section className={`shell-region shell-region--${region}`} aria-labelledby={headingId}>
      <h2 id={headingId} className="shell-region__title">
        {common.regions[region]}
      </h2>
      <p className="shell-region__note">{common.placeholderNote}</p>
    </section>
  );
}

/**
 * Дээд хэсгийн (төлөвийн мөр + яаралтай мөр) өндрийг `--shell-top-height` болгон shell-д дамжуулна (D85).
 * Desktop-д sticky давхрын жагсаалт ба 3D энэ өндрийн доор бэхлэгдэж, өндөр нь `100dvh − дээд хэсэг` болно.
 * Мөр ороох (wrap) эсвэл яаралтай мөр гарахад өндөр өөрчлөгддөг тул ResizeObserver-ээр дагана.
 */
function useTopHeightVar() {
  const shellRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const shell = shellRef.current;
    const top = topRef.current;
    if (shell === null || top === null) return;
    const sync = () => shell.style.setProperty('--shell-top-height', `${top.offsetHeight}px`);
    sync();
    if (typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(sync);
    observer.observe(top);
    return () => observer.disconnect();
  }, []);
  return { shellRef, topRef };
}

export function AppShell() {
  const { shellRef, topRef } = useTopHeightVar();
  const isPhone = useMediaQuery(PHONE_QUERY);
  // Тохиргоо шинэчлэгдэхэд (D119) 3D-ээс бусад самбар шинэ `key`-ээр — 3D өөрөө canvas-аа хадгалж шинэчлэгдэнэ
  const generation = useConfigGeneration();
  useFollowScenarioFloor();
  const drawerId = useId();
  const [simOpen, setSimOpen] = useState(false);
  const toggleRef = useRef<HTMLDivElement>(null);
  const closeSim = useCallback(() => {
    setSimOpen(false);
    // Самбар дотор focus байсан бол товч руу буцаана (хаагдсан самбар inert болно)
    toggleRef.current?.querySelector('button')?.focus();
  }, []);
  return (
    <div className="shell" ref={shellRef}>
      <div className="shell-top" ref={topRef}>
        <header className="shell-header">
          <h1 className="shell-header__brand">
            <span className="shell-header__app">{common.appName}</span>
            <span className="shell-header__separator" aria-hidden="true">
              ·
            </span>
            <span className="shell-header__building">{common.buildingName}</span>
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

      <main className="shell-main">
        {isPhone ? (
          <PhoneLayout key={generation} panels={PANELS} />
        ) : (
          REGION_GROUPS.map((group) => (
            <div key={group.key} className={`shell-grid shell-grid--${group.key}`}>
              {group.regions.map((region) => {
                const Panel = PANELS[region];
                if (Panel === undefined) return <PlaceholderRegion key={region} region={region} />;
                // Wrapper нь зөвхөн grid-ийн байрлалыг өгнө; самбар өөрөө region (section) болно
                return (
                  <div
                    key={region === 'building3d' ? region : `${region}-${generation}`}
                    className={`shell-slot shell-region--${region}`}
                  >
                    <PanelErrorBoundary title={common.regions[region]}>
                      <Panel />
                    </PanelErrorBoundary>
                  </div>
                );
              })}
            </div>
          ))
        )}
      </main>
    </div>
  );
}
