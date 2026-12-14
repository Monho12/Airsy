// Сонгосон давхрын нягт харагдац (D121; FR-M1, FR-M3, FR-M5, CLAUDE.md §8.2). Хөгжүүлэгчийн хүсэлт: «давхрын
// ерөнхий төлөв НЭГ газар, мэдрэгч бүрийн утга тусдаа; "Хэвийн бус" гэх мэт шошгыг давтахгүй; гүйлгэлтгүй».
// Бүтэц: гарчиг + нэг төлөвийн тэмдэг → агаарын урсгал (синтетик м³/ц, D120) → бүс × 5 хэмжигдэхүүний хүснэгт (өнгө
// зөвхөн хэвийн бус нүдэнд, төлөвийн үг зөвхөн дэлгэц уншигчид) → сонгосон бүсийн тайлбар ба өрөөний сценари.
// Тоон босго энд байхгүй — ангилал, тайлбар snapshot-оос, нарийвчлал тохиргооноос (FR-M2).
import { useMemo } from 'react';

import { EmptyState, HealthIndicator, Panel, Skeleton } from '@/components/ui';
import { areaAirflowM3h, floorAirflowM3h, type AreaAirflow } from '@/domain/config/airflow';
import { METRICS } from '@/domain/config/building';
import { metricSpecs } from '@/domain/config/thresholds';
import {
  floorLabelMn,
  formatMetricValueMn,
  formatNumberMn,
  formatTimeMn,
  mn,
} from '@/domain/i18n/mn';
import type { LiveSnapshot, MetricType, SensorReading } from '@/domain/types';
import { getBuildingConfig } from '@/store/buildingConfig';
import { useLiveStore } from '@/store/liveStore';
import {
  selectAreaSummary,
  selectFloorSummary,
  type AreaConnectionSummary,
  type AreaSummary,
} from '@/store/selectors';
import { useUiStore } from '@/store/uiStore';

import { RoomScenarioConfirm } from './RoomScenarioConfirm';
import { RoomScenarios } from './RoomScenarios';
import './FloorDetails.css';

const view = mn.common.floorView;

/** Бүсийн холболтын бичвэр. Нэг ч мэдрэгч холболтгүй/хуучирсан бол «Холбогдсон» гэж хэзээ ч бичихгүй (FR-M1, FR-M5). */
function connectionText({ total, stale, offline }: AreaConnectionSummary): string {
  const { connection, sensorsOffline, sensorsStale } = mn.common;
  if (offline === total) return connection.offline;
  const parts: string[] = [];
  if (offline > 0) parts.push(sensorsOffline(offline));
  if (stale > 0) parts.push(stale === total ? connection.stale : sensorsStale(stale));
  return parts.length > 0 ? parts.join(', ') : connection.online;
}

/** «Хэмжсэн: 09:10:00 · Холбогдсон» — хугацаа нь мэдрэгчийн утгын `timestamp`-аас (симуляцийн цаг) */
function AreaMeasurementMeta({ connection }: { connection: AreaConnectionSummary }) {
  const state = connection.offline > 0 ? 'offline' : connection.stale > 0 ? 'stale' : 'online';
  return (
    <p className="floor-details__area-meta" data-connection={state}>
      {connection.measuredAt !== null && (
        <>
          {mn.common.measuredAt}:{' '}
          <time dateTime={new Date(connection.measuredAt).toISOString()}>
            {formatTimeMn(connection.measuredAt)}
          </time>
          {' · '}
        </>
      )}
      {connectionText(connection)}
    </p>
  );
}

/**
 * Хүснэгтийн нүд: зөвхөн тоо (нэгж баганын гарчигт). Холболтгүй/буруу утга хэзээ ч 0 биш — «—» ба дэлгэц уншигчид
 * шалтгаан (FR-M5). Хэвийн бус төлөвийн үг харагдахгүй, өнгөөр; дэлгэц уншигчид үгээр.
 */
