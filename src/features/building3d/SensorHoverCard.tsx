// Мэдрэгчийн hover/сонголтын карт (D122; хөгжүүлэгчийн хүсэлт: «зөөлөн fade-in, зөвхөн гол мэдээлэл, нягт, тод өнгө ба
// хүнд сүүдэргүй»). Бүтэц: төлөвийн цэг + өрөөний нэр (давхар бүдэг) → 5 мөр «нэр · утга» (хэвийн бус утга л
// өнгөтэй, төлөвийн үг зөвхөн дэлгэц уншигчид) → холболтын асуудал байвал нэг бүдэг мөр. Тайлбар, хугацааг энд
// давтахгүй — «Давхар» табд бий (D121). Холболтгүй утга «—», хэзээ ч 0 биш (FR-M5).
import { forwardRef, type ReactNode } from 'react';

import { METRICS, type BuildingConfig } from '@/domain/config/building';
import { metricSpecs } from '@/domain/config/thresholds';
import { floorLabelMn, formatMetricValueMn, mn } from '@/domain/i18n/mn';
import type { AreaId, HealthStatus, LiveSnapshot } from '@/domain/types';
import { selectAreaSummary } from '@/store/selectors';

export interface SensorHoverCardProps {
  areaId: AreaId;
  snapshot: LiveSnapshot;
  config: BuildingConfig;
  /** Сонгосон өрөөнд сценарийн товч гэх мэт нэмэлт (D99) */
  children?: ReactNode;
}

export const SensorHoverCard = forwardRef<HTMLDivElement, SensorHoverCardProps>(
  function SensorHoverCard({ areaId, snapshot, config, children }, ref) {
    const summary = selectAreaSummary(snapshot, areaId, config);
    if (summary === undefined) return null;
    const floor = config.floors[summary.area.floorId];
    const overall: HealthStatus = summary.health.worstValid ?? summary.health.worst;
    const { offline, stale } = summary.connection;
    const issues = [
      offline > 0 ? mn.common.sensorsOffline(offline) : null,
      stale > 0 ? mn.common.sensorsStale(stale) : null,
    ].filter((text): text is string => text !== null);

    return (
      <div className="sensor-card" ref={ref} data-status={overall}>
        <div className="sensor-card__head">
          <span className="sensor-card__dot" aria-hidden="true" />
          <p className="sensor-card__title">
            {summary.area.name}
            <span className="visually-hidden">, {mn.classification.statusLabel[overall]}</span>
          </p>
          {floor !== undefined && (
            <span className="sensor-card__floor">{floorLabelMn(floor.level)}</span>
          )}
        </div>
        <dl className="sensor-card__metrics">
          {METRICS.map((metric) => {
            const reading = summary.readings[metric];
            const status = reading?.status ?? 'offline';
            const missing = reading === undefined || reading.value === null || status === 'offline';
            const text =
              missing || status === 'invalid'
                ? '—'
                : formatMetricValueMn(reading!.value!, reading!.unit, metricSpecs[metric].decimals);
            return (
              <div
                key={metric}
                className="sensor-card__row"
                data-status={missing ? 'offline' : status}
              >
                <dt>{mn.metrics.shortLabel[metric]}</dt>
                <dd>
                  {text}
                  {(missing || status !== 'normal') && (
                    <span className="visually-hidden">
                      {' '}
                      {missing ? mn.common.noData : mn.classification.statusLabel[status]}
                    </span>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
        {issues.length > 0 && <p className="sensor-card__note">{issues.join(' · ')}</p>}
        {children}
      </div>
    );
  },
);
