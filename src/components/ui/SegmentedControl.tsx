// Сегмент сонголт (UI өнгөлгөө): цөөн сонголттой утгыг нэг товшилтоор солих — dropdown-оос хурдан, одоогийн утга
// үргэлж харагдана. WAI-ARIA radiogroup: ←/→ (↑/↓) сонголтыг шилжүүлнэ, Home/End эхлэл/төгсгөл; зөвхөн сонгосон
// сегмент Tab-аар хүрнэ (roving tabindex). Хоёр хэлбэр:
//  - `single`: зөвхөн сонгосон сегмент дүүрнэ (жишээ нь симуляцийн хурд).
//  - `level`: эхний сонголт «тэг» (унтраалттай/хаалттай) — тусдаа дүрстэй товч; бусад нь түвшний хэмжүүр шиг сонгосон
//    түвшин хүртэл дүүрнэ (сэнсний түвшин, хаалтын байрлал). Өнгө нь горимоор (`tone`).
import { useRef, type KeyboardEvent, type ReactNode } from 'react';

export interface SegmentOption<T extends string | number> {
  value: T;
  /** Бүтэн нэр — дэлгэц уншигч ба tooltip */
  label: string;
  /** Нүдэнд харагдах богино бичвэр (байхгүй бол `label`) */
  short?: string;
  /** Бичвэрийн оронд дүрс (жишээ нь «тэг» сонголт) */
  icon?: ReactNode;
}

export type SegmentTone = 'accent' | 'manual' | 'critical';

interface SegmentedControlProps<T extends string | number> {
  /** Бүлгийн нэр (дэлгэц уншигч) */
  label: string;
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  tone?: SegmentTone;
  variant?: 'single' | 'level';
  className?: string;
}

export function SegmentedControl<T extends string | number>({
  label,
  options,
  value,
  onChange,
  disabled = false,
  tone = 'accent',
  variant = 'single',
  className,
}: SegmentedControlProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = options.length - 1;
    const target =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? Math.min(last, index + 1)
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? Math.max(0, index - 1)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;
    if (target === null) return;
    event.preventDefault();
    if (target === index) return;
    refs.current[target]?.focus();
    onChange(options[target]!.value);
  };

  /** `level` хэлбэрт сонгосон түвшин хүртэлх сегментүүд дүүрнэ; «тэг» сонгогдсон үед зөвхөн тэр */
  const filled = (index: number) =>
    variant === 'level'
      ? selectedIndex === 0
        ? index === 0
        : index > 0 && index <= selectedIndex
      : index === selectedIndex;

  const classes = ['ui-segmented', `ui-segmented--${variant}`, className].filter(Boolean).join(' ');

  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || undefined}
      className={classes}
      data-tone={tone}
    >
      {options.map((option, index) => {
        const checked = index === selectedIndex;
        return (
          <button
            key={String(option.value)}
            ref={(node) => {
              refs.current[index] = node;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={option.label}
            title={option.label}
            tabIndex={checked ? 0 : -1}
            disabled={disabled}
            className={`ui-segmented__item${option.icon !== undefined ? ' ui-segmented__item--icon' : ''}`}
            data-filled={filled(index) || undefined}
            onClick={() => {
              if (!checked) onChange(option.value);
            }}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {option.icon ?? <span aria-hidden="true">{option.short ?? option.label}</span>}
          </button>
        );
      })}
    </div>
  );
}