function ReadingCell({
  reading,
  metric,
}: {
  reading: SensorReading | undefined;
  metric: MetricType;
}) {
  const status = reading?.status ?? 'offline';
  const missing = reading === undefined || reading.value === null || status === 'offline';
  const text =
    missing || status === 'invalid'
      ? view.unknown
      : formatNumberMn(reading!.value!, metricSpecs[metric].decimals);
  const spoken = missing ? mn.common.noData : mn.classification.statusLabel[status];
  const stale = reading?.connection === 'stale';
  // Холболтгүй үед сүүлийн зөв утга title-д (FR-M5: «—» нь 0 биш, сүүлийн утга нуугдахгүй)
  const last =
    missing && reading?.lastValidValue != null && reading.lastValidAt != null
      ? `${mn.common.lastValue}: ${formatMetricValueMn(reading.lastValidValue, reading.unit, metricSpecs[metric].decimals)} · ${formatTimeMn(reading.lastValidAt)}`
      : null;
  return (
    <td
      className="floor-details__cell"
      data-status={missing ? 'offline' : status}
      data-stale={stale || undefined}
      title={last ?? reading?.explanation ?? (missing ? mn.common.noData : undefined)}
    >
      {text}
      {(missing || status !== 'normal' || stale) && (
        <span className="visually-hidden">
          {' '}
          {spoken}
          {stale ? `, ${mn.common.stale}` : ''}
        </span>
      )}
    </td>
  );
}

/** Сонгосон өрөөнд ногдох синтетик урсгал (D125) — үргэлж «симуляци» гэж тэмдэглэнэ */
function AreaAirflowLine({ airflow }: { airflow: AreaAirflow }) {
  const m3h = formatNumberMn(airflow.m3h, 0);
  return (
    <p className="floor-details__airflow">
      <span className="floor-details__airflow-label">{view.airflow}</span>{' '}
      <span className="floor-details__airflow-value">
        {airflow.kind === 'supply'
          ? view.areaAirflowSupply(m3h, formatNumberMn(airflow.airChangesPerHour, 1))
          : view.areaAirflowExhaust(m3h)}
      </span>{' '}
      <span className="floor-details__tag">{view.simulated}</span>
    </p>
  );
}

