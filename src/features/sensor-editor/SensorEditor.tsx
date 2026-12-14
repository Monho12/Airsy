// Мэдрэгчийн editor (D109; хөгжүүлэгчийн хүсэлт: «сенсоруудыг editor хүссэн газраа дарж тавьдаг болгох — add, edit,
// delete; database дээрээс түүний байрлалын хэмжээг авна»). Сонгосон өрөөний 5 хэмжигдэхүүн (§5.3) тус бүрд: байгаа
// мэдрэгчийг зөөх/устгах, байхгүйг нэмэх. Байрлуулах горимд 3D дээр өрөөний шалан дээр дарна (building3d →
// sensorEditorStore.placeAt). Өөрчлөлт серверт хадгалагдсаны дараа тохиргоо дахин ачаалагдана (reloadBuilding).
// Баруун самбарын «Мэдрэгч» табд л харагдана (D121) — ердийн хяналтын дэлгэцэд засварлах удирдлага харагдахгүй (§8.7).
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { Button, Dialog, Panel } from '@/components/ui';
import { METRICS } from '@/domain/config/building';
import { formatNumberMn, mn } from '@/domain/i18n/mn';
import type { MetricType } from '@/domain/types';
import { getBuildingConfig } from '@/store/buildingConfig';
import { reloadBuilding } from '@/store/buildingReload';
import { useSensorEditorStore, type PlacedPoint } from '@/store/sensorEditorStore';
import { MAX_FRAMES_PER_BATCH, useTelemetryStore } from '@/store/telemetry';
import { EDITOR_TOKEN_STORAGE_KEY, readEditorToken, writeEditorToken } from '@/store/editorToken';
import { useUiStore } from '@/store/uiStore';

import { createSensor, deleteSensor, fetchSensors, moveSensor, SensorApiError } from './api';

import './SensorEditor.css';

const t = mn.sensorEditor;

/** Түлхүүрийг зөвхөн энэ tab-ийн session-д (store/editorToken.ts) */
export const TOKEN_STORAGE_KEY = EDITOR_TOKEN_STORAGE_KEY;
const readToken = readEditorToken;
const writeToken = writeEditorToken;

const kb = (bytes: number) => formatNumberMn(bytes / 1024, 1);

/** Мэдрэгчийн өгөгдлийн дарааллын төлөв (D112): хэдэн snapshot цугласан, хэдэн багц хадгалсан, хэр шахагдсан */
export function TelemetryLine() {
  const state = useTelemetryStore();
  if (state.status === 'off') return <p className="sensor-editor__hint">{t.telemetry.off}</p>;
  if (state.status === 'error') {
    return (
      <p className="sensor-editor__telemetry sensor-editor__telemetry--error">
        {t.telemetry.error(state.pending)}
      </p>
    );
  }
  const parts = [t.telemetry.recording(state.frames, MAX_FRAMES_PER_BATCH)];
  if (state.saved > 0) parts.push(t.telemetry.saved(state.saved));
  if (state.lastBytes !== null && state.lastRawBytes !== null) {
    parts.push(t.telemetry.size(kb(state.lastBytes), kb(state.lastRawBytes)));
  }
  return <p className="sensor-editor__telemetry">{parts.join(' · ')}</p>;
}

/** HTTP статусыг хэрэглэгчийн мессеж болгоно */
export function errorMessage(error: unknown): string {
  if (!(error instanceof SensorApiError)) return t.errors.network;
  switch (error.status) {
    case 401:
      return t.errors.unauthorized;
    case 403:
      return t.errors.disabled;
    case 404:
      return t.errors.notFound;
    case 409:
      return t.errors.exists;
    case 422:
      return t.errors.outside;
    default:
      return t.errors.generic;
  }
}

const sensorLabel = (metric: MetricType) => mn.metrics.shortLabel[metric];

/** Дарсан цэгийг серверт илгээнэ (нэмэх эсвэл зөөх) */
async function submitPlacement(token: string, placed: PlacedPoint): Promise<void> {
  const { placement, position } = placed;
  if (placement.kind === 'add') {
    await createSensor(token, { areaCode: placement.areaId, metric: placement.metric, position });
  } else {
    await moveSensor(token, placement.dbId, position);
  }
}

/** Тоон id-г серверээс (засах/устгахад). Store-д хадгална — тохиргоо дахин ачаалагдаж самбар дахин mount болсон ч үлдэнэ. */
export async function loadSensorIds(): Promise<void> {
  const store = useSensorEditorStore.getState();
  try {
    const list = await fetchSensors();
    store.setDbIds(Object.fromEntries(list.map((record) => [record.code, record.id])));
  } catch (error) {
    store.setNotice({ tone: 'error', text: errorMessage(error) });
  }
}

/** Серверийн үйлдлийг ажиллуулж, амжилттай бол тохиргоог дахин ачаална. Төлөв бүгд store-д (компонентын state биш). */
export async function runEditorAction(action: () => Promise<void>): Promise<void> {
  const store = useSensorEditorStore.getState();
  store.setBusy(true);
  store.setNotice({ tone: 'success', text: t.saving });
  try {
    await action();
    await reloadBuilding();
    await loadSensorIds();
    useSensorEditorStore.getState().setNotice({ tone: 'success', text: t.saved });
  } catch (error) {
    useSensorEditorStore.getState().setNotice({ tone: 'error', text: errorMessage(error) });
  } finally {
    useSensorEditorStore.getState().setBusy(false);
  }
}

