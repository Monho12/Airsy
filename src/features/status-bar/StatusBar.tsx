// Төлөвийн мөр: барилгын ерөнхий төлөв, идэвхтэй дохионы тоо, автомат горимын товч (UC-1, CLAUDE.md §8.2, FR-C6, D78).
// Симуляцийн удирдлага (D74) header-ийн симуляцийн самбарт шилжсэн (D116).
import { useMemo } from 'react';

import { HealthIndicator } from '@/components/ui';
import { mn } from '@/domain/i18n/mn';
import { useLiveStore } from '@/store/liveStore';
import { useRuntime } from '@/store/runtime';
import { selectStatusBar } from '@/store/selectors';

import { AutoModeToggle } from './AutoModeToggle';

import './StatusBar.css';

/**
 * Шошго: бүтэн нэр + утсан дээр харагдах богино нэр (D124). Утсан дээр бүтэн нэр нүдэнд нуугдаж дэлгэц уншигчид үлдэнэ,
 * богино нэр нь зөвхөн харагдацад — header нэг мөрөнд багтана.
 */
function Label({ full, short }: { full: string; short?: string }) {
  return (
    <dt>
      <span className="status-bar__label">{full}</span>
      {short !== undefined && (
        <span className="status-bar__label-short" aria-hidden="true">
          {short}
        </span>
      )}
    </dt>
  );
}

export function StatusBar() {
  const snapshot = useLiveStore((state) => state.snapshot);
  const runtime = useRuntime();
  const data = useMemo(() => (snapshot ? selectStatusBar(snapshot) : null), [snapshot]);

  if (data === null) {
    return (
      <p className="status-bar status-bar--loading" role="status">
        {mn.common.loading}
      </p>
    );
  }

  return (
    <dl className="status-bar">
      {/* Барилгын төлөв — header-ийн хамгийн чухал мэдээлэл (D101) */}
      <div className="status-bar__item status-bar__item--primary">
        <Label full={mn.common.buildingStatus} />
        <dd>
          <HealthIndicator {...data.health} />
        </dd>
      </div>
      <div className="status-bar__item">
        <Label full={mn.common.regions.alerts} short={mn.common.statusBarShort.alerts} />
        {/* Шошго «Идэвхтэй дохио» тул утга нь зөвхөн тоо (давхардалгүй, D101) */}
        <dd
          className="status-bar__count"
          data-has-alerts={data.activeAlertCount > 0}
          aria-label={mn.common.activeAlertCount(data.activeAlertCount)}
        >
          {data.activeAlertCount}
        </dd>
      </div>
      <div className="status-bar__item">
        <Label full={mn.control.autoModeLabel} short={mn.common.statusBarShort.autoMode} />
        <dd>
          {runtime === null ? (
            data.autoMode ? (
              mn.control.autoModeOn
            ) : (
              mn.control.autoModeOff
            )
          ) : (
            <AutoModeToggle runtime={runtime} enabled={data.autoMode} />
          )}
        </dd>
      </div>
    </dl>
  );
}
