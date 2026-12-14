// Backend-ээс (`GET /api/buildings/:id/config`, D106, D107) ирсэн барилгын тохиргоог хадгална. Frontend өөрөө барилгын өгөгдөлгүй.
// `main.tsx` апп зурахаас ӨМНӨ тавина. Мэдрэгчийн editor эсвэл өгөгдлийн сангийн өөрчлөлтөөр (D109, D118) дахин тавигдана —
// тэр үед бүх апп-ыг дахин mount хийхгүй (D119: хуудас дахин ачаалагдсан мэт харагдаж, 3D canvas, камер, нээлттэй
// самбарууд алга болдог байсан). Оронд нь `useBuildingConfig` / `useConfigGeneration`-ээр сонсогчид шинэчлэгдэнэ.
import { create } from 'zustand';

import type { BuildingConfig } from '@/domain/config/building';

interface ConfigState {
  config: BuildingConfig | null;
  /** Тохиргоо хэд дэх удаагаа тавигдсан (1-ээс) — тохиргооноос хамаарах самбаруудын React `key` */
  generation: number;
}

const useConfigStore = create<ConfigState>()(() => ({ config: null, generation: 0 }));

/** Серверээс ирсэн тохиргоог тавина (main.tsx ба тестийн setup). Сонсогчдод мэдэгдэнэ. */
export function setBuildingConfig(config: BuildingConfig): void {
  useConfigStore.setState((state) => ({ config, generation: state.generation + 1 }));
}

/** Ачаалагдсан тохиргоо. Ачаалагдаагүй үед дуудах нь програмын алдаа тул throw хийнэ. */
export function getBuildingConfig(): BuildingConfig {
  const current = useConfigStore.getState().config;
  if (current === null) {
    throw new Error(
      'Барилгын тохиргоо серверээс ачаалагдаагүй байна (GET /api/buildings/:id/config)',
    );
  }
  return current;
}

/** Тохиргоо хэд дахь удаагаа тавигдсан (0 = хараахан тавиагүй) */
export function getConfigGeneration(): number {
  return useConfigStore.getState().generation;
}

/** Одоогийн тохиргоо — өөрчлөгдөхөд компонент дахин зурагдана */
export function useBuildingConfig(): BuildingConfig {
  useConfigStore((state) => state.config);
  return getBuildingConfig();
}

/** Тохиргооны үе — `key` болгоход тохиргооноос хамаарах самбар шинэ тохиргоогоор дахин mount болно */
export function useConfigGeneration(): number {
  return useConfigStore((state) => state.generation);
}
