// Шууд холболтын (WebSocket, D110) тэмдэг — header-т. Холболтгүй үед симуляци хэвээр ажилладаг тул анхааруулга биш,
// зөвхөн мэдээлэл (саарал). Эхлээгүй (`off`, жишээ нь тест) үед юу ч зурахгүй.
import { mn } from '@/domain/i18n/mn';
import { useRealtimeStore } from '@/store/realtime';

import './RealtimeStatus.css';

const t = mn.common.realtime;

export function RealtimeStatus() {
  const status = useRealtimeStore((state) => state.status);
  const clients = useRealtimeStore((state) => state.clients);
  if (status === 'off') return null;
  const text =
    status === 'online' ? t.online(clients) : status === 'connecting' ? t.connecting : t.offline;
  return (
    <p className={`realtime-status realtime-status--${status}`} title={t.title}>
      <span className="realtime-status__dot" aria-hidden="true" />
      <span className="visually-hidden">{t.label}: </span>
      {text}
    </p>
  );
}