export function SensorEditor() {
  const placement = useSensorEditorStore((state) => state.placement);
  const busy = useSensorEditorStore((state) => state.busy);
  const notice = useSensorEditorStore((state) => state.notice);
  const dbIds = useSensorEditorStore((state) => state.dbIds);
  const startPlacement = useSensorEditorStore((state) => state.startPlacement);
  const cancelPlacement = useSensorEditorStore((state) => state.cancelPlacement);
  const selectedAreaId = useUiStore((state) => state.selectedAreaId);

  const [token, setToken] = useState(readToken);
  const [pendingDelete, setPendingDelete] = useState<{ dbId: number; metric: MetricType } | null>(
    null,
  );
  const tokenRef = useRef(token);
  const tokenId = useId();

  // Самбар харагдах бүрд серверээс тоон id (засах/устгахад)
  useEffect(() => {
    void loadSensorIds();
  }, []);

  // 3D-д дарсан цэгийг (store-ийн өөрчлөлт — гадаад систем) серверт илгээнэ
  useEffect(
    () =>
      useSensorEditorStore.subscribe((state) => {
        if (state.placed === null) return;
        const placed = state.placed;
        state.clearPlaced();
        void runEditorAction(() => submitPlacement(tokenRef.current, placed));
      }),
    [],
  );

  // Байрлуулах горим нэг өрөөнд л хамаарна: өөр өрөө сонгох эсвэл сонголтыг цуцлахад горим дуусна. Өмнө нь
  // «өрөөн дээр дарна уу» гэсэн мөр хуучин өрөөнийх хэвээр үлдэж, шинэ өрөөнд дарахад юу ч болдоггүй байв (D123).
  useEffect(() => {
    const current = useSensorEditorStore.getState().placement;
    if (current !== null && current.areaId !== selectedAreaId) {
      useSensorEditorStore.getState().cancelPlacement();
    }
  }, [selectedAreaId]);

  const area = useMemo(() => {
    if (selectedAreaId === null) return undefined;
    return getBuildingConfig().areas[selectedAreaId];
  }, [selectedAreaId]);

  const config = getBuildingConfig();
  // D121: нэг жагсаалт, мөр бүрт 1–2 тодорхой товч; танилцуулга, координат, давхардсан тайлбаргүй
  return (
    <Panel title={area === undefined ? mn.common.regions.sensorEditor : area.name}>
      <div className="sensor-editor">
        {area === undefined ? (
          <p className="sensor-editor__hint">{t.selectRoom}</p>
        ) : (
          <ul className="sensor-editor__list">
            {METRICS.map((metric) => {
              const code = `${area.id}-${metric}`;
              const sensor = config.sensors[code];
              const dbId = dbIds[code];
              const label = sensorLabel(metric);
              const where =
                sensor === undefined
                  ? t.missing
                  : sensor.position === undefined
                    ? t.atMarker
                    : t.placed;
              const placingThis =
                placement !== null &&
                placement.areaId === area.id &&
                (placement.kind === 'add'
                  ? placement.metric === metric
                  : placement.sensorId === code);
              return (
                <li
                  key={metric}
                  className={
                    placingThis
                      ? 'sensor-editor__item sensor-editor__item--placing'
                      : 'sensor-editor__item'
                  }
                  data-missing={sensor === undefined}
                >
                  <span className="sensor-editor__metric">{label}</span>
                  <span className="sensor-editor__where">{where}</span>
                  <span className="sensor-editor__actions">
                    {sensor === undefined ? (
                      <Button
                        disabled={busy}
                        onClick={() => startPlacement({ kind: 'add', areaId: area.id, metric })}
                      >
                        {t.add}
                      </Button>
                    ) : (
                      <>
                        <Button
                          disabled={busy || dbId === undefined}
                          onClick={() =>
                            dbId !== undefined &&
                            startPlacement({
                              kind: 'move',
                              areaId: area.id,
                              sensorId: code,
                              dbId,
                            })
                          }
                        >
                          {t.move}
                        </Button>
                        <Button
                          className="sensor-editor__remove"
                          disabled={busy || dbId === undefined}
                          onClick={() => dbId !== undefined && setPendingDelete({ dbId, metric })}
                        >
                          {t.remove}
                        </Button>
                      </>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        {placement !== null && (
          <p className="sensor-editor__placing" role="status">
            {t.placingHint(
              sensorLabel(
                placement.kind === 'add'
                  ? placement.metric
                  : (config.sensors[placement.sensorId]?.metric ?? 'co2'),
              ),
            )}{' '}
            <Button onClick={cancelPlacement}>{t.cancel}</Button>
          </p>
        )}

        {notice !== null && (
          <p
            className={`sensor-editor__notice sensor-editor__notice--${notice.tone}`}
            role={notice.tone === 'error' ? 'alert' : 'status'}
          >
            {notice.text}
          </p>
        )}

        <div className="sensor-editor__footer">
          <label className="sensor-editor__token" htmlFor={tokenId} title={t.tokenHint}>
            {t.tokenLabel}
            <input
              id={tokenId}
              type="password"
              autoComplete="off"
              value={token}
              onChange={(event) => {
                setToken(event.target.value);
                tokenRef.current = event.target.value;
                writeToken(event.target.value);
              }}
            />
          </label>
          <TelemetryLine />
        </div>
      </div>

      <Dialog
        open={pendingDelete !== null}
        title={t.remove}
        tone="danger"
        onClose={() => setPendingDelete(null)}
        actions={
          <>
            <Button onClick={() => setPendingDelete(null)}>{t.cancel}</Button>
            <Button
              className="sensor-editor__remove"
              onClick={() => {
                const target = pendingDelete;
                setPendingDelete(null);
                if (target !== null) {
                  void runEditorAction(() => deleteSensor(tokenRef.current, target.dbId));
                }
              }}
            >
              {t.remove}
            </Button>
          </>
        }
      >
        {pendingDelete !== null && t.confirmRemove(sensorLabel(pendingDelete.metric))}
      </Dialog>
    </Panel>
  );
}
