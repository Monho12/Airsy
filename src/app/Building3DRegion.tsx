// 3D барилгын хэсэг (CLAUDE.md §8.6, §8.7, D57). Аль харагдацыг зурахыг `app/` сонгоно: WebGL байвал lazy 3D,
// байхгүй эсвэл 3D алдаа гарвал тайлбар + `features/floor-list`-ийн 2D давхрын жагсаалт (layout-д үргэлж байдаг).
// `FloorList` өөрчлөгдөхгүй (Phase 3-ын шийдвэр). Утсан дээр (`deferred`) 3D-ийг анхдагчаар ачаалахгүй — «3D харагдац
// ачаалах» товч дарвал л ачаална (§8.2, D52, Phase 7b).
import { RotateCcw } from 'lucide-react';
import { useCallback, useState } from 'react';

import { Panel } from '@/components/ui';
import { mn } from '@/domain/i18n/mn';
import { Building3D, detectWebGL, type Building3DFallbackReason } from '@/features/building3d';
import { useUiStore } from '@/store/uiStore';

type View =
  | { mode: 'idle' }
  | { mode: '3d'; attempt: number }
  | { mode: 'fallback'; reason: Building3DFallbackReason; attempt: number };

const initialView = (deferred: boolean): View =>
  detectWebGL()
    ? deferred
      ? { mode: 'idle' }
      : { mode: '3d', attempt: 0 }
    : { mode: 'fallback', reason: 'webgl-unavailable', attempt: 0 };

export function Building3DRegion({ deferred = false }: { deferred?: boolean }) {
  const [view, setView] = useState<View>(() => initialView(deferred));
  const requestCameraReset = useUiStore((state) => state.requestCameraReset);
  const title = mn.common.regions.building3d;

  const handleFallback = useCallback((reason: Building3DFallbackReason) => {
    setView((current) => ({
      mode: 'fallback',
      reason,
      attempt: current.mode === 'idle' ? 0 : current.attempt,
    }));
  }, []);

  // «Дахин оролдох» (§8.7): шинэ `key`-ээр 3D-ийг дахин mount хийнэ
  const retry = () =>
    setView((current) => ({
      mode: '3d',
      attempt: current.mode === 'idle' ? 0 : current.attempt + 1,
    }));

  if (view.mode === 'idle') {
    return (
      <Panel title={title}>
        <div className="building3d-fallback">
          <p className="building3d-fallback__message">{mn.common.building3d.deferredNote}</p>
          <button type="button" className="shell-button" onClick={retry}>
            {mn.common.building3d.load}
          </button>
        </div>
      </Panel>
    );
  }

  if (view.mode === '3d') {
    return (
      <Panel
        title={title}
        className="building3d-region"
        // «Харагдацыг сэргээх» (FR-B3, §8.2, §10.3) — зөвхөн 3D горимд; орлуулах харагдацад байхгүй (§8.7)
        meta={
          // D117: гарчиг нүдэнд нуугдаж (3D өөрөө тодорхой), товч canvas-ийн буланд жижиг дүрсээр
          <button
            type="button"
            className="building3d-reset"
            aria-label={mn.common.building3d.resetView}
            title={mn.common.building3d.resetView}
            onClick={requestCameraReset}
          >
            <RotateCcw size={16} aria-hidden="true" focusable="false" />
          </button>
        }
      >
        <Building3D key={view.attempt} onFallback={handleFallback} />
      </Panel>
    );
  }

  return (
    <Panel title={title}>
      <div className="building3d-fallback" role="status">
        <p className="building3d-fallback__message">{mn.common.building3d.fallback[view.reason]}</p>
        {/* WebGL огт байхгүй бол дахин оролдох нь утгагүй — товч зөвхөн ажиллах үеийн алдаанд (§8.7) */}
        {view.reason !== 'webgl-unavailable' && (
          <button type="button" className="shell-button" onClick={retry}>
            {mn.common.building3d.retry}
          </button>
        )}
      </div>
    </Panel>
  );
}
