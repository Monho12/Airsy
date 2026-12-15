// Нэг төхөөрөмжийн мөр: төлөв, горим, гар удирдлага, «Яагаад?» (CLAUDE.md §6.7, §6.8, §8.7, §8.8, D78).
// UI өнгөлгөө: dropdown-ийн оронд түвшний хэмжүүр (SegmentedControl `level`) — одоогийн түвшин нэг харцаар
// харагдаж, өөр түвшинг нэг товшилтоор сонгоно. Хэмжүүрийн өнгө горимыг илэрхийлнэ: автомат — accent,
// гараар — нил ягаан, яаралтай түгжээ — critical; горимын чип нь дүрс + бичвэртэй (зөвхөн өнгөөр биш, §8.3).
import { Blinds, Bot, ChevronDown, Fan, Hand, Power, RotateCcw, Siren, Wind } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';

import { Button, SegmentedControl, type SegmentOption, type SegmentTone } from '@/components/ui';
import { damperPositionOrder, fanLevelOrder } from '@/domain/config/control';
import { formatTimeMn, mn } from '@/domain/i18n/mn';
import type { AerisCommand, AerisRuntime } from '@/domain/runtime/AerisRuntime';
import type { ControlDecision, ControlMode, DeviceState, VentilationDevice } from '@/domain/types';

import { DecisionInspector } from './DecisionInspector';

const text = mn.devices;

/** Төрөлд тохирох бүх төлөв (сэнс — 5 түвшин, хаалт — 4 байрлал) */
function statesFor(kind: VentilationDevice['kind']): DeviceState[] {
  return kind === 'outdoor_air_damper'
    ? damperPositionOrder.map((position) => ({ kind, position }))
    : fanLevelOrder.map((level) => ({ kind, level }));
}

const stateKey = (state: DeviceState) =>
  state.kind === 'outdoor_air_damper' ? state.position : state.level;

const KIND_ICONS: Record<VentilationDevice['kind'], ReactNode> = {
  supply_fan: <Wind size={16} aria-hidden="true" focusable="false" />,
  exhaust_fan: <Fan size={16} aria-hidden="true" focusable="false" />,
  outdoor_air_damper: <Blinds size={16} aria-hidden="true" focusable="false" />,
};

const MODE_ICONS: Record<ControlMode, ReactNode> = {
  auto: <Bot size={13} aria-hidden="true" focusable="false" />,
  manual: <Hand size={13} aria-hidden="true" focusable="false" />,
  emergency: <Siren size={13} aria-hidden="true" focusable="false" />,
};

const MODE_TONES: Record<ControlMode, SegmentTone> = {
  auto: 'accent',
  manual: 'manual',
  emergency: 'critical',
};

/** Хэмжүүрийн сонголтууд: эхнийх нь «тэг» (унтраах/хаах) — дүрстэй тусдаа товч */
function levelOptions(states: DeviceState[]): SegmentOption<string>[] {
  return states.map((state, index) => {
    const key = stateKey(state);
    return {
      value: key,
      label: text.stateLabel(state),
      short: text.levelShort[key],
      icon: index === 0 ? <Power size={15} aria-hidden="true" focusable="false" /> : undefined,
    };
  });
}

export function DeviceRow({
  device,
  decision,
  runtime,
}: {
  device: VentilationDevice;
  decision: ControlDecision | null;
  runtime: AerisRuntime | null;
}) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (command: AerisCommand) => {
    if (runtime === null) return;
    const result = await runtime.dispatch(command);
    setError(result.ok ? null : result.reason);
  };

  const states = statesFor(device.kind);
  const emergency = device.mode === 'emergency';

  return (
    <li className="device-list__item" data-device-kind={device.kind} data-mode={device.mode}>
      <div className="device-list__row">
        <span className="device-list__icon">{KIND_ICONS[device.kind]}</span>
        <span className="device-list__kind">{text.kind[device.kind]}</span>
        <span className="device-list__state">{text.stateLabel(device.state)}</span>
        <span
          className={`device-list__mode device-list__mode--${device.mode}`}
          title={text.modeHint[device.mode]}
        >
          {MODE_ICONS[device.mode]}
          {text.modeBadge[device.mode]}
        </span>
      </div>

      {runtime !== null && (
        <SegmentedControl
          className="device-list__meter"
          variant="level"
          label={text.manualSelectLabel(device.name)}
          options={levelOptions(states)}
          value={stateKey(device.state)}
          tone={MODE_TONES[device.mode]}
          disabled={emergency}
          onChange={(key) => {
            const state = states.find((s) => stateKey(s) === key);
            if (state !== undefined) {
              void send({ type: 'device/setManual', deviceId: device.id, state });
            }
          }}
        />
      )}

      {device.manualOverride !== null && (
        <p className="device-list__hint">
          {text.manualUntil(formatTimeMn(device.manualOverride.expiresAt))}
        </p>
      )}
      {emergency && <p className="device-list__hint">{text.emergencyLockNote}</p>}

      {runtime !== null && (
        <div className="device-list__actions">
          {device.manualOverride !== null && !emergency && (
            <Button
              className="device-list__return"
              onClick={() => void send({ type: 'device/returnToAuto', deviceId: device.id })}
            >
              <RotateCcw size={14} aria-hidden="true" focusable="false" />
              {text.returnToAuto}
            </Button>
          )}
          <button
            type="button"
            className="device-list__why"
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={text.whyLabel(device.name)}
            onClick={() => setOpen((value) => !value)}
          >
            {text.why}
            <ChevronDown
              className="device-list__why-chevron"
              size={14}
              aria-hidden="true"
              focusable="false"
            />
          </button>
        </div>
      )}

      {error !== null && (
        <p className="device-list__error" role="alert">
          {error}
        </p>
      )}
      {open && <DecisionInspector id={panelId} decision={decision} />}
    </li>
  );
}
