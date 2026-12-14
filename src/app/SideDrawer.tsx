// Ирмэгийн гулсах самбар (D121): 3D барилга гол харагдац, дэлгэрэнгүй мэдээлэл ба удирдлага зөвхөн хэрэглэгч ирмэгээс
// гулсуулах (эсвэл ирмэгийн товчийг дарах) үед гарна. Хаагдсан самбар `inert` — гар ба дэлгэц уншигчид харагдахгүй.
// Хаах: эсрэг чиглэлд гулсуулах, «Хаах» товч, самбар дотор focus байхад Esc.
import { X } from 'lucide-react';
import {
  useEffect,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';

import { mn } from '@/domain/i18n/mn';

import { swipeIntent, type DrawerSide } from './swipe';

interface SwipeHandlers {
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
}

/** Нэг гулсуулалтад нэг л удаа `onIntent`-ийг дуудна (хүлээсэн чиглэлтэй таарвал) */
function useSwipe(
  side: DrawerSide,
  want: 'open' | 'close',
  onIntent: () => void,
  capture: 'immediate' | 'onMove',
): SwipeHandlers {
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const reset = () => {
    start.current = null;
  };
  return {
    onPointerDown: (event) => {
      if (event.button !== 0) return;
      start.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
      if (capture === 'immediate') event.currentTarget.setPointerCapture?.(event.pointerId);
    },
    onPointerMove: (event) => {
      const origin = start.current;
      if (origin === null || origin.id !== event.pointerId) return;
      const dx = event.clientX - origin.x;
      const dy = event.clientY - origin.y;
      // Самбарын дотор: хэвтээ хөдөлгөөн эхэлмэгц барина (заагч самбараас гарсан ч дуусгана)
      if (capture === 'onMove' && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
        event.currentTarget.setPointerCapture?.(event.pointerId);
      }
      if (swipeIntent(dx, dy, side) === want) {
        reset();
        onIntent();
      }
    },
    onPointerUp: reset,
    onPointerCancel: reset,
  };
}

interface SideDrawerProps {
  side: DrawerSide;
  id: string;
  /** Самбарын нэр (дэлгэц уншигч, гарчиг, ирмэгийн товчны нэр) */
  label: string;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  /** Ирмэгийн товчны дүрс */
  icon: ReactNode;
  /** Ирмэгийн товчны тэмдэг (жишээ нь асуудалтай давхар байгаа) — хаалттай үед ч 3D-ээс гадна харагдана */
  badge?: ReactNode;
  children: ReactNode;
}

export function SideDrawer({
  side,
  id,
  label,
  open,
  onOpen,
  onClose,
  icon,
  badge,
  children,
}: SideDrawerProps) {
  const handleRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const edgeSwipe = useSwipe(side, 'open', onOpen, 'immediate');
  const panelSwipe = useSwipe(side, 'close', onClose, 'onMove');

  const closeAndReturnFocus = () => {
    onClose();
    handleRef.current?.focus();
  };

  useEscapeInside(panelRef, open, closeAndReturnFocus);

  return (
    <div className={`side-drawer side-drawer--${side}`} data-open={open}>
      {/* Ирмэгийн нарийн зурвас: эндээс гулсуулахад нээгдэнэ (canvas-ийн эргүүлэлттэй мөргөлдөхгүй) */}
      {!open && <div className="side-drawer__edge" aria-hidden="true" {...edgeSwipe} />}
      <button
        ref={handleRef}
        type="button"
        className="side-drawer__handle"
        aria-expanded={open}
        aria-controls={id}
        aria-label={label}
        title={label}
        onClick={() => (open ? onClose() : onOpen())}
        {...edgeSwipe}
      >
        {icon}
        {badge}
      </button>
      <aside
        ref={panelRef}
        id={id}
        className="side-drawer__panel"
        aria-label={label}
        inert={!open}
        {...panelSwipe}
      >
        <div className="side-drawer__head">
          <h2 className="side-drawer__title">{label}</h2>
          <button
            type="button"
            className="side-drawer__close"
            aria-label={mn.common.drawer.close(label)}
            title={mn.common.drawer.close(label)}
            onClick={closeAndReturnFocus}
          >
            <X size={16} aria-hidden="true" focusable="false" />
          </button>
        </div>
        <div className="side-drawer__body">{children}</div>
      </aside>
    </div>
  );
}

/** Самбар дотор focus байхад Esc хаана (нээлттэй dialog байвал dialog өөрөө хаагдана) */
function useEscapeInside(ref: RefObject<HTMLElement | null>, open: boolean, onClose: () => void) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (document.querySelector('[aria-modal="true"]') !== null) return;
      if (!ref.current?.contains(document.activeElement)) return;
      onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, ref]);
}
