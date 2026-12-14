// Мэдрэгчийн editor-ын UI төлөв (D109). 2D самбар (features/sensor-editor) ба 3D (features/building3d) хоёулаа
// уншина: самбар «байрлуулах» горимыг эхлүүлж, 3D-д өрөөн дээр дарахад байрлал энд бичигдэнэ, самбар түүнийг серверт
// илгээнэ. Симуляцид нөлөөлөхгүй — зөвхөн UI.
import { create } from 'zustand';

import type { AreaId, MetricType, SensorId, Vec3 } from '@/domain/types';

/** Байрлуулах горим: шинэ мэдрэгч нэмэх эсвэл байгааг зөөх. Зөвхөн `areaId` бүсийн дотор дарж болно. */
export type SensorPlacement =
  | { kind: 'add'; areaId: AreaId; metric: MetricType }
  | { kind: 'move'; areaId: AreaId; sensorId: SensorId; dbId: number };

/** 3D-д дарсан цэг — давхрын локал координат (метр, §5.1.1) */
export interface PlacedPoint {
  placement: SensorPlacement;
  position: Vec3;
}

/** Сүүлийн үйлдлийн үр дүн — тохиргоо дахин ачаалагдаж самбар дахин mount болсон ч харагдана */
export interface EditorNotice {
  tone: 'success' | 'error';
  text: string;
}

export interface SensorEditorState {
  open: boolean;
  placement: SensorPlacement | null;
  placed: PlacedPoint | null;
  /** Илгээж буй үед true — давхар дарахыг хориглоно */
  busy: boolean;
  notice: EditorNotice | null;
  /** Мэдрэгчийн ID → өгөгдлийн сангийн тоон id (засах/устгахад; серверээс) */
  dbIds: Record<SensorId, number>;
}

export interface SensorEditorActions {
  setOpen: (open: boolean) => void;
  startPlacement: (placement: SensorPlacement) => void;
  cancelPlacement: () => void;
  /** 3D дуудна: идэвхтэй горимын бүсэд л хүлээн авна (өөр бүсэд дарвал false) */
  placeAt: (areaId: AreaId, position: Vec3) => boolean;
  /** Самбар илгээсний дараа цэвэрлэнэ */
  clearPlaced: () => void;
  setBusy: (busy: boolean) => void;
  setNotice: (notice: EditorNotice | null) => void;
  setDbIds: (dbIds: Record<SensorId, number>) => void;
}

export const initialSensorEditorState: SensorEditorState = {
  open: false,
  placement: null,
  placed: null,
  busy: false,
  notice: null,
  dbIds: {},
};

export const useSensorEditorStore = create<SensorEditorState & SensorEditorActions>()(
  (set, get) => ({
    ...initialSensorEditorState,
    // Хаахад горим ба дарсан цэг хамт цуцлагдана
    setOpen: (open) => set(open ? { open } : { open, placement: null, placed: null }),
    startPlacement: (placement) => set({ placement, placed: null, notice: null }),
    cancelPlacement: () => set({ placement: null, placed: null }),
    placeAt: (areaId, position) => {
      const { placement } = get();
      if (placement === null || placement.areaId !== areaId) return false;
      set({ placement: null, placed: { placement, position } });
      return true;
    },
    clearPlaced: () => set({ placed: null }),
    setBusy: (busy) => set({ busy }),
    setNotice: (notice) => set({ notice }),
    setDbIds: (dbIds) => set({ dbIds }),
  }),
);
