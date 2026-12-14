// Удирдлагын командыг клиент хооронд дамжуулах runtime-ийн бүрхүүл (D110). UI энэ бүрхүүлээр dispatch хийнэ:
// өөрийн симуляцид хэрэгжүүлээд амжилттай бол бусад клиент рүү илгээнэ. Өөр клиентээс ирсэн команд `applyRemote`-оор
// зөвхөн өөрийн симуляцид — дахин илгээхгүй (давталт үүсэхгүй).
import type { AerisCommand, AerisRuntime, CommandResult } from '@/domain/runtime/AerisRuntime';
import { toSharedCommand, type SharedCommand } from '@/domain/realtime/protocol';

export interface SyncedRuntime extends AerisRuntime {
  applyRemote(command: SharedCommand): Promise<CommandResult>;
}

export function createSyncedRuntime(
  inner: AerisRuntime,
  send: (command: SharedCommand) => void,
): SyncedRuntime {
  return {
    start: () => inner.start(),
    stop: () => inner.stop(),
    getSnapshot: () => inner.getSnapshot(),
    subscribe: (listener) => inner.subscribe(listener),
    async dispatch(command: AerisCommand): Promise<CommandResult> {
      const result = await inner.dispatch(command);
      if (result.ok) {
        const shared = toSharedCommand(command);
        if (shared !== null) send(shared);
      }
      return result;
    },
    applyRemote: (command) => inner.dispatch(command),
  };
}
