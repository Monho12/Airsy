// Симуляцийн гулсах самбар (D116): header-ийн «Симуляци» товчоор нээгдэнэ, анхдагчаар хаалттай. Тоглуулах/зогсоох,
// хурд ба сценарийн жагсаалт нэг газар — dashboard-ын доод хэсгийн сценарийн самбар ба header-ийн удирдлагыг орлоно.
// Товч өөрөө «СИМУЛЯЦИ» тэмдгийн үүргийг гүйцэтгэнэ (FR-M6: үргэлж харагдана, ажиллаж буй эсэх цэгээр).
// Esc хаана, focus товч руу буцна. Хаалттай үед агуулга `inert` — Tab-аар хүрэхгүй, дэлгэц уншигч уншихгүй.
import { ChevronDown } from 'lucide-react';
import { useEffect, useId, type ReactNode } from 'react';

import { mn } from '@/domain/i18n/mn';
import { useLiveStore } from '@/store/liveStore';
import { useUiStore } from '@/store/uiStore';

const { common } = mn;

export function SimulationToggle({
  open,
  controlsId,
  onToggle,
}: {
  open: boolean;
  controlsId: string;
  onToggle: () => void;
}) {
  const running = useLiveStore((state) => state.snapshot?.simulation.running ?? false);
  const reducedMotion = useUiStore((state) => state.reducedMotion);
  const descriptionId = useId();
  const stateText = running ? common.simulation.live : common.simulation.paused;
  return (
    <button
      type="button"
      className={`sim-toggle${running ? ' sim-toggle--running' : ''}${running && !reducedMotion ? ' sim-toggle--pulse' : ''}`}
      aria-expanded={open}
      aria-controls={controlsId}
      aria-describedby={descriptionId}
      onClick={onToggle}
    >
      <span className="sim-toggle__dot" aria-hidden="true" />
      {common.simulationButton}
      <span className="visually-hidden"> · {stateText}</span>
      <ChevronDown className="sim-toggle__chevron" size={14} aria-hidden="true" />
      <span id={descriptionId} hidden>
        {common.simulationBadgeDescription}
      </span>
    </button>
  );
}

export function SimulationDrawer({
  id,
  open,
  onClose,
  children,
}: {
  id: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  // Esc — самбар дотор эсвэл товч дээр байхад хаана (бусад dialog-ийн Esc-тэй зөрчилдөхгүйн тулд зөвхөн нээлттэй үед)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // Нээлттэй dialog (сценарийн баталгаажуулалт) өөрөө Esc-ийг барина
      if (document.querySelector('[aria-modal="true"]') !== null) return;
      onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  return (
    <div
      id={id}
      className="sim-drawer"
      data-open={open}
      role="region"
      aria-label={common.simulation.controlsLabel}
      inert={!open}
    >
      <div className="sim-drawer__clip">
        <div className="sim-drawer__body">{children}</div>
      </div>
    </div>
  );
}
