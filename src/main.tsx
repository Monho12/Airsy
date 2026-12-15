// Апп-ын эхлэх цэг. `LocalSimulationRuntime`-ийг үүсгэх цорын ганц газар (§9.3); React-аас гадна нэг удаа үүсгэх тул
// StrictMode-ийн давхар mount хоёр давталт үүсгэхгүй (§11.5). Store adapter-аар холбоод автоматаар эхэлнэ (D73).
// Барилгын өгөгдөл frontend-д БАЙХГҮЙ (D106): эхлээд backend-ийн `GET /api/buildings/:id/config`-оос (D1, D107) ачаална, дараа нь л
// симуляци ба UI эхэлнэ. Сервер ажиллахгүй бол «Дахин оролдох» дэлгэц.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '@/app/App';
import { StartupScreen } from '@/app/StartupScreen';
import type { BuildingConfig } from '@/domain/config/building';
import { LocalSimulationRuntime } from '@/domain/runtime/LocalSimulationRuntime';
import {
  fetchBuildingConfig,
  hasBuildingConfigChanged,
  loadedConfigVersion,
} from '@/features/server-status';
import { connectRuntime } from '@/store/adapter';
import { API_URL, BUILDING_ID } from '@/store/apiEndpoint';
import { setBuildingConfig } from '@/store/buildingConfig';
import { registerBuildingReloader, reloadBuilding } from '@/store/buildingReload';
import { startConfigWatch } from '@/store/configWatcher';
import { RealtimeClient, realtimeUrl } from '@/store/realtime';
import { registerRuntime } from '@/store/runtime';
import { useLiveStore } from '@/store/liveStore';
import { createSyncedRuntime, type SyncedRuntime } from '@/store/syncedRuntime';
import { TelemetryRecorder } from '@/store/telemetry';
import { carryOverTransport } from '@/store/transportCarryOver';
import { useUiStore } from '@/store/uiStore';

import '@/styles/globals.css';

const container = document.getElementById('root');
if (!container) throw new Error('#root элемент олдсонгүй');
const root = createRoot(container);

let runtime: LocalSimulationRuntime | null = null;
let synced: SyncedRuntime | null = null;
let disconnect: (() => void) | null = null;
let recorder: TelemetryRecorder | null = null;

// Мэдрэгчийн өгөгдлийн дараалал (D112): snapshot бүрийг бичигч рүү; 100 болмогц нэг шахсан record серверт
useLiveStore.subscribe((state) => {
  if (state.snapshot !== null) recorder?.push(state.snapshot);
});

/**
 * Шууд холболт (D110): өөр клиент тохиргоог өөрчилбөл дахин ачаална, удирдлагын командыг өөрийн симуляцид
 * хэрэгжүүлнэ. Тохиргоо дахин ачаалагдахад ч нэг л холболт (runtime-ээс тусдаа).
 */
const realtime = new RealtimeClient({
  url: realtimeUrl(API_URL, BUILDING_ID, window.location.origin),
  onConfigChanged: () => reloadBuilding().catch(() => undefined),
  onControl: (command) => void synced?.applyRemote(command),
});

/**
 * Тохиргоогоор симуляцийг (дахин) эхлүүлж App-ыг зурна. Дахин ачаалахад (мэдрэгчийн editor, D109) хуучин runtime-ийг
 * зогсооно. App-ыг бүхэлд нь дахин mount ХИЙХГҮЙ (D119): 3D canvas, камер, нээлттэй самбар хэвээр — зөвхөн
 * тохиргооноос хамаарах хэсгүүд `useConfigGeneration`-ээр шинэчлэгдэнэ. Симуляцийн түүх шинээр эхэлнэ; тоглуулах
 * төлөв ба хурд хадгалагдана (D123).
 */
function startBuilding(config: BuildingConfig): void {
  // Ачаалсан хувилбарыг шууд холболтод мэдэгдэнэ — дахин холбогдоход ижил хувилбарыг дахин ачаалахгүй (D123)
  const version = loadedConfigVersion();
  if (version !== null) realtime.noteConfigVersion(version);
  // Тоглуулах/түр зогсоох ба хурд нь хэрэглэгчийн сонголт — шинэ runtime-д шилжинэ (D123)
  const transport = runtime === null ? null : runtime.getSnapshot().simulation;
  runtime?.stop();
  disconnect?.();
  // Тохиргоог store-д тавьсны ДАРАА л runtime ба UI (тэд `getBuildingConfig()`-оор уншина)
  setBuildingConfig(config);
  // Устсан давхар/бүсийг заасан сонголтыг цэвэрлэнэ (D118) — шинэ 3D тэр давхаргүйгээр зурагдана
  useUiStore.getState().forgetMissing({
    floor: (id) => config.floors[id] !== undefined,
    area: (id) => config.areas[id] !== undefined,
  });
  // Мэдрэгч нэмэгдсэн/устсан бол дараалал өөр — бичигчийг шинэ тохиргоогоор
  recorder?.stop();
  recorder = new TelemetryRecorder({ config });
  runtime = new LocalSimulationRuntime({ config });
  // UI бүрхүүлээр dispatch хийнэ — амжилттай удирдлагын команд бусад клиент рүү (D110)
  synced = createSyncedRuntime(runtime, (command) => realtime.sendControl(command));
  registerRuntime(synced);
  disconnect = connectRuntime(runtime);
  runtime.start();
  void carryOverTransport(transport, runtime);

  // Анх удаа л шинээр зурна; дараагийн удаа ижил мод — React юуг ч дахин mount хийхгүй
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

registerBuildingReloader(async () => {
  startBuilding(await fetchBuildingConfig());
});

async function boot(): Promise<void> {
  root.render(<StartupScreen state="loading" />);
  let config;
  try {
    config = await fetchBuildingConfig();
  } catch {
    root.render(<StartupScreen state="error" onRetry={() => void boot()} />);
    return;
  }
  startBuilding(config);
  realtime.start();
  // Өгөгдлийн санд шууд хийсэн өөрчлөлт (D118): 15 секунд тутам ETag-аар шалгаж, өөрчлөгдвөл дахин ачаална
  startConfigWatch({ check: () => hasBuildingConfigChanged(), onChanged: () => reloadBuilding() });
}

void boot();