/** Сонгосон бүсийн тайлбар: хэмжилтийн хугацаа, холболт, урсгал, хэвийн бус утгын шалтгаан, өрөөний сценари */
function SelectedArea({ summary, airflow }: { summary: AreaSummary; airflow: AreaAirflow | null }) {
  const notes = METRICS.map((metric) => summary.readings[metric])
    .filter(
      (reading): reading is SensorReading =>
        reading !== undefined && reading.status !== 'offline' && reading.explanation !== null,
    )
    .map((reading) => reading.explanation!);
  return (
    <section className="floor-details__selected" aria-label={summary.area.name}>
      <div className="floor-details__selected-head">
        <h4 className="floor-details__selected-name">{summary.area.name}</h4>
        <AreaMeasurementMeta connection={summary.connection} />
      </div>
      {airflow !== null && <AreaAirflowLine airflow={airflow} />}
      {notes.length > 0 && (
        <ul className="floor-details__notes">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
      <RoomScenarios area={summary.area} />
    </section>
  );
}

/** Бүс × хэмжигдэхүүний хүснэгт. Мөрийн нэрийг дарахад бүс сонгогдож 3D-д тодорно (D93). */
function AreaTable({
  caption,
  rows,
  selectedAreaId,
}: {
  caption: string;
  rows: { id: string; name: string; readings: AreaSummary['readings']; selectable: boolean }[];
  selectedAreaId: string | null;
}) {
  const selectArea = useUiStore((state) => state.selectArea);
  return (
    <table className="floor-details__table">
      <caption className="visually-hidden">{caption}</caption>
      <thead>
        <tr>
          <th scope="col" className="floor-details__area-col">
            {view.areaColumn}
          </th>
          {METRICS.map((metric) => (
            <th key={metric} scope="col">
              <abbr title={mn.metrics.label[metric]}>{mn.metrics.columnLabel[metric]}</abbr>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const selected = row.id === selectedAreaId;
          return (
            <tr key={row.id} data-selected={selected || undefined}>
              <th scope="row" className="floor-details__area-col">
                {row.selectable ? (
                  <button
                    type="button"
                    className="floor-details__area-button"
                    aria-pressed={selected}
                    title={view.selectArea(row.name)}
                    onClick={() => selectArea(selected ? null : row.id)}
                  >
                    {row.name}
                  </button>
                ) : (
                  <span className="floor-details__area-label">{row.name}</span>
                )}
              </th>
              {METRICS.map((metric) => (
                <ReadingCell key={metric} reading={row.readings[metric]} metric={metric} />
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Гадна цаг агаарын станц (§5.3, D100) — давхар сонгоогүй үед гадна нөхцөл (удирдлагын шийдвэрт нөлөөлдөг) */
function OutdoorStation({ snapshot }: { snapshot: LiveSnapshot }) {
  const config = getBuildingConfig();
  const readings: AreaSummary['readings'] = {};
  for (const id of config.building.outdoorSensorIds) {
    const sensor = config.sensors[id];
    if (sensor !== undefined) readings[sensor.metric] = snapshot.readings[id];
  }
  return (
    <AreaTable
      caption={mn.common.outdoorStation}
      rows={[{ id: 'outdoor', name: mn.common.outdoorStation, readings, selectable: false }]}
      selectedAreaId={null}
    />
  );
}

export function FloorDetails() {
  const snapshot = useLiveStore((state) => state.snapshot);
  const selectedFloorId = useUiStore((state) => state.selectedFloorId);
  const selectedAreaId = useUiStore((state) => state.selectedAreaId);

  const data = useMemo(() => {
    if (snapshot === null || selectedFloorId === null) return null;
    const summary = selectFloorSummary(snapshot, selectedFloorId);
    if (summary === undefined) return null;
    const areas = summary.floor.areaIds
      .map((areaId) => selectAreaSummary(snapshot, areaId))
      .filter((area): area is AreaSummary => area !== undefined);
    const airflow = floorAirflowM3h(
      getBuildingConfig(),
      snapshot.devices,
      selectedFloorId,
      snapshot.simTime,
    );
    return { summary, areas, airflow };
  }, [snapshot, selectedFloorId]);

  const title = mn.common.regions.floorDetails;
  if (snapshot === null) {
    return (
      <Panel title={title} busy>
        <Skeleton />
      </Panel>
    );
  }
  if (data === null) {
    return (
      <Panel title={title}>
        <div className="floor-details">
          <EmptyState message={mn.common.noFloorSelected} />
          <OutdoorStation snapshot={snapshot} />
        </div>
      </Panel>
    );
  }

  const { summary, areas, airflow } = data;
  const floorName = `${floorLabelMn(summary.floor.level)} · ${summary.floor.name}`;
  const selected = areas.find(({ area }) => area.id === selectedAreaId);
  const flow = (value: number | null) => (value === null ? view.unknown : formatNumberMn(value, 0));
  return (
    // Дохионы тоо «Дохио» таб ба давхрын товчны нэрэнд — энд давхардуулахгүй (D117)
    <Panel title={title}>
      <div className="floor-details">
        <div className="floor-details__heading">
          <h3 className="floor-details__floor">{floorName}</h3>
          {/* Давхрын ерөнхий төлөв зөвхөн энд (D121) */}
          <HealthIndicator {...summary.health} />
        </div>
        <p className="floor-details__airflow">
          <span className="floor-details__airflow-label">{view.airflow}</span>{' '}
          <span className="floor-details__airflow-value">
            {view.airflowValue(flow(airflow.supply), flow(airflow.exhaust))}
          </span>{' '}
          <span className="floor-details__tag">{view.simulated}</span>
        </p>
        <AreaTable
          caption={view.tableCaption(floorName)}
          rows={areas.map(({ area, readings }) => ({
            id: area.id,
            name: area.name,
            readings,
            selectable: true,
          }))}
          selectedAreaId={selectedAreaId}
        />
        {selected !== undefined && (
          <SelectedArea
            key={selected.area.id}
            summary={selected}
            airflow={areaAirflowM3h(
              getBuildingConfig(),
              snapshot.devices,
              selected.area.id,
              snapshot.simTime,
            )}
          />
        )}
      </div>
      <RoomScenarioConfirm />
    </Panel>
  );
}
