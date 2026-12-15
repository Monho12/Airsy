// Баруун гулсах самбарын агуулга (D121): табаар нэг л хэсэг харагдана — урт жагсаалт гүйлгэхгүй (хөгжүүлэгчийн
// хүсэлт: «баруун самбарт гүйлгэлтгүй, давтагдсан шошгогүй»). Табууд WAI-ARIA tabs: ←/→, Home/End; идэвхтэй таб л
// Tab-аар хүрнэ. Зөвхөн идэвхтэй табын агуулгыг mount хийнэ (график ба жагсаалтыг дэмий зурахгүй).
import { Bell, Fan, History as HistoryIcon, Layers, Radar, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, type ComponentType, type KeyboardEvent } from 'react';

import { mn } from '@/domain/i18n/mn';
import { AlertList } from '@/features/alerts';
import { TrendChart } from '@/features/charts';
import { DeviceList } from '@/features/devices';
import { EventTimeline } from '@/features/events';
import { FloorDetails } from '@/features/floor-details';
import { SensorEditor } from '@/features/sensor-editor';
import { useConfigGeneration } from '@/store/buildingConfig';
import { useLiveStore } from '@/store/liveStore';
import { useSensorEditorStore } from '@/store/sensorEditorStore';
import { useUiStore, type DetailTab } from '@/store/uiStore';

import { PanelErrorBoundary } from './PanelErrorBoundary';

const t = mn.common.detailTabs;

function History() {
  return (
    <>
      <TrendChart />
      <EventTimeline />
    </>
  );
}

// Таб бүр дүрс + бичвэртэй (UI өнгөлгөө): нарийн самбарт ч нүдээр хурдан олно, бичвэр нь утгыг хэлнэ
const TABS: readonly { key: DetailTab; Panel: ComponentType; Icon: LucideIcon }[] = [
  { key: 'floor', Panel: FloorDetails, Icon: Layers },
  { key: 'devices', Panel: DeviceList, Icon: Fan },
  { key: 'alerts', Panel: AlertList, Icon: Bell },
  { key: 'history', Panel: History, Icon: HistoryIcon },
  { key: 'sensors', Panel: SensorEditor, Icon: Radar },
];

export function DetailPanel({ open }: { open: boolean }) {
  const active = useUiStore((state) => state.detailTab);
  const setTab = useUiStore((state) => state.setDetailTab);
  const openAlerts = useLiveStore((state) => state.snapshot?.alerts.active.length ?? 0);
  // Тохиргоо шинэчлэгдэхэд (D119) самбар шинэ тохиргоогоор дахин mount болно
  const generation = useConfigGeneration();
  const baseId = useId();
  const tabRefs = useRef<Partial<Record<DetailTab, HTMLButtonElement | null>>>({});

  // Мэдрэгчийн таб харагдаж байхад л 3D-д засварлах тэмдэг ба байрлуулах горим (D109). Байрлуулж байх үед самбар
  // хаагдсан ч горим үргэлжилнэ — утсан дээр 3D-д дарахын тулд самбар хаагдах ёстой (D124)
  const placing = useSensorEditorStore((state) => state.placement !== null);
  const editing = active === 'sensors' && (open || placing);
  useEffect(() => {
    useSensorEditorStore.getState().setOpen(editing);
  }, [editing]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = TABS.length - 1;
    const target =
      event.key === 'ArrowRight'
        ? (index + 1) % TABS.length
        : event.key === 'ArrowLeft'
          ? (index - 1 + TABS.length) % TABS.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;
    if (target === null) return;
    event.preventDefault();
    const key = TABS[target]!.key;
    setTab(key);
    tabRefs.current[key]?.focus();
  };

  const current = TABS.find((tab) => tab.key === active) ?? TABS[0]!;
  const { Panel } = current;
  return (
    <div className="detail-panel">
      <div className="detail-tabs" role="tablist" aria-label={t.label}>
        {TABS.map(({ key, Icon }, index) => {
          const selected = key === active;
          return (
            <button
              key={key}
              ref={(node) => {
                tabRefs.current[key] = node;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${key}`}
              aria-selected={selected}
              aria-controls={`${baseId}-panel`}
              tabIndex={selected ? 0 : -1}
              className="detail-tabs__tab"
              onClick={() => setTab(key)}
              onKeyDown={(event) => onKeyDown(event, index)}
            >
              <span className="detail-tabs__icon">
                <Icon size={16} aria-hidden="true" focusable="false" />
                {key === 'alerts' && openAlerts > 0 && (
                  <span className="detail-tabs__count" aria-label={t.alertsCount(openAlerts)}>
                    {openAlerts}
                  </span>
                )}
              </span>
              <span className="detail-tabs__text">{t[key]}</span>
            </button>
          );
        })}
      </div>
      <div
        id={`${baseId}-panel`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${current.key}`}
        className={`detail-panel__body detail-panel__body--${current.key}`}
      >
        <PanelErrorBoundary key={`${current.key}-${generation}`} title={t[current.key]}>
          <Panel />
        </PanelErrorBoundary>
      </div>
    </div>
  );
}
